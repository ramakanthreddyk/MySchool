ALTER TABLE app.school_local_account_issues ADD CONSTRAINT school_local_issue_shape CHECK(octet_length(command_hash)=32 AND octet_length(request_hash)=32);
ALTER TABLE app.school_local_account_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.school_local_account_issues FORCE ROW LEVEL SECURITY;
CREATE POLICY identity_owner ON app.school_local_account_issues
 USING (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='school_local_account_issues'))
 WITH CHECK (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='school_local_account_issues'));

CREATE FUNCTION app.school_issue_local_account(session_token text,tenant uuid,school uuid,command_key text,request_digest bytea,login text,display_name text,new_salt bytea,new_verifier bytea)
RETURNS TABLE(user_id uuid,membership_id uuid,created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; actor_member uuid; actor_user uuid; key_digest bytea; prior app.school_local_account_issues%ROWTYPE; new_user uuid; new_member uuid;
BEGIN
 IF tenant IS NULL OR school IS NULL OR command_key IS NULL OR command_key !~ '^[!-~]{16,100}$'
 OR request_digest IS NULL OR octet_length(request_digest)<>32 OR login IS NULL OR login !~ '^[a-z0-9][a-z0-9._-]{2,63}$'
 OR display_name IS NULL OR length(display_name) NOT BETWEEN 1 AND 200 OR display_name ~ '[[:cntrl:]]'
 OR new_salt IS NULL OR octet_length(new_salt)<>32 OR new_verifier IS NULL OR octet_length(new_verifier)<>64
 THEN RAISE EXCEPTION 'Invalid staff account issue request' USING ERRCODE='22023'; END IF;
 actor=app.lock_setup_authority(session_token,tenant);actor_member=(actor->>'membership_id')::uuid;actor_user=(actor->>'user_id')::uuid;
 IF actor->>'organisation_status'<>'active' OR actor->>'auth_level' NOT IN ('mfa','strong') THEN RAISE EXCEPTION 'Current school administration required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM app.schools s WHERE s.tenant_id=tenant AND s.id=school AND s.status='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'School unavailable' USING ERRCODE='P0404'; END IF;
 -- The first owner has this permission only when an independent reviewer
 -- approved the exact school_admin_v1 onboarding request. All live denials win.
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
 key_digest=sha256(convert_to(actor_user::text||':'||tenant::text||':'||school::text||':school_local_account:'||command_key,'UTF8'));
 PERFORM pg_advisory_xact_lock(hashtextextended(encode(key_digest,'hex'),187445));
 SELECT * INTO prior FROM app.school_local_account_issues WHERE command_hash=key_digest FOR UPDATE;
 IF FOUND THEN
  IF prior.request_hash<>request_digest OR prior.issuer_membership_id<>actor_member OR prior.tenant_id<>tenant OR prior.school_id<>school THEN RAISE EXCEPTION 'Changed same key' USING ERRCODE='P0001'; END IF;
  RETURN QUERY SELECT prior.user_id,prior.membership_id,false;RETURN;
 END IF;
 INSERT INTO app.users(display_name,status,locale,security_version) VALUES(display_name,'active','en',1) RETURNING id INTO new_user;
 INSERT INTO app.local_credentials(user_id,username,salt,verifier,must_change,expires_at)
 VALUES(new_user,login,new_salt,new_verifier,true,clock_timestamp()+interval '24 hours');
 INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version)
 VALUES(tenant,new_user,'active',clock_timestamp(),1) RETURNING id INTO new_member;
 INSERT INTO app.school_local_account_issues(tenant_id,school_id,issuer_membership_id,user_id,membership_id,command_hash,request_hash)
 VALUES(tenant,school,actor_member,new_user,new_member,key_digest,request_digest);
 RETURN QUERY SELECT new_user,new_member,true;
END; $$;
REVOKE ALL ON FUNCTION app.school_issue_local_account(text,uuid,uuid,text,bytea,text,text,bytea,bytea) FROM PUBLIC;
