-- Reconcile existing Complete-profile owners and capability grants for the School Admin core operations.
INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
SELECT r.tenant_id,r.id,p.id,'allow'
FROM app.roles r
JOIN app.tenant_access_profiles profile ON profile.tenant_id=r.tenant_id AND profile.profile_key='complete'
JOIN app.permissions p ON p.key=ANY(ARRAY[
 'guardians.view.personal','guardian_links.view.personal',
 'assessments.review','assessments.publish'
]::text[])
WHERE r.template_key='owner' AND r.status='active'
ON CONFLICT DO NOTHING;

UPDATE app.roles r
SET permission_ceiling=jsonb_set(
 r.permission_ceiling,'{entries}',
 r.permission_ceiling->'entries'||COALESCE((
  SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k))
  FROM unnest(ARRAY[
   'guardians.view.personal','guardian_links.view.personal',
   'assessments.review','assessments.publish'
  ]::text[]) k
  WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e
   WHERE e->>'key'='permission' AND e->>'text'=k)
 ),'[]'::jsonb)),
 version=version+1,updated_at=clock_timestamp()
WHERE r.template_key='owner' AND r.status='active'
 AND EXISTS(SELECT 1 FROM app.tenant_access_profiles profile
  WHERE profile.tenant_id=r.tenant_id AND profile.profile_key='complete')
 AND EXISTS(SELECT 1 FROM unnest(ARRAY[
  'guardians.view.personal','guardian_links.view.personal',
  'assessments.review','assessments.publish'
 ]::text[]) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e
  WHERE e->>'key'='permission' AND e->>'text'=k));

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
JOIN app.tenant_access_profiles profile ON profile.tenant_id=p.tenant_id AND profile.profile_key='complete'
JOIN app.capability_definitions d ON d.key=ANY(ARRAY[
 'assessment.assessments.review','assessment.assessments.publish',
 'fees.fee_items.list','fees.fee_items.view','fees.fee_items.create',
 'fees.fee_assignments.list','fees.fee_assignments.view','fees.fee_assignments.create',
 'fees.student_charges.list','fees.student_charges.view',
 'payments.fee_payments.list','payments.fee_payments.view','payments.fee_payments.record'
]::text[])
WHERE NOT EXISTS(
 SELECT 1 FROM app.entitlement_grants current
 WHERE current.tenant_id=p.tenant_id AND current.capability_id=d.id AND current.school_id IS NULL
  AND current.state IN ('trial','active','grace') AND current.effective_from<=clock_timestamp()
  AND (current.effective_to IS NULL OR current.effective_to>clock_timestamp())
);

CREATE FUNCTION app.provision_school_admin_finance_after_plan()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE finance_role uuid; ceiling jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM app.tenant_access_profiles p
  WHERE p.tenant_id=NEW.tenant_id AND p.profile_key='complete') THEN RETURN NEW; END IF;

 DELETE FROM app.role_permissions rp
 USING app.roles r,app.permissions p
 WHERE rp.tenant_id=NEW.tenant_id AND rp.role_id=r.id AND r.tenant_id=NEW.tenant_id
  AND r.template_key='owner' AND p.id=rp.permission_id
  AND p.key=ANY(ARRAY[
   'fee_items.list','fee_items.view','fee_items.create',
   'fee_assignments.list','fee_assignments.view','fee_assignments.create',
   'student_charges.list','student_charges.view',
   'fee_payments.list','fee_payments.view','fee_payments.record'
  ]::text[]);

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
 WHERE r.tenant_id=NEW.tenant_id AND r.template_key='owner' AND r.status='active';

 ceiling:=jsonb_build_object('schema_version',1,'kind','manifest','entries',
  (SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k))
   FROM unnest(ARRAY[
    'fee_items.list','fee_items.view','fee_items.create',
    'fee_assignments.list','fee_assignments.view','fee_assignments.create',
    'student_charges.list','student_charges.view',
    'fee_payments.list','fee_payments.view','fee_payments.record'
   ]::text[]) k)
  ||jsonb_build_array(jsonb_build_object('key','scope_kind','value_type','text','text','school')));
 INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling)
 VALUES(NEW.tenant_id,'School Finance Admin','finance_admin','active',ceiling)
 ON CONFLICT (tenant_id,name) DO UPDATE
 SET template_key='finance_admin',status='active',permission_ceiling=EXCLUDED.permission_ceiling,
  version=app.roles.version+1,updated_at=clock_timestamp()
 RETURNING id INTO finance_role;
 INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect)
 SELECT NEW.tenant_id,finance_role,p.id,'allow' FROM app.permissions p
 WHERE p.key=ANY(ARRAY[
  'fee_items.list','fee_items.view','fee_items.create',
  'fee_assignments.list','fee_assignments.view','fee_assignments.create',
  'student_charges.list','student_charges.view',
  'fee_payments.list','fee_payments.view','fee_payments.record'
 ]::text[])
 ON CONFLICT DO NOTHING;
 INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id)
 SELECT b.tenant_id,b.membership_id,finance_role,s.id,clock_timestamp(),m.user_id
 FROM app.role_bindings b
 JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id AND r.template_key='owner' AND r.status='active'
 JOIN app.scope_bindings owner_scope ON owner_scope.tenant_id=b.tenant_id AND owner_scope.id=b.scope_id
 JOIN app.tenant_memberships m ON m.tenant_id=b.tenant_id AND m.id=b.membership_id
 JOIN app.scope_bindings s ON s.tenant_id=NEW.tenant_id AND s.kind='school'
  AND (owner_scope.kind='organisation' OR owner_scope.kind='school' AND owner_scope.school_id=s.school_id)
 WHERE b.tenant_id=NEW.tenant_id AND b.revoked_at IS NULL AND b.effective_from<=clock_timestamp()
  AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp())
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.provision_school_admin_finance_after_plan() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER school_admin_finance_after_plan
AFTER INSERT OR UPDATE OF plan_version_id ON app.subscription_items
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION app.provision_school_admin_finance_after_plan();

UPDATE app.tenant_memberships m SET access_version=access_version+1,updated_at=clock_timestamp()
WHERE EXISTS(SELECT 1 FROM app.roles r JOIN app.role_bindings b
 ON b.tenant_id=r.tenant_id AND b.role_id=r.id
 WHERE r.template_key IN ('owner','finance_admin') AND b.tenant_id=m.tenant_id
  AND b.membership_id=m.id AND b.revoked_at IS NULL);
