-- Restore the scoped password-authenticated placement policy from migration 0064.
-- Migration 0122 retained the student lifecycle changes but inadvertently restored the older MFA-only guard.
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
  AND p.id=record.programme_id AND p.status='active' AND y.id=record.academic_year_id AND y.status='active'
  AND x.id=record.section_id AND x.status='active'
  AND record.effective_from BETWEEN y.starts_on AND y.ends_on
  AND (record.effective_to IS NULL OR record.effective_to BETWEEN record.effective_from AND y.ends_on)
 ) THEN RAISE EXCEPTION 'Placement sources unavailable' USING ERRCODE='P0404'; END IF;
 RETURN to_jsonb(record);
END; $$;
REVOKE ALL ON FUNCTION app.lock_enrolment_target(text,uuid,uuid) FROM PUBLIC;
