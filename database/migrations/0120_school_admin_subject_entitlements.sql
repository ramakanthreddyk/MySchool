-- Restore subject capabilities and permissions for existing school-plan tenants.
WITH active_plan AS (
 SELECT DISTINCT ON (g.tenant_id) g.tenant_id,g.subscription_item_id
 FROM app.entitlement_grants g
 JOIN app.capability_definitions d ON d.id=g.capability_id
 WHERE d.key='tenancy.schools.create' AND g.school_id IS NULL
  AND g.state IN ('trial','active','grace') AND g.effective_from<=clock_timestamp()
  AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp())
 ORDER BY g.tenant_id,g.effective_from DESC,g.id
)
INSERT INTO app.entitlement_grants(
 tenant_id,subscription_item_id,capability_id,school_id,effective_from,effective_to,
 state,limits,entitlement_version)
SELECT p.tenant_id,p.subscription_item_id,d.id,NULL,clock_timestamp(),NULL,
 'active','{"schema_version":1,"kind":"manifest","entries":[]}'::jsonb,1
FROM active_plan p
JOIN app.capability_definitions d ON d.key=ANY(ARRAY[
 'academic-structure.subjects.list','academic-structure.subjects.view',
 'academic-structure.subjects.create','academic-structure.subjects.edit'
]::text[])
WHERE NOT EXISTS(
 SELECT 1 FROM app.entitlement_grants current
 WHERE current.tenant_id=p.tenant_id AND current.capability_id=d.id AND current.school_id IS NULL
  AND current.state IN ('trial','active','grace') AND current.effective_from<=clock_timestamp()
  AND (current.effective_to IS NULL OR current.effective_to>clock_timestamp())
);

INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
SELECT r.tenant_id,r.id,p.id,'allow'
FROM app.roles r
JOIN app.tenant_access_profiles profile ON profile.tenant_id=r.tenant_id
JOIN app.permissions p ON p.key=ANY(ARRAY['subjects.list','subjects.view','subjects.create','subjects.edit']::text[])
WHERE r.template_key='owner' AND r.status='active' AND profile.profile_key='complete'
ON CONFLICT DO NOTHING;

WITH required(key) AS (
 VALUES ('subjects.list'),('subjects.view'),('subjects.create'),('subjects.edit')
)
UPDATE app.roles r
SET permission_ceiling=jsonb_set(
 r.permission_ceiling,'{entries}',
 r.permission_ceiling->'entries'||COALESCE((
  SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',required.key))
  FROM required
  WHERE NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') entry
   WHERE entry->>'key'='permission' AND entry->>'text'=required.key
  )
 ),'[]'::jsonb)),
 version=version+1,updated_at=clock_timestamp()
WHERE r.template_key='owner' AND r.status='active'
 AND EXISTS(SELECT 1 FROM app.tenant_access_profiles profile WHERE profile.tenant_id=r.tenant_id AND profile.profile_key='complete')
 AND EXISTS(
  SELECT 1 FROM required
  WHERE NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') entry
   WHERE entry->>'key'='permission' AND entry->>'text'=required.key
  )
 );

UPDATE app.tenant_memberships m
SET access_version=access_version+1,updated_at=clock_timestamp()
WHERE EXISTS(
 SELECT 1 FROM app.role_bindings b
 JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 WHERE b.tenant_id=m.tenant_id AND b.membership_id=m.id AND b.revoked_at IS NULL
  AND r.template_key='owner' AND r.status='active'
);
