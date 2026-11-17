-- Staff collection does not verify contacts, mint accounts or grant portal access.
ALTER TABLE app.guardians ALTER COLUMN status SET DEFAULT 'active';
ALTER TABLE app.guardian_contacts ADD CONSTRAINT collected_channel_proof CHECK (NOT channel_allowed OR verified_at IS NOT NULL) NOT VALID;
ALTER TABLE app.guardian_contacts ADD CONSTRAINT collected_contact_trimmed CHECK (value=btrim(value) AND length(value)>0) NOT VALID;

-- Narrow primary-source summary for the trusted staff owner. Account/grant rows
-- stay private. No route school or household inference enters this function.
CREATE FUNCTION app.guardian_staff_sources(tenant uuid, guardian uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE schools jsonb; live_schools jsonb; retained boolean;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM app.guardians WHERE tenant_id=tenant AND id=guardian) THEN RETURN NULL; END IF;
 SELECT coalesce(jsonb_agg(DISTINCT s.school_id),'[]'::jsonb) INTO schools FROM app.guardian_links l JOIN app.students s ON s.tenant_id=l.tenant_id AND s.id=l.student_id WHERE l.tenant_id=tenant AND l.guardian_id=guardian;
 IF jsonb_array_length(schools)>1000 THEN RAISE EXCEPTION 'Shared source bound exceeded' USING ERRCODE='23514'; END IF;
 SELECT coalesce(jsonb_agg(DISTINCT s.school_id),'[]'::jsonb) INTO live_schools
 FROM app.guardian_links l JOIN app.students s ON s.tenant_id=l.tenant_id AND s.id=l.student_id
 JOIN app.schools h ON h.tenant_id=s.tenant_id AND h.id=s.school_id
 JOIN app.guardians g ON g.tenant_id=l.tenant_id AND g.id=l.guardian_id
 JOIN app.organisations o ON o.id=l.tenant_id
 JOIN app.users v ON v.id=l.verified_by_user_id
 WHERE l.tenant_id=tenant AND l.guardian_id=guardian AND l.status IN ('verified','active')
 AND g.status='active' AND h.status='active' AND o.status='active' AND v.status='active' AND s.status<>'merged'
 AND EXISTS(SELECT 1 FROM app.tenant_memberships m WHERE m.tenant_id=tenant AND m.user_id=v.id AND m.status='active' AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds'))
 AND l.effective_from<=(clock_timestamp() AT TIME ZONE h.calendar_timezone)::date
 AND (l.effective_to IS NULL OR l.effective_to>=( (clock_timestamp()+interval '30 seconds') AT TIME ZONE h.calendar_timezone)::date);
 SELECT EXISTS(SELECT 1 FROM app.guardian_links WHERE tenant_id=tenant AND guardian_id=guardian AND (verified_by_user_id IS NOT NULL OR status IN ('verified','active','restricted')))
 OR EXISTS(SELECT 1 FROM app.guardian_user_bindings WHERE tenant_id=tenant AND guardian_id=guardian) INTO retained;
 RETURN jsonb_build_object('schools',schools,'live_schools',live_schools,'identity_in_use',retained);
END; $$;
REVOKE ALL ON FUNCTION app.guardian_staff_sources(uuid,uuid) FROM PUBLIC;

-- Registry root locks already serialize child writes. Validate only the affected
-- group, retaining unrelated legacy records on forward upgrade.
CREATE FUNCTION app.validate_guardian_contact_collection() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE saved_tenant text;
BEGIN
 saved_tenant:=current_setting('app.tenant_id',true);PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 IF EXISTS(SELECT 1 FROM app.guardian_contacts WHERE tenant_id=NEW.tenant_id AND guardian_id=NEW.guardian_id AND kind=NEW.kind AND purpose=NEW.purpose GROUP BY CASE WHEN kind='email' THEN lower(btrim(value)) ELSE btrim(value) END HAVING count(*)>1)
 OR (SELECT count(*) FROM app.guardian_contacts WHERE tenant_id=NEW.tenant_id AND guardian_id=NEW.guardian_id AND kind=NEW.kind AND purpose=NEW.purpose AND is_primary)>1
 THEN RAISE EXCEPTION 'Contact collection conflict' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_guardian_contact_collection() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER guardian_contact_collection_valid AFTER INSERT OR UPDATE ON app.guardian_contacts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.validate_guardian_contact_collection();
