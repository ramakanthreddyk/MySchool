-- Explicit test-only exception: normal production verification remains the default.
-- This migration never marks a database as TEST. Only its owner can do that separately.
-- Require both an owner-persisted database marker and a transaction-local application opt-in.
CREATE FUNCTION app.test_parent_confirmation_enabled() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT coalesce(current_setting('app.test_parent_confirmation',true)='1',false)
 AND EXISTS(SELECT 1 FROM pg_db_role_setting s JOIN pg_database d ON d.oid=s.setdatabase
  WHERE d.datname=current_database() AND s.setrole=0 AND 'myschool.environment=TEST'=ANY(s.setconfig));
$$;
REVOKE ALL ON FUNCTION app.test_parent_confirmation_enabled() FROM PUBLIC;

-- A completed, version-pinned owner command is the test attestation; no fake evidence is created.
CREATE FUNCTION app.test_parent_link_confirmed(tenant uuid,link uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,app AS $$
 SELECT app.test_parent_confirmation_enabled()
 AND current_setting('app.tenant_id',true)=tenant::text
 AND current_setting('app.test_parent_link_id',true)=link::text
 AND EXISTS(SELECT 1 FROM app.command_requests c JOIN app.guardian_links l
  ON l.tenant_id=c.tenant_id AND l.id=c.result_resource_id
  WHERE c.tenant_id=tenant AND l.id=link AND c.operation='guardian_links.activate'
  AND c.status='completed' AND c.result_resource_type='guardian_links'
  AND c.actor_key=l.verified_by_user_id::text AND l.authority_evidence_id IS NULL
  AND c.request_payload @> jsonb_build_object('entries',jsonb_build_array(
   jsonb_build_object('key','policy','value_type','text','text','test_orgadmin_confirmation_v1'),
   jsonb_build_object('key','target_id','value_type','uuid','uuid',link::text),
   jsonb_build_object('key','expected_version','value_type','decimal','decimal',(l.version-1)::text))));
$$;
REVOKE ALL ON FUNCTION app.test_parent_link_confirmed(uuid,uuid) FROM PUBLIC;

-- The runtime gets this exact transition, never general status, proof or purpose-write privileges.
CREATE FUNCTION app.test_parent_link_transition(session_token text,tenant uuid,link uuid,expected integer,action text,command uuid,admin_username text,parent_username text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; row app.guardian_links; school uuid; account jsonb; grant_row app.guardian_access_grants; grants jsonb:='[]'; member uuid; cmd app.command_requests;
BEGIN
 IF NOT app.test_parent_confirmation_enabled() OR current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text
 OR current_setting('app.test_parent_link_id',true) IS DISTINCT FROM link::text OR action NOT IN ('activate','revoke')
 THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 actor:=app.lock_setup_authority(session_token,tenant);
 IF actor->>'organisation_status'<>'active' OR NOT EXISTS(SELECT 1 FROM app.local_credentials WHERE user_id=(actor->>'user_id')::uuid AND username=admin_username)
 THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 PERFORM app.lock_guardian_purpose_sources(tenant,link,NULL);
 SELECT * INTO row FROM app.guardian_links WHERE tenant_id=tenant AND id=link FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 IF row.version<>expected THEN RAISE EXCEPTION 'VERSION_MISMATCH' USING ERRCODE='P0412'; END IF;
 SELECT st.school_id INTO school FROM app.students st JOIN app.schools sc ON sc.tenant_id=st.tenant_id AND sc.id=st.school_id
 JOIN app.guardians g ON g.tenant_id=st.tenant_id AND g.id=row.guardian_id
 WHERE st.tenant_id=tenant AND st.id=row.student_id AND st.status<>'merged' AND sc.status='active' AND g.status='active'
 AND row.relationship='parent' AND row.effective_from<=(clock_timestamp() AT TIME ZONE sc.calendar_timezone)::date
 AND (row.effective_to IS NULL OR row.effective_to>=(clock_timestamp() AT TIME ZONE sc.calendar_timezone)::date);
 IF school IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app.role_bindings b JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id
 JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id
 WHERE b.tenant_id=tenant AND b.membership_id=(actor->>'membership_id')::uuid AND r.template_key='owner' AND r.status='active'
 AND b.revoked_at IS NULL AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds')
 AND (s.kind='organisation' OR s.kind='school' AND s.school_id=school)
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['guardian_links.create','guardian_links.view','guardian_links.view.personal']) k
 WHERE NOT EXISTS(SELECT 1 FROM app.role_permissions rp JOIN app.permissions p ON p.id=rp.permission_id
 WHERE rp.tenant_id=r.tenant_id AND rp.role_id=r.id AND p.key=k AND rp.effect='allow')
 OR NOT r.permission_ceiling @> jsonb_build_object('entries',jsonb_build_array(jsonb_build_object('key','permission','value_type','text','text',k)))))
 THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 SELECT * INTO cmd FROM app.command_requests WHERE tenant_id=tenant AND id=command AND actor_key=actor->>'user_id'
 AND operation='guardian_links.'||action AND status='completed' AND result_resource_type='guardian_links' AND result_resource_id=link
 AND request_payload @> jsonb_build_object('entries',jsonb_build_array(
 jsonb_build_object('key','policy','value_type','text','text','test_orgadmin_confirmation_v1'),
 jsonb_build_object('key','target_id','value_type','uuid','uuid',link::text),
 jsonb_build_object('key','expected_version','value_type','decimal','decimal',expected::text)));
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 IF action='activate' THEN
  IF row.status<>'pending' OR row.authority_evidence_id IS NOT NULL OR row.verified_by_user_id IS NOT NULL
  THEN RAISE EXCEPTION 'Invalid test transition' USING ERRCODE='23514'; END IF;
  UPDATE app.guardian_links SET status='active',verified_by_user_id=(actor->>'user_id')::uuid,version=version+1,updated_at=clock_timestamp()
  WHERE tenant_id=tenant AND id=link RETURNING * INTO row;
  SELECT b.membership_id INTO STRICT member FROM app.guardian_user_bindings b JOIN app.tenant_memberships m ON m.tenant_id=b.tenant_id AND m.id=b.membership_id
  JOIN app.local_credentials lc ON lc.user_id=m.user_id WHERE b.tenant_id=tenant AND b.guardian_id=row.guardian_id AND b.status='active' AND lc.username=parent_username;
  account:=app.guardian_purpose_account_source(tenant,member,link,90,90);
  IF account IS NULL OR account->>'user_id'=actor->>'user_id' THEN RAISE EXCEPTION 'Missing verified test parent account' USING ERRCODE='23514'; END IF;
  INSERT INTO app.guardian_access_grants(tenant_id,guardian_link_id,membership_id,allowed_purposes,restrictions,access_version,effective_from,effective_to)
  VALUES(tenant,link,member,'{"schema_version":1,"kind":"manifest","entries":[{"key":"academic","value_type":"boolean","boolean":true}]}',
  jsonb_build_object('schema_version',1,'kind','manifest','entries',jsonb_build_array(jsonb_build_object('key','review_on','value_type','date','date',account->>'review_on'))),1,(account->>'starts_at')::timestamptz,(account->>'ends_at')::timestamptz)
  RETURNING * INTO grant_row;
  grants:=jsonb_build_array(to_jsonb(grant_row));
 ELSE
  IF row.status<>'active' OR NOT app.test_parent_link_confirmed(tenant,link) THEN RAISE EXCEPTION 'Invalid test revocation' USING ERRCODE='23514'; END IF;
  FOR grant_row IN UPDATE app.guardian_access_grants SET revoked_at=clock_timestamp(),access_version=access_version+1,version=version+1,updated_at=clock_timestamp()
   WHERE tenant_id=tenant AND guardian_link_id=link AND revoked_at IS NULL RETURNING * LOOP
   grants:=grants||jsonb_build_array(to_jsonb(grant_row));
  END LOOP;
  UPDATE app.guardian_links SET status='revoked',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=tenant AND id=link RETURNING * INTO row;
 END IF;
 RETURN jsonb_build_object('link',jsonb_build_object('id',row.id,'version',row.version,'status',row.status),'grants',grants);
