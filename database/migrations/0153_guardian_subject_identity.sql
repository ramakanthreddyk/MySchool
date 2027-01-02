-- Keep the 0055 authorization and paging rules. The service scopes subject identity before serialization.
CREATE OR REPLACE FUNCTION app.guardian_portal_results_page(
 tenant uuid, member uuid, student uuid, before_date date, before_item uuid, page_size integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE source jsonb; purpose jsonb; school uuid; records jsonb;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text
    OR student IS NULL OR page_size IS NULL OR page_size<1 OR page_size>100
    OR ((before_date IS NULL) <> (before_item IS NULL)) THEN
  RAISE EXCEPTION 'Invalid portal results context' USING ERRCODE='P0404';
 END IF;
 source:=app.guardian_portal_children_source(tenant,member,student);
 IF source IS NULL OR jsonb_array_length(source)=0 THEN RETURN NULL; END IF;
 purpose:=app.guardian_purpose_source(tenant,member,student,'academic');
 IF purpose IS NULL THEN RETURN NULL; END IF;
 school:=(source->0->>'school_id')::uuid;
 IF school IS DISTINCT FROM (purpose->>'school_id')::uuid THEN RETURN NULL; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'id',page.id,'subject_id',page.subject_id,'subject',page.subject_name,'title',page.title,
  'assessed_on',page.assessed_on,'max_mark',page.max_mark::text,
  'mark',CASE WHEN page.absent THEN NULL ELSE page.mark::text END,
  'absent',page.absent,'grade_label',page.grade_label,'remark',page.remark,
  'published_at',page.published_at
 ) ORDER BY page.assessed_on DESC,page.id DESC),'[]'::jsonb) INTO records
 FROM (
  SELECT a.id,a.subject_id,a.subject_name,a.title,a.assessed_on,a.max_mark,
         r.mark,r.absent,r.grade_label,r.remark,a.published_at
  FROM app.assessment_results r
  JOIN app.assessments a ON a.tenant_id=r.tenant_id AND a.id=r.assessment_id
  JOIN app.sections section ON section.tenant_id=a.tenant_id AND section.id=a.section_id
  JOIN app.programmes programme ON programme.tenant_id=section.tenant_id AND programme.id=section.programme_id
  WHERE r.tenant_id=tenant AND r.student_id=student
    AND a.school_id=school AND programme.school_id=school
    AND a.status='published' AND a.published_at IS NOT NULL
    AND (before_date IS NULL OR (a.assessed_on,a.id)<(before_date,before_item))
  ORDER BY a.assessed_on DESC,a.id DESC LIMIT page_size+1
 ) page;
 RETURN records;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_portal_results_page(uuid,uuid,uuid,date,uuid,integer) FROM PUBLIC;
