CREATE OR REPLACE FUNCTION app.freeze_guardian_link_proof() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND NOT
 ((OLD.status='pending' AND NEW.status='verified' AND OLD.authority_evidence_id IS NULL AND OLD.verified_by_user_id IS NULL)
 OR (OLD.status='verified' AND NEW.status IN ('active','restricted','revoked'))
 OR (OLD.status='active' AND NEW.status IN ('restricted','revoked'))
 OR (OLD.status='restricted' AND NEW.status='revoked') OR (OLD.status='pending' AND NEW.status='revoked'))
 THEN RAISE EXCEPTION 'Guardian status transition needs its reviewed owner' USING ERRCODE='23514';END IF;
 IF (OLD.authority_evidence_id IS NOT NULL OR OLD.verified_by_user_id IS NOT NULL) AND (NEW.authority_evidence_id,NEW.verified_by_user_id) IS DISTINCT FROM (OLD.authority_evidence_id,OLD.verified_by_user_id)
 THEN RAISE EXCEPTION 'Guardian proof is immutable' USING ERRCODE='23514';END IF;
 IF (NEW.authority_evidence_id,NEW.verified_by_user_id) IS DISTINCT FROM (OLD.authority_evidence_id,OLD.verified_by_user_id) AND (OLD.status<>'pending' OR NEW.status<>'verified' OR NEW.version<>OLD.version+1 OR NEW.authority_evidence_id IS NULL OR NEW.verified_by_user_id IS NULL)
 THEN RAISE EXCEPTION 'Guardian proof requires its pending verification owner' USING ERRCODE='23514';END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.freeze_guardian_link_proof() FROM PUBLIC;

CREATE FUNCTION app.validate_guardian_link_lifecycle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE prior text; owner_operation text;
BEGIN
 IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.status='verified' THEN RETURN NULL;END IF;
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 owner_operation:='guardian_links.'||CASE NEW.status WHEN 'active' THEN 'activate' WHEN 'restricted' THEN 'restrict' WHEN 'revoked' THEN 'revoke' ELSE 'unsupported' END;
 IF NEW.version<>OLD.version+1 OR NOT EXISTS(SELECT 1 FROM app.command_requests c WHERE c.tenant_id=NEW.tenant_id AND c.operation=owner_operation AND c.status='completed' AND c.result_resource_type='guardian_links' AND c.result_resource_id=NEW.id
 AND c.request_payload @> jsonb_build_object('entries',jsonb_build_array(jsonb_build_object('key','expected_version','value_type','decimal','decimal',OLD.version::text),jsonb_build_object('key','target_id','value_type','uuid','uuid',NEW.id::text))))
 THEN RAISE EXCEPTION 'Guardian lifecycle requires its exact completed owner command' USING ERRCODE='23514';END IF;
 IF NEW.status IN ('restricted','revoked') AND EXISTS(SELECT 1 FROM app.guardian_access_grants WHERE tenant_id=NEW.tenant_id AND guardian_link_id=NEW.id AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'Guardian lifecycle must revoke every retained purpose grant' USING ERRCODE='23514';END IF;
 IF NEW.status='active' AND (NEW.authority_evidence_id IS NULL OR NEW.verified_by_user_id IS NULL OR NOT EXISTS(
 SELECT 1 FROM app.object_uploads b JOIN app.objects o ON o.tenant_id=b.tenant_id AND o.id=b.object_id
 WHERE b.tenant_id=NEW.tenant_id AND b.guardian_link_id=NEW.id AND b.guardian_contact_id IS NULL AND b.object_id=NEW.authority_evidence_id AND b.owner_version=OLD.version-1 AND b.finalized_object_version IS NOT NULL
 AND o.classification='restricted' AND o.status IN ('clean','retained') AND o.storage_version IS NOT NULL
 AND (SELECT result FROM app.object_scan_results WHERE tenant_id=o.tenant_id AND object_id=o.id ORDER BY scanned_at DESC,id DESC LIMIT 1)='clean'))
 THEN RAISE EXCEPTION 'Guardian activation requires retained exact clean source proof' USING ERRCODE='23514';END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_guardian_link_lifecycle() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER guardian_link_lifecycle_valid AFTER UPDATE ON app.guardian_links DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_guardian_link_lifecycle();
