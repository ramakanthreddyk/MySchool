CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."guardian_access_grants" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"guardian_link_id" uuid NOT NULL,
"membership_id" uuid NOT NULL,
"allowed_purposes" jsonb NOT NULL,
"restrictions" jsonb NOT NULL,
"access_version" integer NOT NULL,
"effective_from" timestamptz NOT NULL,
"effective_to" timestamptz,
"revoked_at" timestamptz,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_72b31c52a6b41a518656" UNIQUE ("id"),
CONSTRAINT "ck_253a437a17242da2b160" CHECK (version >= 1),
CONSTRAINT "ck_57dcebf28785252d315e" CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE TABLE app."guardian_user_bindings" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"guardian_id" uuid NOT NULL,
"membership_id" uuid NOT NULL,
"verified_at" timestamptz NOT NULL,
"status" text NOT NULL,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_0c17ef66ba86a1a44096" UNIQUE ("id"),
CONSTRAINT "uq_17e009923391eed285f7" UNIQUE ("tenant_id","guardian_id","membership_id"),
CONSTRAINT "ck_38595d8a14da665e1e09" CHECK (version >= 1),
CONSTRAINT "ck_810588390b909dea29ee" CHECK (status IN ('active','revoked'))
);
ALTER TABLE app."guardian_access_grants" ADD CONSTRAINT "fk_2a5301a4ba9ab86b129e" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_access_grants" ADD CONSTRAINT "fk_78c04888def461c2e306" FOREIGN KEY ("tenant_id","guardian_link_id") REFERENCES app."guardian_links" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_access_grants" ADD CONSTRAINT "fk_582561c82f19ee61ee2f" FOREIGN KEY ("tenant_id","membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_bb71362289e901ca4ac7" ON app."guardian_access_grants" ("tenant_id","guardian_link_id");
CREATE INDEX "ix_7813a77f8e1d54665065" ON app."guardian_access_grants" ("tenant_id","membership_id");
ALTER TABLE app."guardian_access_grants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."guardian_access_grants" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."guardian_access_grants" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Catalogue eligibility is not an assignment, verification or business approval.
INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES
 ('guardians.view.personal','F03','field_read','personal',false),
 ('guardian_contacts.view.personal','F03','field_read','personal',false),
 ('guardian_links.view.personal','F03','field_read','personal',false),
 ('student_contact_authorities.view.personal','F03','field_read','personal',false);

CREATE FUNCTION app.guardian_rules_valid(payload jsonb, purpose_rules boolean) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,app AS $$
DECLARE item jsonb; k text; seen text[]:=ARRAY[]::text[]; granted boolean:=false; review_present boolean:=false; review_date date;
BEGIN
 IF purpose_rules IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 IF payload->'schema_version' IS DISTINCT FROM '1'::jsonb OR payload->>'kind' IS DISTINCT FROM 'manifest'
  OR (SELECT count(*) FROM jsonb_object_keys(payload))<>3 OR jsonb_typeof(payload->'entries') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(payload->'entries') NOT BETWEEN 1 AND (CASE WHEN purpose_rules THEN 5 ELSE 4 END) THEN RETURN false; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(payload->'entries') LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(item))<>3 THEN RETURN false; END IF;
  k:=item->>'key';IF k IS NULL OR k=ANY(seen) THEN RETURN false; END IF;seen:=array_append(seen,k);
  IF NOT purpose_rules AND k='review_on' THEN
   IF item->>'value_type' IS DISTINCT FROM 'date' OR jsonb_typeof(item->'date') IS DISTINCT FROM 'string' OR item->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RETURN false; END IF;
   review_date:=(item->>'date')::date;
   IF review_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31' OR to_char(review_date,'YYYY-MM-DD')<>item->>'date' THEN RETURN false; END IF;
   review_present:=true;
  ELSE
   IF NOT (purpose_rules AND k=ANY(ARRAY['academic','attendance','communication','documents','care_summary']) OR NOT purpose_rules AND k=ANY(ARRAY['deny_academic','deny_documents','deny_contact']))
    OR item->>'value_type' IS DISTINCT FROM 'boolean' OR jsonb_typeof(item->'boolean') IS DISTINCT FROM 'boolean' THEN RETURN false; END IF;
   granted:=granted OR item->'boolean'='true'::jsonb;
  END IF;
 END LOOP;
 RETURN CASE WHEN purpose_rules THEN granted ELSE review_present END;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN false;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_rules_valid(jsonb,boolean) FROM PUBLIC;
