-- Search eligible local logins inside the same school and authority boundary as the existing picker.
CREATE FUNCTION app.employee_direct_candidate_search(session_token text, tenant uuid, school uuid, search text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE result jsonb;
BEGIN
 PERFORM app.employee_access_actor(session_token,tenant,school,'view');
 IF search IS NULL OR char_length(btrim(search)) NOT BETWEEN 1 AND 100 OR search ~ '[[:cntrl:]]' THEN
  RAISE EXCEPTION 'Invalid candidate search' USING ERRCODE='22023';
 END IF;
 SELECT coalesce(jsonb_agg(value ORDER BY name, member_id),'[]'::jsonb)
 INTO result
 FROM (
  SELECT jsonb_build_object('id',m.id,'label',u.display_name,'version',m.version) AS value,
   lower(u.display_name) AS name,m.id AS member_id
  FROM app.school_local_account_issues i
  JOIN app.tenant_memberships m ON m.tenant_id=i.tenant_id AND m.id=i.membership_id
  JOIN app.users u ON u.id=m.user_id
  JOIN app.local_credentials c ON c.user_id=u.id
  WHERE i.tenant_id=tenant AND i.school_id=school AND m.status='active' AND u.status='active'
   AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds')
   AND NOT c.must_change AND c.disabled_at IS NULL AND c.expires_at IS NULL
   AND (position(lower(btrim(search)) in lower(u.display_name))>0 OR lower(c.username)=lower(btrim(search)))
   AND NOT EXISTS(SELECT 1 FROM app.staff_user_bindings b WHERE b.tenant_id=tenant AND b.membership_id=m.id AND b.status='active')
  ORDER BY name,member_id LIMIT 101
 ) candidates;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION app.employee_direct_candidate_search(text,uuid,uuid,text) FROM PUBLIC;

-- Match the existing candidate picker grants for already configured runtimes.
DO $$ DECLARE grant_row record; BEGIN
 FOR grant_row IN
  SELECT DISTINCT r.rolname FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a JOIN pg_roles r ON r.oid=a.grantee
  WHERE p.oid='app.employee_direct_candidates(text,uuid,uuid)'::regprocedure AND a.privilege_type='EXECUTE'
 LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION app.employee_direct_candidate_search(text,uuid,uuid,text) TO %I',grant_row.rolname);
 END LOOP;
END $$;
