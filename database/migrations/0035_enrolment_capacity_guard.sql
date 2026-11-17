-- MVP enrolment capacity invariant. Retains migration 0034 and replaces only its function body.
CREATE OR REPLACE FUNCTION app.validate_enrolment_mvp() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE student_school uuid; programme_school uuid; year_school uuid; section_school uuid; section_programme uuid; section_year uuid; year_start date; year_end date; section_capacity integer;
BEGIN
 SELECT school_id INTO student_school FROM app.students WHERE tenant_id=NEW.tenant_id AND id=NEW.student_id;
 SELECT school_id INTO programme_school FROM app.programmes WHERE tenant_id=NEW.tenant_id AND id=NEW.programme_id;
 SELECT school_id,starts_on,ends_on INTO year_school,year_start,year_end FROM app.academic_years WHERE tenant_id=NEW.tenant_id AND id=NEW.academic_year_id;
 SELECT p.school_id,s.programme_id,s.academic_year_id,s.capacity INTO section_school,section_programme,section_year,section_capacity FROM app.sections s JOIN app.programmes p ON p.tenant_id=s.tenant_id AND p.id=s.programme_id WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.section_id;
 IF student_school IS NULL OR programme_school IS NULL OR year_school IS NULL OR section_school IS NULL OR student_school<>NEW.school_id OR programme_school<>NEW.school_id OR year_school<>NEW.school_id OR section_school<>NEW.school_id OR section_programme<>NEW.programme_id OR section_year<>NEW.academic_year_id THEN RAISE EXCEPTION 'Enrolment parents must share student school, programme and academic year' USING ERRCODE='23514'; END IF;
 IF NEW.effective_from<year_start OR NEW.effective_to IS NOT NULL AND NEW.effective_to>year_end THEN RAISE EXCEPTION 'Enrolment interval must remain inside its academic year' USING ERRCODE='23514'; END IF;
 IF NEW.status IN ('approved','scheduled','active') AND EXISTS(SELECT 1 FROM app.enrolments e WHERE e.tenant_id=NEW.tenant_id AND e.student_id=NEW.student_id AND e.id<>NEW.id AND e.status IN ('approved','scheduled','active') AND daterange(e.effective_from,COALESCE(e.effective_to,'infinity'::date),'[]')&&daterange(NEW.effective_from,COALESCE(NEW.effective_to,'infinity'::date),'[]')) THEN RAISE EXCEPTION 'Student already has an overlapping effective enrolment' USING ERRCODE='23514'; END IF;
 IF NEW.status IN ('approved','scheduled','active') AND (SELECT count(*) FROM app.enrolments e WHERE e.tenant_id=NEW.tenant_id AND e.section_id=NEW.section_id AND e.id<>NEW.id AND e.status IN ('approved','scheduled','active') AND daterange(e.effective_from,COALESCE(e.effective_to,'infinity'::date),'[]')&&daterange(NEW.effective_from,COALESCE(NEW.effective_to,'infinity'::date),'[]'))>=section_capacity THEN RAISE EXCEPTION 'Section capacity is exhausted for the requested enrolment interval' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