ALTER TABLE app.guardian_user_bindings ADD CONSTRAINT guardian_binding_verification_finite CHECK
 (isfinite(verified_at) AND extract(year FROM verified_at AT TIME ZONE 'UTC') BETWEEN 1 AND 9999);
ALTER TABLE app.guardian_access_grants ADD CONSTRAINT guardian_grant_access_version CHECK (access_version>0),
 ADD CONSTRAINT guardian_grant_times_finite CHECK
 (isfinite(effective_from) AND extract(year FROM effective_from AT TIME ZONE 'UTC') BETWEEN 1 AND 9999
  AND (effective_to IS NULL OR isfinite(effective_to) AND extract(year FROM effective_to AT TIME ZONE 'UTC') BETWEEN 1 AND 9999)
  AND (revoked_at IS NULL OR isfinite(revoked_at) AND extract(year FROM revoked_at AT TIME ZONE 'UTC') BETWEEN 1 AND 9999)),
 ADD CONSTRAINT guardian_grant_purposes_closed CHECK (app.guardian_rules_valid(allowed_purposes,true)),
 ADD CONSTRAINT guardian_grant_restrictions_closed CHECK (app.guardian_rules_valid(restrictions,false));
CREATE INDEX guardian_grant_source_lookup ON app.guardian_access_grants(tenant_id,guardian_link_id,membership_id);

CREATE FUNCTION app.guardian_identity_fixed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.tenant_id<>OLD.tenant_id OR NEW.id<>OLD.id THEN RAISE EXCEPTION 'Guardian row identity is immutable' USING ERRCODE='23514'; END IF;
  IF TG_TABLE_NAME='guardian_user_bindings' THEN
   IF NEW.guardian_id<>OLD.guardian_id OR NEW.membership_id<>OLD.membership_id THEN RAISE EXCEPTION 'Guardian account identity is immutable' USING ERRCODE='23514'; END IF;
   IF NEW.verified_at<OLD.verified_at THEN RAISE EXCEPTION 'Verification cannot be backdated to restore older grants' USING ERRCODE='23514'; END IF;
   IF OLD.status='revoked' AND NEW.status='active' AND NEW.verified_at<=OLD.verified_at THEN RAISE EXCEPTION 'Rebinding requires a new verification instant' USING ERRCODE='23514'; END IF;
  ELSIF TG_TABLE_NAME='guardian_access_grants' THEN
   IF NEW.guardian_link_id<>OLD.guardian_link_id OR NEW.membership_id<>OLD.membership_id THEN RAISE EXCEPTION 'Guardian grant source is immutable' USING ERRCODE='23514'; END IF;
   IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL THEN RAISE EXCEPTION 'A revoked grant cannot be restored' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 IF TG_TABLE_NAME='guardian_user_bindings' THEN
  IF NEW.verified_at>clock_timestamp() THEN RAISE EXCEPTION 'Future verification is invalid' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_identity_fixed() FROM PUBLIC;
CREATE TRIGGER guardian_binding_identity BEFORE INSERT OR UPDATE ON app.guardian_user_bindings FOR EACH ROW EXECUTE FUNCTION app.guardian_identity_fixed();
CREATE TRIGGER guardian_grant_identity BEFORE UPDATE ON app.guardian_access_grants FOR EACH ROW EXECUTE FUNCTION app.guardian_identity_fixed();
CREATE TRIGGER registry_graph_lock BEFORE INSERT OR UPDATE ON app.guardian_user_bindings FOR EACH ROW EXECUTE FUNCTION app.lock_registry_graph();
CREATE TRIGGER registry_graph_lock BEFORE INSERT OR UPDATE ON app.guardian_access_grants FOR EACH ROW EXECUTE FUNCTION app.lock_registry_graph();

CREATE FUNCTION app.guardian_link_identity_fixed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.id<>OLD.id THEN RAISE EXCEPTION 'Guardian link identity is immutable' USING ERRCODE='23514'; END IF;
 IF (NEW.student_id<>OLD.student_id OR NEW.guardian_id<>OLD.guardian_id) AND
  (OLD.status IN ('verified','active','restricted','revoked','ended') OR EXISTS(SELECT 1 FROM app.guardian_access_grants WHERE tenant_id=OLD.tenant_id AND guardian_link_id=OLD.id)) THEN
  RAISE EXCEPTION 'Retained guardian link cannot be reassigned' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_link_identity_fixed() FROM PUBLIC;
