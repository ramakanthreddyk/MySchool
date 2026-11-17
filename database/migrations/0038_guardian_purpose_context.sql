-- Private reviewer projection. Account/membership/proof identifiers stay server-side
-- except the binding handle already used by the reviewed account lifecycle.
CREATE FUNCTION app.guardian_purpose_context_source(tenant uuid,link uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE accounts jsonb; grants jsonb;
BEGIN
 IF current_setting('app.tenant_id',true) IS DISTINCT FROM tenant::text THEN
  RAISE EXCEPTION 'Invalid tenant context' USING ERRCODE='P0404';
 END IF;
 SELECT coalesce(jsonb_agg(row_to_json(source)),'[]'::jsonb) INTO accounts FROM (
  SELECT b.id,b.version,b.membership_id,u.display_name AS account_label
  FROM app.guardian_links l JOIN app.guardian_user_bindings b ON b.tenant_id=l.tenant_id AND b.guardian_id=l.guardian_id
  JOIN app.tenant_memberships m ON m.tenant_id=b.tenant_id AND m.id=b.membership_id
  JOIN app.users u ON u.id=m.user_id
  WHERE l.tenant_id=tenant AND l.id=link AND b.status='active'
  ORDER BY b.id LIMIT 101
 ) source;
 SELECT coalesce(jsonb_agg(row_to_json(source)),'[]'::jsonb) INTO grants FROM (
  SELECT g.id,g.version,g.allowed_purposes,g.effective_from,g.effective_to,g.revoked_at,u.display_name AS account_label
  FROM app.guardian_access_grants g JOIN app.tenant_memberships m ON m.tenant_id=g.tenant_id AND m.id=g.membership_id
  JOIN app.users u ON u.id=m.user_id
  WHERE g.tenant_id=tenant AND g.guardian_link_id=link
  ORDER BY g.created_at DESC,g.id LIMIT 101
 ) source;
 RETURN jsonb_build_object('accounts',accounts,'grants',grants);
END; $$;
REVOKE ALL ON FUNCTION app.guardian_purpose_context_source(uuid,uuid) FROM PUBLIC;
