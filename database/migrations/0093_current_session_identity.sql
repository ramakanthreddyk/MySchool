-- Return identity labels only for the caller's valid session, without table access.
CREATE FUNCTION app.current_session_identity(session_hash bytea)
RETURNS TABLE(display_name text,username text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT u.display_name::text,c.username::text
 FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 LEFT JOIN app.local_credentials c ON c.user_id=u.id
 WHERE s.token_hash=session_hash AND s.revoked_at IS NULL
  AND s.expires_at>clock_timestamp() AND s.security_version=u.security_version
  AND u.status='active';
$$;
REVOKE ALL ON FUNCTION app.current_session_identity(bytea) FROM PUBLIC;
