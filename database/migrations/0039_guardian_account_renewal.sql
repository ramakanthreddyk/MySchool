CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."guardian_binding_proof_generations" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"guardian_user_binding_id" uuid NOT NULL,
"generation" integer NOT NULL,
"invitation_id" uuid NOT NULL,
"invitation_version" integer NOT NULL,
"guardian_version" integer NOT NULL,
"membership_version" integer NOT NULL,
"user_version" integer NOT NULL,
"user_security_version" integer NOT NULL,
"evidence_object_id" uuid NOT NULL,
"renewal_policy_id" uuid NOT NULL,
"renewal_policy_version" integer NOT NULL,
"renewal_policy_hash" bytea NOT NULL,
"renewal_binding_id" uuid NOT NULL,
"verified_by_user_id" uuid NOT NULL,
"command_id" uuid NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_b85dee025eb866961a2c" UNIQUE ("id"),
CONSTRAINT "uq_70c1edb49339f99d7103" UNIQUE ("tenant_id","guardian_user_binding_id","generation"),
CONSTRAINT "uq_d709d80d48f67a8e6c36" UNIQUE ("tenant_id","invitation_id"),
CONSTRAINT "uq_ed91e8af6f7c53b402cd" UNIQUE ("tenant_id","evidence_object_id"),
CONSTRAINT "uq_8527e9b213cbfc8e5d7f" UNIQUE ("tenant_id","command_id"),
CONSTRAINT "ck_ca33b7e292ea9f071932" CHECK (version >= 1)
);
ALTER TABLE app."guardian_binding_proof_generations" ADD CONSTRAINT "fk_8e875c5d3bba9bcd1d40" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proof_generations" ADD CONSTRAINT "fk_4b3fcc819b51f84e04b2" FOREIGN KEY ("tenant_id","guardian_user_binding_id") REFERENCES app."guardian_user_bindings" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proof_generations" ADD CONSTRAINT "fk_0b2ef925e475a6adf103" FOREIGN KEY ("tenant_id","invitation_id") REFERENCES app."guardian_account_invitations" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proof_generations" ADD CONSTRAINT "fk_f51d21fcb1b83c2a475c" FOREIGN KEY ("tenant_id","evidence_object_id") REFERENCES app."objects" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proof_generations" ADD CONSTRAINT "fk_c529b9fde2e6978ee5bd" FOREIGN KEY ("tenant_id","renewal_policy_id") REFERENCES app."policy_versions" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proof_generations" ADD CONSTRAINT "fk_366f2fa9bcb155e1d985" FOREIGN KEY ("tenant_id","renewal_binding_id") REFERENCES app."policy_bindings" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proof_generations" ADD CONSTRAINT "fk_8ae39e3b19dcb650a991" FOREIGN KEY ("verified_by_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_binding_proof_generations" ADD CONSTRAINT "fk_3f7e67875cfdc7c6ee88" FOREIGN KEY ("tenant_id","command_id") REFERENCES app."command_requests" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_31e0611a5201235515a8" ON app."guardian_binding_proof_generations" ("tenant_id","guardian_user_binding_id");
CREATE INDEX "ix_aac277d7aa90991f86a7" ON app."guardian_binding_proof_generations" ("tenant_id","invitation_id");
CREATE INDEX "ix_9be6717ed91cc0517562" ON app."guardian_binding_proof_generations" ("tenant_id","evidence_object_id");
CREATE INDEX "ix_2fa25549eecdfee2fe25" ON app."guardian_binding_proof_generations" ("tenant_id","renewal_policy_id");
CREATE INDEX "ix_c49513fa558e8e51bab4" ON app."guardian_binding_proof_generations" ("tenant_id","renewal_binding_id");
CREATE INDEX "ix_fdd870ab423e4c9e9cbe" ON app."guardian_binding_proof_generations" ("verified_by_user_id");
CREATE INDEX "ix_2e11986f8079ef826a88" ON app."guardian_binding_proof_generations" ("tenant_id","command_id");
ALTER TABLE app."guardian_binding_proof_generations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."guardian_binding_proof_generations" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."guardian_binding_proof_generations" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
-- Eligibility definitions only; no role, capability grant or approval.
INSERT INTO app.permissions(key,module,action,sensitivity,delegable)
 VALUES ('guardians.renew-account','F03','renew-account','personal',false);
INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest)
 VALUES ('students.guardians.renew-account','F03','renew-account',false,'{"schema_version":1,"kind":"manifest","entries":[{"key":"capability_key","value_type":"text","text":"students.guardians.view"},{"key":"dependency_kind","value_type":"required"}]}'::jsonb);

