-- Read-only family projection. The web/evidence role gets EXECUTE only after
-- grant-evidence is rerun; it never receives attendance-table SELECT.
CREATE FUNCTION app.guardian_portal_attendance_page(
  tenant uuid, member uuid, student uuid, before_date date, before_item uuid, page_size integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE source jsonb; purpose jsonb; school uuid; today date; records jsonb;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text
    OR student IS NULL OR page_size IS NULL OR page_size<1 OR page_size>100
    OR ((before_date IS NULL) <> (before_item IS NULL)) THEN
  RAISE EXCEPTION 'Invalid portal attendance context' USING ERRCODE='P0404';
 END IF;
 source:=app.guardian_portal_children_source(tenant,member,student);
 IF source IS NULL OR jsonb_array_length(source)=0 THEN RETURN NULL; END IF;
 purpose:=app.guardian_purpose_source(tenant,member,student,'attendance');
 IF purpose IS NULL THEN RETURN NULL; END IF;
 school:=(source->0->>'school_id')::uuid;
 IF school IS DISTINCT FROM (purpose->>'school_id')::uuid THEN RETURN NULL; END IF;
 SELECT (clock_timestamp() AT TIME ZONE calendar_timezone)::date INTO today
 FROM app.schools WHERE tenant_id=tenant AND id=school AND status='active';
 IF today IS NULL THEN RETURN NULL; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'id',page.id,'local_date',page.local_date,'code',page.code
 ) ORDER BY page.local_date DESC,page.id DESC),'[]'::jsonb) INTO records
 FROM (
  SELECT r.id,s.local_date,en.code
  FROM app.attendance_roster_items r
  JOIN app.attendance_sessions s ON s.tenant_id=r.tenant_id AND s.id=r.session_id
  JOIN app.sections section ON section.tenant_id=s.tenant_id AND section.id=s.section_id
  JOIN app.attendance_entries en ON en.tenant_id=r.tenant_id AND en.roster_item_id=r.id
  WHERE r.tenant_id=tenant AND r.student_id=student AND section.school_id=school
    AND s.kind='daily' AND s.status IN ('submitted','locked')
    AND s.local_date<=today AND en.code<>'unknown'
    AND (before_date IS NULL OR (s.local_date,r.id)<(before_date,before_item))
  ORDER BY s.local_date DESC,r.id DESC LIMIT page_size+1
 ) page;
 RETURN records;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_portal_attendance_page(uuid,uuid,uuid,date,uuid,integer) FROM PUBLIC;
