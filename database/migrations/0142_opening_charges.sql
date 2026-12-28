-- One onboarding opening per school, student and currency, across all past years.
CREATE TABLE app.opening_charges (
 tenant_id uuid NOT NULL, school_id uuid NOT NULL, student_id uuid NOT NULL,
 currency text NOT NULL, source_id uuid NOT NULL, revision integer NOT NULL,
 charge_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id,school_id,student_id,currency),
 UNIQUE (tenant_id,source_id), UNIQUE (tenant_id,charge_id),
 FOREIGN KEY(tenant_id,source_id,revision) REFERENCES app.school_history(tenant_id,enrolment_id,revision),
 FOREIGN KEY(tenant_id,charge_id) REFERENCES app.student_charges(tenant_id,id)
);
ALTER TABLE app.opening_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.opening_charges FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.opening_charges USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT ON app.opening_charges TO myschool_runtime;
