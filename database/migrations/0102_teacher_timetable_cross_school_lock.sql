-- Serialise teacher timetable writes across schools.
-- The original guard locked only the assignment's school, so two schools could each
-- insert an overlapping slot for the same teacher. A per-teacher transaction lock,
-- taken after the school lock, makes the overlap check and insert atomic for a teacher.
-- Lock order is always school then teacher, so concurrent writers cannot deadlock.
CREATE OR REPLACE FUNCTION app.guard_teacher_timetable_slot() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE assignment app.teacher_assignments%ROWTYPE;
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Timetable slots are retained' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' AND ((NEW.tenant_id,NEW.id,NEW.assignment_id,NEW.weekday,NEW.start_minute,NEW.end_minute,NEW.created_by_membership_id)
   IS DISTINCT FROM (OLD.tenant_id,OLD.id,OLD.assignment_id,OLD.weekday,OLD.start_minute,OLD.end_minute,OLD.created_by_membership_id)
   OR OLD.status<>'active' OR NEW.status<>'cancelled') THEN
   RAISE EXCEPTION 'Timetable slots change only by cancellation' USING ERRCODE='23514';
  END IF;
  IF NEW.status='cancelled' THEN RETURN NEW; END IF;
  SELECT * INTO assignment FROM app.teacher_assignments WHERE tenant_id=NEW.tenant_id AND id=NEW.assignment_id AND status='active' FOR SHARE;
  IF assignment.id IS NULL THEN RAISE EXCEPTION 'Active teacher assignment is required' USING ERRCODE='23514'; END IF;
  PERFORM id FROM app.schools WHERE tenant_id=NEW.tenant_id AND id=assignment.school_id FOR UPDATE;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text||':teacher:'||assignment.staff_binding_id::text,0));
  IF EXISTS(
   SELECT 1 FROM app.teacher_timetable_slots slot
   JOIN app.teacher_assignments other ON other.tenant_id=slot.tenant_id AND other.id=slot.assignment_id
   WHERE slot.tenant_id=NEW.tenant_id AND slot.status='active' AND slot.weekday=NEW.weekday AND slot.id IS DISTINCT FROM NEW.id
    AND NEW.start_minute<slot.end_minute AND slot.start_minute<NEW.end_minute
    AND (other.staff_binding_id=assignment.staff_binding_id OR other.section_id=assignment.section_id)
  ) THEN RAISE EXCEPTION 'Teacher or section already has a slot at this time' USING ERRCODE='23505'; END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guard_teacher_timetable_slot() FROM PUBLIC;
