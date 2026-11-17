-- Keep year rollover results and per-student decisions without replacing historical enrolments.
CREATE TABLE app.academic_rollover_batches (
 tenant_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL,
 source_year_id uuid NOT NULL,
 target_year_id uuid NOT NULL,
 actor_user_id uuid NOT NULL,
 request_key text NOT NULL,
 request_hash bytea NOT NULL,
 preview_digest text NOT NULL,
 summary jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id,id),
 UNIQUE (id),
 UNIQUE (tenant_id,actor_user_id,request_key),
 FOREIGN KEY (tenant_id,school_id) REFERENCES app.schools(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,source_year_id) REFERENCES app.academic_years(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,target_year_id) REFERENCES app.academic_years(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (actor_user_id) REFERENCES app.users(id) ON DELETE RESTRICT
);
CREATE INDEX academic_rollover_batches_school ON app.academic_rollover_batches(tenant_id,school_id,created_at DESC);
ALTER TABLE app.academic_rollover_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.academic_rollover_batches FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.academic_rollover_batches USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);

CREATE TABLE app.academic_rollover_items (
 tenant_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 student_id uuid NOT NULL,
 source_enrolment_id uuid NOT NULL,
 source_section_id uuid NOT NULL,
 target_year_id uuid NOT NULL,
 target_section_id uuid,
 target_enrolment_id uuid,
 decision text NOT NULL,
 PRIMARY KEY (tenant_id,batch_id,student_id),
 FOREIGN KEY (tenant_id,batch_id) REFERENCES app.academic_rollover_batches(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,student_id) REFERENCES app.students(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,source_enrolment_id) REFERENCES app.enrolments(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,target_enrolment_id) REFERENCES app.enrolments(tenant_id,id) ON DELETE RESTRICT,
 CHECK (decision IN ('promote','repeat','transfer','leave','graduate','hold')),
 CHECK ((target_enrolment_id IS NULL) = (decision IN ('leave','graduate','hold')))
);
CREATE UNIQUE INDEX academic_rollover_one_target ON app.academic_rollover_items(tenant_id,target_year_id,student_id) WHERE target_enrolment_id IS NOT NULL;
ALTER TABLE app.academic_rollover_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.academic_rollover_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.academic_rollover_items USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);

GRANT SELECT,INSERT ON app.academic_rollover_batches,app.academic_rollover_items TO myschool_runtime;