END; $$;
REVOKE ALL ON FUNCTION app.test_parent_link_transition(text,uuid,uuid,integer,text,uuid,text,text) FROM PUBLIC;

-- Preserve the original production rules after the narrow TEST exception.
CREATE OR REPLACE FUNCTION app.freeze_guardian_link_proof()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'app'
AS $function$
BEGIN
 -- Only the approved pending test link can bypass independent evidence review.
 IF OLD.status='pending' AND NEW.status='active' AND NEW.version=OLD.version+1
 AND OLD.authority_evidence_id IS NULL AND OLD.verified_by_user_id IS NULL AND NEW.authority_evidence_id IS NULL
 AND app.test_parent_confirmation_enabled() AND current_setting('app.tenant_id',true)=NEW.tenant_id::text AND current_setting('app.test_parent_link_id',true)=NEW.id::text AND EXISTS(SELECT 1 FROM app.command_requests c WHERE c.tenant_id=NEW.tenant_id AND c.operation='guardian_links.activate' AND c.status='completed' AND c.result_resource_type='guardian_links' AND c.result_resource_id=NEW.id AND c.actor_key=NEW.verified_by_user_id::text AND c.request_payload @> jsonb_build_object('entries',jsonb_build_array(jsonb_build_object('key','policy','value_type','text','text','test_orgadmin_confirmation_v1'),jsonb_build_object('key','target_id','value_type','uuid','uuid',NEW.id::text),jsonb_build_object('key','expected_version','value_type','decimal','decimal',OLD.version::text)))) THEN RETURN NEW; END IF;

 IF NEW.status IS DISTINCT FROM OLD.status AND NOT
 ((OLD.status='pending' AND NEW.status='verified' AND OLD.authority_evidence_id IS NULL AND OLD.verified_by_user_id IS NULL)
 OR (OLD.status='verified' AND NEW.status IN ('active','restricted','revoked'))
 OR (OLD.status='active' AND NEW.status IN ('restricted','revoked'))
 OR (OLD.status='restricted' AND NEW.status='revoked') OR (OLD.status='pending' AND NEW.status='revoked'))
 THEN RAISE EXCEPTION 'Guardian status transition needs its reviewed owner' USING ERRCODE='23514';END IF;
 IF (OLD.authority_evidence_id IS NOT NULL OR OLD.verified_by_user_id IS NOT NULL) AND (NEW.authority_evidence_id,NEW.verified_by_user_id) IS DISTINCT FROM (OLD.authority_evidence_id,OLD.verified_by_user_id)
 THEN RAISE EXCEPTION 'Guardian proof is immutable' USING ERRCODE='23514';END IF;
 IF (NEW.authority_evidence_id,NEW.verified_by_user_id) IS DISTINCT FROM (OLD.authority_evidence_id,OLD.verified_by_user_id) AND (OLD.status<>'pending' OR NEW.status<>'verified' OR NEW.version<>OLD.version+1 OR NEW.authority_evidence_id IS NULL OR NEW.verified_by_user_id IS NULL)
 THEN RAISE EXCEPTION 'Guardian proof requires its pending verification owner' USING ERRCODE='23514';END IF;
 RETURN NEW;
