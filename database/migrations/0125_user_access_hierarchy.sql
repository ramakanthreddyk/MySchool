-- Track which level suspended a membership so a lower administrator cannot undo it.
CREATE TABLE app.managed_membership_suspensions (
 tenant_id uuid NOT NULL,
 membership_id uuid NOT NULL,
 membership_version integer NOT NULL CHECK (membership_version > 0),
 authority_level integer NOT NULL CHECK (authority_level BETWEEN 1 AND 3),
 school_id uuid,
 PRIMARY KEY (tenant_id,membership_id),
 FOREIGN KEY (tenant_id,membership_id) REFERENCES app.tenant_memberships(tenant_id,id) ON DELETE CASCADE,
 FOREIGN KEY (tenant_id,school_id) REFERENCES app.schools(tenant_id,id),
 CHECK ((authority_level=1)=(school_id IS NOT NULL))
);
ALTER TABLE app.managed_membership_suspensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.managed_membership_suspensions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.managed_membership_suspensions
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);

CREATE FUNCTION app.user_access_admin(p_token text,p_tenant uuid,p_school uuid,p_platform boolean)
RETURNS TABLE (actor_id uuid,operator_binding_id uuid,authority_level integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb;
BEGIN
 IF p_platform THEN
  SELECT p.actor_id,p.operator_binding_id INTO actor_id,operator_binding_id FROM app.platform_access_operator(p_token) p;
  authority_level:=3;
  PERFORM set_config('app.tenant_id',p_tenant::text,true);
 ELSE
  actor:=app.lock_setup_authority(p_token,p_tenant);
  actor_id:=(actor->>'user_id')::uuid;
  IF actor->>'organisation_status'<>'active' OR actor->>'auth_level' NOT IN ('basic','mfa','strong') THEN
   RAISE EXCEPTION 'Current administrator required' USING ERRCODE='42501';
  END IF;
  SELECT max(CASE WHEN r.template_key='owner' AND s.kind='organisation' THEN 2
                  WHEN r.template_key='school_admin' AND s.kind='school' AND s.school_id=p_school THEN 1 END)
  INTO authority_level
  FROM app.role_bindings b JOIN app.roles r ON (r.tenant_id,r.id)=(b.tenant_id,b.role_id)
  JOIN app.scope_bindings s ON (s.tenant_id,s.id)=(b.tenant_id,b.scope_id)
  WHERE b.tenant_id=p_tenant AND b.membership_id=(actor->>'membership_id')::uuid AND r.status='active'
    AND b.revoked_at IS NULL AND b.effective_from<=clock_timestamp()
    AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds');
  IF authority_level IS NULL OR EXISTS (
   SELECT 1 FROM app.role_bindings b JOIN app.roles r ON (r.tenant_id,r.id)=(b.tenant_id,b.role_id)
   JOIN app.scope_bindings s ON (s.tenant_id,s.id)=(b.tenant_id,b.scope_id)
   JOIN app.role_permissions rp ON (rp.tenant_id,rp.role_id)=(r.tenant_id,r.id)
   JOIN app.permissions p ON p.id=rp.permission_id
   WHERE b.tenant_id=p_tenant AND b.membership_id=(actor->>'membership_id')::uuid AND r.status='active'
    AND b.revoked_at IS NULL AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp())
    AND rp.effect='deny' AND p.key IN ('tenant_memberships.view','tenant_memberships.edit','tenant_memberships.suspend')
    AND (s.kind='organisation' OR p_school IS NULL OR s.school_id=p_school)
  ) THEN RAISE EXCEPTION 'Administrator scope unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM app.organisations o WHERE o.id=p_tenant)
 OR p_school IS NOT NULL AND NOT EXISTS (SELECT 1 FROM app.schools s WHERE s.tenant_id=p_tenant AND s.id=p_school) THEN
  RAISE EXCEPTION 'Scope unavailable' USING ERRCODE='P0404';
 END IF;
 RETURN NEXT;
END; $$;
REVOKE ALL ON FUNCTION app.user_access_admin(text,uuid,uuid,boolean) FROM PUBLIC;

