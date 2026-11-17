-- A school owner may issue a local Parent login with only the existing guardian portal role.
-- The role alone releases no child: guardian account, link and purpose owners remain mandatory.
CREATE TABLE app.parent_local_account_issues (
 tenant_id uuid NOT NULL,
 school_id uuid NOT NULL,
 guardian_id uuid NOT NULL,
 membership_id uuid NOT NULL,
 user_id uuid NOT NULL,
 issuer_membership_id uuid NOT NULL,
 role_binding_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id,membership_id),
 FOREIGN KEY (tenant_id,school_id) REFERENCES app.schools(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,guardian_id) REFERENCES app.guardians(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,membership_id) REFERENCES app.tenant_memberships(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (user_id) REFERENCES app.users(id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,issuer_membership_id) REFERENCES app.tenant_memberships(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,role_binding_id) REFERENCES app.role_bindings(tenant_id,id) ON DELETE RESTRICT
);
ALTER TABLE app.parent_local_account_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.parent_local_account_issues FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.parent_local_account_issues
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);

CREATE FUNCTION app.school_assign_parent_portal_role(session_token text,tenant uuid,school uuid,guardian uuid,member uuid)
RETURNS TABLE(binding_id uuid,created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; issue app.school_local_account_issues%ROWTYPE; role_id uuid; scope_id uuid; current_binding uuid; prior app.parent_local_account_issues%ROWTYPE; other_count integer;
BEGIN
 IF tenant IS NULL OR school IS NULL OR guardian IS NULL OR member IS NULL THEN RAISE EXCEPTION 'Invalid Parent issue request' USING ERRCODE='22023';END IF;
 actor:=app.lock_setup_authority(session_token,tenant);
 IF actor->>'organisation_status'<>'active' OR actor->>'auth_level' NOT IN ('basic','mfa','strong') THEN RAISE EXCEPTION 'Current owner required' USING ERRCODE='42501';END IF;
 SELECT * INTO issue FROM app.school_local_account_issues i WHERE i.tenant_id=tenant AND i.school_id=school AND i.membership_id=member AND i.issuer_membership_id=(actor->>'membership_id')::uuid FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Issued account unavailable' USING ERRCODE='P0404';END IF;
 PERFORM 1 FROM app.schools s JOIN app.guardians g ON g.tenant_id=s.tenant_id AND g.id=guardian
 WHERE s.tenant_id=tenant AND s.id=school AND s.status='active' AND g.status='active' FOR SHARE OF s,g;
 IF NOT FOUND THEN RAISE EXCEPTION 'School or guardian unavailable' USING ERRCODE='P0404';END IF;
 SELECT r.id INTO role_id FROM app.roles r WHERE r.tenant_id=tenant AND r.template_key='guardian' AND r.status='active'
 AND EXISTS(SELECT 1 FROM app.role_permissions rp JOIN app.permissions p ON p.id=rp.permission_id WHERE rp.tenant_id=tenant AND rp.role_id=r.id AND rp.effect='allow' AND p.key='portal.children')
 AND NOT EXISTS(SELECT 1 FROM app.role_permissions rp JOIN app.permissions p ON p.id=rp.permission_id WHERE rp.tenant_id=tenant AND rp.role_id=r.id AND rp.effect='allow' AND p.key NOT IN ('portal.children','portal.attendance','portal.results','portal.notices','portal.balances'))
 ORDER BY r.id LIMIT 1;
 IF role_id IS NULL THEN RAISE EXCEPTION 'Parent portal role unavailable' USING ERRCODE='P0404';END IF;
 SELECT s.id INTO scope_id FROM app.scope_bindings s WHERE s.tenant_id=tenant AND s.kind='school' AND s.school_id=school ORDER BY s.id LIMIT 1;
 IF scope_id IS NULL THEN INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES(tenant,'school',school) RETURNING id INTO scope_id;END IF;
 SELECT * INTO prior FROM app.parent_local_account_issues WHERE tenant_id=tenant AND membership_id=member FOR UPDATE;
 IF FOUND THEN
  IF prior.school_id<>school OR prior.guardian_id<>guardian OR prior.user_id<>issue.user_id OR prior.issuer_membership_id<>issue.issuer_membership_id THEN RAISE EXCEPTION 'Changed Parent issue' USING ERRCODE='P0001';END IF;
  RETURN QUERY SELECT prior.role_binding_id,false;RETURN;
 END IF;
 SELECT count(*) INTO other_count FROM app.role_bindings b WHERE b.tenant_id=tenant AND b.membership_id=member AND b.revoked_at IS NULL;
 IF other_count<>0 THEN RAISE EXCEPTION 'Issued Parent already has access' USING ERRCODE='23514';END IF;
 INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id)
 VALUES(tenant,member,role_id,scope_id,clock_timestamp(),(actor->>'user_id')::uuid) RETURNING id INTO current_binding;
 INSERT INTO app.parent_local_account_issues(tenant_id,school_id,guardian_id,membership_id,user_id,issuer_membership_id,role_binding_id)
 VALUES(tenant,school,guardian,member,issue.user_id,issue.issuer_membership_id,current_binding);
 RETURN QUERY SELECT current_binding,true;
END; $$;
REVOKE ALL ON FUNCTION app.school_assign_parent_portal_role(text,uuid,uuid,uuid,uuid) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='myschool_runtime') THEN
  GRANT EXECUTE ON FUNCTION app.school_assign_parent_portal_role(text,uuid,uuid,uuid,uuid) TO myschool_runtime;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='identity_runtime') THEN
  GRANT EXECUTE ON FUNCTION app.school_assign_parent_portal_role(text,uuid,uuid,uuid,uuid) TO identity_runtime;
 END IF;
END $$;
