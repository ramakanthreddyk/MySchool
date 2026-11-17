-- Exact private upload association for a pending admissions-consent record.
-- No runtime grant or endpoint is introduced by this migration.
ALTER TABLE app.object_uploads ADD COLUMN admissions_consent_evidence_id uuid;
ALTER TABLE app.object_uploads ADD CONSTRAINT admissions_consent_upload_source_fk
 FOREIGN KEY(tenant_id,admissions_consent_evidence_id)
 REFERENCES app.admissions_consent_evidence(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app.object_uploads DROP CONSTRAINT upload_exactly_one_source;
ALTER TABLE app.object_uploads ADD CONSTRAINT upload_exactly_one_source CHECK(
 (guardian_link_id IS NOT NULL)::integer+(guardian_contact_id IS NOT NULL)::integer+
 (guardian_account_invitation_id IS NOT NULL)::integer+(admissions_consent_evidence_id IS NOT NULL)::integer=1
);
CREATE INDEX admissions_consent_upload_source ON app.object_uploads(tenant_id,admissions_consent_evidence_id);

CREATE FUNCTION app.freeze_admissions_consent_upload_source() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.admissions_consent_evidence_id IS DISTINCT FROM OLD.admissions_consent_evidence_id THEN
  RAISE EXCEPTION 'Admissions consent upload source is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.freeze_admissions_consent_upload_source() FROM PUBLIC;
CREATE TRIGGER admissions_consent_upload_source_frozen BEFORE UPDATE ON app.object_uploads
 FOR EACH ROW EXECUTE FUNCTION app.freeze_admissions_consent_upload_source();
