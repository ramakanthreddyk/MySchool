-- Reconcile the bounded guardian role required by the supported Parent-login provisioner.
INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling)
SELECT p.tenant_id,'School Parent','guardian','active',
 jsonb_build_object('schema_version',1,'kind','manifest','entries',
  (SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k))
   FROM unnest(ARRAY['portal.children','portal.attendance','portal.results','portal.notices','portal.balances']::text[]) k)
  ||jsonb_build_array(jsonb_build_object('key','scope_kind','value_type','text','text','school')))
FROM app.tenant_access_profiles p
WHERE p.profile_key='complete'
ON CONFLICT (tenant_id,name) DO UPDATE
SET template_key='guardian',status='active',permission_ceiling=EXCLUDED.permission_ceiling,
 version=app.roles.version+1,updated_at=clock_timestamp();

INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
SELECT r.tenant_id,r.id,p.id,'allow'
FROM app.roles r
JOIN app.tenant_access_profiles profile ON profile.tenant_id=r.tenant_id AND profile.profile_key='complete'
JOIN app.permissions p ON p.key=ANY(ARRAY[
 'portal.children','portal.attendance','portal.results','portal.notices','portal.balances'
]::text[])
WHERE r.name='School Parent' AND r.template_key='guardian' AND r.status='active'
ON CONFLICT DO NOTHING;
