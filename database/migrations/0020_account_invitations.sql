CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."guardian_account_invitations" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"guardian_id" uuid NOT NULL,
"guardian_version" integer NOT NULL,
"guardian_contact_id" uuid NOT NULL,
"contact_version" integer NOT NULL,
"contact_proof_id" uuid NOT NULL,
"invited_by_membership_id" uuid NOT NULL,
"issuer_session_hash" bytea NOT NULL,
"token_hash" bytea NOT NULL,
"command_id" uuid NOT NULL,
"status" text NOT NULL,
"expires_at" timestamptz NOT NULL,
"claimed_membership_id" uuid,
"claimed_user_id" uuid,
"claimed_at" timestamptz,
"claim_command_id" uuid,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_e6d1ad06cddc96fbb4b1" UNIQUE ("id"),
CONSTRAINT "uq_dc13b2a726c68c8e87c1" UNIQUE ("tenant_id","token_hash"),
CONSTRAINT "uq_2b9341ad3f09019e147c" UNIQUE ("tenant_id","command_id"),
CONSTRAINT "uq_b26926b022d95da7c20f" UNIQUE ("tenant_id","claim_command_id"),
CONSTRAINT "ck_e4a080fb4345dba7a006" CHECK (version >= 1),
CONSTRAINT "ck_8468da7c4caf5802c8f1" CHECK (status IN ('pending','claimed','revoked'))
);
ALTER TABLE app."guardian_account_invitations" ADD CONSTRAINT "fk_62343d6d46d5adef86ac" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_account_invitations" ADD CONSTRAINT "fk_fdc5e4c12331406b69c3" FOREIGN KEY ("tenant_id","guardian_id") REFERENCES app."guardians" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_account_invitations" ADD CONSTRAINT "fk_415491f8c57aefc1ecff" FOREIGN KEY ("tenant_id","guardian_contact_id") REFERENCES app."guardian_contacts" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_account_invitations" ADD CONSTRAINT "fk_82b9477f83a74a80344e" FOREIGN KEY ("tenant_id","contact_proof_id") REFERENCES app."guardian_contact_proofs" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_account_invitations" ADD CONSTRAINT "fk_c4ff85948f9b6d53e597" FOREIGN KEY ("tenant_id","invited_by_membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_account_invitations" ADD CONSTRAINT "fk_d20069bd9ac7b16b4d99" FOREIGN KEY ("tenant_id","command_id") REFERENCES app."command_requests" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_account_invitations" ADD CONSTRAINT "fk_5e4503ed92603e1e7698" FOREIGN KEY ("tenant_id","claimed_membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_account_invitations" ADD CONSTRAINT "fk_bc32fdef01d784a0cee1" FOREIGN KEY ("claimed_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_account_invitations" ADD CONSTRAINT "fk_973b1d96f833f1e80040" FOREIGN KEY ("tenant_id","claim_command_id") REFERENCES app."command_requests" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_21f7d3b8b8f29918cf05" ON app."guardian_account_invitations" ("tenant_id","guardian_id");
CREATE INDEX "ix_f25baa086540c40bd510" ON app."guardian_account_invitations" ("tenant_id","guardian_contact_id");
CREATE INDEX "ix_8018b9b4acac8b96c277" ON app."guardian_account_invitations" ("tenant_id","contact_proof_id");
CREATE INDEX "ix_31371d78bd6cf3425cf5" ON app."guardian_account_invitations" ("tenant_id","invited_by_membership_id");
CREATE INDEX "ix_b7098a10705da9716da2" ON app."guardian_account_invitations" ("tenant_id","command_id");
CREATE INDEX "ix_0ae14a9dd2105e17a504" ON app."guardian_account_invitations" ("tenant_id","claimed_membership_id");
CREATE INDEX "ix_4eb793be4826f0b2bd36" ON app."guardian_account_invitations" ("claimed_user_id");
CREATE INDEX "ix_c8e88f48a32b12f9e63a" ON app."guardian_account_invitations" ("tenant_id","claim_command_id");
ALTER TABLE app."guardian_account_invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."guardian_account_invitations" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."guardian_account_invitations" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
-- Definitions only: no roles, memberships, entitlement grants or policy approvals.
INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES
 ('guardians.account-invite','F03','account-invite','personal',false),
 ('guardian_account_invitations.claim','F03','self_claim','internal',false);
INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES
 ('students.guardians.account-invite','F03','account-invite',false,'{"schema_version":1,"kind":"manifest","entries":[{"key":"capability_key","value_type":"text","text":"students.guardians.view"},{"key":"dependency_kind","value_type":"text","text":"required"}]}'::jsonb);

CREATE FUNCTION app.lock_invitation_issuer(tenant uuid,member_id uuid,session_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; sess app.sessions; member app.tenant_memberships; usr app.users;
BEGIN
 actor:=app.lock_activation_authority(tenant,member_id);
 SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=tenant AND id=member_id;
 SELECT * INTO usr FROM app.users WHERE id=member.user_id;
 SELECT * INTO sess FROM app.sessions WHERE token_hash=session_hash AND user_id=member.user_id FOR SHARE;
 IF sess.id IS NULL OR sess.revoked_at IS NOT NULL OR sess.expires_at<=clock_timestamp()+interval '30 seconds' OR sess.security_version<>usr.security_version OR sess.auth_level NOT IN ('mfa','strong')
 THEN RAISE EXCEPTION 'Current invitation issuer unavailable' USING ERRCODE='P0404';END IF;
 RETURN actor||jsonb_build_object('auth_level',sess.auth_level);
END; $$;
REVOKE ALL ON FUNCTION app.lock_invitation_issuer(uuid,uuid,bytea) FROM PUBLIC;

ALTER TABLE app.guardian_account_invitations ADD CONSTRAINT invitation_versions CHECK(guardian_version>0 AND contact_version>0),
 ADD CONSTRAINT invitation_hashes CHECK(octet_length(token_hash)=32 AND octet_length(issuer_session_hash)=32),
 ADD CONSTRAINT invitation_lifetime CHECK(isfinite(expires_at) AND expires_at>created_at AND expires_at<=created_at+interval '1441 minutes'),
 ADD CONSTRAINT invitation_claim_shape CHECK((claimed_membership_id IS NULL AND claimed_user_id IS NULL AND claimed_at IS NULL AND claim_command_id IS NULL AND status<>'claimed') OR (claimed_membership_id IS NOT NULL AND claimed_user_id IS NOT NULL AND claimed_at IS NOT NULL AND claim_command_id IS NOT NULL AND isfinite(claimed_at) AND claimed_at>=created_at AND claimed_at<expires_at AND status IN ('claimed','revoked')));

CREATE FUNCTION app.freeze_account_invitation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF (NEW.id,NEW.tenant_id,NEW.guardian_id,NEW.guardian_version,NEW.guardian_contact_id,NEW.contact_version,NEW.contact_proof_id,NEW.invited_by_membership_id,NEW.issuer_session_hash,NEW.token_hash,NEW.command_id,NEW.expires_at,NEW.created_at)
 IS DISTINCT FROM (OLD.id,OLD.tenant_id,OLD.guardian_id,OLD.guardian_version,OLD.guardian_contact_id,OLD.contact_version,OLD.contact_proof_id,OLD.invited_by_membership_id,OLD.issuer_session_hash,OLD.token_hash,OLD.command_id,OLD.expires_at,OLD.created_at)
 OR OLD.claimed_membership_id IS NOT NULL AND (NEW.claimed_membership_id,NEW.claimed_user_id,NEW.claimed_at,NEW.claim_command_id) IS DISTINCT FROM (OLD.claimed_membership_id,OLD.claimed_user_id,OLD.claimed_at,OLD.claim_command_id)
 OR OLD.status='pending' AND NEW.status='revoked' AND (NEW.claimed_membership_id,NEW.claimed_user_id,NEW.claimed_at,NEW.claim_command_id) IS DISTINCT FROM (OLD.claimed_membership_id,OLD.claimed_user_id,OLD.claimed_at,OLD.claim_command_id)
 OR NOT ((OLD.status='pending' AND NEW.status IN ('claimed','revoked')) OR (OLD.status='claimed' AND NEW.status='revoked')) OR NEW.version<>OLD.version+1
 THEN RAISE EXCEPTION 'Invitation source/claim identity is immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.freeze_account_invitation() FROM PUBLIC;
CREATE TRIGGER account_invitation_frozen BEFORE UPDATE ON app.guardian_account_invitations FOR EACH ROW EXECUTE FUNCTION app.freeze_account_invitation();

CREATE FUNCTION app.validate_account_invitation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE prior text; invite app.guardian_account_invitations; guardian app.guardians; contact app.guardian_contacts; proof app.guardian_contact_proofs; cmd app.command_requests; claim app.command_requests; issuer app.tenant_memberships; member app.tenant_memberships;
BEGIN
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 SELECT * INTO invite FROM app.guardian_account_invitations WHERE tenant_id=NEW.tenant_id AND id=NEW.id;
 SELECT * INTO guardian FROM app.guardians WHERE tenant_id=invite.tenant_id AND id=invite.guardian_id;
 SELECT * INTO contact FROM app.guardian_contacts WHERE tenant_id=invite.tenant_id AND id=invite.guardian_contact_id;
 SELECT * INTO proof FROM app.guardian_contact_proofs WHERE tenant_id=invite.tenant_id AND id=invite.contact_proof_id;
 SELECT * INTO issuer FROM app.tenant_memberships WHERE tenant_id=invite.tenant_id AND id=invite.invited_by_membership_id;
 SELECT * INTO cmd FROM app.command_requests WHERE tenant_id=invite.tenant_id AND id=invite.command_id FOR SHARE;
 IF guardian.id IS NULL OR contact.id IS NULL OR proof.id IS NULL OR contact.guardian_id IS DISTINCT FROM guardian.id OR proof.guardian_contact_id IS DISTINCT FROM contact.id OR issuer.id IS NULL
 OR cmd.id IS NULL OR cmd.operation<>'guardians.account-invite' OR cmd.status<>'completed' OR cmd.result_resource_type<>'guardian_account_invitations' OR cmd.result_resource_id IS DISTINCT FROM invite.id OR cmd.actor_key IS DISTINCT FROM issuer.user_id::text
 OR invite.status<>'revoked' AND (guardian.status<>'active' OR guardian.version<>invite.guardian_version OR contact.version<>invite.contact_version OR contact.verified_at IS NULL OR proof.contact_version+1<>contact.version OR proof.created_at IS DISTINCT FROM contact.verified_at)
 THEN RAISE EXCEPTION 'Invitation requires its attributed exact source owner' USING ERRCODE='23514';END IF;
 IF invite.status<>'revoked' THEN PERFORM app.lock_invitation_issuer(invite.tenant_id,invite.invited_by_membership_id,invite.issuer_session_hash);END IF;
 IF invite.claimed_membership_id IS NOT NULL THEN
  SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=invite.tenant_id AND id=invite.claimed_membership_id;
  SELECT * INTO claim FROM app.command_requests WHERE tenant_id=invite.tenant_id AND id=invite.claim_command_id FOR SHARE;
  IF member.id IS NULL OR member.user_id IS DISTINCT FROM invite.claimed_user_id OR member.user_id=issuer.user_id OR claim.id IS NULL OR claim.operation<>'guardian_account_invitations.claim' OR claim.status<>'completed' OR claim.result_resource_type<>'guardian_account_invitations' OR claim.result_resource_id IS DISTINCT FROM invite.id OR claim.actor_key IS DISTINCT FROM member.user_id::text OR invite.claimed_at>clock_timestamp() OR invite.claimed_at<claim.claimed_at OR invite.claimed_at>claim.completed_at
  OR invite.status='claimed' AND (invite.expires_at<=clock_timestamp() OR member.status<>'active' OR member.effective_from>clock_timestamp() OR member.effective_to IS NOT NULL AND member.effective_to<=clock_timestamp())
  THEN RAISE EXCEPTION 'Invitation claim requires its exact current account owner' USING ERRCODE='23514';END IF;
 END IF;
 IF invite.status='revoked' AND NOT EXISTS(SELECT 1 FROM app.command_requests c WHERE c.tenant_id=invite.tenant_id AND c.operation='guardians.account-invite-revoke' AND c.status='completed' AND c.result_resource_type='guardian_account_invitations' AND c.result_resource_id=invite.id AND c.request_payload @> jsonb_build_object('entries',jsonb_build_array(jsonb_build_object('key','expected_version','value_type','decimal','decimal',(invite.version-1)::text))))
 THEN RAISE EXCEPTION 'Invitation revocation requires its exact owner command' USING ERRCODE='23514';END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_account_invitation() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER account_invitation_valid AFTER INSERT OR UPDATE ON app.guardian_account_invitations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_account_invitation();

CREATE TRIGGER registry_graph_lock BEFORE INSERT OR UPDATE ON app.guardian_account_invitations FOR EACH ROW EXECUTE FUNCTION app.lock_registry_graph();
CREATE FUNCTION app.freeze_invitation_membership_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE prior text;
BEGIN
 IF (NEW.user_id,NEW.tenant_id,NEW.id) IS DISTINCT FROM (OLD.user_id,OLD.tenant_id,OLD.id) THEN
  prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',OLD.tenant_id::text,true);PERFORM id FROM app.organisations WHERE id=OLD.tenant_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM app.guardian_account_invitations WHERE tenant_id=OLD.tenant_id AND (claimed_membership_id=OLD.id OR invited_by_membership_id=OLD.id)) THEN RAISE EXCEPTION 'Invitation membership account identity is immutable' USING ERRCODE='23514';END IF;
  PERFORM set_config('app.tenant_id',coalesce(prior,''),true);
 END IF;RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.freeze_invitation_membership_identity() FROM PUBLIC;
CREATE TRIGGER invitation_membership_identity BEFORE UPDATE ON app.tenant_memberships FOR EACH ROW EXECUTE FUNCTION app.freeze_invitation_membership_identity();
