-- Existing legacy proof is preserved. Newly attributed proof must come from its
-- exact completed owner transaction; no runtime can replace retained proof.
CREATE FUNCTION app.freeze_guardian_link_proof() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status='pending' AND NEW.status='verified' AND OLD.authority_evidence_id IS NULL AND OLD.verified_by_user_id IS NULL)
 THEN RAISE EXCEPTION 'Guardian status transition needs its reviewed owner' USING ERRCODE='23514'; END IF;
 IF (OLD.authority_evidence_id IS NOT NULL OR OLD.verified_by_user_id IS NOT NULL)
 AND (NEW.authority_evidence_id,NEW.verified_by_user_id) IS DISTINCT FROM (OLD.authority_evidence_id,OLD.verified_by_user_id)
 THEN RAISE EXCEPTION 'Guardian proof is immutable' USING ERRCODE='23514'; END IF;
 IF (NEW.authority_evidence_id,NEW.verified_by_user_id) IS DISTINCT FROM (OLD.authority_evidence_id,OLD.verified_by_user_id)
 AND (OLD.status<>'pending' OR NEW.status<>'verified' OR NEW.version<>OLD.version+1 OR NEW.authority_evidence_id IS NULL OR NEW.verified_by_user_id IS NULL)
 THEN RAISE EXCEPTION 'Guardian proof requires its pending verification owner' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.freeze_guardian_link_proof() FROM PUBLIC;
CREATE TRIGGER guardian_link_proof_frozen BEFORE UPDATE ON app.guardian_links FOR EACH ROW EXECUTE FUNCTION app.freeze_guardian_link_proof();

CREATE FUNCTION app.validate_guardian_link_verification() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE prior text; binding app.object_uploads; object app.objects; uploader uuid; scan app.object_scan_results;
BEGIN
 IF NEW.authority_evidence_id IS NOT DISTINCT FROM OLD.authority_evidence_id AND NEW.verified_by_user_id IS NOT DISTINCT FROM OLD.verified_by_user_id THEN RETURN NULL; END IF;
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 SELECT * INTO binding FROM app.object_uploads WHERE tenant_id=NEW.tenant_id AND object_id=NEW.authority_evidence_id AND guardian_link_id=NEW.id;
 SELECT * INTO object FROM app.objects WHERE tenant_id=NEW.tenant_id AND id=NEW.authority_evidence_id FOR SHARE;
 SELECT user_id INTO uploader FROM app.tenant_memberships WHERE tenant_id=NEW.tenant_id AND id=binding.membership_id;
 SELECT * INTO scan FROM app.object_scan_results WHERE tenant_id=NEW.tenant_id AND object_id=NEW.authority_evidence_id ORDER BY scanned_at DESC,id DESC LIMIT 1;
 IF binding.id IS NULL OR binding.owner_version<>OLD.version OR binding.finalized_object_version IS NULL
 OR object.classification<>'restricted' OR object.status<>'clean' OR object.storage_version IS NULL OR scan.result IS DISTINCT FROM 'clean'
 OR uploader IS NULL OR uploader=NEW.verified_by_user_id
 OR NOT EXISTS(SELECT 1 FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND result_resource_type='guardian_links' AND result_resource_id=NEW.id AND operation='guardian_links.create' AND status='completed')
 OR EXISTS(SELECT 1 FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND result_resource_type='guardian_links' AND result_resource_id=NEW.id AND operation IN ('guardian_links.create','guardian_links.edit') AND actor_key=NEW.verified_by_user_id::text)
 OR NOT EXISTS(SELECT 1 FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND result_resource_type='guardian_links' AND result_resource_id=NEW.id AND operation='guardian_links.verify' AND status='completed' AND actor_key=NEW.verified_by_user_id::text)
 OR NOT EXISTS(SELECT 1 FROM app.audit_records WHERE tenant_id=NEW.tenant_id AND resource_type='objects' AND resource_id=NEW.authority_evidence_id AND action='objects.download' AND actor_user_id=NEW.verified_by_user_id AND occurred_at>=scan.scanned_at)
 THEN RAISE EXCEPTION 'Guardian verification requires exact independent clean source proof' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_guardian_link_verification() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER guardian_link_verification_valid AFTER UPDATE ON app.guardian_links DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_guardian_link_verification();