CREATE TRIGGER guardian_link_identity BEFORE UPDATE ON app.guardian_links FOR EACH ROW EXECUTE FUNCTION app.guardian_link_identity_fixed();

CREATE FUNCTION app.guardian_member_identity_fixed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE saved_tenant text;
BEGIN
 IF NEW.user_id<>OLD.user_id OR NEW.tenant_id<>OLD.tenant_id OR NEW.id<>OLD.id THEN
  saved_tenant:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',OLD.tenant_id::text,true);
  -- Serialize account reassignment with new verified bindings. Normal status,
  -- expiry and access-version updates still use their existing authority locks.
  PERFORM id FROM app.organisations WHERE id=OLD.tenant_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM app.guardian_user_bindings WHERE tenant_id=OLD.tenant_id AND membership_id=OLD.id) THEN
   RAISE EXCEPTION 'A bound guardian membership cannot change account identity' USING ERRCODE='23514'; END IF;
  PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_member_identity_fixed() FROM PUBLIC;
CREATE TRIGGER guardian_member_identity BEFORE UPDATE ON app.tenant_memberships FOR EACH ROW EXECUTE FUNCTION app.guardian_member_identity_fixed();

CREATE FUNCTION app.validate_guardian_grant() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE saved_tenant text; g app.guardian_access_grants%ROWTYPE; source record;
BEGIN
 saved_tenant:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 SELECT * INTO g FROM app.guardian_access_grants WHERE tenant_id=NEW.tenant_id AND id=NEW.id;
 IF NOT FOUND THEN PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);RETURN NULL; END IF;
 SELECT l.guardian_id,l.status AS link_status,l.effective_from,l.effective_to,l.verified_by_user_id,d.status AS guardian_status,
  b.status AS binding_status,b.verified_at,m.status AS member_status,m.effective_from AS member_from,m.effective_to AS member_to,m.user_id,u.status AS user_status,s.calendar_timezone
 INTO source FROM app.guardian_links l JOIN app.students st ON st.tenant_id=l.tenant_id AND st.id=l.student_id
 JOIN app.schools s ON s.tenant_id=st.tenant_id AND s.id=st.school_id JOIN app.guardians d ON d.tenant_id=l.tenant_id AND d.id=l.guardian_id
 JOIN app.guardian_user_bindings b ON b.tenant_id=l.tenant_id AND b.guardian_id=l.guardian_id AND b.membership_id=g.membership_id
 JOIN app.tenant_memberships m ON m.tenant_id=b.tenant_id AND m.id=b.membership_id JOIN app.users u ON u.id=m.user_id
 WHERE l.tenant_id=g.tenant_id AND l.id=g.guardian_link_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Grant needs the exact verified account binding' USING ERRCODE='23514'; END IF;
 IF g.revoked_at IS NULL THEN
  IF source.link_status<>'active' OR source.guardian_status<>'active' OR source.binding_status<>'active' OR source.member_status<>'active' OR source.user_status<>'active'
   OR source.verified_at>clock_timestamp() OR source.verified_by_user_id IS NULL OR source.verified_by_user_id=source.user_id
   OR g.effective_from<source.verified_at OR g.effective_from<source.member_from OR source.member_to IS NOT NULL AND (g.effective_to IS NULL OR g.effective_to>source.member_to)
   OR g.effective_from<(source.effective_from::timestamp AT TIME ZONE source.calendar_timezone)
   OR source.effective_to IS NOT NULL AND (g.effective_to IS NULL OR g.effective_to>((source.effective_to+1)::timestamp AT TIME ZONE source.calendar_timezone)) THEN
   RAISE EXCEPTION 'Grant source or effective interval is invalid' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM app.guardian_access_grants other WHERE other.tenant_id=g.tenant_id AND other.id<>g.id AND other.guardian_link_id=g.guardian_link_id
   AND other.membership_id=g.membership_id AND other.revoked_at IS NULL AND tstzrange(other.effective_from,other.effective_to,'[)') && tstzrange(g.effective_from,g.effective_to,'[)')) THEN
   RAISE EXCEPTION 'Unrevoked grant intervals overlap' USING ERRCODE='23514'; END IF;
 END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_guardian_grant() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER guardian_grant_source_valid AFTER INSERT OR UPDATE ON app.guardian_access_grants DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_guardian_grant();

