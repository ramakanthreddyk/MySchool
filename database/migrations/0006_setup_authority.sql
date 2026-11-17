-- Lock current setup authority without granting UPDATE on identity, roles,
-- commercial grants or policy approvals to the application database role.
CREATE FUNCTION app.lock_setup_authority(session_token text, requested_tenant uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE sess app.sessions%ROWTYPE; usr app.users%ROWTYPE; member app.tenant_memberships%ROWTYPE; org app.organisations%ROWTYPE;
BEGIN
 IF session_token IS NULL OR session_token !~ '^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='P0401'; END IF;
 SELECT * INTO sess FROM app.sessions WHERE token_hash=sha256(convert_to(session_token,'UTF8')) FOR SHARE;
 SELECT * INTO usr FROM app.users WHERE id=sess.user_id FOR SHARE;
 IF sess.id IS NULL OR usr.id IS NULL OR usr.status<>'active' OR sess.revoked_at IS NOT NULL OR sess.expires_at<=clock_timestamp()+interval '30 seconds' OR sess.security_version<>usr.security_version THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='P0401'; END IF;
 PERFORM set_config('app.tenant_id',requested_tenant::text,true);
 SELECT * INTO member FROM app.tenant_memberships WHERE tenant_id=requested_tenant AND user_id=usr.id FOR SHARE;
 SELECT * INTO org FROM app.organisations WHERE id=requested_tenant FOR SHARE;
 IF member.id IS NULL OR member.status<>'active' OR member.effective_from>clock_timestamp() OR (member.effective_to IS NOT NULL AND member.effective_to<=clock_timestamp()+interval '30 seconds') OR org.status NOT IN ('onboarding','active','restricted') THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0404'; END IF;
 IF (SELECT count(*) FROM app.role_bindings WHERE tenant_id=requested_tenant)>5000 THEN RAISE EXCEPTION 'UNAVAILABLE' USING ERRCODE='P0503'; END IF;
 -- Stable ordering across all setup commands; SERIALIZABLE protects predicate
 -- reads from newly inserted authority rows. Real-server contention is a gate.
 PERFORM id FROM app.tenant_memberships WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM u.id FROM app.users u WHERE EXISTS(SELECT 1 FROM app.tenant_memberships m WHERE m.tenant_id=requested_tenant AND m.user_id=u.id) ORDER BY u.id FOR SHARE;
 PERFORM id FROM app.role_bindings WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.roles WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.scope_bindings WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM role_id FROM app.role_permissions WHERE tenant_id=requested_tenant ORDER BY role_id,permission_id FOR SHARE;
 PERFORM id FROM app.entitlement_grants WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.subscription_items WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.subscription_contracts WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.platform_billing_accounts WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM p.id FROM app.plan_versions p WHERE EXISTS(SELECT 1 FROM app.subscription_items i WHERE i.tenant_id=requested_tenant AND i.plan_version_id=p.id) ORDER BY p.id FOR SHARE;
 PERFORM d.id FROM app.capability_definitions d WHERE EXISTS(SELECT 1 FROM app.entitlement_grants g WHERE g.tenant_id=requested_tenant AND g.capability_id=d.id) ORDER BY d.id FOR SHARE;
 PERFORM id FROM app.policy_versions WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM id FROM app.workflow_instances WHERE tenant_id=requested_tenant ORDER BY id FOR SHARE;
 PERFORM code FROM app.currencies ORDER BY code FOR SHARE;
 RETURN jsonb_build_object('user_id',usr.id,'auth_level',sess.auth_level,'membership_id',member.id,'organisation_status',org.status);
END; $$;
REVOKE ALL ON FUNCTION app.lock_setup_authority(text,uuid) FROM PUBLIC;
