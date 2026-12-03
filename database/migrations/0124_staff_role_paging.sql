-- Page the same authorised school role projection without exposing unrelated staff.
CREATE FUNCTION app.employee_direct_assigned_page(session_token text,tenant uuid,school uuid,search text,role_filter text,sort_key text,sort_order text,page_limit integer,page_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE result jsonb;
BEGIN
 PERFORM app.employee_access_actor(session_token,tenant,school,'view');
 IF search IS NULL OR length(search)>100 OR role_filter IS NULL OR length(role_filter)>200 OR sort_key NOT IN ('name','role') OR sort_order NOT IN ('asc','desc') OR page_limit NOT BETWEEN 1 AND 50 OR page_offset NOT BETWEEN 0 AND 9999999 THEN
  RAISE EXCEPTION 'Invalid staff filter' USING ERRCODE='22023';
 END IF;
 WITH matching AS (
  SELECT b.id,b.membership_id,b.role_id,r.name AS role_name,u.display_name AS member_label,b.version
  FROM app.role_bindings b
  JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
  JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id
  JOIN app.tenant_memberships m ON m.tenant_id=b.tenant_id AND m.id=b.membership_id
  JOIN app.users u ON u.id=m.user_id
  JOIN app.school_employee_direct_role_assignments assignment ON assignment.tenant_id=b.tenant_id AND assignment.role_binding_id=b.id AND assignment.school_id=school
  JOIN app.staff_user_bindings sb ON sb.tenant_id=m.tenant_id AND sb.membership_id=m.id AND sb.status='active'
  JOIN app.staff_profiles sp ON sp.tenant_id=sb.tenant_id AND sp.id=sb.staff_id AND sp.status='active'
  WHERE b.tenant_id=tenant AND s.kind='school' AND s.school_id=school AND b.revoked_at IS NULL
   AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds')
   AND (search='' OR position(lower(search) in lower(concat_ws(' ',u.display_name,sp.staff_reference)))>0)
   AND (role_filter='' OR r.name=role_filter)
 ), page AS (
  SELECT * FROM matching ORDER BY
   CASE WHEN sort_key='name' AND sort_order='asc' THEN lower(member_label) END ASC,
   CASE WHEN sort_key='name' AND sort_order='desc' THEN lower(member_label) END DESC,
   CASE WHEN sort_key='role' AND sort_order='asc' THEN lower(role_name) END ASC,
   CASE WHEN sort_key='role' AND sort_order='desc' THEN lower(role_name) END DESC,id ASC
  LIMIT page_limit OFFSET page_offset
 )
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matching),'items',COALESCE((SELECT jsonb_agg(to_jsonb(page) ORDER BY
  CASE WHEN sort_key='name' AND sort_order='asc' THEN lower(member_label) END ASC,
  CASE WHEN sort_key='name' AND sort_order='desc' THEN lower(member_label) END DESC,
  CASE WHEN sort_key='role' AND sort_order='asc' THEN lower(role_name) END ASC,
  CASE WHEN sort_key='role' AND sort_order='desc' THEN lower(role_name) END DESC,id ASC) FROM page),'[]'::jsonb)) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION app.employee_direct_assigned_page(text,uuid,uuid,text,text,text,text,integer,integer) FROM PUBLIC;
-- Mirror only the runtime principals already allowed to call the existing scoped projection.
DO $$ DECLARE grant_row record; BEGIN
 FOR grant_row IN SELECT DISTINCT r.rolname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(p.proacl) a JOIN pg_roles r ON r.oid=a.grantee WHERE n.nspname='app' AND p.oid='app.employee_direct_assigned(text,uuid,uuid)'::regprocedure AND a.privilege_type='EXECUTE' LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION app.employee_direct_assigned_page(text,uuid,uuid,text,text,text,text,integer,integer) TO %I',grant_row.rolname);
 END LOOP;
END $$;
