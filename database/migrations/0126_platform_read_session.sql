CREATE FUNCTION app.platform_current_operator(session_token text)
RETURNS TABLE(actor_id uuid,operator_binding_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE found_actor uuid; found_binding uuid;
BEGIN
 IF session_token IS NULL OR session_token !~ '^[A-Za-z0-9_-]{43}$' THEN
  RAISE EXCEPTION 'Invalid session' USING ERRCODE='42501';
 END IF;
 SELECT s.user_id INTO found_actor
 FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 WHERE s.token_hash=sha256(convert_to(session_token,'UTF8'))
   AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()+interval '30 seconds'
   AND s.auth_level IN ('basic','mfa','strong')
   AND u.status='active' AND s.security_version=u.security_version
 FOR SHARE OF s FOR SHARE OF u;
 IF found_actor IS NULL THEN RAISE EXCEPTION 'Current platform session required' USING ERRCODE='42501'; END IF;
 SELECT b.id INTO found_binding FROM app.platform_operator_bindings b
 WHERE b.user_id=found_actor AND b.role IN ('operations','security')
   AND b.effective_from<=clock_timestamp()
   AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds')
 ORDER BY b.id LIMIT 1 FOR SHARE;
 IF found_binding IS NULL THEN RAISE EXCEPTION 'Platform operator authority required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT found_actor,found_binding;
END;
$$;
REVOKE ALL ON FUNCTION app.platform_current_operator(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app.platform_access_profile_list(session_token text)
RETURNS TABLE(tenant_id uuid,organisation_name text,organisation_status text,profile_key text,profile_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor_id uuid; binding_id uuid;
BEGIN
 SELECT a.actor_id,a.operator_binding_id INTO actor_id,binding_id FROM app.platform_current_operator(session_token) a;
 IF actor_id IS NULL OR binding_id IS NULL THEN RAISE EXCEPTION 'Platform operator authority required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT o.id,o.name,o.status,p.profile_key,p.version FROM app.organisations o
 LEFT JOIN app.tenant_access_profiles p ON p.tenant_id=o.id
 WHERE o.status IN ('onboarding','active','restricted') ORDER BY o.id LIMIT 501;
END;
$$;
REVOKE ALL ON FUNCTION app.platform_access_profile_list(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app.platform_school_plan_list(session_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor_id uuid; binding_id uuid; result jsonb;
BEGIN
 SELECT a.actor_id,a.operator_binding_id INTO actor_id,binding_id FROM app.platform_current_operator(session_token) a;
 IF actor_id IS NULL OR binding_id IS NULL THEN RAISE EXCEPTION 'Platform operator authority required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object(
  'plans',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'key',p.key,'name',p.name,'sequence',p.sequence,'terms_version',p.terms_version) ORDER BY p.name,p.sequence)
   FROM (SELECT id,key,name,sequence,terms_version FROM app.plan_versions WHERE status='approved'
    AND effective_from<=(clock_timestamp() AT TIME ZONE 'UTC')::date ORDER BY name,sequence LIMIT 101) p),'[]'::jsonb),
  'organisations',COALESCE((SELECT jsonb_agg(jsonb_build_object(
   'tenant_id',o.id,'name',o.name,'status',o.status,'plan_version_id',assignment.plan_version_id,
   'plan_name',assignment.plan_name,'school_limit',assignment.school_limit,'used_school_count',counts.n,
   'assignment_version',assignment.assignment_version) ORDER BY o.name,o.id)
   FROM (SELECT id,name,status FROM app.organisations WHERE status IN ('onboarding','active','restricted') ORDER BY id LIMIT 501) o
   CROSS JOIN LATERAL (SELECT count(*)::integer AS n FROM app.schools s WHERE s.tenant_id=o.id) counts
   LEFT JOIN LATERAL (
    SELECT i.plan_version_id,p.name AS plan_name,
     CASE WHEN i.quantity BETWEEN 1 AND 1000 AND i.quantity=trunc(i.quantity) THEN i.quantity::integer ELSE NULL END AS school_limit,
     i.version AS assignment_version
    FROM app.subscription_items i
    JOIN app.entitlement_grants g ON g.tenant_id=i.tenant_id AND g.subscription_item_id=i.id
    JOIN app.capability_definitions d ON d.id=g.capability_id
    JOIN app.plan_versions p ON p.id=i.plan_version_id
    JOIN app.subscription_contracts c ON c.tenant_id=i.tenant_id AND c.id=i.contract_id
    JOIN app.platform_billing_accounts a ON a.tenant_id=c.tenant_id AND a.id=c.billing_account_id
    WHERE i.tenant_id=o.id AND i.school_id IS NULL AND d.key='tenancy.schools.create'
      AND g.school_id IS NULL AND g.state IN ('trial','active','grace')
      AND g.effective_from<=clock_timestamp() AND (g.effective_to IS NULL OR g.effective_to>clock_timestamp())
      AND i.quantity>0 AND i.effective_from<=clock_timestamp() AND (i.effective_to IS NULL OR i.effective_to>clock_timestamp())
      AND c.status IN ('trial','active','grace') AND c.starts_on<=(clock_timestamp() AT TIME ZONE c.timezone)::date
      AND (c.ends_on IS NULL OR c.ends_on>=(clock_timestamp() AT TIME ZONE c.timezone)::date) AND a.status='active'
    ORDER BY g.effective_from DESC,i.id LIMIT 1
   ) assignment ON true),'[]'::jsonb)
 ) INTO result;
 IF jsonb_array_length(result->'plans')>100 OR jsonb_array_length(result->'organisations')>500 THEN
  RAISE EXCEPTION 'Platform school plan inventory exceeded' USING ERRCODE='P0001';
 END IF;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION app.platform_school_plan_list(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app.platform_organisation_directory(session_token text)
RETURNS TABLE(tenant_id uuid,name text,legal_name text,status text,version integer,profile_key text,profile_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
#variable_conflict use_column
DECLARE actor uuid; binding uuid;
BEGIN
 SELECT a.actor_id,a.operator_binding_id INTO actor,binding FROM app.platform_current_operator(session_token) a;
 IF actor IS NULL OR binding IS NULL THEN RAISE EXCEPTION 'Platform operator authority required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT o.id,o.name::text,o.legal_name::text,o.status::text,o.version,p.profile_key::text,p.version
 FROM app.organisations o LEFT JOIN app.tenant_access_profiles p ON p.tenant_id=o.id
 WHERE o.status IN ('onboarding','active','restricted') ORDER BY o.name,o.id LIMIT 501;
END;
$$;
REVOKE ALL ON FUNCTION app.platform_organisation_directory(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app.platform_organisation_schools(session_token text,tenant uuid)
RETURNS TABLE(school_id uuid,name text,code text,status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
#variable_conflict use_column
DECLARE actor uuid; binding uuid;
BEGIN
 SELECT a.actor_id,a.operator_binding_id INTO actor,binding FROM app.platform_current_operator(session_token) a;
 IF tenant IS NULL THEN RAISE EXCEPTION 'Invalid organisation' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app.organisations o WHERE o.id=tenant) THEN RAISE EXCEPTION 'Organisation unavailable' USING ERRCODE='P0404'; END IF;
 PERFORM set_config('app.tenant_id',tenant::text,true);
 RETURN QUERY SELECT s.id,s.name::text,s.code::text,s.status::text FROM app.schools s WHERE s.tenant_id=tenant ORDER BY s.name,s.id LIMIT 200;
END;
$$;
REVOKE ALL ON FUNCTION app.platform_organisation_schools(text,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION app.platform_org_admin_list(session_token text,tenant uuid)
RETURNS TABLE(user_id uuid,username text,user_status text,must_change boolean,expires_at timestamptz,disabled boolean,credential_version integer,user_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
#variable_conflict use_column
DECLARE actor uuid; binding uuid;
BEGIN
 SELECT a.actor_id,a.operator_binding_id INTO actor,binding FROM app.platform_current_operator(session_token) a;
 IF tenant IS NULL THEN RAISE EXCEPTION 'Invalid organisation' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app.organisations o WHERE o.id=tenant) THEN RAISE EXCEPTION 'Organisation unavailable' USING ERRCODE='P0404'; END IF;
 PERFORM set_config('app.tenant_id',tenant::text,true);
 RETURN QUERY SELECT u.id,c.username::text,u.status::text,c.must_change,c.expires_at,c.disabled_at IS NOT NULL,c.version,u.version
 FROM app.users u JOIN app.local_credentials c ON c.user_id=u.id
 WHERE app.platform_is_org_owner(tenant,u.id) ORDER BY c.username,u.id LIMIT 200;
END;
$$;
REVOKE ALL ON FUNCTION app.platform_org_admin_list(text,uuid) FROM PUBLIC;
