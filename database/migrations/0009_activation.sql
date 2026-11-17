CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE app."policy_bindings" (
"id" uuid NOT NULL DEFAULT gen_random_uuid(),
"tenant_id" uuid NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
"version" integer NOT NULL DEFAULT 1,
"policy_version_id" uuid NOT NULL,
"scope_id" uuid NOT NULL,
"membership_id" uuid,
"effective_from" timestamptz NOT NULL,
"effective_to" timestamptz,
PRIMARY KEY ("tenant_id","id"),
CONSTRAINT "uq_c4f880df20c900432b48" UNIQUE ("id"),
CONSTRAINT "ck_f2f22b3b56e6319d7095" CHECK (version >= 1),
CONSTRAINT "ck_818db383e6f002bd984d" CHECK (effective_to IS NULL OR effective_to > effective_from)
);
ALTER TABLE app."policy_bindings" ADD CONSTRAINT "fk_2d66a512ca0020602113" FOREIGN KEY ("tenant_id") REFERENCES app."organisations" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."policy_bindings" ADD CONSTRAINT "fk_d4a28fe08d72b0dff069" FOREIGN KEY ("tenant_id","policy_version_id") REFERENCES app."policy_versions" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."policy_bindings" ADD CONSTRAINT "fk_ca0139f5159c7ae63856" FOREIGN KEY ("tenant_id","scope_id") REFERENCES app."scope_bindings" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE app."policy_bindings" ADD CONSTRAINT "fk_6637ddc130b8ed03772d" FOREIGN KEY ("tenant_id","membership_id") REFERENCES app."tenant_memberships" ("tenant_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ix_4c88c82eab6ac4aa1e27" ON app."policy_bindings" ("tenant_id","policy_version_id");
CREATE INDEX "ix_ea080441256bcd3a2bbe" ON app."policy_bindings" ("tenant_id","scope_id");
CREATE INDEX "ix_ceac9697c7f5ed28fd3d" ON app."policy_bindings" ("tenant_id","membership_id");
ALTER TABLE app."policy_bindings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE app."policy_bindings" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app."policy_bindings" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE app.command_requests ADD COLUMN request_payload jsonb;
ALTER TABLE app.policy_bindings ADD CONSTRAINT policy_binding_dates CHECK(isfinite(effective_from) AND (effective_to IS NULL OR isfinite(effective_to) AND effective_to>effective_from));
CREATE FUNCTION app.freeze_command_intent() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF OLD.request_payload IS NOT NULL AND (NEW.tenant_id,NEW.actor_key,NEW.operation,NEW.key,NEW.request_hash,NEW.request_payload,NEW.result_resource_id)
  IS DISTINCT FROM (OLD.tenant_id,OLD.actor_key,OLD.operation,OLD.key,OLD.request_hash,OLD.request_payload,OLD.result_resource_id)
 THEN RAISE EXCEPTION 'command intent is immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER command_intent_identity BEFORE UPDATE ON app.command_requests FOR EACH ROW EXECUTE FUNCTION app.freeze_command_intent();

CREATE FUNCTION app.lock_activation_authority(tenant uuid,member_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE member app.tenant_memberships; usr app.users; org app.organisations;
BEGIN
 PERFORM set_config('app.tenant_id',tenant::text,true);
 SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=tenant AND id=member_id FOR SHARE;
 SELECT * INTO usr FROM app.users WHERE id=member.user_id FOR SHARE;
 SELECT * INTO org FROM app.organisations WHERE id=tenant FOR SHARE;
 IF member.id IS NULL OR usr.status<>'active' OR member.status<>'active' OR member.effective_from>clock_timestamp() OR (member.effective_to IS NOT NULL AND member.effective_to<=clock_timestamp()+interval '30 seconds') OR org.status NOT IN ('active','onboarding')
 THEN RAISE EXCEPTION 'authority unavailable' USING ERRCODE='P0404'; END IF;
 IF (SELECT count(*) FROM app.role_bindings WHERE tenant_id=tenant)>5000 OR (SELECT count(*) FROM app.policy_bindings WHERE tenant_id=tenant)>1000 THEN RAISE EXCEPTION 'authority capacity exceeded' USING ERRCODE='P0503'; END IF;
 PERFORM id FROM app.tenant_memberships WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM u.id FROM app.users u WHERE EXISTS(SELECT 1 FROM app.tenant_memberships m WHERE m.tenant_id=tenant AND m.user_id=u.id) ORDER BY u.id FOR SHARE;
 PERFORM id FROM app.role_bindings WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.roles WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.scope_bindings WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM role_id FROM app.role_permissions WHERE tenant_id=tenant ORDER BY role_id,permission_id FOR SHARE;
 PERFORM id FROM app.entitlement_grants WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.subscription_items WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.subscription_contracts WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.platform_billing_accounts WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM p.id FROM app.plan_versions p WHERE EXISTS(SELECT 1 FROM app.subscription_items i WHERE i.tenant_id=tenant AND i.plan_version_id=p.id) ORDER BY p.id FOR SHARE;
 PERFORM d.id FROM app.capability_definitions d WHERE EXISTS(SELECT 1 FROM app.entitlement_grants g WHERE g.tenant_id=tenant AND g.capability_id=d.id) ORDER BY d.id FOR SHARE;
 PERFORM id FROM app.policy_versions WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.policy_bindings WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.workflow_instances WHERE tenant_id=tenant ORDER BY id FOR SHARE;
 RETURN jsonb_build_object('user_id',usr.id,'membership_id',member.id,'organisation_status',org.status,'auth_level','basic');
END $$;
REVOKE ALL ON FUNCTION app.lock_activation_authority(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION app.lock_activation_evidence(tenant uuid,object_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE o app.objects; latest text;
BEGIN
 PERFORM set_config('app.tenant_id',tenant::text,true);
 SELECT * INTO o FROM app.objects WHERE tenant_id=tenant AND id=object_id FOR SHARE;
 IF o.id IS NULL OR o.status<>'clean' OR o.classification<>'internal' OR o.storage_version IS NULL THEN RETURN NULL; END IF;
 SELECT result INTO latest FROM app.object_scan_results s WHERE s.tenant_id=tenant AND s.object_id=o.id ORDER BY scanned_at DESC,id DESC LIMIT 1;
 IF latest IS DISTINCT FROM 'clean' THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('id',o.id,'version',o.version);
END $$;
REVOKE ALL ON FUNCTION app.lock_activation_evidence(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION app.apply_activation(tenant uuid,command_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE cmd app.command_requests; target uuid; expected integer; result jsonb;
BEGIN
 PERFORM set_config('app.tenant_id',tenant::text,true);
 SELECT * INTO cmd FROM app.command_requests WHERE tenant_id=tenant AND id=command_id FOR UPDATE;
 IF cmd.id IS NULL OR cmd.operation NOT IN ('schools.activate','academic_years.activate') OR cmd.request_payload IS NULL THEN RAISE EXCEPTION 'invalid owner command' USING ERRCODE='P0404'; END IF;
 SELECT (e->>'uuid')::uuid INTO target FROM jsonb_array_elements(cmd.request_payload->'entries') e WHERE e->>'key'='target_id';
 SELECT (e->>'decimal')::integer INTO expected FROM jsonb_array_elements(cmd.request_payload->'entries') e WHERE e->>'key'='expected_version';
 IF target IS DISTINCT FROM cmd.result_resource_id OR expected IS NULL THEN RAISE EXCEPTION 'invalid owner target' USING ERRCODE='P0404'; END IF;
 IF cmd.operation='schools.activate' THEN
  UPDATE app.schools SET status='active',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=tenant AND id=target AND version=expected AND status='draft' RETURNING to_jsonb(schools) INTO result;
 ELSE
  UPDATE app.academic_years y SET status='active',version=version+1,updated_at=clock_timestamp() WHERE y.tenant_id=tenant AND y.id=target AND y.version=expected AND y.status='draft' AND EXISTS(SELECT 1 FROM app.schools s WHERE s.tenant_id=tenant AND s.id=y.school_id AND s.status='active') RETURNING to_jsonb(y) INTO result;
 END IF;
 IF result IS NULL THEN RAISE EXCEPTION 'stale owner state' USING ERRCODE='P0412'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION app.apply_activation(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION app.activation_reviewer(tenant uuid,user_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE result uuid;
BEGIN
 PERFORM set_config('app.tenant_id',tenant::text,true);
 SELECT m.id INTO result FROM app.tenant_memberships m JOIN app.users u ON u.id=m.user_id WHERE m.tenant_id=tenant AND m.user_id=activation_reviewer.user_id AND u.status='active' AND m.status='active' AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds');RETURN result;
END $$;
REVOKE ALL ON FUNCTION app.activation_reviewer(uuid,uuid) FROM PUBLIC;
CREATE FUNCTION app.lock_activation_target(tenant uuid,resource text,target_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE result jsonb;
BEGIN
 PERFORM set_config('app.tenant_id',tenant::text,true);
 IF resource='schools' THEN SELECT to_jsonb(s) INTO result FROM app.schools s WHERE tenant_id=tenant AND id=target_id FOR SHARE;
 ELSIF resource='academic_years' THEN SELECT to_jsonb(y) INTO result FROM app.academic_years y WHERE tenant_id=tenant AND id=target_id FOR UPDATE;
 ELSE RAISE EXCEPTION 'invalid resource' USING ERRCODE='P0404'; END IF;RETURN result;
END $$;
REVOKE ALL ON FUNCTION app.lock_activation_target(uuid,text,uuid) FROM PUBLIC;
CREATE FUNCTION app.lock_activation_relations(tenant uuid,school uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
BEGIN
 PERFORM set_config('app.tenant_id',tenant::text,true);
 PERFORM id FROM app.academic_years WHERE tenant_id=tenant AND school_id=school ORDER BY id FOR SHARE;
 PERFORM t.id FROM app.terms t JOIN app.academic_years y ON y.tenant_id=t.tenant_id AND y.id=t.academic_year_id WHERE t.tenant_id=tenant AND y.school_id=school ORDER BY t.id FOR SHARE OF t;
 PERFORM id FROM app.campuses WHERE tenant_id=tenant AND school_id=school ORDER BY id FOR SHARE;
 PERFORM a.id FROM app.campus_accounting_assignments a JOIN app.campuses c ON c.tenant_id=a.tenant_id AND c.id=a.campus_id WHERE a.tenant_id=tenant AND c.school_id=school ORDER BY a.id FOR SHARE OF a;
 PERFORM e.id FROM app.accounting_entities e WHERE tenant_id=tenant AND EXISTS(SELECT 1 FROM app.campus_accounting_assignments a JOIN app.campuses c ON c.tenant_id=a.tenant_id AND c.id=a.campus_id WHERE a.tenant_id=tenant AND a.accounting_entity_id=e.id AND c.school_id=school) ORDER BY e.id FOR SHARE;
END $$;
REVOKE ALL ON FUNCTION app.lock_activation_relations(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION app.retry_activation_job(tenant uuid,job_id uuid,expected integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE result jsonb;
BEGIN
 PERFORM set_config('app.tenant_id',tenant::text,true);
 UPDATE app.job_runs SET status='queued',completed_at=NULL,available_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1
 WHERE tenant_id=tenant AND id=job_id AND version=expected AND kind IN ('schools.activate','academic_years.activate') AND status='failed' AND attempt_count<20 AND (expires_at IS NULL OR expires_at>clock_timestamp()+interval '30 seconds')
 RETURNING to_jsonb(job_runs) INTO result;
 IF result IS NULL THEN RAISE EXCEPTION 'invalid retry state' USING ERRCODE='23514'; END IF;RETURN result;
END $$;
REVOKE ALL ON FUNCTION app.retry_activation_job(uuid,uuid,integer) FROM PUBLIC;
