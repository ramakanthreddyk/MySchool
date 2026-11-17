-- Definitions declare eligibility only. No role, capability grant or approval.
INSERT INTO app.permissions(key,module,action,sensitivity,delegable)
 VALUES ('guardians.revoke-account','F03','revoke-account','personal',false);
INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest)
 VALUES ('students.guardians.revoke-account','F03','revoke-account',false,'{"schema_version":1,"kind":"manifest","entries":[{"key":"capability_key","value_type":"text","text":"students.guardians.view"},{"key":"dependency_kind","value_type":"text","text":"required"}]}'::jsonb);

CREATE OR REPLACE FUNCTION app.guard_binding_lifecycle() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
  RAISE EXCEPTION 'Binding renewal needs its independent reviewed owner' USING ERRCODE='23514';
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND NOT
  (OLD.status='active' AND NEW.status='revoked' AND NEW.version=OLD.version+1) THEN
  RAISE EXCEPTION 'Only reviewed account revocation is released' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guard_binding_lifecycle() FROM PUBLIC;

CREATE FUNCTION app.validate_account_revocation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE prior text;
BEGIN
 IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NULL;END IF;
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 IF OLD.status<>'active' OR NEW.status<>'revoked' OR NEW.version<>OLD.version+1
 OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
 OR NOT EXISTS(SELECT 1 FROM app.command_requests c WHERE c.tenant_id=NEW.tenant_id
  AND c.operation='guardians.revoke-account' AND c.status='completed'
  AND c.result_resource_type='guardian_user_bindings' AND c.result_resource_id=NEW.id
  AND c.request_payload @> jsonb_build_object('entries',jsonb_build_array(
   jsonb_build_object('key','target_id','value_type','uuid','uuid',NEW.id::text),
   jsonb_build_object('key','expected_version','value_type','decimal','decimal',OLD.version::text)))
  AND EXISTS(SELECT 1 FROM app.audit_records a WHERE a.tenant_id=c.tenant_id
   AND a.resource_type='guardian_user_bindings' AND a.resource_id=NEW.id
   AND a.action='guardian_user_bindings.revoke' AND a.actor_user_id::text=c.actor_key
   AND a.occurred_at>=c.claimed_at))
 THEN RAISE EXCEPTION 'Account revocation requires its exact completed audited owner command' USING ERRCODE='23514';END IF;
 IF EXISTS(SELECT 1 FROM app.guardian_access_grants g JOIN app.guardian_links l
  ON l.tenant_id=g.tenant_id AND l.id=g.guardian_link_id
  WHERE g.tenant_id=NEW.tenant_id AND l.guardian_id=NEW.guardian_id
   AND g.membership_id=NEW.membership_id AND g.revoked_at IS NULL)
 THEN RAISE EXCEPTION 'Account revocation must permanently revoke every exact-pair purpose grant' USING ERRCODE='23514';END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_account_revocation() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER account_revocation_valid AFTER UPDATE ON app.guardian_user_bindings
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_account_revocation();
