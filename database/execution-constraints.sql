
ALTER TABLE app.job_runs ADD CONSTRAINT job_finite_times CHECK (
 isfinite(scheduled_at) AND isfinite(available_at) AND
 (expires_at IS NULL OR isfinite(expires_at) AND expires_at>scheduled_at) AND
 (lease_expires_at IS NULL OR isfinite(lease_expires_at)) AND
 (heartbeat_at IS NULL OR isfinite(heartbeat_at)) AND
 (completed_at IS NULL OR isfinite(completed_at)));
ALTER TABLE app.job_runs ADD CONSTRAINT job_attempt_bound CHECK(attempt_count BETWEEN 0 AND 20);
ALTER TABLE app.job_runs ADD CONSTRAINT job_lease_shape CHECK(
 (status='running' AND claim_token IS NOT NULL AND claimed_by IS NOT NULL AND lease_expires_at IS NOT NULL AND heartbeat_at IS NOT NULL AND lease_expires_at>heartbeat_at AND completed_at IS NULL)
 OR (status<>'running' AND claim_token IS NULL AND claimed_by IS NULL AND lease_expires_at IS NULL AND heartbeat_at IS NULL AND
  ((status IN ('completed','failed','cancelled') AND completed_at IS NOT NULL) OR (status IN ('queued','waiting_external') AND completed_at IS NULL))));
CREATE INDEX job_due_work ON app.job_runs(tenant_id,principal_id,available_at,scheduled_at,id) WHERE status IN ('queued','running');

CREATE FUNCTION app.validate_job_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE p app.service_principals; worker app.service_principals;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.tenant_id,NEW.kind,NEW.source_key,NEW.principal_id,NEW.actor_membership_id,NEW.workflow_id,NEW.scheduled_at,NEW.expires_at)
  IS DISTINCT FROM (OLD.tenant_id,OLD.kind,OLD.source_key,OLD.principal_id,OLD.actor_membership_id,OLD.workflow_id,OLD.scheduled_at,OLD.expires_at)
 THEN RAISE EXCEPTION 'job owner identity is immutable' USING ERRCODE='23514'; END IF;
 SELECT * INTO p FROM app.service_principals WHERE id=NEW.principal_id FOR SHARE;
 IF p.tenant_id IS DISTINCT FROM NEW.tenant_id OR p.kind<>'worker' THEN RAISE EXCEPTION 'job principal tenant mismatch' USING ERRCODE='23514'; END IF;
 IF NEW.claimed_by IS NOT NULL THEN
  SELECT * INTO worker FROM app.service_principals WHERE id=NEW.claimed_by FOR SHARE;
  IF worker.id IS DISTINCT FROM p.id THEN RAISE EXCEPTION 'job claimant mismatch' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER job_owner_identity BEFORE INSERT OR UPDATE ON app.job_runs FOR EACH ROW EXECUTE FUNCTION app.validate_job_identity();
REVOKE ALL ON FUNCTION app.validate_job_identity() FROM PUBLIC;

ALTER TABLE app.objects ADD CONSTRAINT object_sha256 CHECK(octet_length(checksum)=32);
ALTER TABLE app.objects ADD CONSTRAINT object_storage_identity CHECK(length(storage_key)>0 AND (storage_version IS NULL OR length(storage_version)>0));
ALTER TABLE app.object_scan_results ADD CONSTRAINT scan_finite_time CHECK(isfinite(scanned_at));
ALTER TABLE app.object_access_links ADD CONSTRAINT link_identity CHECK(octet_length(token_hash)=32 AND length(purpose)>0 AND isfinite(expires_at) AND expires_at>created_at AND (revoked_at IS NULL OR isfinite(revoked_at)));
CREATE INDEX object_latest_scan ON app.object_scan_results(tenant_id,object_id,scanned_at DESC,id DESC);

CREATE FUNCTION app.freeze_evidence_identity() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.status<>OLD.status AND NOT (
  OLD.status='upload_pending' AND NEW.status IN ('quarantined','rejected','deleted') OR
  OLD.status='quarantined' AND NEW.status IN ('clean','rejected','deleted') OR
  OLD.status='clean' AND NEW.status IN ('quarantined','rejected','retained','deleted') OR
  OLD.status='retained' AND NEW.status IN ('quarantined','rejected','deleted') OR
  OLD.status='rejected' AND NEW.status='deleted')
 THEN RAISE EXCEPTION 'invalid evidence transition' USING ERRCODE='23514'; END IF;
 IF OLD.status<>'upload_pending' AND (NEW.tenant_id,NEW.storage_key,NEW.storage_version,NEW.content_type,NEW.byte_size,NEW.checksum,NEW.classification,NEW.retention_category,NEW.key_ref)
  IS DISTINCT FROM (OLD.tenant_id,OLD.storage_key,OLD.storage_version,OLD.content_type,OLD.byte_size,OLD.checksum,OLD.classification,OLD.retention_category,OLD.key_ref)
 THEN RAISE EXCEPTION 'scanned evidence identity is immutable' USING ERRCODE='23514'; END IF;
 IF OLD.status<>'upload_pending' AND NEW.status='upload_pending' THEN RAISE EXCEPTION 'evidence cannot return to upload' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER evidence_identity BEFORE UPDATE ON app.objects FOR EACH ROW EXECUTE FUNCTION app.freeze_evidence_identity();