END; $function$
;

-- Preserve the original production rules after the narrow TEST exception.
CREATE OR REPLACE FUNCTION app.validate_guardian_link_verification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'app'
AS $function$
DECLARE prior text; binding app.object_uploads; object app.objects; uploader uuid; scan app.object_scan_results;
BEGIN
 -- Only the approved pending test link can bypass independent evidence review.
 IF OLD.status='pending' AND NEW.status='active' AND NEW.version=OLD.version+1
 AND OLD.authority_evidence_id IS NULL AND OLD.verified_by_user_id IS NULL AND NEW.authority_evidence_id IS NULL
 AND app.test_parent_link_confirmed(NEW.tenant_id,NEW.id) THEN RETURN NULL; END IF;

 IF NEW.authority_evidence_id IS NOT DISTINCT FROM OLD.authority_evidence_id AND NEW.verified_by_user_id IS NOT DISTINCT FROM OLD.verified_by_user_id THEN RETURN NULL; END IF;
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 SELECT * INTO binding FROM app.object_uploads WHERE tenant_id=NEW.tenant_id AND object_id=NEW.authority_evidence_id AND guardian_link_id=NEW.id;
 SELECT * INTO object FROM app.objects WHERE tenant_id=NEW.tenant_id AND id=NEW.authority_evidence_id FOR SHARE;
 SELECT user_id INTO uploader FROM app.tenant_memberships WHERE tenant_id=NEW.tenant_id AND id=binding.membership_id;
 SELECT * INTO scan FROM app.object_scan_results WHERE tenant_id=NEW.tenant_id AND object_id=NEW.authority_evidence_id ORDER BY scanned_at DESC,id DESC LIMIT 1;
 IF binding.id IS NULL OR binding.owner_version<>OLD.version OR binding.finalized_object_version IS NULL
 OR object.classification<>'restricted' OR object.status<>'clean' OR object.storage_version IS NULL OR scan.result IS DISTINCT FROM 'clean'
 OR uploader IS NULL OR uploader=NEW.verified_by_user_id
 OR NOT EXISTS(SELECT 1 FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND result_resource_type='guardian_links' AND result_resource_id=NEW.id AND operation='guardian_links.create' AND status='completed')
 OR EXISTS(SELECT 1 FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND result_resource_type='guardian_links' AND result_resource_id=NEW.id AND operation IN ('guardian_links.create','guardian_links.edit') AND actor_key=NEW.verified_by_user_id::text)
 OR NOT EXISTS(SELECT 1 FROM app.command_requests WHERE tenant_id=NEW.tenant_id AND result_resource_type='guardian_links' AND result_resource_id=NEW.id AND operation='guardian_links.verify' AND status='completed' AND actor_key=NEW.verified_by_user_id::text)
 OR NOT EXISTS(SELECT 1 FROM app.audit_records WHERE tenant_id=NEW.tenant_id AND resource_type='objects' AND resource_id=NEW.authority_evidence_id AND action='objects.download' AND actor_user_id=NEW.verified_by_user_id AND occurred_at>=scan.scanned_at)
 THEN RAISE EXCEPTION 'Guardian verification requires exact independent clean source proof' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $function$
