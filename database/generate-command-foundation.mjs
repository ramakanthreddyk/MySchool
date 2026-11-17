import fs from 'node:fs';
import {compile,foundation} from './generate.mjs';
const existing=[...foundation,'external_identities','sessions','service_principals','platform_operator_bindings','platform_audit_records','auth_login_transactions','campuses','accounting_entities','permissions','roles','scope_bindings','role_bindings','role_permissions','policy_versions','workflow_instances','capability_definitions','plan_versions','platform_billing_accounts','subscription_contracts','subscription_items','entitlement_grants','onboarding_reviews'];
const added=['command_requests','audit_records','outbox_events'];
const protections=`
ALTER TABLE app.audit_records ADD CONSTRAINT audit_one_actor CHECK (num_nonnulls(actor_user_id,actor_principal_id)=1);
ALTER TABLE app.audit_records ADD CONSTRAINT audit_chain_shape CHECK (audit_sequence>=1 AND octet_length(integrity_hash)=32 AND ((audit_sequence=1 AND previous_integrity_hash IS NULL) OR (audit_sequence>1 AND octet_length(previous_integrity_hash)=32 AND previous_integrity_hash IS NOT NULL)));
ALTER TABLE app.command_requests ADD CONSTRAINT command_hash_shape CHECK (octet_length(request_hash)=32);
ALTER TABLE app.command_requests ADD CONSTRAINT command_completion_shape CHECK ((status IN ('claimed','failed','unknown') AND completed_at IS NULL AND safe_result IS NULL) OR (status='completed' AND completed_at IS NOT NULL AND safe_result IS NOT NULL));
ALTER TABLE app.outbox_events ADD CONSTRAINT outbox_positive_sequence CHECK (schema_version>=1 AND aggregate_sequence>=1 AND attempt_count>=0);
CREATE FUNCTION app.reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN RAISE EXCEPTION 'Audit evidence is append only' USING ERRCODE='23514'; END; $$;
REVOKE ALL ON FUNCTION app.reject_audit_mutation() FROM PUBLIC;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON app.audit_records FOR EACH ROW EXECUTE FUNCTION app.reject_audit_mutation();
`;
fs.writeFileSync(new URL('./migrations/0005_command_foundation.sql',import.meta.url),compile(added,{existing})+protections,{flag:'wx'});
console.log('Generated tenant command/audit/outbox foundation; runtime write grants remain closed until owner commands are implemented.');
