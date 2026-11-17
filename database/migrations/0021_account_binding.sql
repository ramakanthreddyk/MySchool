CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."guardian_binding_proofs" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"guardian_user_binding_id" uuid NOT NULL,
"invitation_id" uuid NOT NULL,
"invitation_version" integer NOT NULL,
"guardian_version" integer NOT NULL,
"membership_version" integer NOT NULL,
"user_version" integer NOT NULL,
"user_security_version" integer NOT NULL,
"evidence_object_id" uuid NOT NULL,
"verified_by_user_id" uuid NOT NULL,
"command_id" uuid NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_fef206a5bce30407292d" UNIQUE ("id"),
CONSTRAINT "uq_f8b12a341b0f1d740a1a" UNIQUE ("tenant_id","guardian_user_binding_id"),
CONSTRAINT "uq_3c762b028c18e9d68b32" UNIQUE ("tenant_id","invitation_id"),
CONSTRAINT "uq_31475e914e19f8f7a5a1" UNIQUE ("tenant_id","evidence_object_id"),
CONSTRAINT "uq_a5d27f0450731e785e4c" UNIQUE ("tenant_id","command_id"),
CONSTRAINT "ck_88b5589d27113fea8cbc" CHECK (version >= 1)
);
ALTER TABLE app."guardian_binding_proofs" ADD CONSTRAINT "fk_a1b73031bd95d64f3a72" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proofs" ADD CONSTRAINT "fk_89f5abd31f5e3bc652a6" FOREIGN KEY ("tenant_id","guardian_user_binding_id") REFERENCES app."guardian_user_bindings" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proofs" ADD CONSTRAINT "fk_4faebcb0c4d07d26a369" FOREIGN KEY ("tenant_id","invitation_id") REFERENCES app."guardian_account_invitations" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proofs" ADD CONSTRAINT "fk_42414b63ef41d4a5b7e2" FOREIGN KEY ("tenant_id","evidence_object_id") REFERENCES app."objects" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proofs" ADD CONSTRAINT "fk_48ccb2d01547a55e4d5c" FOREIGN KEY ("verified_by_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proofs" ADD CONSTRAINT "fk_c6fb445c4b6ebda36287" FOREIGN KEY ("tenant_id","command_id") REFERENCES app."command_requests" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_b9fe6daa12ef128ab162" ON app."guardian_binding_proofs" ("tenant_id","guardian_user_binding_id");
CREATE INDEX "ix_10400fc71adb74df48bc" ON app."guardian_binding_proofs" ("tenant_id","invitation_id");
CREATE INDEX "ix_40f1265620c26342da4c" ON app."guardian_binding_proofs" ("tenant_id","evidence_object_id");
CREATE INDEX "ix_7b918c9a9ebefac1c663" ON app."guardian_binding_proofs" ("verified_by_user_id");
CREATE INDEX "ix_9043faf0cabf81d474ca" ON app."guardian_binding_proofs" ("tenant_id","command_id");
ALTER TABLE app."guardian_binding_proofs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."guardian_binding_proofs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."guardian_binding_proofs" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
-- Eligibility definitions only; no roles, entitlements or approvals assigned.
INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES
 ('guardians.bind-account','F03','bind-account','personal',false),('guardians.view.account','F03','field_read','personal',false);
INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES
 ('students.guardians.bind-account','F03','bind-account',false,'{"schema_version":1,"kind":"manifest","entries":[{"key":"capability_key","value_type":"text","text":"students.guardians.view"},{"key":"dependency_kind","value_type":"text","text":"required"}]}'::jsonb);
ALTER TABLE app.object_uploads ADD COLUMN guardian_account_invitation_id uuid;
ALTER TABLE app.object_uploads ADD CONSTRAINT account_upload_source_fk FOREIGN KEY(tenant_id,guardian_account_invitation_id) REFERENCES app.guardian_account_invitations(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app.object_uploads DROP CONSTRAINT upload_exactly_one_source;
ALTER TABLE app.object_uploads ADD CONSTRAINT upload_exactly_one_source CHECK((guardian_link_id IS NOT NULL)::integer+(guardian_contact_id IS NOT NULL)::integer+(guardian_account_invitation_id IS NOT NULL)::integer=1);
CREATE INDEX account_upload_source ON app.object_uploads(tenant_id,guardian_account_invitation_id);
CREATE FUNCTION app.freeze_account_upload_source() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN IF NEW.guardian_account_invitation_id IS DISTINCT FROM OLD.guardian_account_invitation_id THEN RAISE EXCEPTION 'Account evidence source is immutable' USING ERRCODE='23514';END IF;RETURN NEW;END; $$;
REVOKE ALL ON FUNCTION app.freeze_account_upload_source() FROM PUBLIC;
CREATE TRIGGER account_upload_source_frozen BEFORE UPDATE ON app.object_uploads FOR EACH ROW EXECUTE FUNCTION app.freeze_account_upload_source();
ALTER TABLE app.guardian_binding_proofs ADD CONSTRAINT binding_proof_versions CHECK(invitation_version>0 AND guardian_version>0 AND membership_version>0 AND user_version>0 AND user_security_version>0);
CREATE FUNCTION app.freeze_binding_proof() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN RAISE EXCEPTION 'Account binding proof is immutable' USING ERRCODE='23514';END; $$;
REVOKE ALL ON FUNCTION app.freeze_binding_proof() FROM PUBLIC;
CREATE TRIGGER binding_proof_frozen BEFORE UPDATE OR DELETE ON app.guardian_binding_proofs FOR EACH ROW EXECUTE FUNCTION app.freeze_binding_proof();
CREATE FUNCTION app.guard_bound_invitation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
BEGIN IF NEW.status IS DISTINCT FROM OLD.status AND EXISTS(SELECT 1 FROM app.guardian_binding_proofs WHERE tenant_id=OLD.tenant_id AND invitation_id=OLD.id) THEN RAISE EXCEPTION 'Bound account needs its binding lifecycle owner' USING ERRCODE='23514';END IF;RETURN NEW;END; $$;
REVOKE ALL ON FUNCTION app.guard_bound_invitation() FROM PUBLIC;
CREATE TRIGGER bound_invitation_guard BEFORE UPDATE ON app.guardian_account_invitations FOR EACH ROW EXECUTE FUNCTION app.guard_bound_invitation();
CREATE FUNCTION app.guard_binding_lifecycle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN IF (NEW.status,NEW.verified_at) IS DISTINCT FROM (OLD.status,OLD.verified_at) THEN RAISE EXCEPTION 'Binding renewal/revocation needs its reviewed owner' USING ERRCODE='23514';END IF;RETURN NEW;END; $$;
REVOKE ALL ON FUNCTION app.guard_binding_lifecycle() FROM PUBLIC;
CREATE TRIGGER binding_lifecycle_guard BEFORE UPDATE ON app.guardian_user_bindings FOR EACH ROW EXECUTE FUNCTION app.guard_binding_lifecycle();

CREATE FUNCTION app.validate_account_binding() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE prior text; proof app.guardian_binding_proofs; binding app.guardian_user_bindings; invite app.guardian_account_invitations; guardian app.guardians; member app.tenant_memberships; usr app.users; issuer jsonb; contact app.guardian_contacts; cp app.guardian_contact_proofs; upload app.object_uploads; object app.objects; scan app.object_scan_results; cmd app.command_requests; uploader uuid; uploader_actor text;
BEGIN
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 IF TG_TABLE_NAME='guardian_user_bindings' THEN SELECT * INTO proof FROM app.guardian_binding_proofs WHERE tenant_id=NEW.tenant_id AND guardian_user_binding_id=NEW.id;ELSE proof:=NEW;END IF;
 SELECT * INTO binding FROM app.guardian_user_bindings WHERE tenant_id=NEW.tenant_id AND id=proof.guardian_user_binding_id;
 SELECT * INTO invite FROM app.guardian_account_invitations WHERE tenant_id=NEW.tenant_id AND id=proof.invitation_id FOR SHARE;
 SELECT * INTO guardian FROM app.guardians WHERE tenant_id=NEW.tenant_id AND id=invite.guardian_id;
 SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=NEW.tenant_id AND id=invite.claimed_membership_id;
 SELECT * INTO usr FROM app.users WHERE id=invite.claimed_user_id;
 SELECT * INTO contact FROM app.guardian_contacts WHERE tenant_id=NEW.tenant_id AND id=invite.guardian_contact_id;
 SELECT * INTO cp FROM app.guardian_contact_proofs WHERE tenant_id=NEW.tenant_id AND id=invite.contact_proof_id;
 SELECT * INTO upload FROM app.object_uploads WHERE tenant_id=NEW.tenant_id AND object_id=proof.evidence_object_id;
 SELECT * INTO object FROM app.objects WHERE tenant_id=NEW.tenant_id AND id=proof.evidence_object_id FOR SHARE;
 SELECT * INTO scan FROM app.object_scan_results WHERE tenant_id=NEW.tenant_id AND object_id=proof.evidence_object_id ORDER BY scanned_at DESC,id DESC LIMIT 1;
 SELECT * INTO cmd FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND id=proof.command_id FOR SHARE;
 SELECT user_id INTO uploader FROM app.tenant_memberships WHERE tenant_id=NEW.tenant_id AND id=upload.membership_id;
 SELECT actor_key INTO uploader_actor FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND id=upload.command_id;
 IF proof.id IS NULL OR binding.id IS NULL OR invite.id IS NULL OR member.id IS NULL OR usr.id IS NULL OR contact.id IS NULL OR cp.id IS NULL OR guardian.id IS NULL THEN RAISE EXCEPTION 'Exact account binding source required' USING ERRCODE='23514';END IF;
 issuer:=app.lock_invitation_issuer(NEW.tenant_id,invite.invited_by_membership_id,invite.issuer_session_hash);
 IF invite.status<>'claimed' OR invite.expires_at<=clock_timestamp() OR proof.invitation_version<>invite.version OR guardian.status<>'active' OR proof.guardian_version<>guardian.version OR invite.guardian_version<>guardian.version
 OR contact.guardian_id IS DISTINCT FROM guardian.id OR contact.version<>invite.contact_version OR cp.guardian_contact_id IS DISTINCT FROM contact.id OR cp.contact_version+1<>contact.version OR cp.created_at IS DISTINCT FROM contact.verified_at
 OR binding.guardian_id IS DISTINCT FROM guardian.id OR binding.membership_id IS DISTINCT FROM member.id OR member.user_id IS DISTINCT FROM usr.id OR proof.membership_version<>member.version OR proof.user_version<>usr.version OR proof.user_security_version<>usr.security_version OR member.status<>'active' OR usr.status<>'active'
 OR member.effective_from>clock_timestamp() OR member.effective_to IS NOT NULL AND member.effective_to<=clock_timestamp() OR binding.status<>'active' OR binding.version<>1 OR binding.verified_at IS DISTINCT FROM proof.created_at OR binding.verified_at<invite.claimed_at OR binding.verified_at>clock_timestamp()
 OR proof.verified_by_user_id=usr.id OR proof.verified_by_user_id=(issuer->>'user_id')::uuid OR uploader IS NULL OR uploader_actor IS DISTINCT FROM uploader::text OR uploader=proof.verified_by_user_id OR uploader=usr.id
 OR upload.id IS NULL OR upload.guardian_account_invitation_id IS DISTINCT FROM invite.id OR upload.guardian_contact_id IS NOT NULL OR upload.guardian_link_id IS NOT NULL OR upload.owner_version<>invite.version OR upload.finalized_object_version IS NULL
 OR object.id IS NULL OR object.classification<>'restricted' OR object.status NOT IN ('clean','retained') OR object.storage_version IS NULL OR scan.result IS DISTINCT FROM 'clean'
 OR cmd.id IS NULL OR cmd.operation<>'guardians.bind-account' OR cmd.status<>'completed' OR cmd.result_resource_type<>'guardian_user_bindings' OR cmd.result_resource_id IS DISTINCT FROM binding.id OR cmd.actor_key IS DISTINCT FROM proof.verified_by_user_id::text
 OR NOT (cmd.request_payload @> jsonb_build_object('entries',jsonb_build_array(jsonb_build_object('key','target_id','value_type','uuid','uuid',invite.id::text),jsonb_build_object('key','expected_version','value_type','decimal','decimal',invite.version::text))))
 OR NOT EXISTS(SELECT 1 FROM app.audit_records WHERE tenant_id=NEW.tenant_id AND resource_type='objects' AND resource_id=object.id AND action='objects.download' AND actor_user_id=proof.verified_by_user_id AND occurred_at>=scan.scanned_at)
 THEN RAISE EXCEPTION 'Independent clean exact account binding proof required' USING ERRCODE='23514';END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_account_binding() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER binding_owner_valid AFTER INSERT ON app.guardian_user_bindings DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_account_binding();
CREATE CONSTRAINT TRIGGER binding_proof_valid AFTER INSERT ON app.guardian_binding_proofs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_account_binding();

CREATE TRIGGER upload_registry_graph_lock BEFORE INSERT ON app.object_uploads FOR EACH ROW EXECUTE FUNCTION app.lock_registry_graph();
CREATE FUNCTION app.freeze_evidence_membership_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE prior text;
BEGIN
 IF (NEW.user_id,NEW.tenant_id,NEW.id) IS DISTINCT FROM (OLD.user_id,OLD.tenant_id,OLD.id) THEN
  prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',OLD.tenant_id::text,true);PERFORM id FROM app.organisations WHERE id=OLD.tenant_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM app.object_uploads WHERE tenant_id=OLD.tenant_id AND membership_id=OLD.id) THEN RAISE EXCEPTION 'Evidence uploader account identity is immutable' USING ERRCODE='23514';END IF;
  PERFORM set_config('app.tenant_id',coalesce(prior,''),true);
 END IF;RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.freeze_evidence_membership_identity() FROM PUBLIC;
CREATE TRIGGER evidence_membership_identity BEFORE UPDATE ON app.tenant_memberships FOR EACH ROW EXECUTE FUNCTION app.freeze_evidence_membership_identity();