;

-- Preserve the original production rules after the narrow TEST exception.
CREATE OR REPLACE FUNCTION app.validate_guardian_link_lifecycle()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'app'
AS $function$
DECLARE prior text; owner_operation text;
BEGIN
 -- Only the approved pending test link can bypass independent evidence review.
 IF OLD.status='pending' AND NEW.status='active' AND NEW.version=OLD.version+1
 AND OLD.authority_evidence_id IS NULL AND OLD.verified_by_user_id IS NULL AND NEW.authority_evidence_id IS NULL
 AND app.test_parent_link_confirmed(NEW.tenant_id,NEW.id) THEN RETURN NULL; END IF;

 IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.status='verified' THEN RETURN NULL;END IF;
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 owner_operation:='guardian_links.'||CASE NEW.status WHEN 'active' THEN 'activate' WHEN 'restricted' THEN 'restrict' WHEN 'revoked' THEN 'revoke' ELSE 'unsupported' END;
 IF NEW.version<>OLD.version+1 OR NOT EXISTS(SELECT 1 FROM app.command_requests c WHERE c.tenant_id=NEW.tenant_id AND c.operation=owner_operation AND c.status='completed' AND c.result_resource_type='guardian_links' AND c.result_resource_id=NEW.id
 AND c.request_payload @> jsonb_build_object('entries',jsonb_build_array(jsonb_build_object('key','expected_version','value_type','decimal','decimal',OLD.version::text),jsonb_build_object('key','target_id','value_type','uuid','uuid',NEW.id::text))))
 THEN RAISE EXCEPTION 'Guardian lifecycle requires its exact completed owner command' USING ERRCODE='23514';END IF;
 IF NEW.status IN ('restricted','revoked') AND EXISTS(SELECT 1 FROM app.guardian_access_grants WHERE tenant_id=NEW.tenant_id AND guardian_link_id=NEW.id AND revoked_at IS NULL)
 THEN RAISE EXCEPTION 'Guardian lifecycle must revoke every retained purpose grant' USING ERRCODE='23514';END IF;
 IF NEW.status='active' AND (NEW.authority_evidence_id IS NULL OR NEW.verified_by_user_id IS NULL OR NOT EXISTS(
 SELECT 1 FROM app.object_uploads b JOIN app.objects o ON o.tenant_id=b.tenant_id AND o.id=b.object_id
 WHERE b.tenant_id=NEW.tenant_id AND b.guardian_link_id=NEW.id AND b.guardian_contact_id IS NULL AND b.object_id=NEW.authority_evidence_id AND b.owner_version=OLD.version-1 AND b.finalized_object_version IS NOT NULL
 AND o.classification='restricted' AND o.status IN ('clean','retained') AND o.storage_version IS NOT NULL
 AND (SELECT result FROM app.object_scan_results WHERE tenant_id=o.tenant_id AND object_id=o.id ORDER BY scanned_at DESC,id DESC LIMIT 1)='clean'))
 THEN RAISE EXCEPTION 'Guardian activation requires retained exact clean source proof' USING ERRCODE='23514';END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $function$
