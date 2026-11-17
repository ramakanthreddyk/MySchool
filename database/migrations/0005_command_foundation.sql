CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."audit_records" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"actor_user_id" uuid,
"actor_principal_id" uuid,
"delegated_by_user_id" uuid,
"action" varchar(64) NOT NULL,
"owner_module" varchar(64) NOT NULL,
"resource_type" varchar(64) NOT NULL,
"resource_id" uuid NOT NULL,
"correlation_id" uuid NOT NULL,
"reason" text,
"safe_changes" jsonb NOT NULL,
"occurred_at" timestamptz NOT NULL,
"integrity_hash" bytea NOT NULL,
"previous_integrity_hash" bytea,
"audit_key_id" varchar(100) NOT NULL,
"audit_sequence" bigint NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_e4f426fcd6e916fbea5c" UNIQUE ("id"),
CONSTRAINT "uq_b13901b476e6b020bb4f" UNIQUE ("tenant_id","audit_sequence"),
CONSTRAINT "ck_fc98f021b7cb71cd3f3a" CHECK (version >= 1)
);
CREATE TABLE app."outbox_events" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"event_id" uuid NOT NULL,
"type" varchar(64) NOT NULL,
"schema_version" integer NOT NULL,
"aggregate_type" varchar(64) NOT NULL,
"aggregate_id" uuid NOT NULL,
"aggregate_sequence" integer NOT NULL,
"occurred_at" timestamptz NOT NULL,
"effective_at" timestamptz,
"correlation_id" uuid NOT NULL,
"causation_id" uuid,
"privacy_class" varchar(64) NOT NULL,
"minimal_payload" jsonb NOT NULL,
"published_at" timestamptz,
"attempt_count" integer NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_7939af478e69a3aedab8" UNIQUE ("id"),
CONSTRAINT "uq_71778505270ac5391953" UNIQUE ("tenant_id","event_id"),
CONSTRAINT "uq_3dc2e70652f059b205d9" UNIQUE ("tenant_id","aggregate_type","aggregate_id","aggregate_sequence"),
CONSTRAINT "ck_cc71f2b349ee2711247a" CHECK (version >= 1)
);
CREATE TABLE app."command_requests" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"actor_key" varchar(200) NOT NULL,
"operation" varchar(100) NOT NULL,
"key" varchar(100) NOT NULL,
"request_hash" bytea NOT NULL,
"status" text NOT NULL,
"result_resource_type" varchar(100),
"result_resource_id" uuid,
"safe_result" jsonb,
"claimed_at" timestamptz NOT NULL,
"completed_at" timestamptz,
"expires_at" timestamptz,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_60699d14967fed31610f" UNIQUE ("id"),
CONSTRAINT "uq_39e56f23ebee11ef6c5c" UNIQUE ("tenant_id","actor_key","operation","key"),
CONSTRAINT "ck_b73362c3b693f1a81981" CHECK (version >= 1),
CONSTRAINT "ck_fa1652eb1cbc9bf57898" CHECK (status IN ('claimed','completed','failed','unknown'))
);
ALTER TABLE app."audit_records" ADD CONSTRAINT "fk_84e4c18a89df5addea31" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."audit_records" ADD CONSTRAINT "fk_941c764c6ab31b7b6944" FOREIGN KEY ("actor_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."audit_records" ADD CONSTRAINT "fk_2ce8b8190eb9821c9a59" FOREIGN KEY ("actor_principal_id") REFERENCES app."service_principals" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."audit_records" ADD CONSTRAINT "fk_4fc5e01e2f730ea84655" FOREIGN KEY ("delegated_by_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_fd56f844ad195324ea48" ON app."audit_records" ("actor_user_id");
CREATE INDEX "ix_aacadec2324107159059" ON app."audit_records" ("actor_principal_id");
CREATE INDEX "ix_3370f930406edd6f0a6a" ON app."audit_records" ("delegated_by_user_id");
ALTER TABLE app."audit_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."audit_records" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."audit_records" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."outbox_events" ADD CONSTRAINT "fk_aa798726008cb86941c8" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."outbox_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."outbox_events" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."outbox_events" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."command_requests" ADD CONSTRAINT "fk_74447788468379679a41" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."command_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."command_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."command_requests" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE app.audit_records ADD CONSTRAINT audit_one_actor CHECK (num_nonnulls(actor_user_id,actor_principal_id)=1);
ALTER TABLE app.audit_records ADD CONSTRAINT audit_chain_shape CHECK (audit_sequence>=1 AND octet_length(integrity_hash)=32 AND ((audit_sequence=1 AND previous_integrity_hash IS NULL) OR (audit_sequence>1 AND octet_length(previous_integrity_hash)=32 AND previous_integrity_hash IS NOT NULL)));
ALTER TABLE app.command_requests ADD CONSTRAINT command_hash_shape CHECK (octet_length(request_hash)=32);
ALTER TABLE app.command_requests ADD CONSTRAINT command_completion_shape CHECK ((status IN ('claimed','failed','unknown') AND completed_at IS NULL AND safe_result IS NULL) OR (status='completed' AND completed_at IS NOT NULL AND safe_result IS NOT NULL));
ALTER TABLE app.outbox_events ADD CONSTRAINT outbox_positive_sequence CHECK (schema_version>=1 AND aggregate_sequence>=1 AND attempt_count>=0);
CREATE FUNCTION app.reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN RAISE EXCEPTION 'Audit evidence is append only' USING ERRCODE='23514'; END; $$;
REVOKE ALL ON FUNCTION app.reject_audit_mutation() FROM PUBLIC;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON app.audit_records FOR EACH ROW EXECUTE FUNCTION app.reject_audit_mutation();
