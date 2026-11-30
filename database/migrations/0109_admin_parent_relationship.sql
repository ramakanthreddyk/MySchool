-- School Admin confirmation is a separate, revocable MVP authority. The existing
-- evidence-based guardian binding and link owners keep their original rules.
CREATE TABLE app.guardian_admin_approvals (
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL,
 school_id uuid NOT NULL,
 guardian_link_id uuid NOT NULL,
 student_id uuid NOT NULL,
 guardian_id uuid NOT NULL,
 parent_membership_id uuid NOT NULL,
 parent_user_id uuid NOT NULL,
 relationship text NOT NULL,
 approved_by_user_id uuid NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
 revoked_by_user_id uuid,
 revoked_at timestamptz,
 version integer NOT NULL DEFAULT 1 CHECK (version>=1),
 command_id uuid NOT NULL,
 revoke_command_id uuid,
 PRIMARY KEY (tenant_id,id),
 FOREIGN KEY (tenant_id,school_id) REFERENCES app.schools(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,guardian_link_id) REFERENCES app.guardian_links(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,student_id) REFERENCES app.students(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,guardian_id) REFERENCES app.guardians(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,parent_membership_id) REFERENCES app.parent_local_account_issues(tenant_id,membership_id) ON DELETE RESTRICT,
 FOREIGN KEY (parent_user_id) REFERENCES app.users(id) ON DELETE RESTRICT,
 FOREIGN KEY (approved_by_user_id) REFERENCES app.users(id) ON DELETE RESTRICT,
 FOREIGN KEY (revoked_by_user_id) REFERENCES app.users(id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,command_id) REFERENCES app.command_requests(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,revoke_command_id) REFERENCES app.command_requests(tenant_id,id) ON DELETE RESTRICT,
 CHECK ((status='active' AND revoked_at IS NULL AND revoked_by_user_id IS NULL AND revoke_command_id IS NULL)
     OR (status='revoked' AND revoked_at IS NOT NULL AND revoked_by_user_id IS NOT NULL AND revoke_command_id IS NOT NULL))
);
CREATE UNIQUE INDEX guardian_admin_approval_live_link ON app.guardian_admin_approvals(tenant_id,guardian_link_id) WHERE status='active';
CREATE UNIQUE INDEX guardian_admin_approval_live_pair ON app.guardian_admin_approvals(tenant_id,student_id,parent_membership_id) WHERE status='active';
CREATE UNIQUE INDEX guardian_admin_approval_live_guardian ON app.guardian_admin_approvals(tenant_id,student_id,guardian_id) WHERE status='active';
ALTER TABLE app.guardian_admin_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.guardian_admin_approvals FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.guardian_admin_approvals
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);

-- This owner gate is separate from the optional safeguarding reviewer authority.
CREATE FUNCTION app.mvp_parent_admin(actor jsonb,tenant uuid,school uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT actor->>'organisation_status'='active' AND actor->>'auth_level' IN ('basic','mfa','strong')
 AND EXISTS(SELECT 1 FROM app.role_bindings b
 JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id
 WHERE b.tenant_id=tenant AND b.membership_id=(actor->>'membership_id')::uuid
 AND b.revoked_at IS NULL AND b.effective_from<=clock_timestamp()
 AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds')
 AND r.status='active' AND r.template_key='owner' AND s.kind='organisation'
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['guardian_links.create','guardian_links.view','guardian_links.view.personal',
 'students.view','students.view.personal','guardians.view','guardians.view.personal']) k
 WHERE NOT EXISTS(SELECT 1 FROM app.role_permissions rp JOIN app.permissions p ON p.id=rp.permission_id
 WHERE rp.tenant_id=tenant AND rp.role_id=r.id AND p.key=k AND rp.effect='allow'))
 AND EXISTS(SELECT 1 FROM app.schools sc WHERE sc.tenant_id=tenant AND sc.id=school AND sc.status='active'));