;

-- Preserve the original production rules after the narrow TEST exception.
CREATE OR REPLACE FUNCTION app.guardian_purpose_account_source(tenant uuid, member uuid, link uuid, maximum_days integer, review_days integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'app'
AS $function$
DECLARE source_result jsonb;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text OR maximum_days IS NULL OR review_days IS NULL OR review_days<1 OR review_days>90 OR maximum_days<review_days OR maximum_days>365 THEN
  RAISE EXCEPTION 'Invalid source context' USING ERRCODE='P0404';
 END IF;
 SELECT to_jsonb(source) INTO source_result FROM (
SELECT b.*,m.user_id,m.version AS member_version,u.version AS user_version,u.security_version,
   p.id AS proof_id,p.version AS proof_version,sc.calendar_timezone,
   clock_timestamp() AS starts_at,
   LEAST(clock_timestamp()+maximum_days*interval '1 day',m.effective_to,(l.effective_to+1)::timestamp AT TIME ZONE sc.calendar_timezone) AS ends_at,
   ((clock_timestamp() AT TIME ZONE sc.calendar_timezone)::date+review_days::integer)::text AS review_on
   FROM app.guardian_user_bindings b
   JOIN app.guardian_binding_proofs p ON p.tenant_id=b.tenant_id AND p.guardian_user_binding_id=b.id
   JOIN app.command_requests cmd ON cmd.tenant_id=p.tenant_id AND cmd.id=p.command_id AND cmd.operation='guardians.bind-account' AND cmd.status='completed' AND cmd.result_resource_type='guardian_user_bindings' AND cmd.result_resource_id=b.id
   JOIN app.tenant_memberships m ON m.tenant_id=b.tenant_id AND m.id=b.membership_id
   JOIN app.users u ON u.id=m.user_id
   JOIN app.guardian_links l ON l.tenant_id=b.tenant_id AND l.guardian_id=b.guardian_id AND l.id=link
   JOIN app.students st ON st.tenant_id=l.tenant_id AND st.id=l.student_id
   JOIN app.schools sc ON sc.tenant_id=st.tenant_id AND sc.id=st.school_id
   JOIN app.guardians g ON g.tenant_id=b.tenant_id AND g.id=b.guardian_id
   WHERE b.tenant_id=tenant AND b.membership_id=member AND b.status='active' AND m.status='active' AND u.status='active' AND g.status='active' AND sc.status='active' AND st.status<>'merged'
   AND b.verified_at<=clock_timestamp() AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds')
   AND p.guardian_version=g.version AND p.membership_version=m.version
   AND EXISTS(SELECT 1 FROM app.objects o WHERE o.tenant_id=p.tenant_id AND o.id=p.evidence_object_id AND o.classification='restricted' AND o.status IN ('clean','retained') AND o.storage_version IS NOT NULL AND (SELECT result FROM app.object_scan_results WHERE tenant_id=o.tenant_id AND object_id=o.id ORDER BY scanned_at DESC,id DESC LIMIT 1)='clean')
   AND (app.test_parent_link_confirmed(tenant,l.id) OR (EXISTS(SELECT 1 FROM app.objects o WHERE o.tenant_id=l.tenant_id AND o.id=l.authority_evidence_id AND o.classification='restricted' AND o.status IN ('clean','retained') AND o.storage_version IS NOT NULL AND (SELECT result FROM app.object_scan_results WHERE tenant_id=o.tenant_id AND object_id=o.id ORDER BY scanned_at DESC,id DESC LIMIT 1)='clean')))
   AND l.status='active' AND (l.authority_evidence_id IS NOT NULL OR app.test_parent_link_confirmed(tenant,l.id)) AND l.verified_by_user_id IS NOT NULL AND l.verified_by_user_id<>u.id
   AND l.effective_from<=(clock_timestamp() AT TIME ZONE sc.calendar_timezone)::date
   AND (l.effective_to IS NULL OR l.effective_to>=(clock_timestamp() AT TIME ZONE sc.calendar_timezone)::date)
   AND EXISTS(SELECT 1 FROM app.command_requests lc WHERE lc.tenant_id=l.tenant_id AND lc.operation='guardian_links.activate' AND lc.status='completed' AND lc.result_resource_type='guardian_links' AND lc.result_resource_id=l.id)
 ) source;
 RETURN source_result;
END; $function$
;