ALTER TABLE app.guardian_binding_proof_generations
 ADD CONSTRAINT binding_generation_values CHECK(generation>=2 AND invitation_version>0 AND guardian_version>0 AND membership_version>0 AND user_version>0 AND user_security_version>0 AND renewal_policy_version>0 AND octet_length(renewal_policy_hash)=32);

CREATE FUNCTION app.freeze_binding_proof_generation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN RAISE EXCEPTION 'Account proof generations are append-only' USING ERRCODE='23514';END; $$;
REVOKE ALL ON FUNCTION app.freeze_binding_proof_generation() FROM PUBLIC;
CREATE TRIGGER binding_proof_generation_frozen BEFORE UPDATE OR DELETE ON app.guardian_binding_proof_generations
 FOR EACH ROW EXECUTE FUNCTION app.freeze_binding_proof_generation();

CREATE OR REPLACE FUNCTION app.guard_bound_invitation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND (
  EXISTS(SELECT 1 FROM app.guardian_binding_proofs WHERE tenant_id=OLD.tenant_id AND invitation_id=OLD.id)
  OR EXISTS(SELECT 1 FROM app.guardian_binding_proof_generations WHERE tenant_id=OLD.tenant_id AND invitation_id=OLD.id)
 ) THEN RAISE EXCEPTION 'Bound account evidence cannot be cancelled through invitation lifecycle' USING ERRCODE='23514';END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guard_bound_invitation() FROM PUBLIC;

CREATE OR REPLACE FUNCTION app.guard_binding_lifecycle() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF (NEW.tenant_id,NEW.id,NEW.guardian_id,NEW.membership_id) IS DISTINCT FROM
    (OLD.tenant_id,OLD.id,OLD.guardian_id,OLD.membership_id) THEN
  RAISE EXCEPTION 'Account binding identity is immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status THEN
  IF OLD.status<>'active' OR NEW.status<>'revoked' OR NEW.version<>OLD.version+1
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
   RAISE EXCEPTION 'Only exact active-to-revoked account lifecycle is permitted' USING ERRCODE='23514';
  END IF;
 ELSIF NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
  IF OLD.status<>'active' OR NEW.status<>'active' OR NEW.version<>OLD.version+1
     OR NEW.verified_at<=OLD.verified_at OR NOT EXISTS(
      SELECT 1 FROM app.guardian_binding_proof_generations g
      WHERE g.tenant_id=OLD.tenant_id AND g.guardian_user_binding_id=OLD.id
        AND g.generation=NEW.version
     ) THEN
   RAISE EXCEPTION 'Account renewal requires an exact append-only proof generation' USING ERRCODE='23514';
  END IF;
 ELSIF NEW.version IS DISTINCT FROM OLD.version THEN
  RAISE EXCEPTION 'Account binding version requires renewal or revocation' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guard_binding_lifecycle() FROM PUBLIC;

CREATE FUNCTION app.validate_account_binding_renewal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE
 prior text; generation app.guardian_binding_proof_generations; binding app.guardian_user_bindings;
 original app.guardian_binding_proofs; invite app.guardian_account_invitations;
 guardian app.guardians; member app.tenant_memberships; usr app.users; issuer jsonb;
 contact app.guardian_contacts; cp app.guardian_contact_proofs; upload app.object_uploads;
 object app.objects; scan app.object_scan_results; cmd app.command_requests;
 uploader uuid; uploader_actor text;
