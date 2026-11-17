import fs from 'node:fs';
import {compile,foundation} from './generate.mjs';
const identity=['external_identities','sessions','service_principals','platform_operator_bindings','platform_audit_records','auth_login_transactions'];
const added=['campuses','accounting_entities','permissions','roles','scope_bindings','role_bindings','role_permissions','policy_versions','workflow_instances','capability_definitions','plan_versions','platform_billing_accounts','subscription_contracts','subscription_items','entitlement_grants','onboarding_reviews'];
const deferred=['sections','students','teaching_groups','routes','boarding_units','parent_cases','stock_locations','handover_tasks'];
const schema=JSON.parse(fs.readFileSync(new URL('../planning/contracts/implementation-schema.json',import.meta.url)));
const catalogue=JSON.parse(fs.readFileSync(new URL('../planning/contracts/operations.json',import.meta.url)));
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const seed=catalogue.permissions.map(p=>'('+[quote(p.key),quote(p.module),quote(p.action||'read'),quote(p.key.endsWith('.salary')?'salary':p.key.endsWith('.clinical')?'clinical':'internal'),'false'].join(',')+')').join(',\n');
const policy=`
ALTER TABLE app.scope_bindings ADD CONSTRAINT scope_foundation_shape CHECK (
 (kind='organisation' AND num_nonnulls(school_id,campus_id,entity_id,section_id,student_id,teaching_group_id,route_id,boarding_unit_id,case_id,stock_location_id,task_id)=0)
 OR (kind='school' AND school_id IS NOT NULL AND num_nonnulls(school_id,campus_id,entity_id)=1)
 OR (kind='campus' AND school_id IS NOT NULL AND campus_id IS NOT NULL AND entity_id IS NULL)
 OR (kind='entity' AND entity_id IS NOT NULL AND school_id IS NULL AND campus_id IS NULL));
CREATE FUNCTION app.check_scope_campus() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.kind='campus' AND NOT EXISTS(SELECT 1 FROM app.campuses c WHERE c.tenant_id=NEW.tenant_id AND c.id=NEW.campus_id AND c.school_id=NEW.school_id) THEN RAISE EXCEPTION 'Incompatible campus/school scope' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER scope_campus_check BEFORE INSERT OR UPDATE ON app.scope_bindings FOR EACH ROW EXECUTE FUNCTION app.check_scope_campus();
ALTER TABLE app.onboarding_reviews ADD CONSTRAINT onboarding_independent CHECK (reviewed_by_user_id<>owner_user_id AND (consumed_by_user_id IS NULL OR (consumed_by_user_id<>reviewed_by_user_id AND consumed_by_user_id<>owner_user_id)));
ALTER TABLE app.onboarding_reviews ADD CONSTRAINT onboarding_review_hash CHECK (octet_length(approved_request_hash)=32);
ALTER TABLE app.onboarding_reviews ADD CONSTRAINT onboarding_consumption CHECK ((status='consumed' AND consumed_by_user_id IS NOT NULL AND consumed_at IS NOT NULL AND tenant_id IS NOT NULL) OR (status IN ('approved','revoked') AND consumed_by_user_id IS NULL AND consumed_at IS NULL AND tenant_id IS NULL));
ALTER TABLE app.roles ADD CONSTRAINT ceiling_envelope CHECK ((jsonb_typeof(permission_ceiling)='object' AND permission_ceiling->>'schema_version'='1' AND permission_ceiling->>'kind'='manifest' AND jsonb_typeof(permission_ceiling->'entries')='array') IS TRUE);
INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES ${seed};
`;
fs.writeFileSync(new URL('./migrations/0003_access.sql',import.meta.url),compile(added,{existing:[...foundation,...identity],deferredTargets:deferred})+policy,{flag:'wx'});
const pending=schema.tables.filter(t=>added.includes(t.name)).flatMap(t=>t.foreign_keys.filter(f=>deferred.includes(f.referenced_table)).map(f=>({table:t.name,columns:f.columns,target:f.referenced_table,target_columns:f.referenced_columns,physical_guard:'Nullable reference must remain NULL; unsupported scope kind rejected',required_before_use:'Add target module migration, install FK and reviewed scope/relationship policy, remove only its null guard, extend typed scope shape, run SQL/API negatives',task:'DB.'+t.name})));
fs.writeFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url),JSON.stringify({version:1,migration:'0003_access.sql',installed_tables:[...foundation,...identity,...added],supported_scope_kinds:['organisation','school','campus','entity'],deferred_references:pending,activation:'RBAC scaffolding does not activate later modules or commercial billing',onboarding:'Independent reviewed exact request, strong current operator, bounded owner, atomic consume/audit; no fixture bootstrap in production'},null,2)+'\n');
console.log('Created access migration and explicit fail-closed deferred-reference manifest.');
