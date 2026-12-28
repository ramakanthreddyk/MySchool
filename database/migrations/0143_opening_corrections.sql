-- Immutable replacement links preserve the original opening and all cancelled charges.
CREATE TABLE app.opening_corrections (
 tenant_id uuid NOT NULL, source_id uuid NOT NULL, revision integer NOT NULL,
 previous_charge uuid NOT NULL, replacement_charge uuid,
 actor_id uuid NOT NULL REFERENCES app.users(id), reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,source_id,revision),
 UNIQUE(tenant_id,previous_charge), UNIQUE(tenant_id,replacement_charge),
 FOREIGN KEY(tenant_id,source_id) REFERENCES app.opening_charges(tenant_id,source_id),
 FOREIGN KEY(tenant_id,source_id,revision) REFERENCES app.school_history(tenant_id,enrolment_id,revision),
 FOREIGN KEY(tenant_id,previous_charge) REFERENCES app.student_charges(tenant_id,id),
 FOREIGN KEY(tenant_id,replacement_charge) REFERENCES app.student_charges(tenant_id,id)
);
ALTER TABLE app.opening_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.opening_corrections FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.opening_corrections USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT ON app.opening_corrections TO myschool_runtime;
