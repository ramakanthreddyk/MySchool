-- Forward-only guard for future active admissions holds. Existing malformed rows
-- remain readable by the fail-closed hold predicate and can be released.
ALTER TABLE app.legal_holds ADD CONSTRAINT admissions_active_hold_target_shape
CHECK (
  status <> 'active'
  OR category <> 'admissions_enquiries'
  OR (resource_type IS NULL AND resource_id IS NULL)
  OR (resource_type IS NOT NULL AND resource_type = 'enquiries' AND resource_id IS NOT NULL)
) NOT VALID;
