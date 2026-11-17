CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."local_credentials" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"user_id" uuid NOT NULL,
"username" varchar(64) NOT NULL,
"salt" bytea NOT NULL,
"verifier" bytea NOT NULL,
"must_change" boolean NOT NULL,
"expires_at" timestamptz,
"disabled_at" timestamptz,
PRIMARY KEY ("id"),
CONSTRAINT "uq_ca6a012ade2ed23dad9e" UNIQUE ("user_id"),
CONSTRAINT "uq_99f06d15fc547bb87738" UNIQUE ("username"),
CONSTRAINT "ck_ec55df5aeb7cd5a3a020" CHECK (version >= 1)
);
CREATE TABLE app."local_auth_buckets" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"key_hash" bytea NOT NULL,
"attempts" integer NOT NULL,
"window_started" timestamptz NOT NULL,
"expires_at" timestamptz NOT NULL,
PRIMARY KEY ("id"),
CONSTRAINT "uq_4a5b0d4c7567a739f635" UNIQUE ("key_hash"),
CONSTRAINT "ck_20ec002c0fe6b8fa506e" CHECK (version >= 1)
);
CREATE TABLE app."local_password_changes" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"token_hash" bytea NOT NULL,
"credential_id" uuid NOT NULL,
"credential_version" integer NOT NULL,
"security_version" integer NOT NULL,
"expires_at" timestamptz NOT NULL,
"consumed_at" timestamptz,
PRIMARY KEY ("id"),
CONSTRAINT "uq_466b982d70cb2f0fc8c8" UNIQUE ("token_hash"),
CONSTRAINT "ck_162fd3e5e1fc9fe09bd8" CHECK (version >= 1)
);
CREATE TABLE app."local_auth_bootstrap" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"user_id" uuid NOT NULL,
"singleton" boolean NOT NULL DEFAULT true,
PRIMARY KEY ("id"),
CONSTRAINT "uq_dfce908544d97a92a5b1" UNIQUE ("singleton"),
CONSTRAINT "ck_b1145f2725c568b595bb" CHECK (version >= 1)
);
ALTER TABLE app."local_credentials" ADD CONSTRAINT "fk_9787e81ca98b2964a840" FOREIGN KEY ("user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_92a6b96f32ee6b1901a1" ON app."local_credentials" ("user_id");
ALTER TABLE app."local_password_changes" ADD CONSTRAINT "fk_548e344b903c9f282be6" FOREIGN KEY ("credential_id") REFERENCES app."local_credentials" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_d982b40967f80f252944" ON app."local_password_changes" ("credential_id");
ALTER TABLE app."local_auth_bootstrap" ADD CONSTRAINT "fk_5fc540fd05e199080e7c" FOREIGN KEY ("user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_217e94d1ba8c4a89ac4b" ON app."local_auth_bootstrap" ("user_id");
-- No table grants to the web role. Only closed trusted-server helpers below.
ALTER TABLE app.local_credentials ADD CONSTRAINT local_credential_shape CHECK (
 username ~ '^[a-z0-9][a-z0-9._-]{2,63}$' AND octet_length(salt)=32 AND octet_length(verifier)=64
 AND (NOT must_change OR expires_at IS NOT NULL) AND (expires_at IS NULL OR isfinite(expires_at)));
ALTER TABLE app.local_auth_buckets ADD CONSTRAINT local_bucket_shape CHECK(octet_length(key_hash)=32 AND attempts>0 AND expires_at>window_started);
ALTER TABLE app.local_password_changes ADD CONSTRAINT local_change_shape CHECK(octet_length(token_hash)=32 AND credential_version>0 AND security_version>0 AND expires_at>created_at);
ALTER TABLE app.local_auth_bootstrap ADD CONSTRAINT local_bootstrap_singleton CHECK(singleton);
CREATE INDEX local_bucket_expiry ON app.local_auth_buckets(expires_at);
CREATE INDEX local_change_expiry ON app.local_password_changes(expires_at);
DO $$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['local_credentials','local_auth_buckets','local_password_changes','local_auth_bootstrap'] LOOP
  EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY identity_owner ON app.%I USING (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname=''app'' AND tablename=%L)) WITH CHECK (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname=''app'' AND tablename=%L))',name,name,name);
 END LOOP;
END $$;

