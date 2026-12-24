CREATE OR REPLACE FUNCTION app.validate_student_merge_graph() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,app AS $$
DECLARE saved_tenant text;
BEGIN
 -- A new edge is required to form a cycle. Plain inserts and removing an
 -- edge cannot introduce one. Keep the deferred lock and tenant boundaries.
 IF NEW.merged_into_id IS NULL THEN RETURN NULL; END IF;
 saved_tenant:=current_setting('app.tenant_id',true);
 PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
 IF EXISTS(WITH RECURSIVE chain AS (
  SELECT s.id AS root,s.merged_into_id AS next_id,ARRAY[s.id] AS path,false AS cycle FROM app.students s WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.id
  UNION ALL
  SELECT chain.root,s.merged_into_id,chain.path||s.id,s.id=ANY(chain.path) FROM chain JOIN app.students s ON s.tenant_id=NEW.tenant_id AND s.id=chain.next_id WHERE NOT chain.cycle
 ) SELECT 1 FROM chain WHERE cycle)
 THEN RAISE EXCEPTION 'Student merge identity must not contain a cycle' USING ERRCODE='23514'; END IF;
 PERFORM set_config('app.tenant_id',coalesce(saved_tenant,''),true);
 RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION app.validate_student_merge_graph() FROM PUBLIC;
