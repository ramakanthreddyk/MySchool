-- Runtime identity adapter can create BASIC sessions only. Strong-auth mapping
-- requires a separately reviewed provider adapter; no request can self-elevate.
ALTER TABLE app.sessions ALTER COLUMN auth_level SET DEFAULT 'basic';

CREATE FUNCTION app.onboard_organisation(session_token text, request_body jsonb, command_key text)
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
 PERFORM u.id FROM app.users u JOIN app.external_identities i ON i.user_id=u.id WHERE u.id=owner_id AND u.status='active' FOR SHARE OF u,i;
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
