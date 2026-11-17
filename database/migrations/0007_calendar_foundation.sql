CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."campus_accounting_assignments" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"campus_id" uuid NOT NULL,
"accounting_entity_id" uuid NOT NULL,
"charge_category" varchar(64) NOT NULL,
"effective_from" date NOT NULL,
"effective_to" date,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_33886ff89f8e79e9d49f" UNIQUE ("id"),
CONSTRAINT "ck_57bc75b7e549b74f133f" CHECK (version >= 1),
CONSTRAINT "ck_c5266980cdf5030f6432" CHECK (effective_to IS NULL OR effective_to >= effective_from),
CONSTRAINT "ck_33b88c7d1eb919a0524f" CHECK (isfinite(effective_from) AND (effective_to IS NULL OR isfinite(effective_to))),
CONSTRAINT "ck_11bbe36a1d8af3770b2b" CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE TABLE app."academic_years" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"school_id" uuid NOT NULL,
"label" varchar(200) NOT NULL,
"starts_on" date NOT NULL,
"ends_on" date NOT NULL,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_9536e793b763159a1bc0" UNIQUE ("id"),
CONSTRAINT "uq_f2802b3eddaae066a972" UNIQUE ("tenant_id","school_id","label"),
CONSTRAINT "ck_3a5fa2c1c626c3669fe2" CHECK (version >= 1),
CONSTRAINT "ck_01e2c37467ae5e1a5da3" CHECK (ends_on >= starts_on),
CONSTRAINT "ck_d44e7ad05dba40bfc0eb" CHECK (isfinite(starts_on) AND isfinite(ends_on)),
CONSTRAINT "ck_5fc1c1f2c6fe740a280d" CHECK (status IN ('draft','active','closed')),
CONSTRAINT "ck_125391e749bf2a12784b" CHECK (ends_on IS NULL OR ends_on >= starts_on)
);
CREATE TABLE app."terms" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"academic_year_id" uuid NOT NULL,
"name" varchar(200) NOT NULL,
"sequence" integer NOT NULL,
"starts_on" date NOT NULL,
"ends_on" date NOT NULL,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_dfe2eafc098933a54b50" UNIQUE ("id"),
CONSTRAINT "uq_c4f58acc1c987bd483af" UNIQUE ("tenant_id","academic_year_id","sequence"),
CONSTRAINT "ck_28a7b63c007f302850f6" CHECK (version >= 1),
CONSTRAINT "ck_87ebf2738c7b1901397a" CHECK (isfinite(starts_on) AND isfinite(ends_on)),
CONSTRAINT "ck_e158736959124df862ba" CHECK (sequence >= 1),
CONSTRAINT "ck_45002089568beaab1105" CHECK (status IN ('draft','active','closed')),
CONSTRAINT "ck_5db506cab85d4dcc205f" CHECK (ends_on IS NULL OR ends_on >= starts_on)
);
ALTER TABLE app."campus_accounting_assignments" ADD CONSTRAINT "fk_6b017fedfbc6552a45a8" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."campus_accounting_assignments" ADD CONSTRAINT "fk_47897e3c8579fb8e0fbc" FOREIGN KEY ("tenant_id","campus_id") REFERENCES app."campuses" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."campus_accounting_assignments" ADD CONSTRAINT "fk_ffa3092218753a2e712f" FOREIGN KEY ("tenant_id","accounting_entity_id") REFERENCES app."accounting_entities" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_a47e70cf9f7d92a0f456" ON app."campus_accounting_assignments" ("tenant_id","campus_id");
CREATE INDEX "ix_d2e81091325ebf3a409b" ON app."campus_accounting_assignments" ("tenant_id","accounting_entity_id");
ALTER TABLE app."campus_accounting_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."campus_accounting_assignments" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."campus_accounting_assignments" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."academic_years" ADD CONSTRAINT "fk_efb94f629489727ebfbd" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."academic_years" ADD CONSTRAINT "fk_bf4ec5f42a685875956c" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_dd1977813ea5081cd475" ON app."academic_years" ("tenant_id","school_id");
ALTER TABLE app."academic_years" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."academic_years" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."academic_years" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."terms" ADD CONSTRAINT "fk_04a48dae7a00a29fa734" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."terms" ADD CONSTRAINT "fk_0db48ef7ae765348613d" FOREIGN KEY ("tenant_id","academic_year_id") REFERENCES app."academic_years" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_e38f7acfa29a2022919f" ON app."terms" ("tenant_id","academic_year_id");
ALTER TABLE app."terms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."terms" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."terms" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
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
