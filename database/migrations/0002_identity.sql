CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."external_identities" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"user_id" uuid NOT NULL,
"issuer" text NOT NULL,
"subject" text NOT NULL,
"verified_at" timestamptz NOT NULL,
"last_seen_at" timestamptz,
PRIMARY KEY ("id"),
CONSTRAINT "uq_2474e8cdbceed5678059" UNIQUE ("issuer","subject"),
CONSTRAINT "ck_f2b42e725cce4445e4ef" CHECK (version >= 1)
);
CREATE TABLE app."sessions" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"user_id" uuid NOT NULL,
"token_hash" bytea NOT NULL,
"auth_level" text NOT NULL,
"provider_session_ref" text,
"issued_at" timestamptz NOT NULL,
"expires_at" timestamptz NOT NULL,
"revoked_at" timestamptz,
"device_label" varchar(200),
"security_version" integer NOT NULL,
"logout_key_hash" bytea,
PRIMARY KEY ("id"),
CONSTRAINT "uq_02506dd22fcaabf3bea4" UNIQUE ("token_hash"),
CONSTRAINT "ck_8d5be25700b46317c4d3" CHECK (version >= 1),
CONSTRAINT "ck_1f5b802782244c330ee6" CHECK (expires_at > issued_at),
CONSTRAINT "ck_38b5f126508248cd0520" CHECK (auth_level IN ('basic','mfa','strong'))
);
CREATE TABLE app."service_principals" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"tenant_id" uuid,
"name" varchar(200) NOT NULL,
"kind" text NOT NULL,
"credential_secret_ref" text,
"status" text NOT NULL,
"scope_manifest" jsonb NOT NULL,
"expires_at" timestamptz,
PRIMARY KEY ("id"),
CONSTRAINT "ck_8ef89a01215ed8eb82b8" CHECK (version >= 1),
CONSTRAINT "ck_ce81c5b533218162613d" CHECK (kind IN ('worker','connector','provider','operator')),
CONSTRAINT "ck_e13519592e0a529f56a9" CHECK (status IN ('active','revoked'))
);
CREATE TABLE app."platform_operator_bindings" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"user_id" uuid NOT NULL,
"role" text NOT NULL,
"effective_from" timestamptz NOT NULL,
"effective_to" timestamptz,
"granted_by_user_id" uuid NOT NULL,
PRIMARY KEY ("id"),
CONSTRAINT "ck_809b240b2386da64c854" CHECK (version >= 1),
CONSTRAINT "ck_770faaccd17f2c5b9648" CHECK (role IN ('commercial','support','security','operations','catalogue_approver')),
CONSTRAINT "ck_33f316774a4a1b8981c9" CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE TABLE app."platform_audit_records" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"actor_user_id" uuid,
"actor_principal_id" uuid,
"operator_binding_id" uuid,
"affected_tenant_id" uuid,
"action" varchar(100) NOT NULL,
"resource_type" varchar(100) NOT NULL,
"resource_id" uuid NOT NULL,
"before_version" integer,
"after_version" integer,
"safe_changes" jsonb NOT NULL,
"occurred_at" timestamptz NOT NULL,
"correlation_id" uuid NOT NULL,
"audit_key_id" varchar(100) NOT NULL,
"previous_integrity_hash" bytea,
"integrity_hash" bytea NOT NULL,
"audit_sequence" bigint NOT NULL,
"audit_region" varchar(64) NOT NULL,
PRIMARY KEY ("id"),
CONSTRAINT "uq_cb4fd9746ee7c8ea8be0" UNIQUE ("audit_region","audit_sequence"),
CONSTRAINT "ck_fdcba7cc07a786c79749" CHECK (version >= 1),
CONSTRAINT "ck_963af4e71d46de63745c" CHECK (num_nonnulls(actor_user_id,actor_principal_id) = 1),
CONSTRAINT "ck_3effd9d4a8a895f74897" CHECK (audit_sequence > 0)
);
CREATE TABLE app."auth_login_transactions" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"state_hash" bytea NOT NULL,
"browser_hash" bytea NOT NULL,
"requester_hash" bytea NOT NULL,
"sealed_request" bytea NOT NULL,
"encryption_key_id" varchar(100) NOT NULL,
"return_path" varchar(100) NOT NULL,
"expires_at" timestamptz NOT NULL,
"consumed_at" timestamptz,
PRIMARY KEY ("id"),
CONSTRAINT "uq_1245248fffda35abf253" UNIQUE ("state_hash"),
CONSTRAINT "ck_2e8da3a0670b12f5db5b" CHECK (version >= 1),
CONSTRAINT "ck_2bb28198ba9cc11c8407" CHECK (expires_at > created_at)
);
ALTER TABLE app."external_identities" ADD CONSTRAINT "fk_49afb41449f0e3742cb6" FOREIGN KEY ("user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_d224eb16c20556dc8e34" ON app."external_identities" ("user_id");
ALTER TABLE app."sessions" ADD CONSTRAINT "fk_e4bc1c1841d91140843f" FOREIGN KEY ("user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_86d38e24c509718057f2" ON app."sessions" ("user_id");
ALTER TABLE app."service_principals" ADD CONSTRAINT "fk_3952570994eff4654f9d" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."platform_operator_bindings" ADD CONSTRAINT "fk_d44f31b0f381aadee603" FOREIGN KEY ("user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."platform_operator_bindings" ADD CONSTRAINT "fk_992049bab53ee446ed18" FOREIGN KEY ("granted_by_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_d9933458d6b0c181f2ae" ON app."platform_operator_bindings" ("user_id");
CREATE INDEX "ix_a72064971a99d0c2e390" ON app."platform_operator_bindings" ("granted_by_user_id");
ALTER TABLE app."platform_audit_records" ADD CONSTRAINT "fk_43fd4b50d53abc041856" FOREIGN KEY ("actor_user_id") REFERENCES app."users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."platform_audit_records" ADD CONSTRAINT "fk_3bd5434088c0be0b0c9f" FOREIGN KEY ("actor_principal_id") REFERENCES app."service_principals" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."platform_audit_records" ADD CONSTRAINT "fk_afa4cf7b18b6812d5bca" FOREIGN KEY ("operator_binding_id") REFERENCES app."platform_operator_bindings" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."platform_audit_records" ADD CONSTRAINT "fk_58d7193ba6fe12a6f6d0" FOREIGN KEY ("affected_tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_3426548da1b049d7a2f9" ON app."platform_audit_records" ("actor_user_id");
CREATE INDEX "ix_2911d242a9495fafbf52" ON app."platform_audit_records" ("actor_principal_id");
CREATE INDEX "ix_4fafc1ddb5bbb5c5466b" ON app."platform_audit_records" ("operator_binding_id");
CREATE INDEX "ix_aafe0cfc20e693506e12" ON app."platform_audit_records" ("affected_tenant_id");

CREATE POLICY own_membership_projection ON app.tenant_memberships FOR SELECT
 USING (user_id IN (
 SELECT s.user_id FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 WHERE s.token_hash=decode(COALESCE(current_setting('app.session_hash',true),''),'hex')
 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.status='active'
 AND u.security_version=s.security_version
 ));
CREATE INDEX auth_login_expiry ON app.auth_login_transactions(expires_at);
CREATE INDEX auth_login_requester ON app.auth_login_transactions(requester_hash,created_at);
CREATE INDEX sessions_user_expiry ON app.sessions(user_id,expires_at);
