-- Move finance authority from the ineligible owner template into a bounded finance-admin role.
WITH owner_finance AS (
 SELECT DISTINCT r.tenant_id,r.id
 FROM app.roles r
 JOIN app.tenant_access_profiles p ON p.tenant_id=r.tenant_id AND p.profile_key='complete'
 WHERE r.template_key='owner' AND r.status='active'
), needed AS (
 SELECT unnest(ARRAY[
  'fee_items.list','fee_items.view','fee_items.create',
  'fee_assignments.list','fee_assignments.view','fee_assignments.create',
  'student_charges.list','student_charges.view',
  'fee_payments.list','fee_payments.view','fee_payments.record'
 ]::text[]) AS key
)
DELETE FROM app.role_permissions rp
USING owner_finance o, app.permissions p, needed n
WHERE rp.tenant_id=o.tenant_id AND rp.role_id=o.id AND rp.permission_id=p.id AND p.key=n.key;

UPDATE app.roles r
SET permission_ceiling=jsonb_set(
 r.permission_ceiling,'{entries}',
 COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements(r.permission_ceiling->'entries') e
  WHERE NOT (e->>'key'='permission' AND e->>'text'=ANY(ARRAY[
   'fee_items.list','fee_items.view','fee_items.create',
   'fee_assignments.list','fee_assignments.view','fee_assignments.create',
   'student_charges.list','student_charges.view',
   'fee_payments.list','fee_payments.view','fee_payments.record'
  ]::text[]))),'[]'::jsonb)),
 version=version+1,updated_at=clock_timestamp()
WHERE r.template_key='owner' AND r.status='active'
 AND EXISTS(SELECT 1 FROM app.tenant_access_profiles p WHERE p.tenant_id=r.tenant_id AND p.profile_key='complete')
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e
  WHERE e->>'key'='permission' AND e->>'text'=ANY(ARRAY[
   'fee_items.list','fee_items.view','fee_items.create',
   'fee_assignments.list','fee_assignments.view','fee_assignments.create',
   'student_charges.list','student_charges.view',
   'fee_payments.list','fee_payments.view','fee_payments.record'
  ]::text[]));

INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling)
SELECT p.tenant_id,'School Finance Admin','finance_admin','active',
 jsonb_build_object('schema_version',1,'kind','manifest','entries',
  (SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k))
   FROM unnest(ARRAY[
    'fee_items.list','fee_items.view','fee_items.create',
    'fee_assignments.list','fee_assignments.view','fee_assignments.create',
    'student_charges.list','student_charges.view',
    'fee_payments.list','fee_payments.view','fee_payments.record'
   ]::text[]) k)
  ||jsonb_build_array(jsonb_build_object('key','scope_kind','value_type','text','text','school')))
FROM app.tenant_access_profiles p
WHERE p.profile_key='complete'
ON CONFLICT (tenant_id,name) DO UPDATE
SET template_key='finance_admin',status='active',
 permission_ceiling=EXCLUDED.permission_ceiling,version=app.roles.version+1,updated_at=clock_timestamp();

INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
SELECT r.tenant_id,r.id,p.id,'allow'
FROM app.roles r
JOIN app.permissions p ON p.key=ANY(ARRAY[
 'fee_items.list','fee_items.view','fee_items.create',
 'fee_assignments.list','fee_assignments.view','fee_assignments.create',
 'student_charges.list','student_charges.view',
 'fee_payments.list','fee_payments.view','fee_payments.record'
]::text[])
WHERE r.name='School Finance Admin' AND r.template_key='finance_admin' AND r.status='active'
ON CONFLICT DO NOTHING;

INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id)
SELECT b.tenant_id,b.membership_id,finance.id,school_scope.id,clock_timestamp(),m.user_id
FROM app.role_bindings b
JOIN app.roles owner_role ON owner_role.tenant_id=b.tenant_id AND owner_role.id=b.role_id
JOIN app.scope_bindings owner_scope ON owner_scope.tenant_id=b.tenant_id AND owner_scope.id=b.scope_id
JOIN app.tenant_memberships m ON m.tenant_id=b.tenant_id AND m.id=b.membership_id
JOIN app.roles finance ON finance.tenant_id=b.tenant_id AND finance.name='School Finance Admin'
 AND finance.template_key='finance_admin' AND finance.status='active'
