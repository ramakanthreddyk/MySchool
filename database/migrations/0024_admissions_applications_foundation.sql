-- Forward-only admissions foundation. No runtime grants, policy, route or owner command.
CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."applications" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "created_at" timestamptz NOT NULL DEFAULT now(), "updated_at" timestamptz NOT NULL DEFAULT now(), "version" integer NOT NULL DEFAULT 1, "school_id" uuid NOT NULL, "enquiry_id" uuid, "desired_year_id" uuid NOT NULL, "desired_grade_id" uuid NOT NULL, "applicant_name" varchar(200) NOT NULL, "birth_date" date, "contact_value" text NOT NULL, "status" text NOT NULL, "student_id" uuid, "portal_token_hash" bytea, "portal_token_expires_at" timestamptz,
PRIMARY KEY ("tenant_id","id"), CONSTRAINT "uq_d0e6b6cb10e2aa114d12" UNIQUE ("id"), CONSTRAINT "ck_b384867be3e44afc06c6" CHECK (version >= 1), CONSTRAINT "ck_d2f08c032813b6c7ac0e" CHECK (status IN ('draft','submitted','reviewing','waitlisted','offered','rejected','accepted','enrolment_pending','enrolled','withdrawn'))
);
ALTER TABLE app."applications" ADD CONSTRAINT "fk_570ba75c8df4c2025b63" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."applications" ADD CONSTRAINT "fk_b572fef87eb10aa07174" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."applications" ADD CONSTRAINT "fk_68af28d890d6ba95aae7" FOREIGN KEY ("tenant_id","enquiry_id") REFERENCES app."enquiries" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."applications" ADD CONSTRAINT "fk_9acbf52aa00f62d0fea3" FOREIGN KEY ("tenant_id","desired_year_id") REFERENCES app."academic_years" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."applications" ADD CONSTRAINT "fk_0305887a85b2ab768fd8" FOREIGN KEY ("tenant_id","desired_grade_id") REFERENCES app."grades" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."applications" ADD CONSTRAINT "fk_d423065ec9314bf87b9f" FOREIGN KEY ("tenant_id","student_id") REFERENCES app."students" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_f6fa7b5b1111d399ab30" ON app."applications" ("tenant_id","school_id");
CREATE INDEX "ix_e3c89c02a206c3349c9c" ON app."applications" ("tenant_id","enquiry_id");
CREATE INDEX "ix_ef110e6cc9361218b8ef" ON app."applications" ("tenant_id","desired_year_id");
CREATE INDEX "ix_0ff80ebaaeee1ad66e67" ON app."applications" ("tenant_id","desired_grade_id");
CREATE INDEX "ix_50911a105b3b8d59b811" ON app."applications" ("tenant_id","student_id");
ALTER TABLE app."applications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."applications" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."applications" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
