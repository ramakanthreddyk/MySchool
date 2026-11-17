-- Permit the fee owner to version an unchanged active mapping after an idempotent regeneration.
CREATE OR REPLACE FUNCTION app.guard_fee_assignment() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE item app.fee_items%ROWTYPE;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Fee assignments are retained' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.status='active' AND NEW.status='active' AND
    (to_jsonb(NEW)-ARRAY['updated_at','version'])=(to_jsonb(OLD)-ARRAY['updated_at','version']) THEN
   RETURN NEW;
  END IF;
  IF OLD.status<>'active' OR NEW.status<>'cancelled' OR
    (to_jsonb(NEW)-ARRAY['status','cancelled_reason','updated_at','version'])<>(to_jsonb(OLD)-ARRAY['status','cancelled_reason','updated_at','version']) THEN
   RAISE EXCEPTION 'Fee assignments change only by cancellation' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO item FROM app.fee_items WHERE tenant_id=NEW.tenant_id AND id=NEW.fee_item_id FOR SHARE;
 IF item.status<>'active' OR item.school_id<>NEW.school_id OR item.currency<>NEW.currency OR item.amount<>NEW.amount THEN RAISE EXCEPTION 'Fee item unavailable' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app.academic_years y WHERE y.tenant_id=NEW.tenant_id AND y.id=NEW.academic_year_id AND y.school_id=NEW.school_id AND y.status IN ('draft','active') AND NEW.due_on BETWEEN y.starts_on - 90 AND y.ends_on) THEN
  RAISE EXCEPTION 'Academic year unavailable' USING ERRCODE='23514'; END IF;
 IF NEW.grade_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app.grades g WHERE g.tenant_id=NEW.tenant_id AND g.id=NEW.grade_id AND g.school_id=NEW.school_id) THEN RAISE EXCEPTION 'Grade unavailable' USING ERRCODE='23514'; END IF;
 IF NEW.section_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app.sections s WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.section_id AND s.academic_year_id=NEW.academic_year_id) THEN RAISE EXCEPTION 'Section unavailable' USING ERRCODE='23514'; END IF;
 IF NEW.student_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app.students s WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.student_id AND s.school_id=NEW.school_id) THEN RAISE EXCEPTION 'Student unavailable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
