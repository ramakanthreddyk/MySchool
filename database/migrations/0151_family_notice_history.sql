-- Keep the prior overload available during rolling upgrades.
CREATE FUNCTION app.guardian_portal_notices_source(tenant uuid,member uuid,student_filter uuid,category text,before_time timestamptz,before_id uuid,page_size integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE source_result jsonb;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text THEN
  RAISE EXCEPTION 'Invalid tenant context' USING ERRCODE='P0404';
 END IF;
 SELECT coalesce(jsonb_agg(row_to_json(source) ORDER BY source.sent_at DESC,source.id DESC),'[]'::jsonb) INTO source_result FROM (
  SELECT n.id,n.school_id,n.title,n.body,n.purpose,n.created_at AS sent_at,(n.audience_definition->>'student_id')::uuid AS student_id
  FROM app.message_jobs j
  JOIN app.notices n ON n.tenant_id=j.tenant_id AND n.id=j.notice_id
  WHERE j.tenant_id=tenant AND j.recipient_membership_id=member AND j.status='delivered'
  AND (category IS NULL OR n.purpose::text=category)
  AND (before_time IS NULL OR (n.created_at,n.id)<(before_time,before_id))
  AND (student_filter IS NULL OR (n.audience_definition->>'student_id')::uuid=student_filter)
  AND jsonb_array_length(app.guardian_portal_children_source(tenant,member,(n.audience_definition->>'student_id')::uuid))>0
  ORDER BY n.created_at DESC,n.id DESC LIMIT greatest(1,least(page_size,101))
 ) source;
 RETURN source_result;
END $$;
REVOKE ALL ON FUNCTION app.guardian_portal_notices_source(uuid,uuid,uuid,text,timestamptz,uuid,integer) FROM PUBLIC;
