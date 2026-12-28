-- Only unposted allocations. Consumed atomically when the payment is recorded.
CREATE TABLE app.payment_drafts(
 tenant_id uuid NOT NULL, actor_id uuid NOT NULL REFERENCES app.users(id),
 student_id uuid NOT NULL, school_id uuid NOT NULL,
 revision uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 PRIMARY KEY(tenant_id,actor_id,student_id),
 FOREIGN KEY(tenant_id,student_id) REFERENCES app.students(tenant_id,id)
);
CREATE INDEX payment_drafts_school ON app.payment_drafts(tenant_id,actor_id,school_id,updated_at DESC);
ALTER TABLE app.payment_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.payment_drafts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.payment_drafts USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE,DELETE ON app.payment_drafts TO myschool_runtime;
