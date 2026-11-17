-- Trusted source locking for the purpose owner. No role or business approval.
CREATE FUNCTION app.lock_guardian_purpose_sources(tenant uuid,link uuid,member uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text THEN
  RAISE EXCEPTION 'Invalid tenant context' USING ERRCODE='P0404';
 END IF;
 PERFORM id FROM app.organisations WHERE id=tenant FOR UPDATE;
 IF link IS NULL THEN RETURN;END IF;
 PERFORM l.id FROM app.guardian_links l WHERE l.tenant_id=tenant AND l.id=link FOR SHARE;
 PERFORM g.id FROM app.guardians g JOIN app.guardian_links l ON l.tenant_id=g.tenant_id AND l.guardian_id=g.id WHERE l.tenant_id=tenant AND l.id=link FOR SHARE OF g;
 PERFORM s.id FROM app.students s JOIN app.guardian_links l ON l.tenant_id=s.tenant_id AND l.student_id=s.id WHERE l.tenant_id=tenant AND l.id=link FOR SHARE OF s;
 PERFORM sc.id FROM app.schools sc JOIN app.students s ON s.tenant_id=sc.tenant_id AND s.school_id=sc.id JOIN app.guardian_links l ON l.tenant_id=s.tenant_id AND l.student_id=s.id WHERE l.tenant_id=tenant AND l.id=link FOR SHARE OF sc;
 PERFORM b.id FROM app.guardian_user_bindings b JOIN app.guardian_links l ON l.tenant_id=b.tenant_id AND l.guardian_id=b.guardian_id WHERE l.tenant_id=tenant AND l.id=link AND b.membership_id=member FOR SHARE OF b;
 PERFORM p.id FROM app.guardian_binding_proofs p JOIN app.guardian_user_bindings b ON b.tenant_id=p.tenant_id AND b.id=p.guardian_user_binding_id JOIN app.guardian_links l ON l.tenant_id=b.tenant_id AND l.guardian_id=b.guardian_id WHERE l.tenant_id=tenant AND l.id=link AND b.membership_id=member FOR SHARE OF p;
 PERFORM o.id FROM app.objects o WHERE o.tenant_id=tenant AND (o.id IN (SELECT authority_evidence_id FROM app.guardian_links WHERE tenant_id=tenant AND id=link) OR o.id IN (SELECT p.evidence_object_id FROM app.guardian_binding_proofs p JOIN app.guardian_user_bindings b ON b.tenant_id=p.tenant_id AND b.id=p.guardian_user_binding_id JOIN app.guardian_links l ON l.tenant_id=b.tenant_id AND l.guardian_id=b.guardian_id WHERE l.tenant_id=tenant AND l.id=link AND b.membership_id=member)) ORDER BY o.id FOR SHARE;
END; $$;
REVOKE ALL ON FUNCTION app.lock_guardian_purpose_sources(uuid,uuid,uuid) FROM PUBLIC;

-- Exact account source projection without granting session or identity writes.
CREATE FUNCTION app.guardian_purpose_account_source(tenant uuid,member uuid,link uuid,maximum_days integer,review_days integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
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
   AND p.guardian_version=g.version AND p.membership_version=m.version AND p.user_version=u.version AND p.user_security_version=u.security_version
   AND EXISTS(SELECT 1 FROM app.objects o WHERE o.tenant_id=p.tenant_id AND o.id=p.evidence_object_id AND o.classification='restricted' AND o.status IN ('clean','retained') AND o.storage_version IS NOT NULL AND (SELECT result FROM app.object_scan_results WHERE tenant_id=o.tenant_id AND object_id=o.id ORDER BY scanned_at DESC,id DESC LIMIT 1)='clean')
   AND EXISTS(SELECT 1 FROM app.objects o WHERE o.tenant_id=l.tenant_id AND o.id=l.authority_evidence_id AND o.classification='restricted' AND o.status IN ('clean','retained') AND o.storage_version IS NOT NULL AND (SELECT result FROM app.object_scan_results WHERE tenant_id=o.tenant_id AND object_id=o.id ORDER BY scanned_at DESC,id DESC LIMIT 1)='clean')
   AND l.status='active' AND l.authority_evidence_id IS NOT NULL AND l.verified_by_user_id IS NOT NULL AND l.verified_by_user_id<>u.id
   AND l.effective_from<=(clock_timestamp() AT TIME ZONE sc.calendar_timezone)::date
   AND (l.effective_to IS NULL OR l.effective_to>=(clock_timestamp() AT TIME ZONE sc.calendar_timezone)::date)
   AND EXISTS(SELECT 1 FROM app.command_requests lc WHERE lc.tenant_id=l.tenant_id AND lc.operation='guardian_links.activate' AND lc.status='completed' AND lc.result_resource_type='guardian_links' AND lc.result_resource_id=l.id)
   
 ) source;
 RETURN source_result;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_purpose_account_source(uuid,uuid,uuid,integer,integer) FROM PUBLIC;

-- Private prerequisite projection. Portal permission/capability and paging
-- are independently enforced by the authenticated portal owner.
CREATE FUNCTION app.guardian_portal_children_source(tenant uuid,member uuid,student_filter uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE source_result jsonb;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text THEN
  RAISE EXCEPTION 'Invalid tenant context' USING ERRCODE='P0404';
 END IF;
 SELECT coalesce(jsonb_agg(row_to_json(source)),'[]'::jsonb) INTO source_result FROM (
  SELECT s.id,s.school_id,coalesce(nullif(s.preferred_name,''),s.legal_name) AS display_name,
   s.version AS student_version,l.id AS link_id,l.version AS link_version,
   g.id AS grant_id,g.version AS grant_version,g.access_version,b.id AS binding_id,b.version AS binding_version
  FROM app.guardian_access_grants g
  JOIN app.guardian_links l ON l.tenant_id=g.tenant_id AND l.id=g.guardian_link_id
  JOIN app.students s ON s.tenant_id=l.tenant_id AND s.id=l.student_id
  JOIN app.guardian_user_bindings b ON b.tenant_id=l.tenant_id AND b.guardian_id=l.guardian_id AND b.membership_id=g.membership_id
  WHERE g.tenant_id=tenant AND g.membership_id=member AND (student_filter IS NULL OR s.id=student_filter)
  AND g.revoked_at IS NULL AND app.guardian_purpose_source(tenant,member,s.id,'academic') IS NOT NULL
  AND app.guardian_purpose_account_source(tenant,member,l.id,1,1) IS NOT NULL
  AND EXISTS(SELECT 1 FROM app.command_requests cmd WHERE cmd.tenant_id=g.tenant_id AND cmd.operation='guardian_access_grants.grant' AND cmd.status='completed' AND cmd.result_resource_type='guardian_access_grants' AND cmd.result_resource_id=g.id)
  ORDER BY s.id,g.id LIMIT 1001
 ) source;
 RETURN source_result;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_portal_children_source(uuid,uuid,uuid) FROM PUBLIC;
