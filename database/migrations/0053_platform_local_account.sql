CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."platform_local_account_issues" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"operator_user_id" uuid NOT NULL,
"user_id" uuid NOT NULL,
"command_hash" bytea NOT NULL,
"request_hash" bytea NOT NULL,
PRIMARY KEY ("id"),
CONSTRAINT "uq_9d2efa60cf6b29a7dbd6" UNIQUE ("command_hash"),
CONSTRAINT "uq_1bc8badf5af5855d094f" UNIQUE ("user_id"),
CONSTRAINT "ck_7ec65e870ef8b8e1422e" CHECK (version >= 1)
);
ALTER TABLE app."platform_local_account_issues" ADD CONSTRAINT "fk_01bbaeba2d39cea443bf" FOREIGN KEY ("operator_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."platform_local_account_issues" ADD CONSTRAINT "fk_00d459ac963fbdc205b5" FOREIGN KEY ("user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_c172de6a57e76c665e82" ON app."platform_local_account_issues" ("operator_user_id");
CREATE INDEX "ix_8f43ee5e6459b8d7d303" ON app."platform_local_account_issues" ("user_id");
ALTER TABLE app.platform_local_account_issues ADD CONSTRAINT platform_local_issue_shape CHECK(octet_length(command_hash)=32 AND octet_length(request_hash)=32);
ALTER TABLE app.platform_local_account_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.platform_local_account_issues FORCE ROW LEVEL SECURITY;
CREATE POLICY identity_owner ON app.platform_local_account_issues
 USING (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='platform_local_account_issues'))
 WITH CHECK (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='platform_local_account_issues'));

-- A strong platform operator can create a login, never a membership or role.
CREATE FUNCTION app.local_has_credential(session_hash bytea) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT EXISTS(SELECT 1 FROM app.sessions s JOIN app.users u ON u.id=s.user_id JOIN app.local_credentials c ON c.user_id=u.id
 WHERE s.token_hash=session_hash AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND s.security_version=u.security_version
 AND u.status='active' AND c.disabled_at IS NULL AND NOT c.must_change);
$$;
REVOKE ALL ON FUNCTION app.local_has_credential(bytea) FROM PUBLIC;

CREATE FUNCTION app.platform_issue_local_account(session_token text,command_key text,request_digest bytea,login text,display_name text,new_salt bytea,new_verifier bytea)
RETURNS TABLE(user_id uuid,created boolean,operator_binding_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor_id uuid; operator_id uuid; key_digest bytea; prior app.platform_local_account_issues%ROWTYPE; new_user uuid;
BEGIN
 IF session_token IS NULL OR session_token !~ '^[A-Za-z0-9_-]{43}$' OR command_key IS NULL OR command_key !~ '^[!-~]{16,100}$'
 OR request_digest IS NULL OR octet_length(request_digest)<>32 OR login IS NULL OR login !~ '^[a-z0-9][a-z0-9._-]{2,63}$'
 OR display_name IS NULL OR length(display_name) NOT BETWEEN 1 AND 200 OR display_name ~ '[[:cntrl:]]'
 OR new_salt IS NULL OR octet_length(new_salt)<>32 OR new_verifier IS NULL OR octet_length(new_verifier)<>64
 THEN RAISE EXCEPTION 'Invalid account issue request' USING ERRCODE='22023'; END IF;
 SELECT s.user_id INTO actor_id FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 WHERE s.token_hash=sha256(convert_to(session_token,'UTF8')) AND s.revoked_at IS NULL
 AND s.expires_at>clock_timestamp()+interval '30 seconds' AND s.auth_level='strong'
 AND s.issued_at>clock_timestamp()-interval '10 minutes' AND u.status='active' AND s.security_version=u.security_version
 FOR UPDATE OF s FOR SHARE OF u;
 IF actor_id IS NULL THEN RAISE EXCEPTION 'Strong recent authentication required' USING ERRCODE='42501'; END IF;
 SELECT b.id INTO operator_id FROM app.platform_operator_bindings b WHERE b.user_id=actor_id AND b.role IN ('operations','security')
 AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds') ORDER BY b.id LIMIT 1 FOR SHARE;
 IF operator_id IS NULL THEN RAISE EXCEPTION 'Operator authority required' USING ERRCODE='42501'; END IF;
 key_digest=sha256(convert_to(actor_id::text||':platform_local_account:'||command_key,'UTF8'));
 PERFORM pg_advisory_xact_lock(hashtextextended(encode(key_digest,'hex'),187443));
 SELECT * INTO prior FROM app.platform_local_account_issues WHERE command_hash=key_digest FOR UPDATE;
 IF FOUND THEN
  IF prior.operator_user_id<>actor_id OR prior.request_hash<>request_digest THEN RAISE EXCEPTION 'Changed same key' USING ERRCODE='P0001'; END IF;
  RETURN QUERY SELECT prior.user_id,false,operator_id;RETURN;
 END IF;
 INSERT INTO app.users(display_name,status,locale,security_version) VALUES(display_name,'active','en',1) RETURNING id INTO new_user;
 INSERT INTO app.local_credentials(user_id,username,salt,verifier,must_change,expires_at)
 VALUES(new_user,login,new_salt,new_verifier,true,clock_timestamp()+interval '24 hours');
 INSERT INTO app.platform_local_account_issues(operator_user_id,user_id,command_hash,request_hash) VALUES(actor_id,new_user,key_digest,request_digest);
 RETURN QUERY SELECT new_user,true,operator_id;
END; $$;
REVOKE ALL ON FUNCTION app.platform_issue_local_account(text,text,bytea,text,text,bytea,bytea) FROM PUBLIC;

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
 IF jsonb_typeof(request_body)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(request_body))<>7
 OR NOT request_body ?& ARRAY['name','region','timezone','data_residency_region','currency','owner_user_id','ownership_review_reference']
 OR EXISTS(SELECT 1 FROM jsonb_each(request_body) v WHERE jsonb_typeof(v.value)<>'string')
 OR command_key IS NULL OR command_key !~ '^[!-~]{16,100}$' THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 IF length(request_body->>'name') NOT BETWEEN 1 AND 200 OR length(request_body->>'region') NOT BETWEEN 1 AND 64
 OR length(request_body->>'data_residency_region') NOT BETWEEN 1 AND 64 OR length(request_body->>'ownership_review_reference') NOT BETWEEN 1 AND 100
 OR request_body->>'currency' !~ '^[A-Z]{3}$' OR request_body->>'owner_user_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=request_body->>'timezone') THEN RAISE EXCEPTION 'Invalid fields' USING ERRCODE='22023'; END IF;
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
