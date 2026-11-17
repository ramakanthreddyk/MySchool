-- Prerequisite records retain canonical identity. Optional owners not installed
-- by this stage remain physically NULL guarded by the compiler.
ALTER TABLE app.students ADD CONSTRAINT student_name_present CHECK (length(btrim(legal_name))>0 AND length(btrim(local_reference))>0),
 ADD CONSTRAINT student_birth_finite CHECK (birth_date IS NULL OR birth_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 ADD CONSTRAINT student_merge_shape CHECK ((status='merged')=(merged_into_id IS NOT NULL) AND merged_into_id IS DISTINCT FROM id);
ALTER TABLE app.guardians ADD CONSTRAINT guardian_name_present CHECK (length(btrim(legal_name))>0 AND length(btrim(preferred_language))>0);
ALTER TABLE app.student_aliases ADD CONSTRAINT alias_value_present CHECK (length(btrim(value))>0);
ALTER TABLE app.families ADD CONSTRAINT family_label_present CHECK (length(btrim(label))>0);
ALTER TABLE app.family_students ADD CONSTRAINT family_interval_finite CHECK (effective_from BETWEEN DATE '0001-01-01' AND DATE '9999-12-31' AND (effective_to IS NULL OR effective_to BETWEEN effective_from AND DATE '9999-12-31'));
ALTER TABLE app.guardian_contacts ADD CONSTRAINT contact_value_present CHECK (length(btrim(value))>0 AND length(btrim(purpose))>0),
 ADD CONSTRAINT contact_verification_finite CHECK (verified_at IS NULL OR isfinite(verified_at));
ALTER TABLE app.guardian_links ADD CONSTRAINT guardian_link_interval_finite CHECK (effective_from BETWEEN DATE '0001-01-01' AND DATE '9999-12-31' AND (effective_to IS NULL OR effective_to BETWEEN effective_from AND DATE '9999-12-31')),
 ADD CONSTRAINT guardian_relationship_present CHECK (length(btrim(relationship))>0),
 ADD CONSTRAINT guardian_verified_attribution CHECK (status NOT IN ('verified','active','restricted') OR verified_by_user_id IS NOT NULL);
ALTER TABLE app.student_contact_authorities ADD CONSTRAINT contact_authority_interval_finite CHECK (isfinite(effective_from) AND (effective_to IS NULL OR (isfinite(effective_to) AND effective_to>effective_from))),
 ADD CONSTRAINT contact_authority_value_present CHECK (length(btrim(name))>0 AND length(btrim(contact_value))>0);
ALTER TABLE app.programmes ADD CONSTRAINT programme_label_present CHECK (length(btrim(code))>0 AND length(btrim(name))>0);
ALTER TABLE app.grades ADD CONSTRAINT grade_label_present CHECK (length(btrim(code))>0 AND length(btrim(name))>0);
ALTER TABLE app.sections ADD CONSTRAINT section_label_present CHECK (length(btrim(name))>0);

-- This initial stage serializes prerequisite graph writes on the real tenant
-- root. Future owner services can narrow locking after external contention
-- acceptance. Locks and final-state checks also cover parent edits.
CREATE FUNCTION app.lock_registry_graph() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE saved_tenant text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.tenant_id<>OLD.tenant_id THEN RAISE EXCEPTION 'Tenant identity cannot be reassigned' USING ERRCODE='23514'; END IF;
 saved_tenant:=current_setting('app.tenant_id',true);
 PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 PERFORM id FROM app.organisations WHERE id=NEW.tenant_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Registry tenant does not exist' USING ERRCODE='23503'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.lock_registry_graph() FROM PUBLIC;

CREATE FUNCTION app.validate_registry_placement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE saved_tenant text;
BEGIN
 saved_tenant:=current_setting('app.tenant_id',true);
 PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 IF EXISTS(SELECT 1 FROM app.grades g JOIN app.programmes p ON p.tenant_id=g.tenant_id AND p.id=g.programme_id WHERE g.tenant_id=NEW.tenant_id AND g.school_id<>p.school_id)
 OR EXISTS(SELECT 1 FROM app.sections s
  JOIN app.grades g ON g.tenant_id=s.tenant_id AND g.id=s.grade_id
  JOIN app.programmes p ON p.tenant_id=s.tenant_id AND p.id=s.programme_id
  JOIN app.academic_years y ON y.tenant_id=s.tenant_id AND y.id=s.academic_year_id
  JOIN app.campuses c ON c.tenant_id=s.tenant_id AND c.id=s.campus_id
  WHERE s.tenant_id=NEW.tenant_id AND (s.programme_id<>g.programme_id OR g.school_id<>p.school_id OR y.school_id<>p.school_id OR c.school_id<>p.school_id))
 THEN RAISE EXCEPTION 'Placement school, programme, grade, year and campus must agree' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);
 RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_registry_placement() FROM PUBLIC;

CREATE FUNCTION app.validate_student_merge_graph() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE saved_tenant text;
BEGIN
 saved_tenant:=current_setting('app.tenant_id',true);
 PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 IF EXISTS(WITH RECURSIVE chain AS (
  SELECT s.id AS root,s.merged_into_id AS next_id,ARRAY[s.id] AS path,false AS cycle FROM app.students s WHERE s.tenant_id=NEW.tenant_id
  UNION ALL
  SELECT chain.root,s.merged_into_id,chain.path||s.id,s.id=ANY(chain.path) FROM chain JOIN app.students s ON s.tenant_id=NEW.tenant_id AND s.id=chain.next_id WHERE NOT chain.cycle
 ) SELECT 1 FROM chain WHERE cycle)
 THEN RAISE EXCEPTION 'Student merge identity must not contain a cycle' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);
 RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_student_merge_graph() FROM PUBLIC;

DO $$ DECLARE table_name text; BEGIN
 FOREACH table_name IN ARRAY ARRAY['programmes','grades','sections','students','student_aliases','families','family_students','guardians','guardian_contacts','guardian_links','student_contact_authorities','academic_years','campuses'] LOOP
  EXECUTE format('CREATE TRIGGER registry_graph_lock BEFORE INSERT OR UPDATE ON app.%I FOR EACH ROW EXECUTE FUNCTION app.lock_registry_graph()',table_name);
 END LOOP;
 FOREACH table_name IN ARRAY ARRAY['programmes','grades','sections','academic_years','campuses'] LOOP
  EXECUTE format('CREATE CONSTRAINT TRIGGER registry_placement_valid AFTER INSERT OR UPDATE ON app.%I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_registry_placement()',table_name);
 END LOOP;
END; $$;
CREATE CONSTRAINT TRIGGER student_merge_acyclic AFTER INSERT OR UPDATE ON app.students DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_student_merge_graph();
