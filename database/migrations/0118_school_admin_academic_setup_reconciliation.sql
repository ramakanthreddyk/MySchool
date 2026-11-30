-- Reconcile existing school-admin owner roles with the academic setup capabilities provisioned by school plans.
WITH required_permissions(key) AS (
 VALUES
  ('campuses.list'),('campuses.view'),('campuses.create'),('campuses.edit'),
  ('academic_years.list'),('academic_years.view'),('academic_years.create'),('academic_years.edit'),('academic_years.activate'),
  ('terms.list'),('terms.view'),('terms.create'),('terms.edit'),
  ('programmes.list'),('programmes.view'),('programmes.create'),('programmes.edit'),
  ('grades.list'),('grades.view'),('grades.create'),('grades.edit'),
  ('sections.list'),('sections.view'),('sections.create'),('sections.edit')
)
INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
SELECT r.tenant_id,r.id,p.id,'allow'
FROM app.roles r
JOIN app.permissions p ON p.key IN (SELECT key FROM required_permissions)
WHERE r.template_key='owner' AND r.status='active'
 AND EXISTS(
  SELECT 1
  FROM app.entitlement_grants g
  JOIN app.capability_definitions d ON d.id=g.capability_id
  WHERE g.tenant_id=r.tenant_id AND g.school_id IS NULL
   AND g.state IN ('trial','active','grace') AND g.effective_from<=clock_timestamp()
   AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp())
   AND d.key=CASE p.key
    WHEN 'campuses.list' THEN 'tenancy.campuses.list'
    WHEN 'campuses.view' THEN 'tenancy.campuses.view'
    WHEN 'campuses.create' THEN 'tenancy.campuses.create'
    WHEN 'campuses.edit' THEN 'tenancy.campuses.edit'
    WHEN 'academic_years.activate' THEN 'academic-structure.academic_years.activate'
    ELSE 'academic-structure.'||p.key
   END
 )
ON CONFLICT DO NOTHING;

WITH required_permissions(key) AS (
 VALUES
  ('campuses.list'),('campuses.view'),('campuses.create'),('campuses.edit'),
  ('academic_years.list'),('academic_years.view'),('academic_years.create'),('academic_years.edit'),('academic_years.activate'),
  ('terms.list'),('terms.view'),('terms.create'),('terms.edit'),
  ('programmes.list'),('programmes.view'),('programmes.create'),('programmes.edit'),
  ('grades.list'),('grades.view'),('grades.create'),('grades.edit'),
  ('sections.list'),('sections.view'),('sections.create'),('sections.edit')
)
UPDATE app.roles r
SET permission_ceiling=jsonb_set(
 r.permission_ceiling,'{entries}',
 r.permission_ceiling->'entries'||COALESCE((
  SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',required.key))
  FROM required_permissions required
  WHERE NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') entry
   WHERE entry->>'key'='permission' AND entry->>'text'=required.key
  )
  AND EXISTS(
   SELECT 1
   FROM app.entitlement_grants g
   JOIN app.capability_definitions d ON d.id=g.capability_id
   WHERE g.tenant_id=r.tenant_id AND g.school_id IS NULL
    AND g.state IN ('trial','active','grace') AND g.effective_from<=clock_timestamp()
    AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp())
    AND d.key=CASE required.key
     WHEN 'campuses.list' THEN 'tenancy.campuses.list'
     WHEN 'campuses.view' THEN 'tenancy.campuses.view'
     WHEN 'campuses.create' THEN 'tenancy.campuses.create'
     WHEN 'campuses.edit' THEN 'tenancy.campuses.edit'
     WHEN 'academic_years.activate' THEN 'academic-structure.academic_years.activate'
     ELSE 'academic-structure.'||required.key
    END
  )
 ),'[]'::jsonb)),
 version=version+1,updated_at=clock_timestamp()
WHERE r.template_key='owner' AND r.status='active'
 AND EXISTS(
  SELECT 1 FROM required_permissions required
  WHERE NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') entry
   WHERE entry->>'key'='permission' AND entry->>'text'=required.key
  )
  AND EXISTS(
   SELECT 1
   FROM app.entitlement_grants g
   JOIN app.capability_definitions d ON d.id=g.capability_id
   WHERE g.tenant_id=r.tenant_id AND g.school_id IS NULL
    AND g.state IN ('trial','active','grace') AND g.effective_from<=clock_timestamp()
    AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp())
    AND d.key=CASE required.key
     WHEN 'campuses.list' THEN 'tenancy.campuses.list'
     WHEN 'campuses.view' THEN 'tenancy.campuses.view'
     WHEN 'campuses.create' THEN 'tenancy.campuses.create'
     WHEN 'campuses.edit' THEN 'tenancy.campuses.edit'
     WHEN 'academic_years.activate' THEN 'academic-structure.academic_years.activate'
     ELSE 'academic-structure.'||required.key
    END
  )
 );

UPDATE app.tenant_memberships m
SET access_version=access_version+1,updated_at=clock_timestamp()
WHERE EXISTS(
 SELECT 1
 FROM app.role_bindings b
 JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 WHERE b.tenant_id=m.tenant_id AND b.membership_id=m.id AND b.revoked_at IS NULL
  AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp())
  AND r.template_key='owner' AND r.status='active'
);