-- Use one projection for the displayed actions and the write guard. Include future assignments in the scope check.
CREATE FUNCTION app.user_access_members(p_tenant uuid,p_school uuid,p_level integer,p_actor uuid,p_target uuid DEFAULT NULL)
RETURNS TABLE (id uuid,display_name text,status text,user_status text,version integer,roles text[],schools text[],action text)
LANGUAGE sql STABLE SET search_path=pg_catalog,app AS $$
 WITH bindings AS (
  SELECT b.membership_id,r.name,r.template_key,s.kind,s.school_id,(b.effective_from<=now() AND r.status='active') AS current_role
  FROM app.role_bindings b JOIN app.roles r ON (r.tenant_id,r.id)=(b.tenant_id,b.role_id)
  JOIN app.scope_bindings s ON (s.tenant_id,s.id)=(b.tenant_id,b.scope_id)
  WHERE b.tenant_id=p_tenant AND b.revoked_at IS NULL AND (b.effective_to IS NULL OR b.effective_to>now())
 ), school_links AS (
  SELECT membership_id,school_id FROM bindings WHERE kind IN ('school','campus') AND school_id IS NOT NULL
  UNION SELECT i.membership_id,i.school_id FROM app.school_local_account_issues i WHERE i.tenant_id=p_tenant
  UNION SELECT i.membership_id,i.school_id FROM app.parent_local_account_issues i WHERE i.tenant_id=p_tenant
 )
 SELECT m.id,u.display_name,m.status,u.status,m.version,
  ARRAY(SELECT DISTINCT b.name FROM bindings b WHERE b.membership_id=m.id AND b.current_role
    AND (p_school IS NULL OR p_level>1 OR b.school_id=p_school) ORDER BY b.name),
  ARRAY(SELECT DISTINCT s.name FROM school_links l JOIN app.schools s ON s.tenant_id=p_tenant AND s.id=l.school_id
    WHERE l.membership_id=m.id AND (p_level>1 OR l.school_id=p_school) ORDER BY s.name),
  CASE WHEN u.id<>p_actor AND u.status='active' AND m.effective_from<=now()
    AND (m.effective_to IS NULL OR m.effective_to>now())
    AND NOT EXISTS (SELECT 1 FROM app.platform_operator_bindings p WHERE p.user_id=u.id AND (p.effective_to IS NULL OR p.effective_to>now()))
    AND NOT EXISTS (SELECT 1 FROM bindings b WHERE b.membership_id=m.id AND b.template_key='owner')
    AND (p_level>1 OR (
      NOT EXISTS (SELECT 1 FROM school_links l WHERE l.membership_id=m.id AND l.school_id<>p_school)
      AND NOT EXISTS (SELECT 1 FROM bindings b WHERE b.membership_id=m.id AND (b.kind NOT IN ('school','campus') OR b.school_id IS DISTINCT FROM p_school
       OR b.template_key NOT IN ('teacher','guardian','registrar','academic_head','attendance_admin','finance_admin','cashier','reconciler')))
    )) THEN
     CASE WHEN m.status='active' THEN 'suspend'
          WHEN m.status='suspended' AND hold.membership_version=m.version AND hold.authority_level<=p_level
           AND (p_level>1 OR hold.school_id=p_school) THEN 'restore' END
  END
 FROM app.tenant_memberships m JOIN app.users u ON u.id=m.user_id
 LEFT JOIN app.managed_membership_suspensions hold ON (hold.tenant_id,hold.membership_id)=(m.tenant_id,m.id)
 WHERE m.tenant_id=p_tenant AND (p_target IS NULL OR m.id=p_target)
  AND (p_school IS NULL OR EXISTS (SELECT 1 FROM school_links l WHERE l.membership_id=m.id AND l.school_id=p_school));
