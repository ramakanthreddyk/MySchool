-- Parent logins use the same local-account issuer as staff logins, but they must never
-- become staff-role candidates. Keep both the projected picker and direct grant owner
-- aligned so a parent identity cannot be selected or submitted with a crafted request.
CREATE OR REPLACE FUNCTION app.employee_direct_candidates(session_token text,tenant uuid,school uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE result jsonb;
BEGIN
 PERFORM app.employee_access_actor(session_token,tenant,school,'view');
 SELECT COALESCE(jsonb_agg(value ORDER BY value->>'id'),'[]'::jsonb) INTO result FROM(
  SELECT jsonb_build_object('id',m.id,'label',u.display_name,'version',m.version) AS value
  FROM app.school_local_account_issues i
  JOIN app.tenant_memberships m ON m.tenant_id=i.tenant_id AND m.id=i.membership_id
  JOIN app.users u ON u.id=m.user_id
  JOIN app.local_credentials c ON c.user_id=u.id
  WHERE i.tenant_id=tenant AND i.school_id=school AND m.status='active' AND u.status='active'
  AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds')
  AND c.must_change=false AND c.disabled_at IS NULL AND c.expires_at IS NULL
  AND NOT EXISTS(SELECT 1 FROM app.staff_user_bindings b WHERE b.tenant_id=tenant AND b.membership_id=m.id AND b.status='active')
  AND NOT EXISTS(SELECT 1 FROM app.parent_local_account_issues p WHERE p.tenant_id=tenant AND p.membership_id=m.id)
  ORDER BY m.id LIMIT 101
 ) candidates;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION app.employee_direct_candidates(text,uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app.employee_direct_candidate_search(session_token text,tenant uuid,school uuid,search text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE result jsonb;
BEGIN
 PERFORM app.employee_access_actor(session_token,tenant,school,'view');
 IF search IS NULL OR char_length(btrim(search)) NOT BETWEEN 1 AND 100 OR search ~ '[[:cntrl:]]' THEN
  RAISE EXCEPTION 'Invalid candidate search' USING ERRCODE='22023';
 END IF;
 SELECT coalesce(jsonb_agg(value ORDER BY name,member_id),'[]'::jsonb) INTO result FROM(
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
   AND NOT EXISTS(SELECT 1 FROM app.parent_local_account_issues p WHERE p.tenant_id=tenant AND p.membership_id=m.id)
  ORDER BY name,member_id LIMIT 101
 ) candidates;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION app.employee_direct_candidate_search(text,uuid,uuid,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app.employee_direct_assign(session_token text,tenant uuid,school uuid,member_id uuid,member_version integer,role_id uuid,role_version integer,selected_digest bytea,legal_name text,staff_reference text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; member app.tenant_memberships%ROWTYPE; r app.roles%ROWTYPE; set_id uuid; staff uuid; staff_binding uuid; scope uuid; binding app.role_bindings%ROWTYPE;
BEGIN
 actor:=app.employee_access_actor(session_token,tenant,school,'create');
 SELECT id INTO set_id FROM app.school_employee_role_sets WHERE tenant_id=tenant AND school_id=school FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=tenant AND id=member_id FOR UPDATE;
 SELECT * INTO r FROM app.roles WHERE tenant_id=tenant AND id=role_id FOR SHARE;
 IF member.id IS NULL OR member.id=(actor->>'membership_id')::uuid OR member.version<>member_version
  OR member.status<>'active' OR member.effective_from>clock_timestamp() OR (member.effective_to IS NOT NULL AND member.effective_to<=clock_timestamp()+interval '30 seconds')
  OR r.id IS NULL OR r.status<>'active' OR r.version<>role_version
  OR NOT EXISTS(SELECT 1 FROM app.school_employee_role_options o WHERE o.tenant_id=tenant AND o.role_set_id=set_id AND o.role_id=r.id AND o.role_version=r.version AND o.role_digest=selected_digest)
  OR NOT app.employee_can_delegate_role(tenant,school,(actor->>'membership_id')::uuid,r.id)
  OR NOT app.employee_eligible_identity(tenant,school,member.id,member.user_id)
  OR NOT EXISTS(SELECT 1 FROM app.school_local_account_issues i JOIN app.local_credentials c ON c.user_id=i.user_id
   WHERE i.tenant_id=tenant AND i.school_id=school AND i.membership_id=member.id AND i.user_id=member.user_id
   AND c.must_change=false AND c.disabled_at IS NULL AND c.expires_at IS NULL)
  OR EXISTS(SELECT 1 FROM app.staff_user_bindings b WHERE b.tenant_id=tenant AND b.membership_id=member.id AND b.status='active')
  OR EXISTS(SELECT 1 FROM app.parent_local_account_issues p WHERE p.tenant_id=tenant AND p.membership_id=member.id)
 THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 IF legal_name IS NULL OR legal_name<>btrim(legal_name) OR length(legal_name)<1 OR length(legal_name)>200 OR legal_name ~ '[[:cntrl:]]'
  OR staff_reference !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'
 THEN RAISE EXCEPTION 'INVALID_STAFF' USING ERRCODE='22023'; END IF;
 INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES(tenant,legal_name,staff_reference,'active') RETURNING id INTO staff;
 INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES(tenant,staff,member.id,clock_timestamp(),'active') RETURNING id INTO staff_binding;
 SELECT id INTO scope FROM app.scope_bindings WHERE tenant_id=tenant AND kind='school' AND school_id=school ORDER BY id LIMIT 1;
 IF scope IS NULL THEN INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES(tenant,'school',school) RETURNING id INTO scope; END IF;
 INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id)
 VALUES(tenant,member.id,r.id,scope,clock_timestamp(),(actor->>'user_id')::uuid) RETURNING * INTO binding;
 INSERT INTO app.school_employee_direct_role_assignments(tenant_id,school_id,role_binding_id,membership_id,role_id,role_version,role_digest,assigned_by_membership_id)
 VALUES(tenant,school,binding.id,member.id,r.id,r.version,selected_digest,(actor->>'membership_id')::uuid);
 UPDATE app.tenant_memberships SET access_version=access_version+1,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=tenant AND id=member.id;
 RETURN jsonb_build_object('id',binding.id,'version',binding.version,'staff_id',staff,'staff_binding_id',staff_binding);
END; $$;
REVOKE ALL ON FUNCTION app.employee_direct_assign(text,uuid,uuid,uuid,integer,uuid,integer,bytea,text,text) FROM PUBLIC;

DO $$ DECLARE grant_row record; BEGIN
 FOR grant_row IN
  SELECT DISTINCT r.rolname, p.proname, pg_get_function_identity_arguments(p.oid) AS args
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid=p.pronamespace
  CROSS JOIN LATERAL aclexplode(p.proacl) a
  JOIN pg_roles r ON r.oid=a.grantee
  WHERE n.nspname='app' AND p.oid IN (
   'app.employee_direct_candidates(text,uuid,uuid)'::regprocedure,
   'app.employee_direct_candidate_search(text,uuid,uuid,text)'::regprocedure,
   'app.employee_direct_assign(text,uuid,uuid,uuid,integer,uuid,integer,bytea,text,text)'::regprocedure
  ) AND a.privilege_type='EXECUTE'
 LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION app.%I(%s) TO %I',grant_row.proname,grant_row.args,grant_row.rolname);
 END LOOP;
END $$;