JOIN app.scope_bindings school_scope ON school_scope.tenant_id=b.tenant_id AND school_scope.kind='school'
 AND (owner_scope.kind='organisation' OR owner_scope.kind='school' AND owner_scope.school_id=school_scope.school_id)
WHERE owner_role.template_key='owner' AND owner_role.status='active'
 AND b.revoked_at IS NULL AND b.effective_from<=clock_timestamp()
 AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp())
ON CONFLICT DO NOTHING;

UPDATE app.tenant_memberships m SET access_version=access_version+1,updated_at=clock_timestamp()
WHERE EXISTS(
 SELECT 1 FROM app.role_bindings b JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 WHERE b.tenant_id=m.tenant_id AND b.membership_id=m.id AND b.revoked_at IS NULL
  AND r.name='School Finance Admin' AND r.template_key='finance_admin'
);

CREATE OR REPLACE FUNCTION app.grant_school_creator(requested_tenant uuid, creator_membership uuid, new_school uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE member app.tenant_memberships%ROWTYPE; org_role app.roles%ROWTYPE; school_role uuid; finance_role uuid; scope uuid;
BEGIN
 SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=requested_tenant AND id=creator_membership FOR UPDATE;
 IF member.id IS NULL OR member.status<>'active' OR member.effective_from>now() THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app.schools WHERE tenant_id=requested_tenant AND id=new_school) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;

 SELECT r.* INTO org_role FROM app.role_bindings b
 JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id
 WHERE b.tenant_id=requested_tenant AND b.membership_id=creator_membership AND b.revoked_at IS NULL
 AND b.effective_from<=now() AND (b.effective_to IS NULL OR b.effective_to>now())
 AND s.kind='organisation' AND r.template_key='owner' AND r.status='active'
 ORDER BY r.id LIMIT 1;
 IF org_role.id IS NULL THEN RAISE EXCEPTION 'Organisation owner authority required' USING ERRCODE='42501'; END IF;

 SELECT id INTO school_role FROM app.roles WHERE tenant_id=requested_tenant AND name='School owner (school-scoped)';
 IF school_role IS NULL THEN
  INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling)
  VALUES(requested_tenant,'School owner (school-scoped)','owner','active',
   jsonb_build_object('schema_version',1,'kind','manifest','entries',
    (SELECT jsonb_agg(CASE WHEN e->>'key'='scope_kind' THEN jsonb_build_object('key','scope_kind','value_type','text','text','school') ELSE e END)
     FROM jsonb_array_elements(org_role.permission_ceiling->'entries') e)))
  RETURNING id INTO school_role;
  INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
  SELECT requested_tenant,school_role,rp.permission_id,rp.effect FROM app.role_permissions rp
  WHERE rp.tenant_id=requested_tenant AND rp.role_id=org_role.id;
 END IF;

 SELECT id INTO scope FROM app.scope_bindings WHERE tenant_id=requested_tenant AND kind='school' AND school_id=new_school ORDER BY id LIMIT 1;
 IF scope IS NULL THEN
  INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES(requested_tenant,'school',new_school) RETURNING id INTO scope;
 END IF;

 IF NOT EXISTS(SELECT 1 FROM app.role_bindings b WHERE b.tenant_id=requested_tenant AND b.membership_id=creator_membership
  AND b.role_id=school_role AND b.scope_id=scope AND b.revoked_at IS NULL) THEN
  INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id)
  VALUES(requested_tenant,creator_membership,school_role,scope,now(),member.user_id);
 END IF;

 IF EXISTS(SELECT 1 FROM app.tenant_access_profiles p WHERE p.tenant_id=requested_tenant AND p.profile_key='complete') THEN
  SELECT id INTO finance_role FROM app.roles
   WHERE tenant_id=requested_tenant AND name='School Finance Admin' AND template_key='finance_admin' AND status='active';
  IF finance_role IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM app.role_bindings b WHERE b.tenant_id=requested_tenant AND b.membership_id=creator_membership
    AND b.role_id=finance_role AND b.scope_id=scope AND b.revoked_at IS NULL) THEN
   INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id)
   VALUES(requested_tenant,creator_membership,finance_role,scope,now(),member.user_id);
  END IF;
 END IF;

 UPDATE app.tenant_memberships SET access_version=access_version+1,version=version+1,updated_at=clock_timestamp()
 WHERE tenant_id=requested_tenant AND id=creator_membership;
END; $$;
REVOKE ALL ON FUNCTION app.grant_school_creator(uuid,uuid,uuid) FROM PUBLIC;