$$;
REVOKE ALL ON FUNCTION app.user_access_members(uuid,uuid,integer,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION app.user_access_directory(p_token text,p_tenant uuid,p_school uuid,p_platform boolean,p_query text,p_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor record; result jsonb;
BEGIN
 SELECT * INTO actor FROM app.user_access_admin(p_token,p_tenant,p_school,p_platform);
 IF p_query IS NULL OR length(p_query)>100 OR p_offset IS NULL OR p_offset<0 THEN
  RAISE EXCEPTION 'Invalid directory parameters' USING ERRCODE='22023';
 END IF;
 WITH matching AS (
  SELECT * FROM app.user_access_members(p_tenant,p_school,actor.authority_level,actor.actor_id) m
  WHERE p_query='' OR position(lower(p_query) IN lower(concat_ws(' ',m.display_name,array_to_string(m.roles,' '))))>0
 ), page AS (
  SELECT * FROM matching ORDER BY lower(display_name),id LIMIT 25 OFFSET p_offset
 )
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY lower(display_name),id) FROM page),'[]'::jsonb),
    'total',(SELECT count(*) FROM matching)) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION app.user_access_directory(text,uuid,uuid,boolean,text,integer) FROM PUBLIC;

CREATE FUNCTION app.user_access_set(p_token text,p_tenant uuid,p_school uuid,p_platform boolean,p_target uuid,p_version integer,p_action text)
RETURNS TABLE (id uuid,status text,version integer,operator_binding_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor record; target record;
BEGIN
 SELECT * INTO actor FROM app.user_access_admin(p_token,p_tenant,p_school,p_platform);
 IF p_action IS NULL OR p_action NOT IN ('suspend','restore') OR p_version IS NULL OR p_version<1 THEN
  RAISE EXCEPTION 'Invalid membership decision' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM app.tenant_memberships m WHERE m.tenant_id=p_tenant AND m.id=p_target FOR UPDATE;
 SELECT * INTO target FROM app.user_access_members(p_tenant,p_school,actor.authority_level,actor.actor_id,p_target);
 IF NOT FOUND THEN RAISE EXCEPTION 'Membership unavailable' USING ERRCODE='P0404'; END IF;
 IF target.version<>p_version THEN RAISE EXCEPTION 'Membership changed' USING ERRCODE='P0412'; END IF;
 IF target.action IS DISTINCT FROM p_action THEN RAISE EXCEPTION 'Membership action unavailable' USING ERRCODE='42501'; END IF;
 UPDATE app.tenant_memberships m SET status=CASE WHEN p_action='suspend' THEN 'suspended' ELSE 'active' END,
   version=m.version+1,access_version=m.access_version+1,updated_at=clock_timestamp()
 WHERE m.tenant_id=p_tenant AND m.id=p_target RETURNING m.id,m.status,m.version INTO id,status,version;
 IF p_action='suspend' THEN
  INSERT INTO app.managed_membership_suspensions(tenant_id,membership_id,membership_version,authority_level,school_id)
  VALUES (p_tenant,p_target,version,actor.authority_level,CASE WHEN actor.authority_level=1 THEN p_school END)
  ON CONFLICT (tenant_id,membership_id) DO UPDATE SET membership_version=EXCLUDED.membership_version,
     authority_level=EXCLUDED.authority_level,school_id=EXCLUDED.school_id;
 ELSE
  DELETE FROM app.managed_membership_suspensions h WHERE h.tenant_id=p_tenant AND h.membership_id=p_target;
 END IF;
 operator_binding_id:=actor.operator_binding_id;
 RETURN NEXT;
END; $$;
REVOKE ALL ON FUNCTION app.user_access_set(text,uuid,uuid,boolean,uuid,integer,text) FROM PUBLIC;

-- Existing runtime roles retain only execution of the two guarded entry points.
DO $$ DECLARE principal record; BEGIN
 FOR principal IN SELECT DISTINCT r.rolname FROM pg_proc p
  CROSS JOIN LATERAL aclexplode(p.proacl) a JOIN pg_roles r ON r.oid=a.grantee
  WHERE p.oid='app.platform_organisation_directory(text)'::regprocedure AND a.privilege_type='EXECUTE' LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION app.user_access_directory(text,uuid,uuid,boolean,text,integer),app.user_access_set(text,uuid,uuid,boolean,uuid,integer,text) TO %I',principal.rolname);
 END LOOP;
END $$;