BEGIN
 IF TG_TABLE_NAME='guardian_user_bindings' AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at THEN RETURN NULL;END IF;
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 IF TG_TABLE_NAME='guardian_user_bindings' THEN
  SELECT * INTO binding FROM app.guardian_user_bindings WHERE tenant_id=NEW.tenant_id AND id=NEW.id;
  SELECT * INTO generation FROM app.guardian_binding_proof_generations
   WHERE tenant_id=NEW.tenant_id AND guardian_user_binding_id=NEW.id AND generation=NEW.version;
 ELSE
  generation:=NEW;
  SELECT * INTO binding FROM app.guardian_user_bindings
   WHERE tenant_id=NEW.tenant_id AND id=NEW.guardian_user_binding_id;
 END IF;
 SELECT * INTO original FROM app.guardian_binding_proofs
  WHERE tenant_id=NEW.tenant_id AND guardian_user_binding_id=generation.guardian_user_binding_id;
 SELECT * INTO invite FROM app.guardian_account_invitations
  WHERE tenant_id=NEW.tenant_id AND id=generation.invitation_id FOR SHARE;
 SELECT * INTO guardian FROM app.guardians WHERE tenant_id=NEW.tenant_id AND id=invite.guardian_id;
 SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=NEW.tenant_id AND id=invite.claimed_membership_id;
 SELECT * INTO usr FROM app.users WHERE id=invite.claimed_user_id;
 SELECT * INTO contact FROM app.guardian_contacts WHERE tenant_id=NEW.tenant_id AND id=invite.guardian_contact_id;
 SELECT * INTO cp FROM app.guardian_contact_proofs WHERE tenant_id=NEW.tenant_id AND id=invite.contact_proof_id;
 SELECT * INTO upload FROM app.object_uploads WHERE tenant_id=NEW.tenant_id AND object_id=generation.evidence_object_id;
 SELECT * INTO object FROM app.objects WHERE tenant_id=NEW.tenant_id AND id=generation.evidence_object_id FOR SHARE;
 SELECT * INTO scan FROM app.object_scan_results WHERE tenant_id=NEW.tenant_id AND object_id=generation.evidence_object_id ORDER BY scanned_at DESC,id DESC LIMIT 1;
 SELECT * INTO cmd FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND id=generation.command_id FOR SHARE;
 SELECT m.user_id INTO uploader FROM app.tenant_memberships m WHERE m.tenant_id=NEW.tenant_id AND m.id=upload.membership_id;
 SELECT c.actor_key INTO uploader_actor FROM app.command_requests c WHERE c.tenant_id=NEW.tenant_id AND c.id=upload.command_id;
 IF generation.id IS NULL OR binding.id IS NULL OR original.id IS NULL OR invite.id IS NULL
  OR guardian.id IS NULL OR member.id IS NULL OR usr.id IS NULL OR contact.id IS NULL OR cp.id IS NULL THEN
  RAISE EXCEPTION 'Exact active account renewal source required' USING ERRCODE='23514';
 END IF;
 issuer:=app.lock_invitation_issuer(NEW.tenant_id,invite.invited_by_membership_id,invite.issuer_session_hash);
 IF invite.status<>'claimed' OR invite.expires_at<=clock_timestamp()
  OR generation.invitation_version<>invite.version OR guardian.status<>'active'
  OR generation.guardian_version<>guardian.version OR invite.guardian_version<>guardian.version
  OR contact.guardian_id IS DISTINCT FROM guardian.id OR contact.version<>invite.contact_version
  OR cp.guardian_contact_id IS DISTINCT FROM contact.id OR cp.contact_version+1<>contact.version
  OR cp.created_at IS DISTINCT FROM contact.verified_at
  OR binding.guardian_id IS DISTINCT FROM guardian.id OR binding.membership_id IS DISTINCT FROM member.id
  OR invite.claimed_membership_id IS DISTINCT FROM binding.membership_id
  OR EXISTS(SELECT 1 FROM app.guardian_binding_proofs p
   WHERE p.tenant_id=NEW.tenant_id AND p.invitation_id=invite.id)
  OR member.user_id IS DISTINCT FROM usr.id OR invite.claimed_user_id IS DISTINCT FROM usr.id
  OR generation.membership_version<>member.version OR generation.user_version<>usr.version
  OR generation.user_security_version<>usr.security_version OR member.status<>'active' OR usr.status<>'active'
  OR member.effective_from>clock_timestamp() OR member.effective_to IS NOT NULL AND member.effective_to<=clock_timestamp()
  OR binding.status<>'active' OR binding.version<>generation.generation
  OR binding.verified_at<invite.claimed_at OR binding.verified_at>clock_timestamp()
  OR generation.generation<2 OR generation.created_at IS DISTINCT FROM binding.verified_at
  OR generation.verified_by_user_id=usr.id OR generation.verified_by_user_id=(issuer->>'user_id')::uuid
  OR uploader IS NULL OR uploader_actor IS DISTINCT FROM uploader::text
  OR uploader=generation.verified_by_user_id OR uploader=usr.id
  OR upload.id IS NULL OR upload.guardian_account_invitation_id IS DISTINCT FROM invite.id
  OR upload.guardian_contact_id IS NOT NULL OR upload.guardian_link_id IS NOT NULL
  OR upload.owner_version<>invite.version OR upload.finalized_object_version IS NULL
  OR object.id IS NULL OR object.classification<>'restricted' OR object.status NOT IN ('clean','retained')
  OR object.storage_version IS NULL OR scan.result IS DISTINCT FROM 'clean'
  OR cmd.id IS NULL OR cmd.operation<>'guardians.renew-account' OR cmd.status<>'completed'
  OR cmd.result_resource_type<>'guardian_user_bindings' OR cmd.result_resource_id IS DISTINCT FROM binding.id
  OR cmd.actor_key IS DISTINCT FROM generation.verified_by_user_id::text
  OR NOT (cmd.request_payload @> jsonb_build_object('entries',jsonb_build_array(
   jsonb_build_object('key','target_id','value_type','uuid','uuid',binding.id::text),
   jsonb_build_object('key','expected_version','value_type','decimal','decimal',(generation.generation-1)::text),
   jsonb_build_object('key','invitation_id','value_type','uuid','uuid',invite.id::text),
   jsonb_build_object('key','invitation_version','value_type','decimal','decimal',invite.version::text),
   jsonb_build_object('key','proof_generation','value_type','decimal','decimal',generation.generation::text),
   jsonb_build_object('key','renewal_policy_id','value_type','uuid','uuid',generation.renewal_policy_id::text),
   jsonb_build_object('key','renewal_policy_version','value_type','decimal','decimal',generation.renewal_policy_version::text),
   jsonb_build_object('key','renewal_policy_hash','value_type','text','text',encode(generation.renewal_policy_hash,'hex')),
   jsonb_build_object('key','renewal_binding_id','value_type','uuid','uuid',generation.renewal_binding_id::text))))
  OR NOT EXISTS(SELECT 1 FROM app.policy_versions p JOIN app.workflow_instances w
   ON w.tenant_id=p.tenant_id AND w.id=p.workflow_id WHERE p.tenant_id=NEW.tenant_id
   AND p.id=generation.renewal_policy_id AND p.version=generation.renewal_policy_version
   AND p.status='effective' AND p.effective_at<=clock_timestamp()
   AND w.kind='policy_versions' AND w.status IN ('approved','applied')
   AND w.policy_version_id=p.id AND w.content_version=p.version
   AND p.rules @> '{"entries":[{"key":"decision_id","value_type":"text","text":"D11"}]}'::jsonb
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(p.rules->'entries') e
    WHERE e->>'key'='selected_option' AND e->>'value_type'='text'
      AND (e->>'text')::jsonb->>'profile'='guardian_account_renewal_v1'))
  OR NOT EXISTS(SELECT 1 FROM app.policy_bindings p JOIN app.scope_bindings s
   ON s.tenant_id=p.tenant_id AND s.id=p.scope_id WHERE p.tenant_id=NEW.tenant_id
   AND p.id=generation.renewal_binding_id AND p.policy_version_id=generation.renewal_policy_id
   AND p.membership_id IS NULL AND s.kind='organisation'
   AND p.effective_from<=clock_timestamp()
   AND (p.effective_to IS NULL OR p.effective_to>clock_timestamp()+interval '30 seconds'))
  OR NOT EXISTS(SELECT 1 FROM app.audit_records a WHERE a.tenant_id=NEW.tenant_id
   AND a.resource_type='guardian_user_bindings' AND a.resource_id=binding.id
   AND a.action='guardian_user_bindings.renew' AND a.actor_user_id=generation.verified_by_user_id
   AND a.occurred_at>=cmd.claimed_at)
  OR NOT EXISTS(SELECT 1 FROM app.outbox_events e WHERE e.tenant_id=NEW.tenant_id
   AND e.type='F03.guardian_user_bindings.renew.v1' AND e.aggregate_type='guardian_user_bindings'
   AND e.aggregate_id=binding.id AND e.aggregate_sequence=generation.generation)
  OR NOT EXISTS(SELECT 1 FROM app.audit_records a WHERE a.tenant_id=NEW.tenant_id
   AND a.resource_type='objects' AND a.resource_id=object.id AND a.action='objects.download'
   AND a.actor_user_id=generation.verified_by_user_id AND a.occurred_at>=scan.scanned_at)
 THEN RAISE EXCEPTION 'Active account renewal requires exact independent clean proof generation' USING ERRCODE='23514';END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_account_binding_renewal() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER binding_generation_valid AFTER INSERT ON app.guardian_binding_proof_generations
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_account_binding_renewal();
CREATE CONSTRAINT TRIGGER binding_renewal_valid AFTER UPDATE ON app.guardian_user_bindings
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_account_binding_renewal();
