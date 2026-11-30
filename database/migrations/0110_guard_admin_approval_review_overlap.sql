-- A relationship chooses one active proof path at a time. Independent review
-- remains available after an Admin approval has been revoked.
CREATE FUNCTION app.guard_admin_approval_review_overlap() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
BEGIN
 IF OLD.status='pending' AND NEW.status IN ('verified','active')
 AND EXISTS(SELECT 1 FROM app.guardian_admin_approvals a
  WHERE a.tenant_id=OLD.tenant_id AND a.guardian_link_id=OLD.id AND a.status='active')
 THEN RAISE EXCEPTION 'Revoke the Admin approval before independent review' USING ERRCODE='23514';END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION app.guard_admin_approval_review_overlap() FROM PUBLIC;
CREATE TRIGGER guardian_admin_approval_review_overlap
BEFORE UPDATE OF status ON app.guardian_links FOR EACH ROW
EXECUTE FUNCTION app.guard_admin_approval_review_overlap();
