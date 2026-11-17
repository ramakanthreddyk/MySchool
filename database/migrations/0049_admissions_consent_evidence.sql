-- Private India admissions consent-evidence foundation. No runtime grant or route.
CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."admissions_consent_evidence" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"school_id" uuid NOT NULL,
"purpose" varchar(64) NOT NULL,
"notice_revision" varchar(64) NOT NULL,
"subject_digest" bytea NOT NULL,
"representative_role" text NOT NULL,
"verification_method" text NOT NULL,
"evidence_object_id" uuid,
"policy_version_id" uuid NOT NULL,
"policy_binding_id" uuid NOT NULL,
"created_by_membership_id" uuid NOT NULL,
"consented_at" timestamptz,
"verified_by_user_id" uuid,
"withdrawn_at" timestamptz,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_fb7f4707846efbc5532f" UNIQUE ("id"),
CONSTRAINT "uq_ff2d7346ba7f63132b5a" UNIQUE ("tenant_id","school_id","purpose","subject_digest"),
CONSTRAINT "ck_53a23e70d559552431aa" CHECK (version >= 1),
CONSTRAINT "ck_e0fa912adc75132b82e9" CHECK (representative_role IN ('self','parent','lawful_guardian')),
CONSTRAINT "ck_02da9d823d9e629f36ff" CHECK (verification_method IN ('independent_adult','existing_verified_guardian','authorised_virtual_token','lawful_guardian_order')),
CONSTRAINT "ck_81ab09d284f885ea826d" CHECK (status IN ('pending','verified','withdrawn','expired'))
);
ALTER TABLE app."admissions_consent_evidence" ADD CONSTRAINT "fk_dfa2b5b200a2ee28edfa" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."admissions_consent_evidence" ADD CONSTRAINT "fk_4faf96c48bf701eac3a9" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."admissions_consent_evidence" ADD CONSTRAINT "fk_ca757e46f5381a1f247f" FOREIGN KEY ("tenant_id","evidence_object_id") REFERENCES app."objects" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."admissions_consent_evidence" ADD CONSTRAINT "fk_49a1f5a2376ffe5d69c8" FOREIGN KEY ("tenant_id","policy_version_id") REFERENCES app."policy_versions" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."admissions_consent_evidence" ADD CONSTRAINT "fk_4c7bb224a88e87b7f0a3" FOREIGN KEY ("tenant_id","policy_binding_id") REFERENCES app."policy_bindings" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."admissions_consent_evidence" ADD CONSTRAINT "fk_621b504d89495c49b8d6" FOREIGN KEY ("tenant_id","created_by_membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."admissions_consent_evidence" ADD CONSTRAINT "fk_5ae2dde5b47bc9b3f622" FOREIGN KEY ("verified_by_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_c3ab2438fb6c7948aae5" ON app."admissions_consent_evidence" ("tenant_id","school_id");
CREATE INDEX "ix_91c754cdaf148d1ea023" ON app."admissions_consent_evidence" ("tenant_id","evidence_object_id");
CREATE INDEX "ix_9fb2edb54bc0fddeeced" ON app."admissions_consent_evidence" ("tenant_id","policy_version_id");
CREATE INDEX "ix_750c84b88b63e0b8f1e3" ON app."admissions_consent_evidence" ("tenant_id","policy_binding_id");
CREATE INDEX "ix_20e5e23706fea025d0ee" ON app."admissions_consent_evidence" ("tenant_id","created_by_membership_id");
CREATE INDEX "ix_280d54be5473b1dde1d2" ON app."admissions_consent_evidence" ("verified_by_user_id");
ALTER TABLE app."admissions_consent_evidence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."admissions_consent_evidence" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."admissions_consent_evidence" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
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
