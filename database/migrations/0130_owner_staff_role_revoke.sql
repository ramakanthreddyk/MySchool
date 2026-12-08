-- Complete-profile owners create and review school staff access, so their existing
-- owner role must also be able to revoke the same scoped role assignments.
INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
SELECT r.tenant_id,r.id,p.id,'allow'
FROM app.roles r
JOIN app.tenant_access_profiles profile ON profile.tenant_id=r.tenant_id AND profile.profile_key='complete'
JOIN app.permissions p ON p.key='role_bindings.revoke'
WHERE r.template_key='owner' AND r.status='active'
ON CONFLICT DO NOTHING;

UPDATE app.roles r
SET permission_ceiling=jsonb_set(
 r.permission_ceiling,'{entries}',
 r.permission_ceiling->'entries'||jsonb_build_array(jsonb_build_object('key','permission','value_type','text','text','role_bindings.revoke'))
),
version=version+1,updated_at=clock_timestamp()
WHERE r.template_key='owner' AND r.status='active'
 AND EXISTS(SELECT 1 FROM app.tenant_access_profiles profile WHERE profile.tenant_id=r.tenant_id AND profile.profile_key='complete')
 AND NOT EXISTS(
  SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') entry
  WHERE entry->>'key'='permission' AND entry->>'text'='role_bindings.revoke'
 );

UPDATE app.tenant_memberships m
SET access_version=access_version+1,updated_at=clock_timestamp()
WHERE EXISTS(
 SELECT 1 FROM app.role_bindings b
 JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 WHERE b.tenant_id=m.tenant_id AND b.membership_id=m.id AND b.revoked_at IS NULL
  AND r.template_key='owner' AND r.status='active'
  AND EXISTS(SELECT 1 FROM app.tenant_access_profiles profile WHERE profile.tenant_id=r.tenant_id AND profile.profile_key='complete')
);
