-- Immutable plans. The existing command receipts are the source of truth for progress.
CREATE TABLE app.enrolment_batches (
 tenant_id uuid NOT NULL, school_id uuid NOT NULL, actor_user_id uuid NOT NULL REFERENCES app.users(id),
 id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('import','place','approve','apply')),
 plan jsonb NOT NULL CHECK(jsonb_typeof(plan->'items')='array' AND jsonb_array_length(plan->'items') BETWEEN 1 AND 1000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,school_id) REFERENCES app.schools(tenant_id,id)
);
CREATE INDEX enrolment_batch_history ON app.enrolment_batches(tenant_id,school_id,actor_user_id,created_at DESC,id DESC);
ALTER TABLE app.enrolment_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.enrolment_batches FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.enrolment_batches USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT ON app.enrolment_batches TO myschool_runtime;
