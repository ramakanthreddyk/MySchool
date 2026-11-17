-- Persist reusable timetable configuration per section, teacher availability and subject requirements.
-- Settings are versioned so a save from a stale page is rejected instead of silently overwriting.
CREATE TABLE app.timetable_section_settings (
 tenant_id uuid NOT NULL,
 school_id uuid NOT NULL,
 section_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version integer NOT NULL DEFAULT 1,
 weekdays integer[] NOT NULL,
 day_start_minute integer NOT NULL,
 period_minutes integer NOT NULL,
 period_count integer NOT NULL,
 break_periods integer[] NOT NULL DEFAULT '{}',
 updated_by_membership_id uuid NOT NULL,
 PRIMARY KEY(tenant_id,section_id),
 FOREIGN KEY(tenant_id) REFERENCES app.organisations(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(tenant_id,section_id) REFERENCES app.sections(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(tenant_id,updated_by_membership_id) REFERENCES app.tenant_memberships(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CHECK(version>0),
 CHECK(cardinality(weekdays)>0 AND weekdays<@ ARRAY[1,2,3,4,5,6,7]::integer[]),
 CHECK(day_start_minute BETWEEN 0 AND 1439),
 CHECK(period_minutes BETWEEN 5 AND 240),
 CHECK(period_count BETWEEN 1 AND 20),
 CHECK(day_start_minute + period_minutes*period_count <= 1440)
);
CREATE INDEX timetable_section_settings_school ON app.timetable_section_settings(tenant_id,school_id);
ALTER TABLE app.timetable_section_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.timetable_section_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.timetable_section_settings USING(tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK(tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);

CREATE TABLE app.timetable_teacher_availability (
 tenant_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL,
 staff_binding_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 weekday integer NOT NULL,
 start_minute integer NOT NULL,
 end_minute integer NOT NULL,
 status text NOT NULL DEFAULT 'active',
 created_by_membership_id uuid NOT NULL,
 PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id) REFERENCES app.organisations(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(tenant_id,created_by_membership_id) REFERENCES app.tenant_memberships(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CHECK(weekday BETWEEN 1 AND 7),
 CHECK(start_minute BETWEEN 0 AND 1439 AND end_minute BETWEEN 1 AND 1440 AND end_minute>start_minute),
 CHECK(status IN ('active','cancelled'))
);
CREATE INDEX timetable_teacher_availability_binding ON app.timetable_teacher_availability(tenant_id,school_id,staff_binding_id,status);
ALTER TABLE app.timetable_teacher_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.timetable_teacher_availability FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.timetable_teacher_availability USING(tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK(tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);

CREATE TABLE app.timetable_subject_requirements (
 tenant_id uuid NOT NULL,
 assignment_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version integer NOT NULL DEFAULT 1,
 lessons_per_week integer NOT NULL,
 block_periods integer NOT NULL DEFAULT 1,
 updated_by_membership_id uuid NOT NULL,
 PRIMARY KEY(tenant_id,assignment_id),
 FOREIGN KEY(tenant_id) REFERENCES app.organisations(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(tenant_id,assignment_id) REFERENCES app.teacher_assignments(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(tenant_id,updated_by_membership_id) REFERENCES app.tenant_memberships(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CHECK(version>0),
 CHECK(lessons_per_week BETWEEN 1 AND 20),
 CHECK(block_periods BETWEEN 1 AND 3)
);
ALTER TABLE app.timetable_subject_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.timetable_subject_requirements FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.timetable_subject_requirements USING(tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK(tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);
