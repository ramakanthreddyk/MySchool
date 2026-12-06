import {grantSetupAccess} from './access/setup-grants.mjs';
import {grantSchoolDataAccess} from './access/school-grants.mjs';
import {requireRestrictedRole} from './role-safety.mjs';

export async function grantReadiness(client,role){
 await requireRestrictedRole(client,role);
 const quoted='"'+role.replaceAll('"','""')+'"';
 await client.query('GRANT USAGE ON SCHEMA app_meta TO '+quoted);
 await client.query('GRANT SELECT ON app_meta.migrations TO '+quoted);
}
export async function grantIdentity(client,role){
 await grantReadiness(client,role);
 const quoted='"'+role.replaceAll('"','""')+'"';
 await client.query('GRANT USAGE ON SCHEMA app TO '+quoted);
 await client.query('GRANT EXECUTE ON FUNCTION app.current_session_identity(bytea) TO '+quoted);
 await client.query('GRANT SELECT (id,status,locale,security_version) ON app.users TO '+quoted);
 await client.query('GRANT SELECT (user_id,issuer,subject) ON app.external_identities TO '+quoted);
 await client.query('GRANT SELECT (id,name,status) ON app.organisations TO '+quoted);
 await client.query('GRANT SELECT ON app.tenant_memberships,app.platform_operator_bindings,app.sessions,app.platform_audit_records,app.auth_login_transactions TO '+quoted);
 await client.query('GRANT SELECT ON app.tenant_access_profiles TO '+quoted);
 await client.query('GRANT EXECUTE ON FUNCTION app.platform_access_profile_list(text),app.platform_access_profile_assign(text,uuid,text,integer,text,bytea) TO '+quoted);
 await client.query('GRANT EXECUTE ON FUNCTION app.platform_school_plan_list(text),app.platform_school_plan_assign(text,uuid,uuid,integer,integer,text,bytea) TO '+quoted);
 await client.query('GRANT EXECUTE ON FUNCTION app.platform_organisation_directory(text),app.platform_organisation_update(text,uuid,integer,text,text,text),app.platform_organisation_schools(text,uuid),app.platform_org_admin_list(text,uuid),app.platform_org_admin_reset(text,uuid,uuid,integer,bytea,bytea),app.platform_org_admin_set_enabled(text,uuid,uuid,integer,boolean) TO '+quoted);
 await client.query('GRANT EXECUTE ON FUNCTION app.user_access_directory(text,uuid,uuid,boolean,text,integer),app.user_access_set(text,uuid,uuid,boolean,uuid,integer,text) TO '+quoted);
 await client.query('REVOKE INSERT ON app.sessions FROM '+quoted);
 await client.query('GRANT INSERT (user_id,token_hash,provider_session_ref,issued_at,expires_at,security_version,auth_level) ON app.sessions TO '+quoted);
 await client.query('GRANT INSERT ON app.platform_audit_records,app.auth_login_transactions TO '+quoted);
 await client.query('GRANT UPDATE (revoked_at,logout_key_hash,updated_at,version) ON app.sessions TO '+quoted);
 await client.query('GRANT UPDATE (consumed_at,updated_at,version),DELETE ON app.auth_login_transactions TO '+quoted);
}
// Optional local identity grants require 0052 and are separate from the
// historical identity foundation and from worker/evidence credentials.
export async function grantLocalIdentity(client,role){
 await grantReadiness(client,role);const quoted='"'+role.replaceAll('"','""')+'"';
 await client.query('GRANT USAGE ON SCHEMA app TO '+quoted);
 await client.query('GRANT EXECUTE ON FUNCTION app.local_auth_throttle(bytea,bytea),app.local_credential_lookup(text),app.local_password_login(text,integer,integer,bytea,bytea),app.local_password_change_source(bytea),app.local_password_change(bytea,integer,bytea,bytea,bytea),app.local_password_own_source(bytea),app.local_password_own_change(bytea,integer,bytea,bytea,bytea),app.local_has_credential(bytea),app.platform_issue_local_account(text,text,bytea,text,text,bytea,bytea),app.local_totp_begin(bytea,bytea),app.local_totp_source(bytea),app.local_totp_complete(bytea,bigint,integer),app.local_totp_verify(bytea,bigint,integer),app.school_issue_local_account(text,uuid,uuid,text,bytea,text,text,bytea,bytea),app.school_reset_local_password(text,uuid,uuid,text,bytea,text,bytea,bytea) TO '+quoted);
 await client.query('GRANT EXECUTE ON FUNCTION app.school_set_status(text,uuid,uuid,integer,text) TO '+quoted);
 await client.query('GRANT EXECUTE ON FUNCTION app.school_assign_parent_portal_role(text,uuid,uuid,uuid,uuid) TO '+quoted);
 await client.query('GRANT EXECUTE ON FUNCTION app.school_notice_send(text,uuid,uuid,uuid,text,text,text),app.guardian_portal_notices_source(uuid,uuid,uuid) TO '+quoted);
}
export async function grantAccess(client,role){
 await grantIdentity(client,role);const q='"'+role.replaceAll('"','""')+'"';
 await grantSetupAccess(client,q);
 await grantActivation(client,role);
 await grantSchoolDataAccess(client,q);
}

