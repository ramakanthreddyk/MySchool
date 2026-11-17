-- Keep active placement creation behind a trusted owner function, not a table status grant.
CREATE FUNCTION app.create_rollover_placement(token text,tenant uuid,source_id uuid,target_year uuid,target_section uuid,target_from date,target_to date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; old app.enrolments%ROWTYPE; year_row app.academic_years%ROWTYPE; section_row app.sections%ROWTYPE; result app.enrolments%ROWTYPE;
BEGIN
 actor:=app.lock_setup_authority(token,tenant);
 IF actor->>'organisation_status'<>'active' THEN RAISE EXCEPTION 'Current placement authority required' USING ERRCODE='P0404'; END IF;
 PERFORM app.lock_enrolment_target(token,tenant,source_id);
 SELECT * INTO old FROM app.enrolments WHERE tenant_id=tenant AND id=source_id FOR UPDATE;
 SELECT * INTO year_row FROM app.academic_years WHERE tenant_id=tenant AND id=target_year FOR SHARE;
 SELECT * INTO section_row FROM app.sections WHERE tenant_id=tenant AND id=target_section FOR SHARE;
 IF old.status<>'active' OR old.effective_to IS NULL OR year_row.id IS NULL OR year_row.status<>'active'
  OR year_row.school_id<>old.school_id OR target_from<>year_row.starts_on OR target_to<>year_row.ends_on
  OR section_row.id IS NULL OR section_row.academic_year_id<>target_year OR section_row.status<>'active'
  OR old.effective_to>=target_from THEN RAISE EXCEPTION 'Rollover placement prerequisites changed' USING ERRCODE='23514'; END IF;
 INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,effective_to,status,billable)
 SELECT tenant,old.student_id,old.school_id,section_row.programme_id,target_year,target_section,target_from,target_to,'active',old.billable
 RETURNING * INTO result;
 RETURN to_jsonb(result);
END; $$;
REVOKE ALL ON FUNCTION app.create_rollover_placement(text,uuid,uuid,uuid,uuid,date,date) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='myschool_runtime') THEN
  GRANT EXECUTE ON FUNCTION app.create_rollover_placement(text,uuid,uuid,uuid,uuid,date,date) TO myschool_runtime;
 END IF;
END $$;
