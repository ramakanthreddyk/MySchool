-- The API validates the academic calendar against F04. Retain the existing
-- grant IDs, limits, validity dates and dependency manifests.
UPDATE app.capability_definitions
SET module='F04', version=version+1, updated_at=clock_timestamp()
WHERE module='F02' AND (
 (key='academic-structure.academic_years.'||action AND action IN ('list','view','create','edit','activate'))
 OR (key='academic-structure.terms.'||action AND action IN ('list','view','create','edit'))
);

-- Only complete-profile initial owners already approved for personal fields.
-- Do not add personal-field access, change denies or expand other roles.
CREATE FUNCTION app_meta.reconcile_guardian_reads(target uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 WITH missing AS (
  SELECT r.tenant_id,r.id AS role_id,p.id AS permission_id,p.key
  FROM app.roles r
  JOIN app.tenant_access_profiles a ON a.tenant_id=r.tenant_id AND a.profile_key='complete'
  JOIN app.permissions p ON p.key IN ('guardians.list','guardians.view','guardian_links.list','guardian_links.view')
  WHERE r.tenant_id=target AND r.template_key='owner' AND r.name='Initial bounded owner' AND r.status='active'
   AND EXISTS (SELECT 1 FROM app.role_permissions rp JOIN app.permissions pp ON pp.id=rp.permission_id
    WHERE rp.tenant_id=target AND rp.role_id=r.id AND rp.effect='allow'
    AND pp.key=split_part(p.key,'.',1)||'.view.personal')
   AND EXISTS (SELECT 1 FROM app.entitlement_grants g JOIN app.capability_definitions d ON d.id=g.capability_id
    WHERE g.tenant_id=target AND g.school_id IS NULL AND d.key='students.'||p.key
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

-- Keep the 0114 provisioning contract and reconcile after plan grants exist.
CREATE OR REPLACE FUNCTION app.platform_school_plan_assign(
 session_token text,target_tenant uuid,requested_plan uuid,requested_limit integer,
 expected_version integer,command_key text,request_digest bytea
)
RETURNS TABLE(tenant_id uuid,plan_version_id uuid,plan_name text,school_limit integer,
 used_school_count integer,assignment_version integer,previous_plan_version_id uuid,
 previous_school_limit integer,changed boolean,operator_binding_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor_id uuid; binding_id uuid; key_digest bytea; org app.organisations%ROWTYPE;
 plan app.plan_versions%ROWTYPE; account app.platform_billing_accounts%ROWTYPE;
 contract app.subscription_contracts%ROWTYPE; item app.subscription_items%ROWTYPE;
 prior_plan uuid; prior_limit integer; school_count integer; item_matches integer; capability_count integer; cap record; grant_row app.entitlement_grants%ROWTYPE;
 empty_limits jsonb:='{"schema_version":1,"kind":"manifest","entries":[]}'::jsonb;
 school_limits jsonb;
BEGIN
 IF target_tenant IS NULL OR requested_plan IS NULL OR requested_limit NOT BETWEEN 1 AND 1000
  OR expected_version<0 OR command_key IS NULL OR command_key !~ '^[!-~]{16,100}$'
  OR request_digest IS NULL OR octet_length(request_digest)<>32 THEN
  RAISE EXCEPTION 'Invalid plan assignment' USING ERRCODE='22023';
 END IF;
 SELECT a.actor_id,a.operator_binding_id INTO actor_id,binding_id FROM app.platform_access_operator(session_token) a;
 IF actor_id IS NULL OR binding_id IS NULL THEN RAISE EXCEPTION 'Platform operator authority required' USING ERRCODE='42501'; END IF;
 SELECT * INTO plan FROM app.plan_versions p WHERE p.id=requested_plan AND p.status='approved'
  AND p.effective_from<=(clock_timestamp() AT TIME ZONE 'UTC')::date FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Plan unavailable' USING ERRCODE='P0002'; END IF;
 SELECT * INTO org FROM app.organisations o WHERE o.id=target_tenant AND o.status IN ('onboarding','active','restricted') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Organisation unavailable' USING ERRCODE='P0002'; END IF;
 PERFORM set_config('app.tenant_id',target_tenant::text,true);
 PERFORM pg_advisory_xact_lock(hashtextextended('setup-count:'||target_tenant::text||':schools',187442));
 SELECT count(*)::integer INTO school_count FROM app.schools WHERE app.schools.tenant_id=target_tenant;
 key_digest=sha256(convert_to(actor_id::text||':platform_school_plan:'||target_tenant::text||':'||command_key,'UTF8'));
 SELECT i.* INTO item FROM app.subscription_items i
  JOIN app.entitlement_grants g ON g.tenant_id=i.tenant_id AND g.subscription_item_id=i.id
  JOIN app.capability_definitions d ON d.id=g.capability_id
  JOIN app.subscription_contracts c ON c.tenant_id=i.tenant_id AND c.id=i.contract_id
  JOIN app.platform_billing_accounts a ON a.tenant_id=c.tenant_id AND a.id=c.billing_account_id
  WHERE i.tenant_id=target_tenant AND i.school_id IS NULL AND d.key='tenancy.schools.create' AND g.school_id IS NULL
   AND g.state IN ('trial','active','grace') AND g.effective_from<=clock_timestamp()
   AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp()) AND c.status IN ('trial','active','grace')
   AND c.starts_on<=(clock_timestamp() AT TIME ZONE c.timezone)::date
   AND (c.ends_on IS NULL OR c.ends_on>=(clock_timestamp() AT TIME ZONE c.timezone)::date) AND a.status='active'
  ORDER BY g.effective_from DESC,i.id LIMIT 1 FOR UPDATE OF i;
 GET DIAGNOSTICS item_matches = ROW_COUNT;
 IF item_matches>1 THEN RAISE EXCEPTION 'Ambiguous school entitlement' USING ERRCODE='P0001'; END IF;
 IF item_matches=1 AND item.platform_command_hash=key_digest THEN
  IF item.platform_request_hash<>request_digest THEN RAISE EXCEPTION 'Changed same key' USING ERRCODE='P0001'; END IF;
  SELECT p.name INTO plan.name FROM app.plan_versions p WHERE p.id=item.plan_version_id;
  RETURN QUERY SELECT target_tenant,item.plan_version_id,plan.name::text,requested_limit,school_count,item.version,
   item.plan_version_id,requested_limit,false,binding_id;
  RETURN;
 END IF;
 IF (item_matches=0 AND expected_version<>0) OR (item_matches=1 AND item.version<>expected_version) THEN
  RAISE EXCEPTION 'Stale plan assignment version' USING ERRCODE='P0001';
 END IF;
 IF item_matches=1 THEN prior_plan:=item.plan_version_id;prior_limit:=CASE WHEN item.quantity=trunc(item.quantity) THEN item.quantity::integer ELSE NULL END; END IF;
 SELECT count(*)::integer INTO capability_count FROM app.capability_definitions d
  WHERE d.key=ANY(ARRAY[
   'tenancy.schools.list','tenancy.schools.view','tenancy.schools.create','tenancy.schools.edit',
   'tenancy.schools.activate','tenancy.campuses.list','tenancy.campuses.view','tenancy.campuses.create','tenancy.campuses.edit',
   'academic-structure.subjects.list','academic-structure.subjects.view','academic-structure.subjects.create','academic-structure.subjects.edit','students.enrolments.list','students.enrolments.view','students.enrolments.create','students.enrolments.edit','students.enrolments.approve','students.enrolments.apply','attendance.attendance_sessions.list','attendance.attendance_sessions.view','attendance.attendance_sessions.generate','attendance.attendance_sessions.mark','attendance.attendance_sessions.submit','assessment.assessments.list','assessment.assessments.view','assessment.assessments.create','assessment.assessments.edit','assessment.assessments.enter-results','assessment.assessments.review','assessment.assessments.publish','assessment.assessments.correct',
   'academic-structure.academic_years.activate','academic-structure.academic_years.create','academic-structure.academic_years.edit','academic-structure.academic_years.list','academic-structure.academic_years.view',
   'academic-structure.grades.create','academic-structure.grades.edit','academic-structure.grades.list','academic-structure.grades.view',
   'academic-structure.sections.create','academic-structure.sections.edit','academic-structure.sections.list','academic-structure.sections.view',
   'academic-structure.terms.create','academic-structure.terms.edit','academic-structure.terms.list','academic-structure.terms.view',
   'academic-structure.programmes.create','academic-structure.programmes.edit','academic-structure.programmes.list','academic-structure.programmes.view',
   'students.students.create','students.students.edit','students.students.list','students.students.view',
   'students.guardians.create','students.guardians.edit','students.guardians.list','students.guardians.view',
   'students.guardian_links.create','students.guardian_links.edit','students.guardian_links.list','students.guardian_links.view']);
 IF capability_count<>65 THEN RAISE EXCEPTION 'School capability catalogue incomplete' USING ERRCODE='22023'; END IF;
 SELECT * INTO account FROM app.platform_billing_accounts a WHERE a.tenant_id=target_tenant FOR UPDATE;
 IF NOT FOUND THEN
  INSERT INTO app.platform_billing_accounts(tenant_id,legal_name,contact_email,currency,status)
   VALUES(target_tenant,org.name,'ops+'||replace(target_tenant::text,'-','')||'@example.test',org.default_currency,'active') RETURNING * INTO account;
 ELSIF account.status<>'active' THEN RAISE EXCEPTION 'Billing account unavailable' USING ERRCODE='P0001';
 END IF;
 IF item_matches=1 THEN
  SELECT * INTO contract FROM app.subscription_contracts c WHERE c.tenant_id=target_tenant AND c.id=item.contract_id FOR UPDATE;
 ELSE
  SELECT * INTO contract FROM app.subscription_contracts c WHERE c.tenant_id=target_tenant
   AND c.billing_account_id=account.id AND c.status IN ('trial','active','grace')
   AND c.starts_on<=(clock_timestamp() AT TIME ZONE c.timezone)::date
   AND (c.ends_on IS NULL OR c.ends_on>=(clock_timestamp() AT TIME ZONE c.timezone)::date)
   ORDER BY c.starts_on DESC,c.id LIMIT 1 FOR UPDATE;
 END IF;
 IF contract.id IS NULL THEN
  INSERT INTO app.subscription_contracts(tenant_id,billing_account_id,starts_on,timezone,terms_version,status,
   renewal_rule,accepted_by_user_id,accepted_at)
   VALUES(target_tenant,account.id,(clock_timestamp() AT TIME ZONE org.timezone)::date,org.timezone,
    plan.terms_version,'trial','manual',actor_id,clock_timestamp()) RETURNING * INTO contract;
 END IF;
 IF item_matches=0 THEN
  INSERT INTO app.subscription_items(tenant_id,contract_id,plan_version_id,school_id,effective_from,quantity,
   platform_command_hash,platform_request_hash)
   VALUES(target_tenant,contract.id,requested_plan,NULL,clock_timestamp(),requested_limit,key_digest,request_digest)
   RETURNING * INTO item;
 ELSE
  UPDATE app.subscription_items SET plan_version_id=requested_plan,quantity=requested_limit,
   platform_command_hash=key_digest,platform_request_hash=request_digest,updated_at=clock_timestamp(),version=version+1
   WHERE app.subscription_items.tenant_id=target_tenant AND id=item.id RETURNING * INTO item;
 END IF;
 -- Complete the bounded onboarding owner profile when its school plan is assigned.
 UPDATE app.roles r SET permission_ceiling=jsonb_set(r.permission_ceiling,'{entries}',(r.permission_ceiling->'entries')||jsonb_build_array(jsonb_build_object('key','permission','value_type','text','text','schools.activate'))),version=r.version+1,updated_at=clock_timestamp()
 WHERE r.tenant_id=target_tenant AND r.name='Initial bounded owner' AND r.template_key='owner' AND r.status='active' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e WHERE e->>'key'='permission' AND e->>'text'='schools.activate');
 INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT target_tenant,r.id,p.id,'allow' FROM app.roles r JOIN app.permissions p ON p.key='schools.activate' WHERE r.tenant_id=target_tenant AND r.name='Initial bounded owner' AND r.template_key='owner' AND r.status='active' ON CONFLICT DO NOTHING;
 UPDATE app.tenant_memberships m SET access_version=access_version+1,updated_at=clock_timestamp() WHERE m.tenant_id=target_tenant AND EXISTS(SELECT 1 FROM app.role_bindings b JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id WHERE b.tenant_id=m.tenant_id AND b.membership_id=m.id AND b.revoked_at IS NULL AND r.name='Initial bounded owner' AND r.template_key='owner');
 -- Keep the initial owner bounded to the ordinary school operations in the selected module profile.
 UPDATE app.roles r SET permission_ceiling=jsonb_set(r.permission_ceiling,'{entries}',(r.permission_ceiling->'entries')||COALESCE((SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k)) FROM unnest(ARRAY['subjects.list','subjects.view','subjects.create','subjects.edit','enrolments.list','enrolments.view','enrolments.create','enrolments.edit','enrolments.approve','enrolments.apply','attendance_sessions.list','attendance_sessions.view','attendance_sessions.generate','attendance_sessions.mark','attendance_sessions.submit','assessments.list','assessments.view','assessments.create','assessments.edit','assessments.enter-results','assessments.review','assessments.publish','assessments.correct']::text[]) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e WHERE e->>'key'='permission' AND e->>'text'=k)),'[]'::jsonb)),version=r.version+1,updated_at=clock_timestamp() WHERE r.tenant_id=target_tenant AND r.name='Initial bounded owner' AND r.template_key='owner' AND r.status='active';
 INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT target_tenant,r.id,p.id,'allow' FROM app.roles r JOIN app.permissions p ON p.key=ANY(ARRAY['subjects.list','subjects.view','subjects.create','subjects.edit','enrolments.list','enrolments.view','enrolments.create','enrolments.edit','enrolments.approve','enrolments.apply','attendance_sessions.list','attendance_sessions.view','attendance_sessions.generate','attendance_sessions.mark','attendance_sessions.submit','assessments.list','assessments.view','assessments.create','assessments.edit','assessments.enter-results','assessments.review','assessments.publish','assessments.correct']::text[]) WHERE r.tenant_id=target_tenant AND r.name='Initial bounded owner' AND r.template_key='owner' AND r.status='active' ON CONFLICT DO NOTHING;
 INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) SELECT target_tenant,'School Teacher','teacher','active',jsonb_build_object('schema_version',1,'kind','manifest','entries',(SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k)) FROM unnest(ARRAY['attendance_sessions.list','attendance_sessions.view','attendance_sessions.generate','attendance_sessions.mark','attendance_sessions.submit','assessments.list','assessments.view','assessments.create','assessments.enter-results','timetable_slots.list']::text[]) k)||jsonb_build_array(jsonb_build_object('key','scope_kind','value_type','text','text','school'))) WHERE NOT EXISTS(SELECT 1 FROM app.roles existing WHERE existing.tenant_id=target_tenant AND existing.name='School Teacher');
 INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT target_tenant,r.id,p.id,'allow' FROM app.roles r JOIN app.permissions p ON p.key=ANY(ARRAY['attendance_sessions.list','attendance_sessions.view','attendance_sessions.generate','attendance_sessions.mark','attendance_sessions.submit','assessments.list','assessments.view','assessments.create','assessments.enter-results','timetable_slots.list']::text[]) WHERE r.tenant_id=target_tenant AND r.name='School Teacher' AND r.template_key='teacher' ON CONFLICT DO NOTHING;
 -- Grant personal guardian fields only to the initial organisation owner.
 UPDATE app.roles r SET permission_ceiling=jsonb_set(r.permission_ceiling,'{entries}',(r.permission_ceiling->'entries')||COALESCE((SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k)) FROM unnest(ARRAY['guardians.view.personal','guardian_links.view.personal']::text[]) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e WHERE e->>'key'='permission' AND e->>'text'=k)),'[]'::jsonb)),version=r.version+1,updated_at=clock_timestamp() WHERE r.tenant_id=target_tenant AND r.name='Initial bounded owner' AND r.template_key='owner' AND r.status='active';
 INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT target_tenant,r.id,p.id,'allow' FROM app.roles r JOIN app.permissions p ON p.key=ANY(ARRAY['guardians.view.personal','guardian_links.view.personal']::text[]) WHERE r.tenant_id=target_tenant AND r.name='Initial bounded owner' AND r.template_key='owner' AND r.status='active' ON CONFLICT DO NOTHING;
 -- Financial operations are available only with the Complete module profile.
 IF EXISTS(SELECT 1 FROM app.tenant_access_profiles ap WHERE ap.tenant_id=target_tenant AND ap.profile_key='complete') THEN
  UPDATE app.roles r SET permission_ceiling=jsonb_set(r.permission_ceiling,'{entries}',(r.permission_ceiling->'entries')||COALESCE((SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k)) FROM unnest(ARRAY['fee_items.list','fee_items.view','fee_items.create','fee_assignments.list','fee_assignments.view','fee_assignments.create','student_charges.list','student_charges.view','fee_payments.list','fee_payments.view','fee_payments.record']::text[]) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.permission_ceiling->'entries') e WHERE e->>'key'='permission' AND e->>'text'=k)),'[]'::jsonb)),version=r.version+1,updated_at=clock_timestamp() WHERE r.tenant_id=target_tenant AND r.name='Initial bounded owner' AND r.template_key='owner' AND r.status='active';
  INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT target_tenant,r.id,p.id,'allow' FROM app.roles r JOIN app.permissions p ON p.key=ANY(ARRAY['fee_items.list','fee_items.view','fee_items.create','fee_assignments.list','fee_assignments.view','fee_assignments.create','student_charges.list','student_charges.view','fee_payments.list','fee_payments.view','fee_payments.record']::text[]) WHERE r.tenant_id=target_tenant AND r.name='Initial bounded owner' AND r.template_key='owner' AND r.status='active' ON CONFLICT DO NOTHING;
 END IF;
 -- A scoped Parent role releases no child without a separate approved relationship.
 INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) SELECT target_tenant,'School Parent','guardian','active',jsonb_build_object('schema_version',1,'kind','manifest','entries',(SELECT jsonb_agg(jsonb_build_object('key','permission','value_type','text','text',k)) FROM unnest(ARRAY['portal.children','portal.attendance','portal.results','portal.notices','portal.balances']::text[]) k)||jsonb_build_array(jsonb_build_object('key','scope_kind','value_type','text','text','school'))) WHERE NOT EXISTS(SELECT 1 FROM app.roles r WHERE r.tenant_id=target_tenant AND r.name='School Parent');
 INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT target_tenant,r.id,p.id,'allow' FROM app.roles r JOIN app.permissions p ON p.key=ANY(ARRAY['portal.children','portal.attendance','portal.results','portal.notices','portal.balances']::text[]) WHERE r.tenant_id=target_tenant AND r.name='School Parent' AND r.template_key='guardian' AND r.status='active' ON CONFLICT DO NOTHING;
 school_limits:=jsonb_build_object('schema_version',1,'kind','manifest','entries',jsonb_build_array(
  jsonb_build_object('key','meter','value_type','text','text','schools.count'),
  jsonb_build_object('key','limit','value_type','decimal','decimal',requested_limit::text),
  jsonb_build_object('key','overage_enabled','value_type','boolean','boolean',false)));
 FOR cap IN SELECT id,key FROM app.capability_definitions
  WHERE key=ANY(ARRAY[
   'tenancy.schools.list','tenancy.schools.view','tenancy.schools.create','tenancy.schools.edit',
   'tenancy.schools.activate','tenancy.campuses.list','tenancy.campuses.view','tenancy.campuses.create','tenancy.campuses.edit',
   'academic-structure.subjects.list','academic-structure.subjects.view','academic-structure.subjects.create','academic-structure.subjects.edit','students.enrolments.list','students.enrolments.view','students.enrolments.create','students.enrolments.edit','students.enrolments.approve','students.enrolments.apply','attendance.attendance_sessions.list','attendance.attendance_sessions.view','attendance.attendance_sessions.generate','attendance.attendance_sessions.mark','attendance.attendance_sessions.submit','assessment.assessments.list','assessment.assessments.view','assessment.assessments.create','assessment.assessments.edit','assessment.assessments.enter-results','assessment.assessments.review','assessment.assessments.publish','assessment.assessments.correct',
   'academic-structure.academic_years.activate','academic-structure.academic_years.create','academic-structure.academic_years.edit','academic-structure.academic_years.list','academic-structure.academic_years.view',
   'academic-structure.grades.create','academic-structure.grades.edit','academic-structure.grades.list','academic-structure.grades.view',
   'academic-structure.sections.create','academic-structure.sections.edit','academic-structure.sections.list','academic-structure.sections.view',
   'academic-structure.terms.create','academic-structure.terms.edit','academic-structure.terms.list','academic-structure.terms.view',
   'academic-structure.programmes.create','academic-structure.programmes.edit','academic-structure.programmes.list','academic-structure.programmes.view',
   'students.students.create','students.students.edit','students.students.list','students.students.view',
   'students.guardians.create','students.guardians.edit','students.guardians.list','students.guardians.view',
   'students.guardian_links.create','students.guardian_links.edit','students.guardian_links.list','students.guardian_links.view'])
   OR (EXISTS(SELECT 1 FROM app.tenant_access_profiles ap WHERE ap.tenant_id=target_tenant AND ap.profile_key='complete') AND key=ANY(ARRAY['fees.fee_items.list','fees.fee_items.view','fees.fee_items.create','fees.fee_assignments.list','fees.fee_assignments.view','fees.fee_assignments.create','fees.student_charges.list','fees.student_charges.view','payments.fee_payments.list','payments.fee_payments.view','payments.fee_payments.record']))
  ORDER BY key
 LOOP
  SELECT * INTO grant_row FROM app.entitlement_grants g WHERE g.tenant_id=target_tenant
   AND g.subscription_item_id=item.id AND g.capability_id=cap.id AND g.school_id IS NULL
   ORDER BY g.id LIMIT 1 FOR UPDATE;
  IF FOUND THEN
   UPDATE app.entitlement_grants SET state='active',effective_from=clock_timestamp(),effective_to=NULL,
    limits=CASE WHEN cap.key='tenancy.schools.create' THEN school_limits ELSE empty_limits END,
    entitlement_version=entitlement_version+1,updated_at=clock_timestamp(),version=version+1
   WHERE app.entitlement_grants.tenant_id=target_tenant AND id=grant_row.id;
  ELSE
   INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version)
    VALUES(target_tenant,item.id,cap.id,clock_timestamp(),'active',
     CASE WHEN cap.key='tenancy.schools.create' THEN school_limits ELSE empty_limits END,1);
  END IF;
 END LOOP;
 PERFORM app_meta.reconcile_guardian_reads(target_tenant);
 RETURN QUERY SELECT target_tenant,requested_plan,plan.name::text,requested_limit,school_count,item.version,
  prior_plan,prior_limit,true,binding_id;
END; $$;
REVOKE ALL ON FUNCTION app.platform_school_plan_assign(text,uuid,uuid,integer,integer,text,bytea) FROM PUBLIC;
