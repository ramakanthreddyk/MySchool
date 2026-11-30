-- Reconcile existing school-admin owner roles with subject capabilities already supplied by school plans.
INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
SELECT r.tenant_id,r.id,p.id,'allow'
FROM app.roles r
JOIN app.permissions p ON p.key=ANY(ARRAY['subjects.list','subjects.view','subjects.create','subjects.edit']::text[])
WHERE r.template_key='owner' AND r.status='active'
 AND EXISTS(
  SELECT 1 FROM app.entitlement_grants g
  JOIN app.capability_definitions d ON d.id=g.capability_id
  WHERE g.tenant_id=r.tenant_id AND g.school_id IS NULL
   AND g.state IN ('trial','active','grace') AND g.effective_from<=clock_timestamp()
   AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp())
   AND d.key='academic-structure.'||p.key
 )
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
  AND EXISTS(
   SELECT 1 FROM app.entitlement_grants g
   JOIN app.capability_definitions d ON d.id=g.capability_id
   WHERE g.tenant_id=r.tenant_id AND g.school_id IS NULL
    AND g.state IN ('trial','active','grace') AND g.effective_from<=clock_timestamp()
    AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp())
    AND d.key='academic-structure.'||required.key
  )
 ),'[]'::jsonb)),
 version=version+1,updated_at=clock_timestamp()
WHERE r.template_key='owner' AND r.status='active'
 AND EXISTS(
  SELECT 1 FROM required
  WHERE NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') entry
   WHERE entry->>'key'='permission' AND entry->>'text'=required.key
  )
  AND EXISTS(
   SELECT 1 FROM app.entitlement_grants g
   JOIN app.capability_definitions d ON d.id=g.capability_id
   WHERE g.tenant_id=r.tenant_id AND g.school_id IS NULL
    AND g.state IN ('trial','active','grace') AND g.effective_from<=clock_timestamp()
    AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp())
    AND d.key='academic-structure.'||required.key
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
