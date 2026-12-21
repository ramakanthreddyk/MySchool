-- Retain existing and future permanent operations grants. Never grant access
-- from a migration. Suspension, expiry, password rotation and MFA still work.
CREATE TABLE app_meta.protected_platform_admins (
  binding_id uuid PRIMARY KEY REFERENCES app.platform_operator_bindings(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  user_id uuid NOT NULL REFERENCES app.users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  protected_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON app_meta.protected_platform_admins FROM PUBLIC;

-- Keep the historical assignment even after access is revoked. A replacement
-- operator must receive a separate, explicitly authorised binding.
CREATE FUNCTION app_meta.retain_platform_admin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.role IS DISTINCT FROM OLD.role)
     AND EXISTS (SELECT 1 FROM app_meta.protected_platform_admins WHERE binding_id = OLD.id) THEN
    RAISE EXCEPTION 'Protected platform assignment cannot be transferred' USING ERRCODE = '23514';
  END IF;
  IF NEW.role = 'operations' AND NEW.effective_to IS NULL THEN
    INSERT INTO app_meta.protected_platform_admins(binding_id,user_id)
      VALUES(NEW.id,NEW.user_id) ON CONFLICT (binding_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_meta.retain_platform_admin() FROM PUBLIC;
CREATE TRIGGER retain_platform_admin AFTER INSERT OR UPDATE OF user_id, role, effective_to
ON app.platform_operator_bindings FOR EACH ROW EXECUTE FUNCTION app_meta.retain_platform_admin();

INSERT INTO app_meta.protected_platform_admins(binding_id,user_id)
SELECT id,user_id FROM app.platform_operator_bindings WHERE role='operations' AND effective_to IS NULL;
