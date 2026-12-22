-- The plan assignment hook runs after grant creation. In-app notices
-- require guardian-link visibility. The sender also checks owner scope
-- and the recipient portal gate on every delivery.
-- Only complete-profile initial owners already approved for personal fields.
-- Do not add personal-field access, change denies or expand other roles.
CREATE OR REPLACE FUNCTION app_meta.reconcile_guardian_reads(target uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 WITH missing AS (
  SELECT r.tenant_id,r.id AS role_id,p.id AS permission_id,p.key
  FROM app.roles r
  JOIN app.tenant_access_profiles a ON a.tenant_id=r.tenant_id AND a.profile_key='complete'
  JOIN app.permissions p ON p.key IN ('guardians.list','guardians.view','guardian_links.list','guardian_links.view','guardians.create','guardians.edit','guardian_links.create','guardian_links.edit','notices.create')
  WHERE r.tenant_id=target AND r.template_key='owner' AND r.name='Initial bounded owner' AND r.status='active'
   AND EXISTS (SELECT 1 FROM app.role_permissions rp JOIN app.permissions pp ON pp.id=rp.permission_id
    WHERE rp.tenant_id=target AND rp.role_id=r.id AND rp.effect='allow'
    AND pp.key=CASE WHEN p.key='notices.create' THEN 'guardian_links.view.personal' ELSE split_part(p.key,'.',1)||'.view.personal' END)
   AND EXISTS (SELECT 1 FROM app.entitlement_grants g JOIN app.capability_definitions d ON d.id=g.capability_id
    WHERE g.tenant_id=target AND g.school_id IS NULL AND d.key=CASE WHEN p.key='notices.create' THEN 'students.guardian_links.view' ELSE 'students.'||p.key END
    AND g.state IN ('active','trial','grace') AND g.effective_from<=clock_timestamp()
    AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp()))
   AND NOT EXISTS (SELECT 1 FROM app.role_permissions rp WHERE rp.tenant_id=target AND rp.role_id=r.id AND rp.permission_id=p.id)
 ), added AS (
  INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
  SELECT tenant_id,role_id,permission_id,'allow' FROM missing
  ON CONFLICT DO NOTHING RETURNING role_id,permission_id
 )
 UPDATE app.roles r SET permission_ceiling=jsonb_set(r.permission_ceiling,'{entries}',
  (r.permission_ceiling->'entries')||COALESCE((
   SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',p.key) ORDER BY p.key)
   FROM added JOIN app.permissions p ON p.id=added.permission_id WHERE added.role_id=r.id
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e
      WHERE e->>'key'='permission' AND e->>'text'=p.key)
  ),'[]'::jsonb)),version=r.version+1,updated_at=clock_timestamp()
 WHERE r.tenant_id=target AND r.id IN (SELECT role_id FROM added);
 IF FOUND THEN
  UPDATE app.tenant_memberships m SET access_version=access_version+1,updated_at=clock_timestamp()
  WHERE m.tenant_id=target AND EXISTS (SELECT 1 FROM app.role_bindings b JOIN app.roles r ON r.id=b.role_id AND r.tenant_id=b.tenant_id
   WHERE b.tenant_id=target AND b.membership_id=m.id AND b.revoked_at IS NULL AND r.template_key='owner' AND r.name='Initial bounded owner');
 END IF;
END;
$$;
REVOKE ALL ON FUNCTION app_meta.reconcile_guardian_reads(uuid) FROM PUBLIC;
SELECT app_meta.reconcile_guardian_reads(tenant_id) FROM app.tenant_access_profiles WHERE profile_key='complete';
