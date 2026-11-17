-- Forward-only academic configuration owner prerequisites. No role or approved
-- policy is created. Legacy rows remain retained; new/changed rows are checked.
ALTER TABLE app.programmes ALTER COLUMN status SET DEFAULT 'active';
ALTER TABLE app.grades ALTER COLUMN status SET DEFAULT 'active';
ALTER TABLE app.sections ALTER COLUMN status SET DEFAULT 'draft';
ALTER TABLE app.programmes ADD CONSTRAINT programme_parallel_owner_required CHECK(NOT parallel_allowed) NOT VALID;
ALTER TABLE app.sections ADD CONSTRAINT section_positive_capacity CHECK(capacity BETWEEN 1 AND 1000) NOT VALID;
ALTER TABLE app.grades ADD CONSTRAINT grade_positive_progression CHECK(progression_sequence IS NULL OR progression_sequence BETWEEN 1 AND 1000) NOT VALID;

CREATE FUNCTION app.freeze_academic_setup_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
  RAISE EXCEPTION 'Academic identity is immutable' USING ERRCODE='23514';
 END IF;
 IF TG_TABLE_NAME='programmes' THEN
  IF (NEW.school_id,NEW.code,NEW.parallel_allowed) IS DISTINCT FROM (OLD.school_id,OLD.code,OLD.parallel_allowed) THEN
   RAISE EXCEPTION 'Programme placement identity requires its owner' USING ERRCODE='23514';
  END IF;
 ELSIF TG_TABLE_NAME='grades' THEN
  IF (NEW.school_id,NEW.programme_id,NEW.code) IS DISTINCT FROM (OLD.school_id,OLD.programme_id,OLD.code) THEN
   RAISE EXCEPTION 'Grade placement identity is immutable' USING ERRCODE='23514';
  END IF;
  IF NEW.progression_sequence IS DISTINCT FROM OLD.progression_sequence AND
    (to_regclass('app.enrolments') IS NOT NULL OR to_regclass('app.progression_decisions') IS NOT NULL) THEN
   RAISE EXCEPTION 'Progression requires retained usage owner' USING ERRCODE='23514';
  END IF;
 ELSE
  IF (NEW.academic_year_id,NEW.grade_id,NEW.programme_id,NEW.campus_id) IS DISTINCT FROM (OLD.academic_year_id,OLD.grade_id,OLD.programme_id,OLD.campus_id) THEN
   RAISE EXCEPTION 'Section placement parents are immutable' USING ERRCODE='23514';
  END IF;
  IF (NEW.name,NEW.capacity) IS DISTINCT FROM (OLD.name,OLD.capacity) AND OLD.status<>'draft' THEN
   RAISE EXCEPTION 'Active section changes require its owner' USING ERRCODE='23514';
  END IF;
  IF NEW.capacity IS DISTINCT FROM OLD.capacity AND
    (to_regclass('app.enrolments') IS NOT NULL OR to_regclass('app.capacity_reservations') IS NOT NULL) THEN
   RAISE EXCEPTION 'Capacity requires retained usage owner' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.freeze_academic_setup_identity() FROM PUBLIC;
CREATE TRIGGER programme_identity_frozen BEFORE UPDATE ON app.programmes FOR EACH ROW EXECUTE FUNCTION app.freeze_academic_setup_identity();
CREATE TRIGGER grade_identity_frozen BEFORE UPDATE ON app.grades FOR EACH ROW EXECUTE FUNCTION app.freeze_academic_setup_identity();
CREATE TRIGGER section_identity_frozen BEFORE UPDATE ON app.sections FOR EACH ROW EXECUTE FUNCTION app.freeze_academic_setup_identity();