-- Internal relationship prerequisite only. It does not replace source action,
-- capability, field, approval/evidence or API/session authorization. No runtime
-- receives this helper/table authority until an owner is released and reviewed.
CREATE FUNCTION app.guardian_purpose_source(tenant uuid, member uuid, student uuid, purpose text) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE result jsonb;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text OR purpose IS NULL OR purpose<>ALL(ARRAY['academic','attendance','communication','documents','care_summary']) THEN RETURN NULL; END IF;
 PERFORM id FROM app.organisations WHERE id=tenant AND status='active' FOR SHARE;IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('guardian_id',d.id,'guardian_link_id',l.id,'guardian_link_version',l.version,'grant_id',g.id,'grant_version',g.version,'access_version',g.access_version,'binding_id',b.id,'binding_version',b.version,'school_id',s.id)
 INTO result FROM app.guardian_access_grants g
 JOIN app.guardian_links l ON l.tenant_id=g.tenant_id AND l.id=g.guardian_link_id
 JOIN app.guardians d ON d.tenant_id=l.tenant_id AND d.id=l.guardian_id
 JOIN app.guardian_user_bindings b ON b.tenant_id=l.tenant_id AND b.guardian_id=l.guardian_id AND b.membership_id=g.membership_id
 JOIN app.tenant_memberships m ON m.tenant_id=b.tenant_id AND m.id=b.membership_id JOIN app.users u ON u.id=m.user_id
 JOIN app.students st ON st.tenant_id=l.tenant_id AND st.id=l.student_id JOIN app.schools s ON s.tenant_id=st.tenant_id AND s.id=st.school_id
 WHERE g.tenant_id=tenant AND g.membership_id=member AND l.student_id=student AND g.revoked_at IS NULL
  AND g.effective_from<=clock_timestamp() AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp()+interval '30 seconds')
  AND l.status='active' AND l.verified_by_user_id IS NOT NULL AND l.verified_by_user_id<>m.user_id
  AND l.effective_from<=(clock_timestamp() AT TIME ZONE s.calendar_timezone)::date AND (l.effective_to IS NULL OR l.effective_to>=((clock_timestamp()+interval '30 seconds') AT TIME ZONE s.calendar_timezone)::date)
  AND b.status='active' AND b.verified_at<=g.effective_from AND b.verified_at<=clock_timestamp()
  AND m.status='active' AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds')
  AND u.status='active' AND d.status='active' AND s.status='active' AND st.status<>'merged'
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(g.allowed_purposes->'entries') e WHERE e->>'key'=purpose AND e->'boolean'='true'::jsonb)
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(g.restrictions->'entries') e WHERE e->'boolean'='true'::jsonb AND e->>'key'=CASE purpose WHEN 'academic' THEN 'deny_academic' WHEN 'documents' THEN 'deny_documents' WHEN 'communication' THEN 'deny_contact' ELSE '' END)
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(g.restrictions->'entries') e WHERE e->>'key'='review_on' AND (e->>'date')::date>((clock_timestamp()+interval '30 seconds') AT TIME ZONE s.calendar_timezone)::date)
 ORDER BY g.id LIMIT 1 FOR SHARE OF g,l,d,b,m,u,st,s;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION app.guardian_purpose_source(uuid,uuid,uuid,text) FROM PUBLIC;
ALTER TABLE app."guardian_user_bindings" ADD CONSTRAINT "fk_2030a5309f03a1428557" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_user_bindings" ADD CONSTRAINT "fk_7265cbbf652ede01d4cf" FOREIGN KEY ("tenant_id","guardian_id") REFERENCES app."guardians" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."guardian_user_bindings" ADD CONSTRAINT "fk_8e168e4d63e7fae670df" FOREIGN KEY ("tenant_id","membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_a5e105a01bfc671126dd" ON app."guardian_user_bindings" ("tenant_id","guardian_id");
CREATE INDEX "ix_cf57f78b0f07c8a123af" ON app."guardian_user_bindings" ("tenant_id","membership_id");
ALTER TABLE app."guardian_user_bindings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."guardian_user_bindings" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."guardian_user_bindings" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
