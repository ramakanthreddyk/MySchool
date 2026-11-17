-- Parent locks serialize relation changes. Validation is deferred so a draft
-- calendar and its terms can move together without an invalid intermediate
-- state becoming an accepted committed state. No extension is required.
CREATE FUNCTION app.lock_term_year() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 PERFORM id FROM app.academic_years WHERE tenant_id=NEW.tenant_id AND id=NEW.academic_year_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Academic year is not in this tenant' USING ERRCODE='23503'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.lock_term_year() FROM PUBLIC;
CREATE TRIGGER term_parent_lock BEFORE INSERT OR UPDATE ON app.terms FOR EACH ROW EXECUTE FUNCTION app.lock_term_year();

CREATE FUNCTION app.validate_term_year() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE term_row app.terms%ROWTYPE; year_row app.academic_years%ROWTYPE; saved_tenant text;
BEGIN
 saved_tenant:=current_setting('app.tenant_id',true);
 PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 SELECT * INTO term_row FROM app.terms WHERE tenant_id=NEW.tenant_id AND id=NEW.id;
 IF term_row.id IS NOT NULL THEN
  SELECT * INTO year_row FROM app.academic_years WHERE tenant_id=term_row.tenant_id AND id=term_row.academic_year_id;
  IF year_row.id IS NULL OR term_row.starts_on<year_row.starts_on OR term_row.ends_on>year_row.ends_on THEN RAISE EXCEPTION 'Term dates must be contained in academic year' USING ERRCODE='23514'; END IF;
 END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);
 RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_term_year() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER term_year_containment AFTER INSERT OR UPDATE ON app.terms DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_term_year();

CREATE FUNCTION app.validate_year_terms() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE year_row app.academic_years%ROWTYPE; saved_tenant text;
BEGIN
 saved_tenant:=current_setting('app.tenant_id',true);
 PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 SELECT * INTO year_row FROM app.academic_years WHERE tenant_id=NEW.tenant_id AND id=NEW.id;
 IF year_row.id IS NOT NULL AND EXISTS(SELECT 1 FROM app.terms t WHERE t.tenant_id=year_row.tenant_id AND t.academic_year_id=year_row.id AND (t.starts_on<year_row.starts_on OR t.ends_on>year_row.ends_on)) THEN RAISE EXCEPTION 'Academic year must contain all retained terms' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);
 RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_year_terms() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER year_term_containment AFTER INSERT OR UPDATE ON app.academic_years DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_year_terms();

CREATE FUNCTION app.lock_assignment_campus() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  PERFORM id FROM app.campuses WHERE tenant_id=NEW.tenant_id AND id IN (OLD.campus_id,NEW.campus_id) ORDER BY id FOR UPDATE;
 ELSE
  PERFORM id FROM app.campuses WHERE tenant_id=NEW.tenant_id AND id=NEW.campus_id FOR UPDATE;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Campus is not in this tenant' USING ERRCODE='23503'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.lock_assignment_campus() FROM PUBLIC;
CREATE TRIGGER assignment_parent_lock BEFORE INSERT OR UPDATE ON app.campus_accounting_assignments FOR EACH ROW EXECUTE FUNCTION app.lock_assignment_campus();

CREATE FUNCTION app.validate_assignment_interval() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE assignment_row app.campus_accounting_assignments%ROWTYPE; saved_tenant text;
BEGIN
 saved_tenant:=current_setting('app.tenant_id',true);
 PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 SELECT * INTO assignment_row FROM app.campus_accounting_assignments WHERE tenant_id=NEW.tenant_id AND id=NEW.id;
 IF assignment_row.id IS NOT NULL AND EXISTS(SELECT 1 FROM app.campus_accounting_assignments a WHERE a.tenant_id=assignment_row.tenant_id AND a.campus_id=assignment_row.campus_id AND a.charge_category=assignment_row.charge_category AND a.id<>assignment_row.id AND daterange(a.effective_from,a.effective_to,'[]') && daterange(assignment_row.effective_from,assignment_row.effective_to,'[]')) THEN RAISE EXCEPTION 'Campus/category assignments must not overlap' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);
 RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_assignment_interval() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER assignment_no_overlap AFTER INSERT OR UPDATE ON app.campus_accounting_assignments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_assignment_interval();
CREATE INDEX assignment_interval_lookup ON app.campus_accounting_assignments(tenant_id,campus_id,charge_category,effective_from);
