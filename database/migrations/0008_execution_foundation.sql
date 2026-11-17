CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."objects" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"storage_key" text NOT NULL,
"content_type" varchar(64) NOT NULL,
"byte_size" bigint NOT NULL,
"checksum" bytea NOT NULL,
"classification" text NOT NULL,
"status" text NOT NULL,
"storage_version" text,
"retention_category" varchar(64) NOT NULL,
"key_ref" varchar(64),
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_2767c97ef1cbd55b0253" UNIQUE ("id"),
CONSTRAINT "uq_36b974c73e8e52677feb" UNIQUE ("tenant_id","storage_key"),
CONSTRAINT "ck_cc339e60e7fbd90b4f3e" CHECK (version >= 1),
CONSTRAINT "ck_f8ecb5b4636e4773157a" CHECK (byte_size >= 0),
CONSTRAINT "ck_e43694e01c4bc08c72bc" CHECK (classification IN ('public','internal','personal','financial','salary','restricted','clinical')),
CONSTRAINT "ck_9e6ff12f47dc3ee21af9" CHECK (status IN ('upload_pending','quarantined','clean','rejected','retained','deleted'))
);
CREATE TABLE app."object_scan_results" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"object_id" uuid NOT NULL,
"scanner" varchar(64) NOT NULL,
"scanned_at" timestamptz NOT NULL,
"result" text NOT NULL,
"safe_code" varchar(64),
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_57a150a60b23be91a3dd" UNIQUE ("id"),
CONSTRAINT "ck_db71277521fe17255ee4" CHECK (version >= 1),
CONSTRAINT "ck_ee5ae36a381d486e91d5" CHECK (result IN ('clean','malicious','unsupported','failed'))
);
CREATE TABLE app."object_access_links" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"object_id" uuid NOT NULL,
"token_hash" bytea NOT NULL,
"membership_id" uuid,
"purpose" varchar(64) NOT NULL,
"expires_at" timestamptz NOT NULL,
"revoked_at" timestamptz,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_f931cd20ba043bacd6af" UNIQUE ("id"),
CONSTRAINT "uq_1c4e6d949235fccccdc0" UNIQUE ("tenant_id","token_hash"),
CONSTRAINT "ck_e7da583aa38020f3b9a6" CHECK (version >= 1)
);
CREATE TABLE app."job_runs" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"kind" varchar(64) NOT NULL,
"source_key" varchar(64) NOT NULL,
"principal_id" uuid NOT NULL,
"actor_membership_id" uuid,
"workflow_id" uuid,
"status" text NOT NULL,
"scheduled_at" timestamptz NOT NULL,
"attempt_count" integer NOT NULL,
"checkpoint" jsonb NOT NULL,
"expires_at" timestamptz,
"claim_token" uuid,
"claimed_by" uuid,
"lease_expires_at" timestamptz,
"heartbeat_at" timestamptz,
"available_at" timestamptz NOT NULL DEFAULT now(),
"completed_at" timestamptz,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_9f9cf7c13be032a27270" UNIQUE ("id"),
CONSTRAINT "uq_542a78f52e4925cebdf6" UNIQUE ("tenant_id","kind","source_key"),
CONSTRAINT "ck_5bd412aca9a280705ba4" CHECK (version >= 1),
CONSTRAINT "ck_4482616eeaa598519565" CHECK (status IN ('queued','running','completed','failed','cancelled','waiting_external'))
);
ALTER TABLE app."objects" ADD CONSTRAINT "fk_a3c4695195de9c28975e" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."objects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."objects" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."objects" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."object_scan_results" ADD CONSTRAINT "fk_d27339619cd787a7e5ac" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."object_scan_results" ADD CONSTRAINT "fk_2057e981f5036930610d" FOREIGN KEY ("tenant_id","object_id") REFERENCES app."objects" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_09ee52655fde40ae4818" ON app."object_scan_results" ("tenant_id","object_id");
ALTER TABLE app."object_scan_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."object_scan_results" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."object_scan_results" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."object_access_links" ADD CONSTRAINT "fk_d3c100cb707e7b548f3a" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."object_access_links" ADD CONSTRAINT "fk_5bbe420558184c6f2d59" FOREIGN KEY ("tenant_id","object_id") REFERENCES app."objects" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."object_access_links" ADD CONSTRAINT "fk_9de09d1ff2b5b5137c38" FOREIGN KEY ("tenant_id","membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_29e079d4ab84f198dadd" ON app."object_access_links" ("tenant_id","object_id");
CREATE INDEX "ix_14e93c3350b5e8e87b2a" ON app."object_access_links" ("tenant_id","membership_id");
ALTER TABLE app."object_access_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."object_access_links" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."object_access_links" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."job_runs" ADD CONSTRAINT "fk_2bbc68a021dbc70a51f9" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."job_runs" ADD CONSTRAINT "fk_718256039e2e556e9c8a" FOREIGN KEY ("principal_id") REFERENCES app."service_principals" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."job_runs" ADD CONSTRAINT "fk_0c207497d51eeb98aa40" FOREIGN KEY ("tenant_id","actor_membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."job_runs" ADD CONSTRAINT "fk_20a052e298bb904a1d22" FOREIGN KEY ("tenant_id","workflow_id") REFERENCES app."workflow_instances" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."job_runs" ADD CONSTRAINT "fk_544855aee6f1deaeeda4" FOREIGN KEY ("claimed_by") REFERENCES app."service_principals" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_62b085d11e919ec4e79a" ON app."job_runs" ("principal_id");
CREATE INDEX "ix_051e7998ac8c1f80e78e" ON app."job_runs" ("tenant_id","actor_membership_id");
CREATE INDEX "ix_d0c104cdaa7ea6632939" ON app."job_runs" ("tenant_id","workflow_id");
CREATE INDEX "ix_c05628cef90c120fb2fc" ON app."job_runs" ("claimed_by");
ALTER TABLE app."job_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."job_runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."job_runs" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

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
