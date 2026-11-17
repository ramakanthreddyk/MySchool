CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."currencies" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"code" char(3) NOT NULL,
"name" varchar(200) NOT NULL,
"minor_units" integer NOT NULL,
"active" boolean NOT NULL,
PRIMARY KEY ("id"),
CONSTRAINT "uq_f8747f3f4e3a158bc146" UNIQUE ("code"),
CONSTRAINT "ck_5389f236e8001e11d49f" CHECK (version >= 1),
CONSTRAINT "ck_8892cb4294b5367997b7" CHECK (minor_units between 0 and 4)
);
CREATE TABLE app."organisations" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"name" varchar(200) NOT NULL,
"legal_name" varchar(200),
"region" varchar(64) NOT NULL,
"timezone" varchar(64) NOT NULL,
"status" text NOT NULL,
"data_residency_region" varchar(64) NOT NULL,
"default_currency" char(3) NOT NULL,
"onboarding_review_reference" varchar(100),
"onboarding_key_hash" bytea,
"onboarding_request_hash" bytea,
PRIMARY KEY ("id"),
CONSTRAINT "uq_22f6bf373493c01be43e" UNIQUE ("onboarding_review_reference"),
CONSTRAINT "uq_eba8ffcecc2b475e93c9" UNIQUE ("onboarding_key_hash"),
CONSTRAINT "ck_8e56bdfc772b6fea4e21" CHECK (version >= 1),
CONSTRAINT "ck_03da87554704a76e822c" CHECK (status IN ('onboarding','active','restricted','archived','closure_pending','closed'))
);
CREATE TABLE app."schools" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"name" varchar(200) NOT NULL,
"code" varchar(64) NOT NULL,
"status" text NOT NULL,
"board_code" varchar(64),
"primary_language" varchar(64) NOT NULL,
"calendar_timezone" varchar(64) NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_8e0be40fa1297ba3b5bf" UNIQUE ("id"),
CONSTRAINT "uq_20c0b18b597f0fcfb1ad" UNIQUE ("tenant_id","code"),
CONSTRAINT "ck_4d45c9cf94df19d61171" CHECK (version >= 1),
CONSTRAINT "ck_6ef6914baff5e0642b30" CHECK (status IN ('draft','active','closing','closed'))
);
CREATE TABLE app."users" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"display_name" varchar(200) NOT NULL,
"status" text NOT NULL,
"locale" varchar(64) NOT NULL,
"auth_provider_ref" varchar(64),
"security_version" integer NOT NULL,
PRIMARY KEY ("id"),
CONSTRAINT "uq_dc8802570a2107ae0b63" UNIQUE ("auth_provider_ref"),
CONSTRAINT "ck_cbcebce390e630f05583" CHECK (version >= 1),
CONSTRAINT "ck_cbcf134543ba2765f60e" CHECK (status IN ('pending','active','suspended','closed'))
);
CREATE TABLE app."tenant_memberships" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"user_id" uuid NOT NULL,
"status" text NOT NULL,
"effective_from" timestamptz NOT NULL,
"effective_to" timestamptz,
"access_version" integer NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_67afc49bdaee78ab7f3c" UNIQUE ("id"),
CONSTRAINT "uq_e69bd11042644a74bdc6" UNIQUE ("tenant_id","user_id"),
CONSTRAINT "ck_09af30d1c4453cd461b8" CHECK (version >= 1),
CONSTRAINT "ck_0e24f4da53d1e58cd949" CHECK (status IN ('invited','active','suspended','ended')),
CONSTRAINT "ck_647b1b302be21a12a4d1" CHECK (effective_to IS NULL OR effective_to > effective_from)
);
ALTER TABLE app."organisations" ADD CONSTRAINT "fk_4b283ce97b0bb492f26a" FOREIGN KEY ("default_currency") REFERENCES app."currencies" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_85113c14fff26225d90d" ON app."organisations" ("default_currency");
ALTER TABLE app."schools" ADD CONSTRAINT "fk_f467ef291a5ca37076a8" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."schools" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."schools" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."schools" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app."tenant_memberships" ADD CONSTRAINT "fk_bea0b336e4815a5d22f3" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."tenant_memberships" ADD CONSTRAINT "fk_49a18e533a37f70ea7ef" FOREIGN KEY ("user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_c4639982ce22aa1b8f21" ON app."tenant_memberships" ("user_id");
ALTER TABLE app."tenant_memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."tenant_memberships" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."tenant_memberships" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