CREATE FUNCTION app.local_auth_throttle(requester bytea,login bytea) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE address_count integer; login_count integer;
BEGIN
 IF octet_length(requester)<>32 OR octet_length(login)<>32 OR requester IS NULL OR login IS NULL OR requester=login THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(187442,51);
 DELETE FROM app.local_auth_buckets WHERE expires_at<=clock_timestamp();
 IF (SELECT count(*) FROM app.local_auth_buckets)>100000 THEN RETURN false; END IF;
 INSERT INTO app.local_auth_buckets(key_hash,attempts,window_started,expires_at) VALUES(requester,1,clock_timestamp(),clock_timestamp()+interval '5 minutes')
 ON CONFLICT(key_hash) DO UPDATE SET attempts=local_auth_buckets.attempts+1,updated_at=clock_timestamp() RETURNING attempts INTO address_count;
 INSERT INTO app.local_auth_buckets(key_hash,attempts,window_started,expires_at) VALUES(login,1,clock_timestamp(),clock_timestamp()+interval '15 minutes')
 ON CONFLICT(key_hash) DO UPDATE SET attempts=local_auth_buckets.attempts+1,updated_at=clock_timestamp() RETURNING attempts INTO login_count;
 RETURN address_count<=20 AND login_count<=10;
END; $$;

