-- Preserve scoped authority and current-year lifecycle. Prior years never activate a student.
CREATE OR REPLACE FUNCTION app.lock_enrolment_target(token text,tenant uuid,target uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor jsonb; record app.enrolments%ROWTYPE;
BEGIN
 actor:=app.lock_setup_authority(token,tenant);
 IF actor->>'organisation_status'<>'active' THEN
  RAISE EXCEPTION 'Current placement authority required' USING ERRCODE='P0404';
 END IF;
 SELECT * INTO record FROM app.enrolments WHERE tenant_id=tenant AND id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Placement unavailable' USING ERRCODE='P0404'; END IF;
 PERFORM 1 FROM app.students WHERE tenant_id=tenant AND id=record.student_id FOR UPDATE;
 PERFORM 1 FROM app.sections WHERE tenant_id=tenant AND id=record.section_id FOR UPDATE;
 PERFORM 1 FROM app.schools WHERE tenant_id=tenant AND id=record.school_id FOR SHARE;
 PERFORM 1 FROM app.programmes WHERE tenant_id=tenant AND id=record.programme_id FOR SHARE;
 PERFORM 1 FROM app.academic_years WHERE tenant_id=tenant AND id=record.academic_year_id FOR SHARE;
 IF NOT EXISTS(
  SELECT 1 FROM app.schools s
  JOIN app.students u ON u.tenant_id=s.tenant_id AND u.school_id=s.id
  JOIN app.programmes p ON p.tenant_id=s.tenant_id AND p.school_id=s.id
  JOIN app.academic_years y ON y.tenant_id=s.tenant_id AND y.school_id=s.id
  JOIN app.sections x ON x.tenant_id=s.tenant_id AND x.programme_id=p.id AND x.academic_year_id=y.id
  WHERE s.tenant_id=tenant AND s.id=record.school_id AND s.status='active'
  AND u.id=record.student_id AND u.status IN ('prospect','active','inactive') AND u.merged_into_id IS NULL
  AND p.id=record.programme_id AND p.status='active' AND y.id=record.academic_year_id AND x.id=record.section_id
  AND ((y.status='active' AND x.status='active') OR
       (record.status IN ('draft','ended') AND record.billable IS FALSE AND record.effective_to IS NOT NULL
        AND y.status IN ('draft','active') AND x.status IN ('draft','active')
        AND y.ends_on<(clock_timestamp() AT TIME ZONE s.calendar_timezone)::date))
  AND record.effective_from BETWEEN y.starts_on AND y.ends_on
  AND (record.effective_to IS NULL OR record.effective_to BETWEEN record.effective_from AND y.ends_on)
 ) THEN RAISE EXCEPTION 'Placement sources unavailable' USING ERRCODE='P0404'; END IF;
 RETURN to_jsonb(record);
END; $$;
REVOKE ALL ON FUNCTION app.lock_enrolment_target(text,uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app.transition_enrolment(token text,tenant uuid,target uuid,expected integer,action text,on_date date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE record app.enrolments%ROWTYPE; today date; year_end date; next_status text; last_day date;
BEGIN
 PERFORM app.lock_enrolment_target(token,tenant,target);
 SELECT * INTO record FROM app.enrolments WHERE tenant_id=tenant AND id=target;
 IF record.version<>expected THEN RAISE EXCEPTION 'Placement version changed' USING ERRCODE='P0412'; END IF;
 SELECT (clock_timestamp() AT TIME ZONE s.calendar_timezone)::date,y.ends_on INTO today,year_end
 FROM app.schools s JOIN app.students u ON u.tenant_id=s.tenant_id AND u.school_id=s.id
 JOIN app.programmes p ON p.tenant_id=s.tenant_id AND p.school_id=s.id
 JOIN app.academic_years y ON y.tenant_id=s.tenant_id AND y.school_id=s.id
 JOIN app.sections x ON x.tenant_id=s.tenant_id AND x.programme_id=p.id AND x.academic_year_id=y.id
 WHERE s.tenant_id=tenant AND s.id=record.school_id AND s.status='active'
 AND u.id=record.student_id AND u.status IN ('prospect','active','inactive') AND u.merged_into_id IS NULL
 AND p.id=record.programme_id AND p.status='active' AND y.id=record.academic_year_id AND x.id=record.section_id
  AND ((y.status='active' AND x.status='active') OR
       (record.status IN ('draft','ended') AND record.billable IS FALSE AND record.effective_to IS NOT NULL
        AND y.status IN ('draft','active') AND x.status IN ('draft','active')
        AND y.ends_on<(clock_timestamp() AT TIME ZONE s.calendar_timezone)::date))
 AND record.effective_from BETWEEN y.starts_on AND y.ends_on
 AND (record.effective_to IS NULL OR record.effective_to BETWEEN record.effective_from AND y.ends_on);
 IF today IS NULL OR on_date IS NULL OR NOT isfinite(on_date) THEN
  RAISE EXCEPTION 'Current active placement prerequisites required' USING ERRCODE='23514';
 END IF;
 last_day:=record.effective_to;
 IF action='approve' AND record.status='draft' AND on_date=today THEN
  IF year_end<today THEN
   IF last_day IS NULL OR record.billable IS NOT FALSE OR EXISTS(
    SELECT 1 FROM app.enrolments e WHERE e.tenant_id=tenant AND e.student_id=record.student_id
     AND e.id<>target AND e.status IN ('approved','scheduled','active','ended')
     AND daterange(e.effective_from,e.effective_to,'[]') && daterange(record.effective_from,last_day,'[]')
   ) THEN RAISE EXCEPTION 'Historical placement requires distinct non-billable dates' USING ERRCODE='23514'; END IF;
   next_status:='ended';
  ELSE next_status:='approved';
  END IF;
 ELSIF action='apply' AND record.status='approved' AND on_date=today
  AND record.effective_from<=today AND today<=year_end AND (last_day IS NULL OR last_day>=today) THEN next_status:='active';
 ELSIF action='end' AND record.status IN ('active','scheduled') AND on_date<=today
  AND on_date>record.effective_from AND on_date<=year_end+1 AND (last_day IS NULL OR on_date<=last_day+1) THEN
  next_status:='ended'; last_day:=on_date-1;
 ELSE RAISE EXCEPTION 'Unsupported placement transition or date' USING ERRCODE='23514';
 END IF;
 UPDATE app.enrolments SET status=next_status,effective_to=last_day,version=version+1,updated_at=clock_timestamp()
 WHERE tenant_id=tenant AND id=target RETURNING * INTO record;
 IF next_status='active' THEN
  UPDATE app.students SET status='active',version=version+1,updated_at=clock_timestamp()
  WHERE tenant_id=tenant AND id=record.student_id AND status IN ('prospect','inactive');
 ELSIF next_status='ended' AND action='end' THEN
  UPDATE app.students SET status='inactive',version=version+1,updated_at=clock_timestamp()
  WHERE tenant_id=tenant AND id=record.student_id AND status='active'
   AND NOT EXISTS(SELECT 1 FROM app.enrolments other
    WHERE other.tenant_id=tenant AND other.student_id=record.student_id
      AND other.id<>record.id AND other.status='active');
 END IF;
 RETURN to_jsonb(record);
END; $$;
REVOKE ALL ON FUNCTION app.transition_enrolment(text,uuid,uuid,integer,text,date) FROM PUBLIC;
