-- Phase 2 communications storage. Private until owner authority, publication and recipient checks are released.
CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."notices" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"school_id" uuid,
"purpose" text NOT NULL,
"title" varchar(200) NOT NULL,
"body" text NOT NULL,
"locale" varchar(64) NOT NULL,
"audience_definition" jsonb NOT NULL,
"workflow_id" uuid,
"status" text NOT NULL,
"scheduled_at" timestamptz,
"acknowledgement_required" boolean NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_13d679c0d2e5aab92a9e" UNIQUE ("id"),
CONSTRAINT "ck_a5a662c0b4009a634a36" CHECK (version >= 1),
CONSTRAINT "ck_e4bf55dc5626717fb416" CHECK (purpose IN ('transaction','academic','service','marketing','safety','security','closure')),
CONSTRAINT "ck_8a44b62dbe7c4b0cc8e0" CHECK (status IN ('draft','approved','scheduled','dispatching','completed','completed_with_failures','cancelled'))
);
CREATE TABLE app."audience_snapshots" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"notice_id" uuid NOT NULL,
"sequence" integer NOT NULL,
"selection_version" integer NOT NULL,
"selected_at" timestamptz NOT NULL,
"eligible_count" integer NOT NULL,
"excluded_count" integer NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_8c8daf7e318fbe163a60" UNIQUE ("id"),
CONSTRAINT "uq_df712712456252de553c" UNIQUE ("tenant_id","notice_id","sequence"),
CONSTRAINT "ck_3b826907d8d43d555292" CHECK (version >= 1)
);
CREATE TABLE app."message_jobs" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"notice_id" uuid NOT NULL,
"audience_snapshot_id" uuid NOT NULL,
"guardian_contact_id" uuid,
"recipient_membership_id" uuid,
"contact_value" text NOT NULL,
"channel" text NOT NULL,
"source_key" varchar(64) NOT NULL,
"status" text NOT NULL,
"next_attempt_at" timestamptz,
"attempt_count" integer NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_74421530fb9613381512" UNIQUE ("id"),
CONSTRAINT "uq_427653fa3e8c922f696d" UNIQUE ("tenant_id","source_key"),
CONSTRAINT "ck_a65ee0aa9f79a2213862" CHECK (version >= 1),
CONSTRAINT "ck_83e78acc30c46bdbf634" CHECK (channel IN ('portal','email','sms','push','voice')),
CONSTRAINT "ck_da7a938735e30220dcc9" CHECK (status IN ('queued','sending','accepted','delivered','failed','suppressed','unknown'))
);
CREATE TABLE app."message_deliveries" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"job_id" uuid NOT NULL,
"provider" varchar(64) NOT NULL,
"provider_message_id" text,
"status" text NOT NULL,
"occurred_at" timestamptz NOT NULL,
"safe_provider_code" varchar(64),
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_8aa1f9de63cb8641345c" UNIQUE ("id"),
CONSTRAINT "ck_92b721309968c6aaa3b9" CHECK (version >= 1),
CONSTRAINT "ck_adaca34c2ebf9efe0a4d" CHECK (status IN ('accepted','delivered','failed','unknown'))
);
CREATE TABLE app."acknowledgements" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"notice_id" uuid NOT NULL,
"membership_id" uuid NOT NULL,
"acknowledged_at" timestamptz NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_323dae92f3d7ef9ef422" UNIQUE ("id"),
CONSTRAINT "uq_fe67b27b733d0a662811" UNIQUE ("tenant_id","notice_id","membership_id"),
CONSTRAINT "ck_36d4e6e1a825820e6e0d" CHECK (version >= 1)
);
ALTER TABLE app."notices" ADD CONSTRAINT "fk_e68b88ccb35da9968225" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."notices" ADD CONSTRAINT "fk_87e437fee18d0ee9f549" FOREIGN KEY ("tenant_id","school_id") REFERENCES app."schools" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."notices" ADD CONSTRAINT "fk_91a29deac3c0f34bf99f" FOREIGN KEY ("tenant_id","workflow_id") REFERENCES app."workflow_instances" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_4edb09b0f48fc93b610e" ON app."notices" ("tenant_id","school_id");
CREATE INDEX "ix_9a825c7e50926554825f" ON app."notices" ("tenant_id","workflow_id");
ALTER TABLE app."notices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."notices" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."notices" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."audience_snapshots" ADD CONSTRAINT "fk_3b21d47a90ff1838d99c" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."audience_snapshots" ADD CONSTRAINT "fk_71516f4bad2054f36999" FOREIGN KEY ("tenant_id","notice_id") REFERENCES app."notices" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_b8ee861fa50cba850ba1" ON app."audience_snapshots" ("tenant_id","notice_id");
ALTER TABLE app."audience_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."audience_snapshots" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."audience_snapshots" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."message_jobs" ADD CONSTRAINT "fk_f7bbae2e4cf676d64cc1" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."message_jobs" ADD CONSTRAINT "fk_76e1d1f8236be407978a" FOREIGN KEY ("tenant_id","notice_id") REFERENCES app."notices" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."message_jobs" ADD CONSTRAINT "fk_f5277369a62b767fa22d" FOREIGN KEY ("tenant_id","audience_snapshot_id") REFERENCES app."audience_snapshots" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."message_jobs" ADD CONSTRAINT "fk_5e4a1c1f1122e6a52324" FOREIGN KEY ("tenant_id","guardian_contact_id") REFERENCES app."guardian_contacts" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."message_jobs" ADD CONSTRAINT "fk_f1094bcbaf299b392096" FOREIGN KEY ("tenant_id","recipient_membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_43e9ed1511113965808d" ON app."message_jobs" ("tenant_id","notice_id");
CREATE INDEX "ix_1afdee191aa51c398dde" ON app."message_jobs" ("tenant_id","audience_snapshot_id");
CREATE INDEX "ix_7f3ff20f0d114ad608d0" ON app."message_jobs" ("tenant_id","guardian_contact_id");
CREATE INDEX "ix_02422600c240e07fdb52" ON app."message_jobs" ("tenant_id","recipient_membership_id");
ALTER TABLE app."message_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."message_jobs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."message_jobs" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."message_deliveries" ADD CONSTRAINT "fk_02f1a7df0c441a800847" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."message_deliveries" ADD CONSTRAINT "fk_42c355cdc3ba6a7caeef" FOREIGN KEY ("tenant_id","job_id") REFERENCES app."message_jobs" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_aef45633a0ea01716739" ON app."message_deliveries" ("tenant_id","job_id");
ALTER TABLE app."message_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."message_deliveries" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."message_deliveries" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."acknowledgements" ADD CONSTRAINT "fk_9b5bf140b0debf340383" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."acknowledgements" ADD CONSTRAINT "fk_d7e571bdd21673dbd4e5" FOREIGN KEY ("tenant_id","notice_id") REFERENCES app."notices" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."acknowledgements" ADD CONSTRAINT "fk_9a004b0715776511e535" FOREIGN KEY ("tenant_id","membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_fcdd38683579381bf6fa" ON app."acknowledgements" ("tenant_id","notice_id");
CREATE INDEX "ix_a10655ed713dffb29007" ON app."acknowledgements" ("tenant_id","membership_id");
ALTER TABLE app."acknowledgements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."acknowledgements" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."acknowledgements" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