$$;
REVOKE ALL ON FUNCTION app.mvp_parent_admin(jsonb,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION app.school_parent_relationship_context(session_token text,tenant uuid,link uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; record app.guardian_links; school uuid; candidates jsonb; approval jsonb;
BEGIN
 actor:=app.lock_setup_authority(session_token,tenant);
 SELECT * INTO record FROM app.guardian_links WHERE tenant_id=tenant AND id=link;
 SELECT school_id INTO school FROM app.students WHERE tenant_id=tenant AND id=record.student_id;
 IF record.id IS NULL OR NOT app.mvp_parent_admin(actor,tenant,school) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('membership_id',i.membership_id,'account_label',u.display_name)
 ORDER BY u.display_name,i.membership_id),'[]'::jsonb) INTO candidates
 FROM app.parent_local_account_issues i JOIN app.tenant_memberships m ON m.tenant_id=i.tenant_id AND m.id=i.membership_id
 JOIN app.users u ON u.id=m.user_id JOIN app.role_bindings b ON b.tenant_id=i.tenant_id AND b.id=i.role_binding_id
 WHERE i.tenant_id=tenant AND i.school_id=school AND i.guardian_id=record.guardian_id AND i.user_id=m.user_id
 AND m.status='active' AND u.status='active' AND m.effective_from<=clock_timestamp()
 AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds')
 AND b.membership_id=i.membership_id AND b.revoked_at IS NULL AND b.effective_from<=clock_timestamp()
 AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds');
 SELECT jsonb_build_object('id',a.id,'version',a.version,'status',a.status,'parent_membership_id',a.parent_membership_id,
 'relationship',a.relationship,'approved_at',a.approved_at,'approved_by_user_id',a.approved_by_user_id,
 'revoked_at',a.revoked_at) INTO approval
 FROM app.guardian_admin_approvals a WHERE a.tenant_id=tenant AND a.guardian_link_id=link
 ORDER BY a.approved_at DESC,a.id DESC LIMIT 1;
 RETURN jsonb_build_object('candidates',candidates,'approval',approval);
