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
