CREATE OR REPLACE FUNCTION app.platform_access_profile_list(session_token text)
RETURNS TABLE(tenant_id uuid,organisation_name text,organisation_status text,profile_key text,profile_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE actor_id uuid; binding_id uuid;
BEGIN
 SELECT a.actor_id,a.operator_binding_id INTO actor_id,binding_id FROM app.platform_current_operator(session_token) a;
 IF actor_id IS NULL OR binding_id IS NULL THEN RAISE EXCEPTION 'Platform operator authority required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT o.id,o.name::text,o.status::text,p.profile_key::text,p.version FROM app.organisations o
 LEFT JOIN app.tenant_access_profiles p ON p.tenant_id=o.id
 WHERE o.status IN ('onboarding','active','restricted') ORDER BY o.id LIMIT 501;
END;
$$;
