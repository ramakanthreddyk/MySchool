-- Append-only school archive. Never post these snapshots to live ledgers.
CREATE TABLE app.school_history (
 tenant_id uuid NOT NULL, enrolment_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision>0),
 actor_id uuid NOT NULL REFERENCES app.users(id),
 saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 PRIMARY KEY(tenant_id,enrolment_id,revision),
 FOREIGN KEY(tenant_id,enrolment_id) REFERENCES app.enrolments(tenant_id,id)
);
ALTER TABLE app.school_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.school_history FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.school_history USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT ON app.school_history TO myschool_runtime;
