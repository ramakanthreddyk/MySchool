-- Canonical privacy foundation. No runtime grant, route or automatic retention action.
CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."retention_policy_versions" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"category" varchar(64) NOT NULL,
"sequence" integer NOT NULL,
"rules" jsonb NOT NULL,
"status" text NOT NULL,
"workflow_id" uuid NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_c6659f911387b5a6da7c" UNIQUE ("id"),
CONSTRAINT "uq_4451db089e17697f2059" UNIQUE ("tenant_id","category","sequence"),
CONSTRAINT "ck_12c93e32126832b3005b" CHECK (version >= 1),
CONSTRAINT "ck_f5d364a8a23e877b28d5" CHECK (status IN ('draft','approved','effective','retired'))
);
CREATE TABLE app."legal_holds" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"category" varchar(64) NOT NULL,
"resource_type" varchar(64),
"resource_id" uuid,
"reason" text NOT NULL,
"starts_at" timestamptz NOT NULL,
"ends_at" timestamptz,
"workflow_id" uuid NOT NULL,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_8a7df46eb1f96fda6687" UNIQUE ("id"),
CONSTRAINT "ck_7d26cc76b75ff1985b91" CHECK (version >= 1),
CONSTRAINT "ck_f22d89405752489f08e9" CHECK (status IN ('active','released')),
CONSTRAINT "ck_552fcc802ca5c9cf615d" CHECK (ends_at IS NULL OR ends_at > starts_at)
);
ALTER TABLE app."retention_policy_versions" ADD CONSTRAINT "fk_de2d5c17c3ca959a258a" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."retention_policy_versions" ADD CONSTRAINT "fk_1df274a08513d95a779d" FOREIGN KEY ("tenant_id","workflow_id") REFERENCES app."workflow_instances" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_2f8997304d045121f866" ON app."retention_policy_versions" ("tenant_id","workflow_id");
ALTER TABLE app."retention_policy_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."retention_policy_versions" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."retention_policy_versions" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."legal_holds" ADD CONSTRAINT "fk_0c5e09e8223fe88e6cb0" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."legal_holds" ADD CONSTRAINT "fk_3d1553bfbfd242a615bb" FOREIGN KEY ("tenant_id","workflow_id") REFERENCES app."workflow_instances" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_7d3c332b72558f442562" ON app."legal_holds" ("tenant_id","workflow_id");
ALTER TABLE app."legal_holds" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."legal_holds" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."legal_holds" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
