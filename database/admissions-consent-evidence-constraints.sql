ALTER TABLE app.admissions_consent_evidence
 ADD CONSTRAINT admissions_consent_evidence_values CHECK (
  octet_length(subject_digest)=32
  AND purpose='admissions.enquiry'
  AND notice_revision ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'
  AND ((representative_role='self' AND verification_method='independent_adult')
    OR (representative_role='parent' AND verification_method IN ('existing_verified_guardian','authorised_virtual_token'))
    OR (representative_role='lawful_guardian' AND verification_method='lawful_guardian_order'))
  AND (status='pending' OR representative_role='self' OR evidence_object_id IS NOT NULL)
  AND ((status='pending' AND consented_at IS NULL AND verified_by_user_id IS NULL AND withdrawn_at IS NULL)
    OR (status='verified' AND consented_at IS NOT NULL AND verified_by_user_id IS NOT NULL AND withdrawn_at IS NULL)
    OR (status='withdrawn' AND consented_at IS NOT NULL AND verified_by_user_id IS NOT NULL AND withdrawn_at IS NOT NULL)
    OR (status='expired' AND consented_at IS NOT NULL AND verified_by_user_id IS NOT NULL))
 );

CREATE FUNCTION app.guard_admissions_consent_evidence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE creator uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Admissions consent evidence is immutable' USING ERRCODE='23514'; END IF;
 IF (NEW.tenant_id,NEW.id,NEW.school_id,NEW.purpose,NEW.notice_revision,NEW.subject_digest,NEW.representative_role,NEW.verification_method,NEW.policy_version_id,NEW.policy_binding_id,NEW.created_by_membership_id)
    IS DISTINCT FROM (OLD.tenant_id,OLD.id,OLD.school_id,OLD.purpose,OLD.notice_revision,OLD.subject_digest,OLD.representative_role,OLD.verification_method,OLD.policy_version_id,OLD.policy_binding_id,OLD.created_by_membership_id) THEN
  RAISE EXCEPTION 'Admissions consent evidence source is immutable' USING ERRCODE='23514';
 END IF;
 IF OLD.status<>'pending' AND NEW.evidence_object_id IS DISTINCT FROM OLD.evidence_object_id THEN RAISE EXCEPTION 'Verified consent evidence object is immutable' USING ERRCODE='23514'; END IF;
 IF OLD.status='pending' THEN
  IF NEW.status='pending' THEN
   IF NEW.version<>OLD.version+1 OR NEW.evidence_object_id IS NULL OR NEW.evidence_object_id IS NOT DISTINCT FROM OLD.evidence_object_id OR NEW.consented_at IS NOT NULL OR NEW.verified_by_user_id IS NOT NULL OR NEW.withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'Pending consent evidence may only receive one source object' USING ERRCODE='23514'; END IF;
   RETURN NEW;
  END IF;
  IF NEW.status<>'verified' OR NEW.version<>OLD.version+1 OR NEW.consented_at IS NULL OR NEW.verified_by_user_id IS NULL OR NEW.withdrawn_at IS NOT NULL OR (NEW.representative_role<>'self' AND NEW.evidence_object_id IS NULL) THEN RAISE EXCEPTION 'Consent evidence requires reviewed pending-to-verified transition' USING ERRCODE='23514'; END IF;
  SELECT user_id INTO creator FROM app.tenant_memberships WHERE tenant_id=NEW.tenant_id AND id=NEW.created_by_membership_id;
  IF creator IS NULL OR creator=NEW.verified_by_user_id THEN RAISE EXCEPTION 'Consent evidence requires an independent reviewer' USING ERRCODE='23514'; END IF;
 ELSIF OLD.status='verified' THEN
  IF NEW.version<>OLD.version+1 OR NEW.consented_at IS DISTINCT FROM OLD.consented_at OR NEW.verified_by_user_id IS DISTINCT FROM OLD.verified_by_user_id OR NOT ((NEW.status='withdrawn' AND NEW.withdrawn_at IS NOT NULL) OR (NEW.status='expired' AND NEW.withdrawn_at IS NULL)) THEN RAISE EXCEPTION 'Verified consent may only be withdrawn or expired by its owner' USING ERRCODE='23514'; END IF;
 ELSIF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Withdrawn or expired consent evidence cannot change' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guard_admissions_consent_evidence() FROM PUBLIC;
CREATE TRIGGER admissions_consent_evidence_guard BEFORE UPDATE OR DELETE ON app.admissions_consent_evidence FOR EACH ROW EXECUTE FUNCTION app.guard_admissions_consent_evidence();