export async function grantActivation(client,role,{worker=false}={}){
 const q='"'+role.replaceAll('"','""')+'"';
 await client.query('GRANT SELECT ON app.policy_bindings TO '+q);
 if(!worker)await client.query('GRANT EXECUTE ON FUNCTION app.retry_activation_job(uuid,uuid,integer) TO '+q);
 for(const fn of ['lock_activation_authority(uuid,uuid)','lock_activation_evidence(uuid,uuid)','apply_activation(uuid,uuid)','activation_reviewer(uuid,uuid)','lock_activation_target(uuid,text,uuid)','lock_activation_relations(uuid,uuid)'])await client.query('GRANT EXECUTE ON FUNCTION app.'+fn+' TO '+q);
 if(!worker){await client.query('GRANT SELECT (id,tenant_id,kind,status,scope_manifest,credential_secret_ref,expires_at) ON app.service_principals TO '+q);await client.query('GRANT INSERT (request_payload,result_resource_type,result_resource_id) ON app.command_requests TO '+q);await client.query('GRANT SELECT ON app.job_runs TO '+q);await client.query('GRANT INSERT (tenant_id,kind,source_key,principal_id,actor_membership_id,workflow_id,status,scheduled_at,available_at,expires_at,attempt_count,checkpoint) ON app.job_runs TO '+q);}
 if(worker){
  await client.query('GRANT SELECT (id,timezone) ON app.organisations TO '+q);
  await client.query('GRANT SELECT ON app.roles,app.role_permissions,app.role_bindings,app.permissions,app.capability_definitions,app.entitlement_grants,app.subscription_items,app.subscription_contracts,app.platform_billing_accounts,app.plan_versions,app.policy_versions,app.workflow_instances,app.schools,app.academic_years,app.terms,app.campuses,app.accounting_entities,app.campus_accounting_assignments,app.command_requests,app.audit_records,app.tenant_access_profiles TO '+q);
  await client.query('GRANT INSERT (tenant_id,actor_user_id,action,owner_module,resource_type,resource_id,correlation_id,safe_changes,occurred_at,integrity_hash,previous_integrity_hash,audit_key_id,audit_sequence) ON app.audit_records TO '+q);
  await client.query('GRANT INSERT (tenant_id,event_id,type,schema_version,aggregate_type,aggregate_id,aggregate_sequence,occurred_at,correlation_id,privacy_class,minimal_payload,attempt_count) ON app.outbox_events TO '+q);
 }
}

// Separate worker credential; never granted by web/backend startup.
export async function grantWorker(client,role){
 await grantReadiness(client,role);const q='"'+role.replaceAll('"','""')+'"';
 await client.query('GRANT USAGE ON SCHEMA app TO '+q);
 await client.query('GRANT EXECUTE ON FUNCTION app.lock_job_authority(uuid,uuid) TO '+q);
 await client.query('GRANT SELECT ON app.service_principals,app.scope_bindings TO '+q);
 await client.query('GRANT SELECT ON app.job_runs TO '+q);
 await client.query('GRANT INSERT (tenant_id,kind,source_key,principal_id,actor_membership_id,workflow_id,status,scheduled_at,available_at,expires_at,attempt_count,checkpoint) ON app.job_runs TO '+q);
 await client.query('GRANT UPDATE (status,checkpoint,claim_token,claimed_by,lease_expires_at,heartbeat_at,attempt_count,available_at,completed_at,updated_at,version) ON app.job_runs TO '+q);
}
