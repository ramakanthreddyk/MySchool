-- Return only a revision for the same child and school as the authorised results page.
CREATE FUNCTION app.guardian_report_revision(tenant uuid,member uuid,student uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE source jsonb; purpose jsonb; school uuid; revision text;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text OR student IS NULL THEN
  RAISE EXCEPTION 'Invalid report context' USING ERRCODE='P0404';
 END IF;
 source:=app.guardian_portal_children_source(tenant,member,student);
 IF source IS NULL OR jsonb_array_length(source)=0 THEN RETURN NULL; END IF;
 purpose:=app.guardian_purpose_source(tenant,member,student,'academic');
 school:=(source->0->>'school_id')::uuid;
 IF purpose IS NULL OR school IS NULL OR school IS DISTINCT FROM (purpose->>'school_id')::uuid THEN RETURN NULL; END IF;
 -- A correction increments only that child's result version. Publication adds a new ID.
 SELECT encode(sha256(convert_to(coalesce(string_agg(r.id::text||':'||r.version::text,',' ORDER BY r.id),''),'UTF8')),'hex')
 INTO revision
 FROM app.assessment_results r
 JOIN app.assessments a ON a.tenant_id=r.tenant_id AND a.id=r.assessment_id
 JOIN app.sections x ON x.tenant_id=a.tenant_id AND x.id=a.section_id
 JOIN app.programmes p ON p.tenant_id=x.tenant_id AND p.id=x.programme_id
 WHERE r.tenant_id=tenant AND r.student_id=student AND a.school_id=school AND p.school_id=school
  AND a.status='published' AND a.published_at IS NOT NULL;
 RETURN revision;
END $$;
REVOKE ALL ON FUNCTION app.guardian_report_revision(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.guardian_report_revision(uuid,uuid,uuid) TO myschool_runtime;
