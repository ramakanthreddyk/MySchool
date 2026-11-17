CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."school_local_password_resets" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"tenant_id" uuid NOT NULL,
"school_id" uuid NOT NULL,
"issuer_membership_id" uuid NOT NULL,
"target_membership_id" uuid NOT NULL,
"credential_id" uuid NOT NULL,
"credential_version" integer NOT NULL,
"command_hash" bytea NOT NULL,
"request_hash" bytea NOT NULL,
PRIMARY KEY ("id"),
CONSTRAINT "uq_55afa9ea882c37a361f3" UNIQUE ("command_hash"),
CONSTRAINT "ck_35274d52813da23c68ff" CHECK (version >= 1),
CONSTRAINT "ck_ec382d01407d95142bec" CHECK (credential_version >= 1)
);
ALTER TABLE app."school_local_password_resets" ADD CONSTRAINT "fk_c067d716141bf235f91c" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."school_local_password_resets" ADD CONSTRAINT "fk_d22eb644a12298395777" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."school_local_password_resets" ADD CONSTRAINT "fk_f7443ccdff2875be3439" FOREIGN KEY ("tenant_id","issuer_membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."school_local_password_resets" ADD CONSTRAINT "fk_92c763720b420992cc20" FOREIGN KEY ("tenant_id","target_membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."school_local_password_resets" ADD CONSTRAINT "fk_6f8d5f31fce1845dad19" FOREIGN KEY ("credential_id") REFERENCES app."local_credentials" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_12d311eefa56d12d44ba" ON app."school_local_password_resets" ("tenant_id","school_id");
CREATE INDEX "ix_0f0c3ffcf5b1062658bf" ON app."school_local_password_resets" ("tenant_id","issuer_membership_id");
CREATE INDEX "ix_0d9325404e4645ce98ce" ON app."school_local_password_resets" ("tenant_id","target_membership_id");
CREATE INDEX "ix_f3bb8d321b4ab5fa2e61" ON app."school_local_password_resets" ("credential_id");
ALTER TABLE app.school_local_password_resets ADD CONSTRAINT school_local_reset_shape CHECK(octet_length(command_hash)=32 AND octet_length(request_hash)=32);
ALTER TABLE app.school_local_password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.school_local_password_resets FORCE ROW LEVEL SECURITY;
CREATE POLICY identity_owner ON app.school_local_password_resets
 USING (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='school_local_password_resets'))
 WITH CHECK (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='school_local_password_resets'));

