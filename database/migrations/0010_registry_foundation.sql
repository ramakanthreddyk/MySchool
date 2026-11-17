CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."programmes" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"school_id" uuid NOT NULL,
"code" varchar(64) NOT NULL,
"name" varchar(200) NOT NULL,
"parallel_allowed" boolean NOT NULL,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_0e9cf491d88f1088bbb0" UNIQUE ("id"),
CONSTRAINT "uq_127eda26f7bdcb59a431" UNIQUE ("tenant_id","school_id","code"),
CONSTRAINT "ck_eddb6f6cda430baedab3" CHECK (version >= 1),
CONSTRAINT "ck_9922141387267c4439e2" CHECK (status IN ('active','retired'))
);
CREATE TABLE app."grades" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"school_id" uuid NOT NULL,
"programme_id" uuid NOT NULL,
"code" varchar(64) NOT NULL,
"name" varchar(200) NOT NULL,
"progression_sequence" integer,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_7aab593ebe8984ce6d60" UNIQUE ("id"),
CONSTRAINT "uq_e528bef2dc8c15b8c0df" UNIQUE ("tenant_id","programme_id","code"),
CONSTRAINT "ck_9f727a53da6ef685cb34" CHECK (version >= 1),
CONSTRAINT "ck_81a6238762f302107116" CHECK (status IN ('active','retired'))
);
CREATE TABLE app."sections" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"academic_year_id" uuid NOT NULL,
"grade_id" uuid NOT NULL,
"programme_id" uuid NOT NULL,
"campus_id" uuid NOT NULL,
"name" varchar(200) NOT NULL,
"capacity" integer NOT NULL,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_38c8f30dee818957364c" UNIQUE ("id"),
CONSTRAINT "uq_d1130bafaadcbff5e919" UNIQUE ("tenant_id","academic_year_id","grade_id","campus_id","name"),
CONSTRAINT "ck_076c463f87bec334f3eb" CHECK (version >= 1),
CONSTRAINT "ck_0e1db2233e2e75e2da18" CHECK (capacity >= 0),
CONSTRAINT "ck_f9f761364a1fa8211521" CHECK (status IN ('draft','active','closed'))
);
CREATE TABLE app."students" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"school_id" uuid NOT NULL,
"local_reference" varchar(64) NOT NULL,
"legal_name" varchar(200) NOT NULL,
"preferred_name" varchar(200),
"birth_date" date,
"gender_code" varchar(64),
"photo_asset_id" uuid,
"status" text NOT NULL,
"merged_into_id" uuid,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_1597c49f1af0dea284da" UNIQUE ("id"),
CONSTRAINT "uq_7d30d6090444d55ad72e" UNIQUE ("tenant_id","school_id","local_reference"),
CONSTRAINT "ck_7ec194b14e6d449dd535" CHECK (version >= 1),
CONSTRAINT "ck_ddd6c32d25e64d4c7e81" CHECK (status IN ('prospect','active','inactive','alumni','merged'))
);
CREATE TABLE app."student_aliases" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"student_id" uuid NOT NULL,
"kind" text NOT NULL,
"value" text NOT NULL,
"source_connection_id" uuid,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_6babf99ea37f974940f7" UNIQUE ("id"),
CONSTRAINT "ck_55564439710c021ba77b" CHECK (version >= 1),
CONSTRAINT "ck_b9a6848cd48dac3b8d3a" CHECK (kind IN ('previous_reference','previous_name','source_identifier'))
);
CREATE TABLE app."families" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"label" varchar(200) NOT NULL,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_484491de987908c4abab" UNIQUE ("id"),
CONSTRAINT "ck_4b891ae5cb8c6c06d023" CHECK (version >= 1),
CONSTRAINT "ck_0d7b96767964d269c413" CHECK (status IN ('active','ended'))
);
CREATE TABLE app."family_students" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"family_id" uuid NOT NULL,
"student_id" uuid NOT NULL,
"effective_from" date NOT NULL,
"effective_to" date,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_3f29aaa0a5370a50e373" UNIQUE ("id"),
CONSTRAINT "uq_47854ba70f822e44f2f2" UNIQUE ("tenant_id","family_id","student_id","effective_from"),
CONSTRAINT "ck_9c42a96090d7285b86f9" CHECK (version >= 1),
CONSTRAINT "ck_cc82cd090678c9cd4c9b" CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE TABLE app."guardians" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"legal_name" varchar(200) NOT NULL,
"preferred_language" varchar(64) NOT NULL,
"contact_visibility" text NOT NULL,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_40826feaf0a42b720b77" UNIQUE ("id"),
CONSTRAINT "ck_e3e478ae7406e869a978" CHECK (version >= 1),
CONSTRAINT "ck_ad27b4ef10c1930957f2" CHECK (contact_visibility IN ('normal','restricted')),
CONSTRAINT "ck_799a4d8cb609fff942b0" CHECK (status IN ('active','ended'))
);
CREATE TABLE app."guardian_contacts" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"guardian_id" uuid NOT NULL,
"kind" text NOT NULL,
"value" text NOT NULL,
"verified_at" timestamptz,
"channel_allowed" boolean NOT NULL,
"purpose" varchar(64) NOT NULL,
"is_primary" boolean NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_4ccfdf14c66f349691ee" UNIQUE ("id"),
CONSTRAINT "ck_1ea511632369d3c78cea" CHECK (version >= 1),
CONSTRAINT "ck_cd9fd37990e15c29699e" CHECK (kind IN ('email','phone','address'))
);
CREATE TABLE app."guardian_links" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"student_id" uuid NOT NULL,
"guardian_id" uuid NOT NULL,
"relationship" varchar(64) NOT NULL,
"status" text NOT NULL,
"authority_evidence_id" uuid,
"effective_from" date NOT NULL,
"effective_to" date,
"verified_by_user_id" uuid,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_1456d05db17f24eabb50" UNIQUE ("id"),
CONSTRAINT "ck_4ccd0896930baf7da558" CHECK (version >= 1),
CONSTRAINT "ck_7095c46760b7b258892d" CHECK (status IN ('pending','verified','active','restricted','rejected','revoked','ended')),
CONSTRAINT "ck_ed7934cba900911e3254" CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE TABLE app."student_contact_authorities" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"student_id" uuid NOT NULL,
"guardian_id" uuid,
"name" varchar(200) NOT NULL,
"contact_value" text NOT NULL,
"purpose" text NOT NULL,
"evidence_object_id" uuid,
"effective_from" timestamptz NOT NULL,
"effective_to" timestamptz,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_e6d5f1e17e3a9f63c159" UNIQUE ("id"),
CONSTRAINT "ck_94d1b1aa9d5fd264c7d5" CHECK (version >= 1),
CONSTRAINT "ck_4bd2086c6f45cf039697" CHECK (purpose IN ('pickup','emergency','medical_consent')),
CONSTRAINT "ck_fc461a121f68b45534f0" CHECK (status IN ('pending','active','revoked')),
CONSTRAINT "ck_47765e6db25ac71ffd5f" CHECK (effective_to IS NULL OR effective_to > effective_from)
);
ALTER TABLE app."programmes" ADD CONSTRAINT "fk_8eb23a7035b66d630ed1" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."programmes" ADD CONSTRAINT "fk_98b545961f6b506bc4c0" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_ebd00092daada02b9591" ON app."programmes" ("tenant_id","school_id");
ALTER TABLE app."programmes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."programmes" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."programmes" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."grades" ADD CONSTRAINT "fk_c45618b634b3ce08fb6c" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."grades" ADD CONSTRAINT "fk_6a4a213491cb1264c801" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."grades" ADD CONSTRAINT "fk_d454ca3a208ff0a4760c" FOREIGN KEY ("tenant_id","programme_id") REFERENCES app."programmes" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_a548be8fd95544970b31" ON app."grades" ("tenant_id","school_id");
CREATE INDEX "ix_1189234e6f6d0237c73c" ON app."grades" ("tenant_id","programme_id");
ALTER TABLE app."grades" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."grades" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."grades" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."sections" ADD CONSTRAINT "fk_5254fd8db367b6a4772b" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."sections" ADD CONSTRAINT "fk_6e9a3433d570a1f86ac4" FOREIGN KEY ("tenant_id","academic_year_id") REFERENCES app."academic_years" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."sections" ADD CONSTRAINT "fk_420483ab70de34ee28ad" FOREIGN KEY ("tenant_id","grade_id") REFERENCES app."grades" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."sections" ADD CONSTRAINT "fk_c545eb9b3414bf5566b1" FOREIGN KEY ("tenant_id","programme_id") REFERENCES app."programmes" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."sections" ADD CONSTRAINT "fk_33e3a8af1044099428cc" FOREIGN KEY ("tenant_id","campus_id") REFERENCES app."campuses" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_b1071be89612e85c582c" ON app."sections" ("tenant_id","academic_year_id");
CREATE INDEX "ix_a7e9424ceea405828858" ON app."sections" ("tenant_id","grade_id");
CREATE INDEX "ix_22b27d9390775add61c4" ON app."sections" ("tenant_id","programme_id");
CREATE INDEX "ix_5a4c53baeeb3d084df55" ON app."sections" ("tenant_id","campus_id");
ALTER TABLE app."sections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."sections" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."sections" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."students" ADD CONSTRAINT "fk_b8993472b8dc33572157" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."students" ADD CONSTRAINT "fk_708f7df07f6648cd1f5a" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."students" ADD CONSTRAINT "deferred_7c0498a7bfd5f0422246" CHECK ("photo_asset_id" IS NULL);
ALTER TABLE app."students" ADD CONSTRAINT "fk_cd3fc51850caec228efb" FOREIGN KEY ("tenant_id","merged_into_id") REFERENCES app."students" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_c981f7c2f3cc94f73980" ON app."students" ("tenant_id","school_id");
CREATE INDEX "ix_ab1dd541d1426b5b7895" ON app."students" ("tenant_id","photo_asset_id");
CREATE INDEX "ix_109954f52c9251fa1626" ON app."students" ("tenant_id","merged_into_id");
ALTER TABLE app."students" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."students" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."students" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."student_aliases" ADD CONSTRAINT "fk_b196beac86f072bd52c4" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."student_aliases" ADD CONSTRAINT "fk_272e68aeb78d712e4a61" FOREIGN KEY ("tenant_id","student_id") REFERENCES app."students" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."student_aliases" ADD CONSTRAINT "deferred_e63f458944a3c5d4554c" CHECK ("source_connection_id" IS NULL);
CREATE INDEX "ix_92ee19c81b252eb57fff" ON app."student_aliases" ("tenant_id","student_id");
CREATE INDEX "ix_8e3ae360740e786686fc" ON app."student_aliases" ("tenant_id","source_connection_id");
ALTER TABLE app."student_aliases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."student_aliases" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."student_aliases" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."families" ADD CONSTRAINT "fk_3ed202afe245f2f4688b" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."families" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."families" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."families" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."family_students" ADD CONSTRAINT "fk_64023118c1799d7ca230" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."family_students" ADD CONSTRAINT "fk_19204f3411755f3847d5" FOREIGN KEY ("tenant_id","family_id") REFERENCES app."families" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."family_students" ADD CONSTRAINT "fk_d8e3b67422ca946486f4" FOREIGN KEY ("tenant_id","student_id") REFERENCES app."students" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_6388e43128fe4bb3b840" ON app."family_students" ("tenant_id","family_id");
CREATE INDEX "ix_82b09c3bc5b773e90e25" ON app."family_students" ("tenant_id","student_id");
ALTER TABLE app."family_students" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."family_students" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."family_students" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."guardians" ADD CONSTRAINT "fk_9f245e57aae116930c82" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardians" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."guardians" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."guardians" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."guardian_contacts" ADD CONSTRAINT "fk_cd128b44400220b9069f" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_contacts" ADD CONSTRAINT "fk_887b08915f5ff8b9eb9d" FOREIGN KEY ("tenant_id","guardian_id") REFERENCES app."guardians" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_57ebbfe595e420bfa3a6" ON app."guardian_contacts" ("tenant_id","guardian_id");
ALTER TABLE app."guardian_contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."guardian_contacts" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."guardian_contacts" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."guardian_links" ADD CONSTRAINT "fk_775f873cd9052e199727" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_links" ADD CONSTRAINT "fk_5701255877d9e942a99a" FOREIGN KEY ("tenant_id","student_id") REFERENCES app."students" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_links" ADD CONSTRAINT "fk_6448528d4fc8b6877c21" FOREIGN KEY ("tenant_id","guardian_id") REFERENCES app."guardians" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_links" ADD CONSTRAINT "fk_e355519c59275bf2fc53" FOREIGN KEY ("tenant_id","authority_evidence_id") REFERENCES app."objects" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_links" ADD CONSTRAINT "fk_ae09eda1401d5adcab18" FOREIGN KEY ("verified_by_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_6018e3fc9012c99cb67d" ON app."guardian_links" ("tenant_id","student_id");
CREATE INDEX "ix_dbbfdd6296cf0028144d" ON app."guardian_links" ("tenant_id","guardian_id");
CREATE INDEX "ix_15203f16de75b602d1a7" ON app."guardian_links" ("tenant_id","authority_evidence_id");
CREATE INDEX "ix_14e4c55e34af69666ceb" ON app."guardian_links" ("verified_by_user_id");
ALTER TABLE app."guardian_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."guardian_links" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."guardian_links" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."student_contact_authorities" ADD CONSTRAINT "fk_87a92e0b2da095a6b7e1" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."student_contact_authorities" ADD CONSTRAINT "fk_9e03f1d0d1b6d6e37c8c" FOREIGN KEY ("tenant_id","student_id") REFERENCES app."students" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."student_contact_authorities" ADD CONSTRAINT "fk_c1425581a742a26c388f" FOREIGN KEY ("tenant_id","guardian_id") REFERENCES app."guardians" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."student_contact_authorities" ADD CONSTRAINT "fk_cb80deedd585d0a6dfc3" FOREIGN KEY ("tenant_id","evidence_object_id") REFERENCES app."objects" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_c42d1a2d8c14c382efdd" ON app."student_contact_authorities" ("tenant_id","student_id");
CREATE INDEX "ix_b08ae21feccc32a2ec52" ON app."student_contact_authorities" ("tenant_id","guardian_id");
CREATE INDEX "ix_dc4ec3149cd2ff8d0aef" ON app."student_contact_authorities" ("tenant_id","evidence_object_id");
ALTER TABLE app."student_contact_authorities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."student_contact_authorities" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."student_contact_authorities" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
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
