ALTER TABLE app.guardian_links ALTER COLUMN status SET DEFAULT 'pending';

CREATE FUNCTION app.guardian_link_proof_retained(tenant uuid, link uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT current_setting('app.tenant_id',true)=tenant::text AND
 (EXISTS(SELECT 1 FROM app.guardian_links WHERE tenant_id=tenant AND id=link AND (verified_by_user_id IS NOT NULL OR authority_evidence_id IS NOT NULL))
 OR EXISTS(SELECT 1 FROM app.guardian_access_grants WHERE tenant_id=tenant AND guardian_link_id=link));
$$;
REVOKE ALL ON FUNCTION app.guardian_link_proof_retained(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION app.freeze_guardian_link_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.id<>OLD.id OR NEW.tenant_id<>OLD.tenant_id OR NEW.student_id<>OLD.student_id OR NEW.guardian_id<>OLD.guardian_id THEN
  RAISE EXCEPTION 'Guardian link identity is immutable' USING ERRCODE='23514';
 END IF;RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.freeze_guardian_link_identity() FROM PUBLIC;
CREATE TRIGGER guardian_link_identity_frozen BEFORE UPDATE ON app.guardian_links FOR EACH ROW EXECUTE FUNCTION app.freeze_guardian_link_identity();

-- Preserve unrelated legacy rows; enforce the affected pair on every new write.
-- Registry root triggers serialize inserts/updates, including parent changes.
CREATE FUNCTION app.validate_guardian_link_collection() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE saved_tenant text;
BEGIN
 saved_tenant:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 IF EXISTS(SELECT 1 FROM app.guardian_links a JOIN app.guardian_links b
 ON a.tenant_id=b.tenant_id AND a.student_id=b.student_id AND a.guardian_id=b.guardian_id AND a.id<b.id
 WHERE a.tenant_id=NEW.tenant_id AND a.student_id=NEW.student_id AND a.guardian_id=NEW.guardian_id
 AND a.status IN ('pending','verified','active','restricted') AND b.status IN ('pending','verified','active','restricted')
 AND a.effective_from<=coalesce(b.effective_to,'infinity'::date) AND b.effective_from<=coalesce(a.effective_to,'infinity'::date))
 THEN RAISE EXCEPTION 'Guardian link interval conflict' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_guardian_link_collection() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER guardian_link_collection_valid AFTER INSERT OR UPDATE ON app.guardian_links DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_guardian_link_collection();