CREATE FUNCTION app.lock_scan_object() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE o app.objects;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'scan results are append only' USING ERRCODE='23514'; END IF;
 SELECT * INTO o FROM app.objects WHERE tenant_id=NEW.tenant_id AND id=NEW.object_id FOR UPDATE;
 IF NOT FOUND OR o.status IN ('upload_pending','deleted','rejected') OR o.storage_version IS NULL OR NEW.scanned_at>clock_timestamp()
 THEN RAISE EXCEPTION 'scan requires finalized evidence bytes' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM app.object_scan_results WHERE tenant_id=NEW.tenant_id AND object_id=NEW.object_id AND scanned_at>=NEW.scanned_at)
 THEN RAISE EXCEPTION 'scan must be newer than retained results' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER scan_owner_lock BEFORE INSERT OR UPDATE OR DELETE ON app.object_scan_results FOR EACH ROW EXECUTE FUNCTION app.lock_scan_object();

CREATE FUNCTION app.validate_clean_evidence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE t uuid; object_id uuid; o app.objects; latest text; previous_context text;
BEGIN
 t:=NEW.tenant_id; IF TG_TABLE_NAME='objects' THEN object_id:=NEW.id; ELSE object_id:=NEW.object_id; END IF;
 previous_context:=current_setting('app.tenant_id',true);
 PERFORM set_config('app.tenant_id',t::text,true);
 SELECT * INTO o FROM app.objects WHERE tenant_id=t AND id=object_id FOR UPDATE;
 IF o.status IN ('clean','retained') THEN
  SELECT result INTO latest FROM app.object_scan_results WHERE tenant_id=t AND object_scan_results.object_id=o.id ORDER BY scanned_at DESC,id DESC LIMIT 1;
  IF o.storage_version IS NULL OR latest IS DISTINCT FROM 'clean' THEN RAISE EXCEPTION 'clean evidence needs a current clean scan' USING ERRCODE='23514'; END IF;
 END IF;
 PERFORM set_config('app.tenant_id',coalesce(previous_context,''),true);
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION app.validate_clean_evidence() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER evidence_scan_state AFTER INSERT OR UPDATE ON app.objects DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_clean_evidence();
CREATE CONSTRAINT TRIGGER scan_evidence_state AFTER INSERT ON app.object_scan_results DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_clean_evidence();

-- Locks authority without giving workers UPDATE privileges on identities/grants.
CREATE FUNCTION app.lock_job_authority(principal uuid,job_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE p app.service_principals; j app.job_runs; m app.tenant_memberships; u app.users; caller text; prior text; actor_ok boolean:=true;
BEGIN
 caller:=coalesce(nullif(current_setting('role',true),'none'),session_user::text);
 SELECT * INTO p FROM app.service_principals WHERE id=principal FOR SHARE;
 IF NOT FOUND OR p.kind<>'worker' OR p.status<>'active' OR p.tenant_id IS NULL OR p.credential_secret_ref IS DISTINCT FROM 'postgres-role:'||caller OR (p.expires_at IS NOT NULL AND p.expires_at<=clock_timestamp()+interval '30 seconds')
 THEN RAISE EXCEPTION 'worker unavailable' USING ERRCODE='P0403'; END IF;
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',p.tenant_id::text,true);
 IF job_id IS NOT NULL THEN
  SELECT * INTO j FROM app.job_runs WHERE tenant_id=p.tenant_id AND id=job_id AND principal_id=p.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'job unavailable' USING ERRCODE='P0403'; END IF;
  IF j.actor_membership_id IS NOT NULL THEN
   SELECT * INTO m FROM app.tenant_memberships WHERE tenant_id=p.tenant_id AND id=j.actor_membership_id FOR SHARE;
   SELECT * INTO u FROM app.users WHERE id=m.user_id FOR SHARE;
   actor_ok:=m.status='active' AND u.status='active' AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds');
  END IF;
 END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);
 RETURN to_jsonb(p)||jsonb_build_object('actor_current',coalesce(actor_ok,false));
END $$;
REVOKE ALL ON FUNCTION app.lock_job_authority(uuid,uuid) FROM PUBLIC;
