-- Stable across edits. Terminal rows deliberately exclude allocation, reference and note data.
ALTER TABLE app.payment_drafts ADD COLUMN draft_id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE TABLE app.payment_draft_outcomes (
 tenant_id uuid NOT NULL, draft_id uuid NOT NULL, actor_id uuid NOT NULL REFERENCES app.users(id),
 school_id uuid NOT NULL, student_id uuid NOT NULL, payment_id uuid,
 completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id,draft_id),
 FOREIGN KEY (tenant_id,school_id) REFERENCES app.schools(tenant_id,id),
 FOREIGN KEY (tenant_id,student_id) REFERENCES app.students(tenant_id,id),
 FOREIGN KEY (tenant_id,payment_id) REFERENCES app.fee_payments(tenant_id,id)
);
COMMENT ON COLUMN app.payment_draft_outcomes.payment_id IS 'NULL only for an explicitly discarded draft. A reversed payment retains its original ID.';
ALTER TABLE app.payment_draft_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.payment_draft_outcomes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.payment_draft_outcomes USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT ON app.payment_draft_outcomes TO myschool_runtime;