CREATE FUNCTION app.school_reset_local_password(session_token text,tenant uuid,school uuid,command_key text,request_digest bytea,login text,new_salt bytea,new_verifier bytea)
RETURNS TABLE(credential_id uuid,credential_version integer,created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; actor_member uuid; actor_user uuid; key_digest bytea; prior app.school_local_password_resets%ROWTYPE; target_id uuid; target_user uuid; target_member uuid; old_version integer; next_version integer;
BEGIN
 IF tenant IS NULL OR school IS NULL OR command_key IS NULL OR command_key !~ '^[!-~]{16,100}$'
 OR request_digest IS NULL OR octet_length(request_digest)<>32 OR login IS NULL OR login !~ '^[a-z0-9][a-z0-9._-]{2,63}$'
 OR new_salt IS NULL OR octet_length(new_salt)<>32 OR new_verifier IS NULL OR octet_length(new_verifier)<>64
 THEN RAISE EXCEPTION 'Invalid staff password reset request' USING ERRCODE='22023'; END IF;
 actor=app.lock_setup_authority(session_token,tenant);actor_member=(actor->>'membership_id')::uuid;actor_user=(actor->>'user_id')::uuid;
 IF actor->>'organisation_status'<>'active' OR actor->>'auth_level' NOT IN ('mfa','strong') THEN RAISE EXCEPTION 'Current school administration required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM app.schools s WHERE s.tenant_id=tenant AND s.id=school AND s.status='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'School unavailable' USING ERRCODE='P0404'; END IF;
 -- Only a current bounded organisation owner may reset a school-issued login.
 PERFORM 1 FROM app.role_bindings b JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 JOIN app.scope_bindings scope ON scope.tenant_id=b.tenant_id AND scope.id=b.scope_id
 JOIN app.role_permissions rp ON rp.tenant_id=r.tenant_id AND rp.role_id=r.id
 JOIN app.permissions p ON p.id=rp.permission_id
 JOIN app.role_permissions read_rp ON read_rp.tenant_id=r.tenant_id AND read_rp.role_id=r.id AND read_rp.effect='allow'
 JOIN app.permissions read_p ON read_p.id=read_rp.permission_id AND read_p.key='tenant_memberships.view'
 WHERE b.tenant_id=tenant AND b.membership_id=actor_member AND b.revoked_at IS NULL
 AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds')
 AND r.status='active' AND r.template_key='owner' AND scope.kind='organisation'
 AND p.key='tenant_memberships.create' AND rp.effect='allow'
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e WHERE e->>'key'='permission' AND e->>'text'='tenant_memberships.create')
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e WHERE e->>'key'='permission' AND e->>'text'='tenant_memberships.view');
 IF NOT FOUND THEN RAISE EXCEPTION 'Owner permission required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM app.role_bindings b JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 JOIN app.scope_bindings scope ON scope.tenant_id=b.tenant_id AND scope.id=b.scope_id
 JOIN app.role_permissions rp ON rp.tenant_id=r.tenant_id AND rp.role_id=r.id
 JOIN app.permissions p ON p.id=rp.permission_id
 WHERE b.tenant_id=tenant AND b.membership_id=actor_member AND b.revoked_at IS NULL
 AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds')
 AND r.status='active' AND p.key IN ('tenant_memberships.create','tenant_memberships.view') AND rp.effect='deny'
 AND (scope.kind='organisation' OR scope.kind='school' AND scope.school_id=school OR scope.kind='campus' AND scope.school_id=school);
 IF FOUND THEN RAISE EXCEPTION 'Current denial' USING ERRCODE='42501'; END IF;
 key_digest=sha256(convert_to(actor_user::text||':'||tenant::text||':'||school::text||':school_local_reset:'||command_key,'UTF8'));
 PERFORM pg_advisory_xact_lock(hashtextextended(encode(key_digest,'hex'),187445));
 SELECT c.id,i.user_id,i.membership_id,c.version INTO target_id,target_user,target_member,old_version
 FROM app.local_credentials c JOIN app.school_local_account_issues i ON i.user_id=c.user_id
 JOIN app.tenant_memberships m ON m.tenant_id=i.tenant_id AND m.id=i.membership_id AND m.user_id=i.user_id
 JOIN app.users u ON u.id=i.user_id
 WHERE i.tenant_id=tenant AND i.school_id=school AND c.username=login AND c.disabled_at IS NULL AND u.status='active'
 AND m.status='active' AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds')
 FOR UPDATE OF c,u,m;
 IF target_id IS NULL OR target_user=actor_user THEN RAISE EXCEPTION 'Staff credential unavailable' USING ERRCODE='P0404'; END IF;
 -- A global credential must not be reset under one school's authority after
 -- the user gains another organisation, platform, external-login or broader role.
 IF EXISTS(SELECT 1 FROM app.tenant_memberships other WHERE other.user_id=target_user AND other.id<>target_member
           AND other.status='active' AND other.effective_from<=clock_timestamp()
           AND (other.effective_to IS NULL OR other.effective_to>clock_timestamp()))
 OR EXISTS(SELECT 1 FROM app.platform_operator_bindings p WHERE p.user_id=target_user
           AND p.effective_from<=clock_timestamp() AND (p.effective_to IS NULL OR p.effective_to>clock_timestamp()))
 OR EXISTS(SELECT 1 FROM app.external_identities e WHERE e.user_id=target_user AND e.verified_at IS NOT NULL)
 OR EXISTS(SELECT 1 FROM app.role_bindings b JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id
           WHERE b.tenant_id=tenant AND b.membership_id=target_member AND b.revoked_at IS NULL
           AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp())
           AND (s.kind NOT IN ('school','campus') OR s.school_id<>school))
 THEN RAISE EXCEPTION 'Staff credential unavailable for school reset' USING ERRCODE='P0404'; END IF;
 SELECT * INTO prior FROM app.school_local_password_resets WHERE command_hash=key_digest FOR UPDATE;
 IF FOUND THEN
  IF prior.request_hash<>request_digest OR prior.issuer_membership_id<>actor_member OR prior.tenant_id<>tenant OR prior.school_id<>school
   OR prior.target_membership_id<>target_member OR prior.credential_id<>target_id OR prior.credential_version<>old_version THEN RAISE EXCEPTION 'Changed same key or credential' USING ERRCODE='P0001'; END IF;
  RETURN QUERY SELECT prior.credential_id,prior.credential_version,false;RETURN;
 END IF;
 UPDATE app.local_credentials SET salt=new_salt,verifier=new_verifier,must_change=true,expires_at=clock_timestamp()+interval '24 hours',version=version+1,updated_at=clock_timestamp()
 WHERE id=target_id AND version=old_version RETURNING version INTO next_version;
 IF next_version IS NULL THEN RAISE EXCEPTION 'Credential version changed' USING ERRCODE='P0001'; END IF;
 UPDATE app.users SET security_version=security_version+1,version=version+1,updated_at=clock_timestamp() WHERE id=target_user;
 UPDATE app.sessions SET revoked_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE user_id=target_user AND revoked_at IS NULL;
 DELETE FROM app.local_password_changes x WHERE x.credential_id=target_id;
 INSERT INTO app.school_local_password_resets(tenant_id,school_id,issuer_membership_id,target_membership_id,credential_id,credential_version,command_hash,request_hash)
 VALUES(tenant,school,actor_member,target_member,target_id,next_version,key_digest,request_digest);
 RETURN QUERY SELECT target_id,next_version,true;
END; $$;
REVOKE ALL ON FUNCTION app.school_reset_local_password(text,uuid,uuid,text,bytea,text,bytea,bytea) FROM PUBLIC;
