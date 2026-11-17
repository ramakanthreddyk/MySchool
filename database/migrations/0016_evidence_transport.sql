CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."object_uploads" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"object_id" uuid NOT NULL,
"guardian_link_id" uuid NOT NULL,
"owner_version" integer NOT NULL,
"membership_id" uuid NOT NULL,
"command_id" uuid NOT NULL,
"authority_digest" bytea NOT NULL,
"expires_at" timestamptz NOT NULL,
"finalized_object_version" integer,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_4b78953765e7bcaef493" UNIQUE ("id"),
CONSTRAINT "uq_a89918d8e2a040c22902" UNIQUE ("tenant_id","object_id"),
CONSTRAINT "uq_9c692b9bf3fdb21748d6" UNIQUE ("tenant_id","command_id"),
CONSTRAINT "ck_bc047061a28b7055786f" CHECK (version >= 1)
);
ALTER TABLE app."object_uploads" ADD CONSTRAINT "fk_2400801eff182a2a3f3e" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."object_uploads" ADD CONSTRAINT "fk_6dc40ec1a722f5c1b925" FOREIGN KEY ("tenant_id","object_id") REFERENCES app."objects" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."object_uploads" ADD CONSTRAINT "fk_a2b7bb0f79c345816c95" FOREIGN KEY ("tenant_id","guardian_link_id") REFERENCES app."guardian_links" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."object_uploads" ADD CONSTRAINT "fk_e8ddb57c15045c692778" FOREIGN KEY ("tenant_id","membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."object_uploads" ADD CONSTRAINT "fk_ede83486b88d9b372883" FOREIGN KEY ("tenant_id","command_id") REFERENCES app."command_requests" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_0f48d903e7567a0f7b74" ON app."object_uploads" ("tenant_id","object_id");
CREATE INDEX "ix_0aaba981f68cc5395791" ON app."object_uploads" ("tenant_id","guardian_link_id");
CREATE INDEX "ix_9fcf3ea42fefb67a50e6" ON app."object_uploads" ("tenant_id","membership_id");
CREATE INDEX "ix_26aa5822eb9b8d5f00ac" ON app."object_uploads" ("tenant_id","command_id");
ALTER TABLE app."object_uploads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."object_uploads" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."object_uploads" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE app.object_uploads ADD CONSTRAINT upload_source_version CHECK(owner_version>0 AND (finalized_object_version IS NULL OR finalized_object_version>1)),
 ADD CONSTRAINT upload_authority_digest CHECK(octet_length(authority_digest)=32),
 ADD CONSTRAINT upload_finite_expiry CHECK(isfinite(expires_at) AND expires_at>created_at AND expires_at<=created_at+interval '16 minutes');

CREATE FUNCTION app.freeze_object_upload_source() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF (NEW.id,NEW.tenant_id,NEW.object_id,NEW.guardian_link_id,NEW.owner_version,NEW.membership_id,NEW.command_id,NEW.authority_digest,NEW.expires_at,NEW.created_at)
  IS DISTINCT FROM (OLD.id,OLD.tenant_id,OLD.object_id,OLD.guardian_link_id,OLD.owner_version,OLD.membership_id,OLD.command_id,OLD.authority_digest,OLD.expires_at,OLD.created_at)
 OR OLD.finalized_object_version IS NOT NULL AND NEW.finalized_object_version IS DISTINCT FROM OLD.finalized_object_version
 THEN RAISE EXCEPTION 'Evidence source identity is immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.freeze_object_upload_source() FROM PUBLIC;
CREATE TRIGGER object_upload_identity BEFORE UPDATE ON app.object_uploads FOR EACH ROW EXECUTE FUNCTION app.freeze_object_upload_source();

CREATE FUNCTION app.validate_object_upload_source() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE binding app.object_uploads; object app.objects; command app.command_requests; member app.tenant_memberships; prior text;
BEGIN
 prior:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 SELECT * INTO binding FROM app.object_uploads WHERE tenant_id=NEW.tenant_id AND id=NEW.id;
 SELECT * INTO object FROM app.objects WHERE tenant_id=binding.tenant_id AND id=binding.object_id FOR SHARE;
 SELECT * INTO command FROM app.command_requests WHERE tenant_id=binding.tenant_id AND id=binding.command_id FOR SHARE;
 SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=binding.tenant_id AND id=binding.membership_id;
 IF object.id IS NULL OR object.classification<>'restricted' OR command.operation<>'object.upload' OR command.status<>'completed'
 OR command.result_resource_type<>'object_uploads' OR command.result_resource_id IS DISTINCT FROM binding.id
 OR command.actor_key IS DISTINCT FROM member.user_id::text
 OR binding.finalized_object_version IS NOT NULL AND (object.storage_version IS NULL OR object.version<binding.finalized_object_version OR object.status='upload_pending')
 THEN RAISE EXCEPTION 'Evidence requires an exact attributed upload owner' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(prior,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_object_upload_source() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER object_upload_source_valid AFTER INSERT OR UPDATE ON app.object_uploads DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_object_upload_source();