END; $$;
REVOKE ALL ON FUNCTION app.school_parent_relationship_context(text,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION app.school_parent_relationship_decide(session_token text,tenant uuid,link uuid,parent_member uuid,expected integer,decision text,command uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; record app.guardian_links; student app.students; school app.schools; guardian app.guardians;
 issue app.parent_local_account_issues; member app.tenant_memberships; usr app.users; approval app.guardian_admin_approvals; cmd app.command_requests;
BEGIN
 IF expected<1 OR decision NOT IN ('confirm','revoke') THEN RAISE EXCEPTION 'Invalid decision' USING ERRCODE='22023';END IF;
 actor:=app.lock_setup_authority(session_token,tenant);
 SELECT * INTO record FROM app.guardian_links WHERE tenant_id=tenant AND id=link FOR UPDATE;
 SELECT * INTO student FROM app.students WHERE tenant_id=tenant AND id=record.student_id FOR SHARE;
 SELECT * INTO school FROM app.schools WHERE tenant_id=tenant AND id=student.school_id FOR SHARE;
 SELECT * INTO guardian FROM app.guardians WHERE tenant_id=tenant AND id=record.guardian_id FOR SHARE;
 IF record.id IS NULL OR student.id IS NULL OR school.id IS NULL OR guardian.id IS NULL
 OR NOT app.mvp_parent_admin(actor,tenant,student.school_id)
 THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404';END IF;
 SELECT * INTO cmd FROM app.command_requests WHERE tenant_id=tenant AND id=command AND actor_key=actor->>'user_id'
 AND operation='guardian_admin_approvals.'||decision AND status='completed' AND result_resource_type='guardian_links'
 AND request_payload @> jsonb_build_object('entries',jsonb_build_array(
 jsonb_build_object('key','target_id','value_type','uuid','uuid',link::text),
 jsonb_build_object('key','expected_version','value_type','decimal','decimal',expected::text)));
 IF cmd.id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404';END IF;
 IF decision='confirm' THEN
  IF record.version<>expected THEN RAISE EXCEPTION 'VERSION_MISMATCH' USING ERRCODE='P0412';END IF;
  IF record.status<>'pending' OR student.status='merged' OR guardian.status<>'active' OR school.status<>'active'
  OR record.effective_from>(clock_timestamp() AT TIME ZONE school.calendar_timezone)::date
  OR (record.effective_to IS NOT NULL AND record.effective_to<(clock_timestamp() AT TIME ZONE school.calendar_timezone)::date)
  OR EXISTS(SELECT 1 FROM app.guardian_links l WHERE l.tenant_id=tenant AND l.student_id=record.student_id
   AND l.guardian_id=record.guardian_id AND l.status='active')
  THEN RAISE EXCEPTION 'Relationship unavailable' USING ERRCODE='23514';END IF;
  SELECT * INTO issue FROM app.parent_local_account_issues WHERE tenant_id=tenant AND membership_id=parent_member
   AND school_id=student.school_id AND guardian_id=record.guardian_id FOR SHARE;
  SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=tenant AND id=issue.membership_id FOR SHARE;
  SELECT * INTO usr FROM app.users WHERE id=issue.user_id FOR SHARE;
  IF issue.membership_id IS NULL OR member.id IS NULL OR usr.id IS NULL OR member.user_id<>usr.id
  OR member.status<>'active' OR usr.status<>'active' OR member.effective_from>clock_timestamp()
  OR (member.effective_to IS NOT NULL AND member.effective_to<=clock_timestamp()+interval '30 seconds')
  OR NOT EXISTS(SELECT 1 FROM app.role_bindings b JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
    JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id
    WHERE b.tenant_id=tenant AND b.id=issue.role_binding_id AND b.membership_id=parent_member
    AND b.revoked_at IS NULL AND b.effective_from<=clock_timestamp()
    AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds')
    AND r.template_key='guardian' AND r.status='active' AND s.kind='school' AND s.school_id=student.school_id)
  THEN RAISE EXCEPTION 'Parent account unavailable' USING ERRCODE='P0404';END IF;
  INSERT INTO app.guardian_admin_approvals(tenant_id,school_id,guardian_link_id,student_id,guardian_id,
   parent_membership_id,parent_user_id,relationship,approved_by_user_id,command_id)
  VALUES(tenant,student.school_id,link,student.id,guardian.id,parent_member,usr.id,record.relationship,(actor->>'user_id')::uuid,command)
  RETURNING * INTO approval;
 ELSE
  SELECT * INTO approval FROM app.guardian_admin_approvals WHERE tenant_id=tenant AND guardian_link_id=link AND status='active' FOR UPDATE;
  IF approval.id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404';END IF;
  IF approval.version<>expected THEN RAISE EXCEPTION 'VERSION_MISMATCH' USING ERRCODE='P0412';END IF;
  UPDATE app.guardian_admin_approvals SET status='revoked',revoked_at=clock_timestamp(),
   revoked_by_user_id=(actor->>'user_id')::uuid,revoke_command_id=command,version=version+1
   WHERE tenant_id=tenant AND id=approval.id RETURNING * INTO approval;
 END IF;
 RETURN jsonb_build_object('id',approval.id,'version',approval.version,'status',approval.status,
 'guardian_link_id',approval.guardian_link_id,'school_id',approval.school_id,'student_id',approval.student_id,
 'guardian_id',approval.guardian_id,'parent_membership_id',approval.parent_membership_id,
 'approved_at',approval.approved_at,'approved_by_user_id',approval.approved_by_user_id);
END; $$;
REVOKE ALL ON FUNCTION app.school_parent_relationship_decide(text,uuid,uuid,uuid,integer,text,uuid) FROM PUBLIC;

-- Wrap the original independent source. Both sources continue to recheck current
-- membership, school, link, role and revocation state on every family read.
ALTER FUNCTION app.guardian_purpose_source(uuid,uuid,uuid,text) RENAME TO guardian_purpose_source_independent;
CREATE FUNCTION app.guardian_purpose_source(tenant uuid,member uuid,student uuid,purpose text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE result jsonb;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text THEN RETURN NULL;END IF;
 result:=app.guardian_purpose_source_independent(tenant,member,student,purpose);
 IF result IS NOT NULL THEN RETURN result;END IF;
 IF purpose NOT IN ('academic','attendance') THEN RETURN NULL;END IF;
 SELECT jsonb_build_object('guardian_id',a.guardian_id,'guardian_link_id',a.guardian_link_id,
 'guardian_link_version',l.version,'grant_id',a.id,'grant_version',a.version,'access_version',a.version,
 'binding_id',a.id,'binding_version',a.version,'school_id',s.id) INTO result
 FROM app.guardian_admin_approvals a
 JOIN app.guardian_links l ON l.tenant_id=a.tenant_id AND l.id=a.guardian_link_id
 JOIN app.students st ON st.tenant_id=a.tenant_id AND st.id=a.student_id
 JOIN app.schools s ON s.tenant_id=a.tenant_id AND s.id=st.school_id
 JOIN app.guardians g ON g.tenant_id=a.tenant_id AND g.id=a.guardian_id
 JOIN app.parent_local_account_issues i ON i.tenant_id=a.tenant_id AND i.membership_id=a.parent_membership_id
 JOIN app.tenant_memberships m ON m.tenant_id=a.tenant_id AND m.id=a.parent_membership_id
 JOIN app.users u ON u.id=m.user_id
 JOIN app.role_bindings b ON b.tenant_id=i.tenant_id AND b.id=i.role_binding_id
 JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 JOIN app.scope_bindings scope ON scope.tenant_id=b.tenant_id AND scope.id=b.scope_id
 WHERE a.tenant_id=tenant AND a.parent_membership_id=member AND a.student_id=student AND a.status='active'
 AND l.student_id=a.student_id AND l.guardian_id=a.guardian_id AND l.relationship=a.relationship
 AND l.status IN ('pending','verified','active') AND st.school_id=a.school_id AND st.status<>'merged'
 AND s.status='active' AND g.status='active' AND i.school_id=a.school_id AND i.guardian_id=a.guardian_id
 AND i.user_id=a.parent_user_id AND m.status='active' AND m.user_id=a.parent_user_id AND u.status='active'
 AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds')
 AND l.effective_from<=(clock_timestamp() AT TIME ZONE s.calendar_timezone)::date
 AND (l.effective_to IS NULL OR l.effective_to>=((clock_timestamp()+interval '30 seconds') AT TIME ZONE s.calendar_timezone)::date)
 AND b.membership_id=member AND b.revoked_at IS NULL AND b.effective_from<=clock_timestamp()
 AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds')
 AND r.status='active' AND r.template_key='guardian' AND scope.kind='school' AND scope.school_id=s.id
 ORDER BY a.approved_at DESC,a.id DESC LIMIT 1;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_purpose_source(uuid,uuid,uuid,text) FROM PUBLIC;

ALTER FUNCTION app.guardian_portal_children_source(uuid,uuid,uuid) RENAME TO guardian_portal_children_source_independent;
CREATE FUNCTION app.guardian_portal_children_source(tenant uuid,member uuid,student_filter uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE old_rows jsonb; mvp_rows jsonb;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text THEN RAISE EXCEPTION 'Invalid tenant context' USING ERRCODE='P0404';END IF;
 old_rows:=app.guardian_portal_children_source_independent(tenant,member,student_filter);
 SELECT coalesce(jsonb_agg(to_jsonb(source)),'[]'::jsonb) INTO mvp_rows FROM (
  SELECT st.id,st.school_id,coalesce(nullif(st.preferred_name,''),st.legal_name) AS display_name,
   st.version AS student_version,l.id AS link_id,l.version AS link_version,
   a.id AS grant_id,a.version AS grant_version,a.version AS access_version,a.id AS binding_id,a.version AS binding_version
  FROM app.guardian_admin_approvals a JOIN app.guardian_links l ON l.tenant_id=a.tenant_id AND l.id=a.guardian_link_id
  JOIN app.students st ON st.tenant_id=a.tenant_id AND st.id=a.student_id
  WHERE a.tenant_id=tenant AND a.parent_membership_id=member AND a.status='active'
  AND (student_filter IS NULL OR st.id=student_filter)
  AND app.guardian_purpose_source(tenant,member,st.id,'academic') IS NOT NULL
  ORDER BY st.id,a.id LIMIT 1001
 ) source;
 RETURN coalesce(old_rows,'[]'::jsonb)||mvp_rows;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_portal_children_source(uuid,uuid,uuid) FROM PUBLIC;

DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='myschool_runtime') THEN
  GRANT EXECUTE ON FUNCTION app.school_parent_relationship_context(text,uuid,uuid),
   app.school_parent_relationship_decide(text,uuid,uuid,uuid,integer,text,uuid),
   app.guardian_portal_children_source(uuid,uuid,uuid) TO myschool_runtime;
 END IF;
END $$;
