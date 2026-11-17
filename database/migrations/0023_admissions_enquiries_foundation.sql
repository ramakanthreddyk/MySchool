-- Forward-only admissions foundation. This installs no runtime grants, policy,
-- role, route or owner command; enquiries remain inaccessible until reviewed.
CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."enquiries" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"school_id" uuid NOT NULL,
"applicant_name" varchar(200) NOT NULL,
"contact_value" text NOT NULL,
"source" varchar(64) NOT NULL,
"status" text NOT NULL,
"consent_recorded_at" timestamptz,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_fa2a17f61127003435fc" UNIQUE ("id"),
CONSTRAINT "ck_ab4552c7e99f2519f202" CHECK (version >= 1),
CONSTRAINT "ck_1358a3e6dfdd283fb200" CHECK (status IN ('new','assigned','contacted','converted','closed'))
);
ALTER TABLE app."enquiries" ADD CONSTRAINT "fk_91bb121afc80595917aa" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."enquiries" ADD CONSTRAINT "fk_deb549a3ee9debf7af2c" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_725c4216f497f918e827" ON app."enquiries" ("tenant_id","school_id");
ALTER TABLE app."enquiries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."enquiries" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."enquiries" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
