CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."guardian_contact_proofs" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"guardian_contact_id" uuid NOT NULL,
"contact_version" integer NOT NULL,
"evidence_object_id" uuid NOT NULL,
"verified_by_user_id" uuid NOT NULL,
"command_id" uuid NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_a8c18933eedb7159fcca" UNIQUE ("id"),
CONSTRAINT "uq_69cb38d4545c5423ffe8" UNIQUE ("tenant_id","guardian_contact_id"),
CONSTRAINT "uq_e0b10e9e162cb46aa8df" UNIQUE ("tenant_id","evidence_object_id"),
CONSTRAINT "uq_1a8629505d5df1dd0e66" UNIQUE ("tenant_id","command_id"),
CONSTRAINT "ck_c916ab70fa3862639e78" CHECK (version >= 1)
);
ALTER TABLE app."guardian_contact_proofs" ADD CONSTRAINT "fk_ba0cd71666e4d474c639" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_contact_proofs" ADD CONSTRAINT "fk_619072d861e7583f70a7" FOREIGN KEY ("tenant_id","guardian_contact_id") REFERENCES app."guardian_contacts" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_contact_proofs" ADD CONSTRAINT "fk_9d580adb1148e3ce0376" FOREIGN KEY ("tenant_id","evidence_object_id") REFERENCES app."objects" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_contact_proofs" ADD CONSTRAINT "fk_4d5a88d798748039864f" FOREIGN KEY ("verified_by_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_contact_proofs" ADD CONSTRAINT "fk_776a839fd45856e6359e" FOREIGN KEY ("tenant_id","command_id") REFERENCES app."command_requests" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_4d5b6e2fec3ce7a34f89" ON app."guardian_contact_proofs" ("tenant_id","guardian_contact_id");
CREATE INDEX "ix_777cac6f00dbe8530e54" ON app."guardian_contact_proofs" ("tenant_id","evidence_object_id");
CREATE INDEX "ix_6b4e65d4fea573f31a18" ON app."guardian_contact_proofs" ("verified_by_user_id");
CREATE INDEX "ix_dcd10ffb93bf672db985" ON app."guardian_contact_proofs" ("tenant_id","command_id");
ALTER TABLE app."guardian_contact_proofs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."guardian_contact_proofs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."guardian_contact_proofs" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app.object_uploads ALTER COLUMN guardian_link_id DROP NOT NULL;
ALTER TABLE app.object_uploads ADD COLUMN guardian_contact_id uuid;
ALTER TABLE app.object_uploads ADD CONSTRAINT contact_upload_source_fk FOREIGN KEY(tenant_id,guardian_contact_id) REFERENCES app.guardian_contacts(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 ADD CONSTRAINT upload_exactly_one_source CHECK((guardian_link_id IS NOT NULL)::integer+(guardian_contact_id IS NOT NULL)::integer=1);
CREATE INDEX contact_upload_source ON app.object_uploads(tenant_id,guardian_contact_id);
CREATE FUNCTION app.freeze_contact_upload_source() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN IF NEW.guardian_contact_id IS DISTINCT FROM OLD.guardian_contact_id THEN RAISE EXCEPTION 'Contact upload source is immutable' USING ERRCODE='23514'; END IF;RETURN NEW;END; $$;
REVOKE ALL ON FUNCTION app.freeze_contact_upload_source() FROM PUBLIC;
CREATE TRIGGER contact_upload_source_frozen BEFORE UPDATE ON app.object_uploads FOR EACH ROW EXECUTE FUNCTION app.freeze_contact_upload_source();

ALTER TABLE app.guardian_contact_proofs ADD CONSTRAINT contact_proof_source_version CHECK(contact_version>0);
CREATE FUNCTION app.freeze_contact_proof() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN RAISE EXCEPTION 'Contact proof is immutable' USING ERRCODE='23514';END; $$;
REVOKE ALL ON FUNCTION app.freeze_contact_proof() FROM PUBLIC;
CREATE TRIGGER contact_proof_frozen BEFORE UPDATE OR DELETE ON app.guardian_contact_proofs FOR EACH ROW EXECUTE FUNCTION app.freeze_contact_proof();

CREATE FUNCTION app.guard_contact_verification() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF OLD.verified_at IS NOT NULL AND (NEW.guardian_id,NEW.kind,NEW.value,NEW.purpose,NEW.verified_at,NEW.channel_allowed) IS DISTINCT FROM (OLD.guardian_id,OLD.kind,OLD.value,OLD.purpose,OLD.verified_at,OLD.channel_allowed)
 THEN RAISE EXCEPTION 'Verified contact requires its reviewed change owner' USING ERRCODE='23514';END IF;
 IF NEW.verified_at IS DISTINCT FROM OLD.verified_at AND (OLD.verified_at IS NOT NULL OR NEW.verified_at IS NULL OR NOT isfinite(NEW.verified_at) OR NEW.verified_at>clock_timestamp() OR NEW.version<>OLD.version+1 OR NEW.channel_allowed OR (NEW.guardian_id,NEW.kind,NEW.value,NEW.purpose,NEW.is_primary) IS DISTINCT FROM (OLD.guardian_id,OLD.kind,OLD.value,OLD.purpose,OLD.is_primary))
 THEN RAISE EXCEPTION 'Contact verification changes proof only' USING ERRCODE='23514';END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guard_contact_verification() FROM PUBLIC;
CREATE TRIGGER contact_verification_guard BEFORE UPDATE ON app.guardian_contacts FOR EACH ROW EXECUTE FUNCTION app.guard_contact_verification();

CREATE FUNCTION app.validate_contact_verification() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE prior text; proof app.guardian_contact_proofs; contact app.guardian_contacts; binding app.object_uploads; object app.objects; command app.command_requests; scan app.object_scan_results; uploader uuid;
BEGIN
 IF TG_TABLE_NAME='guardian_contacts' THEN IF NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at THEN RETURN NULL;END IF;END IF;
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 IF TG_TABLE_NAME='guardian_contacts' THEN SELECT * INTO proof FROM app.guardian_contact_proofs WHERE tenant_id=NEW.tenant_id AND guardian_contact_id=NEW.id;ELSE proof:=NEW;END IF;
 SELECT * INTO contact FROM app.guardian_contacts WHERE tenant_id=NEW.tenant_id AND id=proof.guardian_contact_id FOR SHARE;
 SELECT * INTO binding FROM app.object_uploads WHERE tenant_id=NEW.tenant_id AND object_id=proof.evidence_object_id;
 SELECT * INTO object FROM app.objects WHERE tenant_id=NEW.tenant_id AND id=proof.evidence_object_id FOR SHARE;
 SELECT * INTO command FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND id=proof.command_id FOR SHARE;
 SELECT * INTO scan FROM app.object_scan_results WHERE tenant_id=NEW.tenant_id AND object_id=proof.evidence_object_id ORDER BY scanned_at DESC,id DESC LIMIT 1;
 SELECT user_id INTO uploader FROM app.tenant_memberships WHERE tenant_id=NEW.tenant_id AND id=binding.membership_id;
 IF proof.id IS NULL OR contact.id IS NULL OR contact.verified_at IS NULL OR contact.verified_at IS DISTINCT FROM proof.created_at OR contact.channel_allowed OR contact.version<>proof.contact_version+1
 OR binding.id IS NULL OR binding.guardian_contact_id IS DISTINCT FROM contact.id OR binding.guardian_link_id IS NOT NULL OR binding.owner_version<>proof.contact_version OR binding.finalized_object_version IS NULL
 OR object.id IS NULL OR object.classification<>'restricted' OR object.status<>'clean' OR object.storage_version IS NULL OR scan.result IS DISTINCT FROM 'clean' OR uploader IS NULL OR uploader=proof.verified_by_user_id
 OR command.id IS NULL OR command.status<>'completed' OR command.operation<>'guardians.verify-contact' OR command.result_resource_type<>'guardian_contacts' OR command.result_resource_id IS DISTINCT FROM contact.id OR command.actor_key IS DISTINCT FROM proof.verified_by_user_id::text
 OR (SELECT count(*) FROM app.audit_records WHERE tenant_id=NEW.tenant_id AND resource_type='guardian_contacts' AND resource_id=contact.id AND action='guardian_contacts.create' AND actor_user_id<>proof.verified_by_user_id)<>1
 OR EXISTS(SELECT 1 FROM app.audit_records WHERE tenant_id=NEW.tenant_id AND resource_type='guardian_contacts' AND resource_id=contact.id AND action='guardian_contacts.create' AND actor_user_id=proof.verified_by_user_id)
 OR NOT EXISTS(SELECT 1 FROM app.audit_records WHERE tenant_id=NEW.tenant_id AND resource_type='objects' AND resource_id=object.id AND action='objects.download' AND actor_user_id=proof.verified_by_user_id AND occurred_at>=scan.scanned_at)
 THEN RAISE EXCEPTION 'Contact verification requires independent exact clean source proof' USING ERRCODE='23514';END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_contact_verification() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER contact_proof_valid AFTER INSERT ON app.guardian_contact_proofs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_contact_verification();
CREATE CONSTRAINT TRIGGER contact_verification_valid AFTER UPDATE ON app.guardian_contacts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_contact_verification();
