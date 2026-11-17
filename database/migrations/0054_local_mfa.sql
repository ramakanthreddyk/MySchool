CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."local_totp_factors" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"user_id" uuid NOT NULL,
"secret_ciphertext" bytea NOT NULL,
"status" text NOT NULL,
"pending_expires_at" timestamptz,
"last_counter" bigint,
PRIMARY KEY ("id"),
CONSTRAINT "uq_66f2e6b3ed11fee7daef" UNIQUE ("user_id"),
CONSTRAINT "ck_89593b97d22db5d35403" CHECK (version >= 1)
);
ALTER TABLE app."local_totp_factors" ADD CONSTRAINT "fk_dbadb5574cc4d1b26458" FOREIGN KEY ("user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_a9b7d12f489809bfa130" ON app."local_totp_factors" ("user_id");
ALTER TABLE app.local_totp_factors ADD CONSTRAINT local_totp_shape CHECK (
 octet_length(secret_ciphertext) BETWEEN 45 AND 256 AND
 ((status='pending' AND pending_expires_at IS NOT NULL AND last_counter IS NULL) OR
  (status='active' AND pending_expires_at IS NULL AND last_counter IS NOT NULL AND last_counter>=0)));
ALTER TABLE app.local_totp_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.local_totp_factors FORCE ROW LEVEL SECURITY;
CREATE POLICY identity_owner ON app.local_totp_factors
 USING (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='local_totp_factors'))
 WITH CHECK (current_user=(SELECT tableowner FROM pg_catalog.pg_tables WHERE schemaname='app' AND tablename='local_totp_factors'));

CREATE FUNCTION app.local_totp_begin(session_hash bytea,ciphertext bytea) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor uuid; prior app.local_totp_factors;
BEGIN
 IF session_hash IS NULL OR octet_length(session_hash)<>32 OR ciphertext IS NULL OR octet_length(ciphertext) NOT BETWEEN 45 AND 256 THEN RETURN false; END IF;
 SELECT s.user_id INTO actor FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 JOIN app.local_credentials c ON c.user_id=u.id
 WHERE s.token_hash=session_hash AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()+interval '30 seconds'
 AND s.security_version=u.security_version AND u.status='active' AND c.disabled_at IS NULL AND NOT c.must_change
 AND c.expires_at IS NULL FOR UPDATE OF s FOR SHARE OF u,c;
 IF actor IS NULL THEN RETURN false; END IF;
 SELECT * INTO prior FROM app.local_totp_factors WHERE user_id=actor FOR UPDATE;
 IF prior.id IS NOT NULL AND prior.status='active' THEN RETURN false; END IF;
 INSERT INTO app.local_totp_factors(user_id,secret_ciphertext,status,pending_expires_at)
 VALUES(actor,ciphertext,'pending',clock_timestamp()+interval '10 minutes')
 ON CONFLICT(user_id) DO UPDATE SET secret_ciphertext=excluded.secret_ciphertext,status='pending',pending_expires_at=excluded.pending_expires_at,last_counter=NULL,version=local_totp_factors.version+1,updated_at=clock_timestamp();
 RETURN true;
END; $$;

CREATE FUNCTION app.local_totp_source(session_hash bytea) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT jsonb_build_object('user_id',u.id,'secret',encode(f.secret_ciphertext,'hex'),'status',f.status,'version',f.version,'last_counter',f.last_counter)
 FROM app.sessions s JOIN app.users u ON u.id=s.user_id JOIN app.local_totp_factors f ON f.user_id=u.id
 WHERE s.token_hash=session_hash AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()+interval '30 seconds'
 AND s.security_version=u.security_version AND u.status='active'
 AND (f.status='active' OR f.status='pending' AND f.pending_expires_at>clock_timestamp());
$$;

CREATE FUNCTION app.local_totp_complete(session_hash bytea,counter bigint,expected_version integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor uuid; factor app.local_totp_factors;
BEGIN
 IF session_hash IS NULL OR octet_length(session_hash)<>32 OR counter IS NULL OR counter<0 OR expected_version IS NULL OR expected_version<1 THEN RETURN false; END IF;
 SELECT s.user_id INTO actor FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 WHERE s.token_hash=session_hash AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()+interval '30 seconds'
 AND s.security_version=u.security_version AND u.status='active' AND s.auth_level<>'strong' FOR UPDATE OF s FOR SHARE OF u;
 IF actor IS NULL THEN RETURN false; END IF;
 SELECT * INTO factor FROM app.local_totp_factors WHERE user_id=actor FOR UPDATE;
 IF factor.id IS NULL OR factor.status<>'pending' OR factor.version<>expected_version OR factor.pending_expires_at<=clock_timestamp() THEN RETURN false; END IF;
 UPDATE app.local_totp_factors SET status='active',pending_expires_at=NULL,last_counter=counter,version=version+1,updated_at=clock_timestamp() WHERE id=factor.id;
 UPDATE app.sessions SET auth_level='mfa',issued_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE token_hash=session_hash;
 RETURN true;
END; $$;

CREATE FUNCTION app.local_totp_verify(session_hash bytea,counter bigint,expected_version integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor uuid; factor app.local_totp_factors;
BEGIN
 IF session_hash IS NULL OR octet_length(session_hash)<>32 OR counter IS NULL OR counter<0 OR expected_version IS NULL OR expected_version<1 THEN RETURN false; END IF;
 SELECT s.user_id INTO actor FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 JOIN app.local_credentials c ON c.user_id=u.id
 WHERE s.token_hash=session_hash AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()+interval '30 seconds'
 AND s.security_version=u.security_version AND u.status='active' AND c.disabled_at IS NULL AND NOT c.must_change
 AND c.expires_at IS NULL AND s.auth_level<>'strong' FOR UPDATE OF s FOR SHARE OF u,c;
 IF actor IS NULL THEN RETURN false; END IF;
 SELECT * INTO factor FROM app.local_totp_factors WHERE user_id=actor FOR UPDATE;
 IF factor.id IS NULL OR factor.status<>'active' OR factor.version<>expected_version OR counter<=factor.last_counter THEN RETURN false; END IF;
 UPDATE app.local_totp_factors SET last_counter=counter,version=version+1,updated_at=clock_timestamp() WHERE id=factor.id;
 UPDATE app.sessions SET auth_level='mfa',issued_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE token_hash=session_hash;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION app.local_totp_begin(bytea,bytea),app.local_totp_source(bytea),app.local_totp_complete(bytea,bigint,integer),app.local_totp_verify(bytea,bigint,integer) FROM PUBLIC;