CREATE FUNCTION app.local_credential_lookup(login text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT jsonb_build_object('id',c.id,'user_id',u.id,'version',c.version,'security_version',u.security_version,'salt',encode(c.salt,'hex'),'verifier',encode(c.verifier,'hex'))
 FROM app.local_credentials c JOIN app.users u ON u.id=c.user_id
 WHERE c.username=login AND c.disabled_at IS NULL AND u.status='active';
$$;

CREATE FUNCTION app.local_password_login(login text,expected integer,security integer,session_hash bytea,change_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE cred app.local_credentials; usr app.users; target uuid; expiry timestamptz;
BEGIN
 SELECT * INTO cred FROM app.local_credentials WHERE username=login FOR UPDATE;
 SELECT * INTO usr FROM app.users WHERE id=cred.user_id FOR UPDATE;
 IF cred.id IS NULL OR usr.id IS NULL OR cred.disabled_at IS NOT NULL OR cred.version<>expected OR usr.security_version<>security OR usr.status<>'active' OR (cred.expires_at IS NOT NULL AND cred.expires_at<=clock_timestamp())
 OR session_hash IS NULL OR octet_length(session_hash)<>32 OR change_hash IS NULL OR octet_length(change_hash)<>32 THEN RETURN NULL; END IF;
 IF cred.must_change THEN
  DELETE FROM app.local_password_changes WHERE expires_at<=clock_timestamp() OR credential_id=cred.id;
  expiry:=least(cred.expires_at,clock_timestamp()+interval '10 minutes');
  INSERT INTO app.local_password_changes(token_hash,credential_id,credential_version,security_version,expires_at) VALUES(change_hash,cred.id,cred.version,usr.security_version,expiry) RETURNING id INTO target;
 ELSE
  expiry:=clock_timestamp()+interval '1 hour';
  INSERT INTO app.sessions(user_id,token_hash,auth_level,issued_at,expires_at,security_version) VALUES(usr.id,session_hash,'basic',clock_timestamp(),expiry,usr.security_version) RETURNING id INTO target;
 END IF;
 RETURN jsonb_build_object('user_id',usr.id,'id',target,'expires_at',expiry,'change_required',cred.must_change);
END; $$;

CREATE FUNCTION app.local_password_change_source(change_hash bytea) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT jsonb_build_object('id',c.id,'user_id',u.id,'version',c.version,'security_version',u.security_version,'salt',encode(c.salt,'hex'),'verifier',encode(c.verifier,'hex'))
 FROM app.local_password_changes x JOIN app.local_credentials c ON c.id=x.credential_id JOIN app.users u ON u.id=c.user_id
 WHERE x.token_hash=change_hash AND x.consumed_at IS NULL AND x.expires_at>clock_timestamp()
 AND x.credential_version=c.version AND x.security_version=u.security_version AND c.must_change AND c.disabled_at IS NULL
 AND c.expires_at>clock_timestamp() AND u.status='active';
$$;

-- Internal helper: never granted to the runtime role.
CREATE FUNCTION app.local_password_replace(credential uuid,expected integer,new_salt bytea,new_verifier bytea,session_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE cred app.local_credentials; usr app.users; session_id uuid; expiry timestamptz;
BEGIN
 SELECT * INTO cred FROM app.local_credentials WHERE id=credential FOR UPDATE;
 SELECT * INTO usr FROM app.users WHERE id=cred.user_id FOR UPDATE;
 IF cred.id IS NULL OR cred.version<>expected OR cred.disabled_at IS NOT NULL OR usr.status<>'active'
 OR new_salt IS NULL OR octet_length(new_salt)<>32 OR new_verifier IS NULL OR octet_length(new_verifier)<>64 OR session_hash IS NULL OR octet_length(session_hash)<>32 THEN RETURN NULL; END IF;
 UPDATE app.local_credentials SET salt=new_salt,verifier=new_verifier,must_change=false,expires_at=NULL,version=version+1,updated_at=clock_timestamp() WHERE id=cred.id;
 UPDATE app.users SET security_version=security_version+1,version=version+1,updated_at=clock_timestamp() WHERE id=usr.id RETURNING * INTO usr;
 UPDATE app.sessions SET revoked_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE user_id=usr.id AND revoked_at IS NULL;
 DELETE FROM app.local_password_changes WHERE credential_id=cred.id;
 expiry:=clock_timestamp()+interval '1 hour';
 INSERT INTO app.sessions(user_id,token_hash,auth_level,issued_at,expires_at,security_version) VALUES(usr.id,session_hash,'basic',clock_timestamp(),expiry,usr.security_version) RETURNING id INTO session_id;
 RETURN jsonb_build_object('user_id',usr.id,'id',session_id,'credential_id',cred.id,'version',cred.version+1,'expires_at',expiry);
END; $$;

CREATE FUNCTION app.local_password_change(change_hash bytea,expected integer,new_salt bytea,new_verifier bytea,session_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE source jsonb; cred app.local_credentials;
BEGIN
 SELECT c.* INTO cred FROM app.local_credentials c JOIN app.local_password_changes x ON x.credential_id=c.id WHERE x.token_hash=change_hash FOR UPDATE OF c;
 IF cred.id IS NULL THEN RETURN NULL; END IF;
 PERFORM 1 FROM app.users WHERE id=cred.user_id FOR UPDATE;
 source:=app.local_password_change_source(change_hash);
 IF source IS NULL OR (source->>'version')::integer<>expected THEN RETURN NULL; END IF;
 RETURN app.local_password_replace(cred.id,expected,new_salt,new_verifier,session_hash);
END; $$;

CREATE FUNCTION app.local_password_own_source(session_hash bytea) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT jsonb_build_object('id',c.id,'user_id',u.id,'version',c.version,'security_version',u.security_version,'salt',encode(c.salt,'hex'),'verifier',encode(c.verifier,'hex'))
 FROM app.sessions s JOIN app.users u ON u.id=s.user_id JOIN app.local_credentials c ON c.user_id=u.id
 WHERE s.token_hash=session_hash AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND s.security_version=u.security_version AND u.status='active' AND c.disabled_at IS NULL AND NOT c.must_change;
$$;

CREATE FUNCTION app.local_password_own_change(old_session_hash bytea,expected integer,new_salt bytea,new_verifier bytea,session_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE source jsonb; cred app.local_credentials;
BEGIN
 SELECT c.* INTO cred FROM app.local_credentials c JOIN app.sessions s ON s.user_id=c.user_id WHERE s.token_hash=old_session_hash FOR UPDATE OF c;
 IF cred.id IS NULL THEN RETURN NULL; END IF;
 PERFORM 1 FROM app.users WHERE id=cred.user_id FOR UPDATE;
 PERFORM 1 FROM app.sessions WHERE token_hash=old_session_hash FOR UPDATE;
 source:=app.local_password_own_source(old_session_hash);
 IF source IS NULL OR (source->>'version')::integer<>expected THEN RETURN NULL; END IF;
 RETURN app.local_password_replace(cred.id,expected,new_salt,new_verifier,session_hash);
END; $$;

REVOKE ALL ON FUNCTION app.local_auth_throttle(bytea,bytea),app.local_credential_lookup(text),app.local_password_login(text,integer,integer,bytea,bytea),app.local_password_change_source(bytea),app.local_password_replace(uuid,integer,bytea,bytea,bytea),app.local_password_change(bytea,integer,bytea,bytea,bytea),app.local_password_own_source(bytea),app.local_password_own_change(bytea,integer,bytea,bytea,bytea) FROM PUBLIC;
