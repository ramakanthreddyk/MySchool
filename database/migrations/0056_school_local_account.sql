CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."school_local_account_issues" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"tenant_id" uuid NOT NULL,
"school_id" uuid NOT NULL,
"issuer_membership_id" uuid NOT NULL,
"user_id" uuid NOT NULL,
"membership_id" uuid NOT NULL,
"command_hash" bytea NOT NULL,
"request_hash" bytea NOT NULL,
PRIMARY KEY ("id"),
CONSTRAINT "uq_4363167fb31fa2576f17" UNIQUE ("command_hash"),
CONSTRAINT "uq_3ccd45de172f964e4263" UNIQUE ("user_id"),
CONSTRAINT "uq_fa99ba5bbfcf2403cf8a" UNIQUE ("membership_id"),
CONSTRAINT "ck_e8aa50be9bf4d77c083c" CHECK (version >= 1)
);
ALTER TABLE app."school_local_account_issues" ADD CONSTRAINT "fk_cbaeea166bdb9a4c15a5" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."school_local_account_issues" ADD CONSTRAINT "fk_74c171747fc6ec0888cd" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."school_local_account_issues" ADD CONSTRAINT "fk_ea5541f511f7633d59cc" FOREIGN KEY ("tenant_id","issuer_membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."school_local_account_issues" ADD CONSTRAINT "fk_74c32ae73ca23ca07bcc" FOREIGN KEY ("user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."school_local_account_issues" ADD CONSTRAINT "fk_554a561ace1d8648a854" FOREIGN KEY ("tenant_id","membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_83e8b341d3e5519db85f" ON app."school_local_account_issues" ("tenant_id","school_id");
CREATE INDEX "ix_6342c35c48a577b530e4" ON app."school_local_account_issues" ("tenant_id","issuer_membership_id");
CREATE INDEX "ix_b200215b03e902141690" ON app."school_local_account_issues" ("user_id");
CREATE INDEX "ix_af04c431af38ce629779" ON app."school_local_account_issues" ("tenant_id","membership_id");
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

CREATE OR REPLACE FUNCTION app.onboard_organisation(session_token text, request_body jsonb, command_key text)
RETURNS TABLE(tenant_id uuid,membership_id uuid,status text,created boolean,operator_binding_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE
 actor_id uuid; actor_session uuid; operator_id uuid; owner_id uuid;
 review app.onboarding_reviews%ROWTYPE; previous app.organisations%ROWTYPE;
 request_digest bytea; key_digest bytea; canonical_body text;
 new_tenant uuid; new_membership uuid; new_role uuid; new_scope uuid;
 owner_keys text[] := ARRAY['organisations.view','organisations.edit','schools.list','schools.view','schools.create','schools.edit','campuses.list','campuses.view','campuses.create','campuses.edit','accounting_entities.list','accounting_entities.view','accounting_entities.create','accounting_entities.edit'];
 ceiling jsonb;
BEGIN
 IF session_token IS NULL OR session_token !~ '^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'Unauthenticated' USING ERRCODE='P0002'; END IF;
 SELECT s.user_id,s.id INTO actor_id,actor_session FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 WHERE s.token_hash=sha256(convert_to(session_token,'UTF8')) AND s.revoked_at IS NULL
 AND s.expires_at>clock_timestamp()+interval '30 seconds' AND s.auth_level='strong'
 AND s.issued_at>clock_timestamp()-interval '10 minutes' AND u.status='active' AND s.security_version=u.security_version
 FOR UPDATE OF s FOR SHARE OF u;
 IF actor_id IS NULL THEN RAISE EXCEPTION 'Strong recent authentication required' USING ERRCODE='42501'; END IF;
 SELECT b.id INTO operator_id FROM app.platform_operator_bindings b WHERE b.user_id=actor_id AND b.role IN ('operations','security')
 AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds') ORDER BY b.id LIMIT 1 FOR SHARE;
 IF operator_id IS NULL THEN RAISE EXCEPTION 'Operator authority required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(request_body)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(request_body)) NOT IN (7,8)
 OR ((SELECT count(*) FROM jsonb_object_keys(request_body))=8 AND NOT request_body ? 'role_profile')
 OR (request_body ? 'role_profile' AND request_body->>'role_profile'<>'school_admin_v1')
 OR NOT request_body ?& ARRAY['name','region','timezone','data_residency_region','currency','owner_user_id','ownership_review_reference']
 OR EXISTS(SELECT 1 FROM jsonb_each(request_body) v WHERE jsonb_typeof(v.value)<>'string')
 OR command_key IS NULL OR command_key !~ '^[!-~]{16,100}$' THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 IF length(request_body->>'name') NOT BETWEEN 1 AND 200 OR length(request_body->>'region') NOT BETWEEN 1 AND 64
 OR length(request_body->>'data_residency_region') NOT BETWEEN 1 AND 64 OR length(request_body->>'ownership_review_reference') NOT BETWEEN 1 AND 100
 OR request_body->>'currency' !~ '^[A-Z]{3}$' OR request_body->>'owner_user_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=request_body->>'timezone') THEN RAISE EXCEPTION 'Invalid fields' USING ERRCODE='22023'; END IF;
 IF request_body ? 'role_profile' THEN
  owner_keys:=owner_keys||ARRAY[
   'tenant_memberships.create','tenant_memberships.view','role_bindings.view','role_bindings.create','role_bindings.revoke',
   'academic_years.list','academic_years.view','academic_years.create','academic_years.edit',
   'terms.list','terms.view','terms.create','terms.edit',
   'programmes.list','programmes.view','programmes.create','programmes.edit',
   'grades.list','grades.view','grades.create','grades.edit',
   'sections.list','sections.view','sections.create','sections.edit',
   'students.list','students.view','students.create','students.edit','students.view.personal'];
 END IF;
 owner_id=(request_body->>'owner_user_id')::uuid;
 IF actor_id=owner_id THEN RAISE EXCEPTION 'Operator must not bootstrap themselves' USING ERRCODE='42501'; END IF;
 SELECT '{'||string_agg(to_json(v.key)::text||':'||to_json(v.value)::text,',' ORDER BY v.key COLLATE "C")||'}' INTO canonical_body FROM jsonb_each_text(request_body) v;
 request_digest=sha256(convert_to(canonical_body,'UTF8'));
 key_digest=sha256(convert_to(actor_id::text||':platform_onboard:'||command_key,'UTF8'));
 -- The key lock serializes same-key requests before checking the unique key.
 PERFORM pg_advisory_xact_lock(hashtextextended(encode(key_digest,'hex'),187442));
 SELECT * INTO previous FROM app.organisations o WHERE o.onboarding_key_hash=key_digest;
 IF FOUND THEN
  IF previous.onboarding_request_hash<>request_digest THEN RAISE EXCEPTION 'Changed same key' USING ERRCODE='P0001'; END IF;
  PERFORM set_config('app.tenant_id',previous.id::text,true);
  RETURN QUERY SELECT previous.id,m.id,'onboarding'::text,false,operator_id FROM app.tenant_memberships m WHERE m.tenant_id=previous.id AND m.user_id=owner_id;
  RETURN;
 END IF;
 SELECT * INTO review FROM app.onboarding_reviews r WHERE r.review_reference=request_body->>'ownership_review_reference' FOR UPDATE;
 IF NOT FOUND OR review.status<>'approved' OR review.expires_at<=clock_timestamp()+interval '30 seconds' OR review.owner_user_id<>owner_id
 OR review.approved_request_hash<>request_digest OR review.reviewed_by_user_id=actor_id THEN RAISE EXCEPTION 'Review not applicable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM app.users u WHERE u.id=owner_id AND u.status='active' AND (EXISTS(SELECT 1 FROM app.external_identities i WHERE i.user_id=u.id AND i.verified_at IS NOT NULL) OR EXISTS(SELECT 1 FROM app.local_credentials c WHERE c.user_id=u.id AND c.must_change=false AND c.disabled_at IS NULL AND c.expires_at IS NULL)) FOR SHARE OF u;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified active owner required' USING ERRCODE='42501'; END IF;
 PERFORM b.id FROM app.users u JOIN app.platform_operator_bindings b ON b.user_id=u.id WHERE u.id=review.reviewed_by_user_id AND u.status='active' AND b.role='security' AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds') FOR SHARE OF b,u;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current independent reviewer required' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM app.permissions p WHERE p.key=ANY(owner_keys))<>array_length(owner_keys,1) THEN RAISE EXCEPTION 'Permission catalogue incomplete' USING ERRCODE='22023'; END IF;
 INSERT INTO app.organisations(name,region,timezone,status,data_residency_region,default_currency,onboarding_review_reference,onboarding_key_hash,onboarding_request_hash)
 VALUES(request_body->>'name',request_body->>'region',request_body->>'timezone','onboarding',request_body->>'data_residency_region',request_body->>'currency',review.review_reference,key_digest,request_digest) RETURNING id INTO new_tenant;
 PERFORM set_config('app.tenant_id',new_tenant::text,true);
 INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES(new_tenant,owner_id,'active',now(),1) RETURNING id INTO new_membership;
 SELECT jsonb_build_object('schema_version',1,'kind','manifest','entries',jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k))||jsonb_build_array(jsonb_build_object('key','scope_kind','value_type','text','text','organisation'))) INTO ceiling FROM unnest(owner_keys) k;
 INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES(new_tenant,'Initial bounded owner','owner','active',ceiling) RETURNING id INTO new_role;
 INSERT INTO app.scope_bindings(tenant_id,kind) VALUES(new_tenant,'organisation') RETURNING id INTO new_scope;
 INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT new_tenant,new_role,p.id,'allow' FROM app.permissions p WHERE p.key=ANY(owner_keys);
 INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES(new_tenant,new_membership,new_role,new_scope,now(),actor_id);
 UPDATE app.onboarding_reviews r SET status='consumed',consumed_by_user_id=actor_id,consumed_at=now(),tenant_id=new_tenant,updated_at=now(),version=version+1 WHERE r.id=review.id;
 RETURN QUERY SELECT new_tenant,new_membership,'onboarding'::text,true,operator_id;
END; $$;
REVOKE ALL ON FUNCTION app.onboard_organisation(text,jsonb,text) FROM PUBLIC;
