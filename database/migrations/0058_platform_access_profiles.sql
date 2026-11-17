CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."tenant_access_profiles" (
"tenant_id" uuid NOT NULL,
"profile_key" text NOT NULL,
"previous_profile_key" text,
"assigned_by_user_id" uuid NOT NULL,
"assigned_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"command_hash" bytea NOT NULL,
"request_hash" bytea NOT NULL,
PRIMARY KEY ("tenant_id"),
CONSTRAINT "uq_e56dcab22fd937c2092f" UNIQUE ("command_hash"),
CONSTRAINT "ck_a24f8915744701ce4569" CHECK (profile_key IN ('core','learning','complete') AND (previous_profile_key IS NULL OR previous_profile_key IN ('core','learning','complete'))),
CONSTRAINT "ck_d3f71003ac9e204c3d91" CHECK (version >= 1),
CONSTRAINT "ck_d393f766dd141ae521d7" CHECK (octet_length(command_hash) = 32 AND octet_length(request_hash) = 32)
);
ALTER TABLE app."tenant_access_profiles" ADD CONSTRAINT "fk_a66fa608e1a49a1547d8" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."tenant_access_profiles" ADD CONSTRAINT "fk_181f61e2ee4a2ef254b7" FOREIGN KEY ("assigned_by_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."tenant_access_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."tenant_access_profiles" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."tenant_access_profiles" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY tenant_access_profiles_owner ON app.tenant_access_profiles
 USING (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='tenant_access_profiles'))
 WITH CHECK (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='tenant_access_profiles'));

INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES
 ('platform.access_profiles.view','shared','platform_access_profiles_list','restricted',false),
 ('platform.access_profiles.assign','shared','platform_access_profile_assign','restricted',false);

CREATE FUNCTION app.platform_access_operator(session_token text)
RETURNS TABLE(actor_id uuid,operator_binding_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE found_actor uuid; found_binding uuid;
BEGIN
 IF session_token IS NULL OR session_token !~ '^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'Invalid session' USING ERRCODE='42501'; END IF;
 SELECT s.user_id INTO found_actor FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 WHERE s.token_hash=sha256(convert_to(session_token,'UTF8')) AND s.revoked_at IS NULL
 AND s.expires_at>clock_timestamp()+interval '30 seconds' AND s.auth_level='strong'
 AND s.issued_at>clock_timestamp()-interval '10 minutes' AND u.status='active' AND s.security_version=u.security_version
 FOR UPDATE OF s FOR SHARE OF u;
 IF found_actor IS NULL THEN RAISE EXCEPTION 'Strong recent authentication required' USING ERRCODE='42501'; END IF;
 SELECT b.id INTO found_binding FROM app.platform_operator_bindings b WHERE b.user_id=found_actor AND b.role IN ('operations','security')
 AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds') ORDER BY b.id LIMIT 1 FOR SHARE;
 IF found_binding IS NULL THEN RAISE EXCEPTION 'Platform operator authority required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT found_actor,found_binding;
END; $$;
REVOKE ALL ON FUNCTION app.platform_access_operator(text) FROM PUBLIC;

CREATE FUNCTION app.platform_access_profile_list(session_token text)
RETURNS TABLE(tenant_id uuid,organisation_name text,organisation_status text,profile_key text,profile_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor_id uuid; binding_id uuid;
BEGIN
 SELECT a.actor_id,a.operator_binding_id INTO actor_id,binding_id FROM app.platform_access_operator(session_token) a;
 IF actor_id IS NULL OR binding_id IS NULL THEN RAISE EXCEPTION 'Platform operator authority required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT o.id,o.name,o.status,p.profile_key,p.version FROM app.organisations o
 LEFT JOIN app.tenant_access_profiles p ON p.tenant_id=o.id WHERE o.status IN ('onboarding','active','restricted') ORDER BY o.id LIMIT 501;
END; $$;
REVOKE ALL ON FUNCTION app.platform_access_profile_list(text) FROM PUBLIC;

CREATE FUNCTION app.platform_access_profile_assign(session_token text,target_tenant uuid,requested_profile text,expected_version integer,command_key text,request_digest bytea)
RETURNS TABLE(tenant_id uuid,profile_key text,profile_version integer,previous_profile_key text,changed boolean,operator_binding_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor_id uuid; binding_id uuid; key_digest bytea; current_row app.tenant_access_profiles%ROWTYPE; prior_profile text;
BEGIN
 IF target_tenant IS NULL OR requested_profile NOT IN ('core','learning','complete') OR expected_version<0
 OR command_key IS NULL OR command_key !~ '^[!-~]{16,100}$' OR request_digest IS NULL OR octet_length(request_digest)<>32
 THEN RAISE EXCEPTION 'Invalid profile assignment' USING ERRCODE='22023'; END IF;
 SELECT a.actor_id,a.operator_binding_id INTO actor_id,binding_id FROM app.platform_access_operator(session_token) a;
 key_digest=sha256(convert_to(actor_id::text||':tenant_access_profile:'||target_tenant::text||':'||command_key,'UTF8'));
 PERFORM pg_advisory_xact_lock(hashtextextended(encode(key_digest,'hex'),187443));
 PERFORM 1 FROM app.organisations o WHERE o.id=target_tenant AND o.status IN ('onboarding','active','restricted') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Organisation unavailable' USING ERRCODE='P0002'; END IF;
 PERFORM set_config('app.tenant_id',target_tenant::text,true);
 SELECT * INTO current_row FROM app.tenant_access_profiles p WHERE p.tenant_id=target_tenant FOR UPDATE;
 IF FOUND AND current_row.command_hash=key_digest THEN
  IF current_row.request_hash<>request_digest THEN RAISE EXCEPTION 'Changed same key' USING ERRCODE='P0001'; END IF;
  RETURN QUERY SELECT target_tenant,current_row.profile_key,current_row.version,current_row.previous_profile_key,false,binding_id; RETURN;
 END IF;
 IF FOUND THEN
  IF current_row.version<>expected_version THEN RAISE EXCEPTION 'Stale profile version' USING ERRCODE='P0001'; END IF;
  prior_profile=current_row.profile_key;
  UPDATE app.tenant_access_profiles SET profile_key=requested_profile,previous_profile_key=prior_profile,assigned_by_user_id=actor_id,
   assigned_at=clock_timestamp(),updated_at=clock_timestamp(),version=current_row.version+1,command_hash=key_digest,request_hash=request_digest
   WHERE tenant_access_profiles.tenant_id=target_tenant RETURNING * INTO current_row;
 ELSE
  IF expected_version<>0 THEN RAISE EXCEPTION 'Stale profile version' USING ERRCODE='P0001'; END IF;
  INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,previous_profile_key,assigned_by_user_id,assigned_at,version,command_hash,request_hash)
   VALUES(target_tenant,requested_profile,NULL,actor_id,clock_timestamp(),1,key_digest,request_digest) RETURNING * INTO current_row;
 END IF;
 RETURN QUERY SELECT target_tenant,current_row.profile_key,current_row.version,prior_profile,true,binding_id;
END; $$;
REVOKE ALL ON FUNCTION app.platform_access_profile_assign(text,uuid,text,integer,text,bytea) FROM PUBLIC;
