import {grantReadiness} from './access.mjs';
export async function grantEvidence(c,role){
 await grantReadiness(c,role);const q='"'+role.replaceAll('"','""')+'"';
 const flags=(await c.query('SELECT rolcreaterole,rolcreatedb,rolreplication,rolinherit FROM pg_roles WHERE rolname=$1',[role])).rows[0];if(Object.values(flags).some(Boolean))throw Error('Evidence role requires NOINHERIT and no administration privileges');
 await c.query('GRANT USAGE ON SCHEMA app TO '+q);
 // Session/identity verification is through current locking functions. No
 // general sessions, account-purpose, grant, approval or identity writes.
 await c.query('GRANT EXECUTE ON FUNCTION app.lock_setup_authority(text,uuid),app.lock_activation_authority(uuid,uuid),app.activation_reviewer(uuid,uuid),app.lock_activation_evidence(uuid,uuid),app.lock_job_authority(uuid,uuid),app.guardian_staff_sources(uuid,uuid),app.guardian_link_proof_retained(uuid,uuid) TO '+q);
 await c.query('GRANT SELECT ON app.organisations,app.tenant_memberships,app.roles,app.role_permissions,app.role_bindings,app.scope_bindings,app.permissions,app.capability_definitions,app.entitlement_grants,app.subscription_items,app.subscription_contracts,app.platform_billing_accounts,app.plan_versions,app.policy_versions,app.policy_bindings,app.workflow_instances,app.schools,app.students,app.guardians,app.command_requests,app.audit_records,app.objects,app.object_uploads,app.object_scan_results,app.object_access_links TO '+q);
 // Authority resolution reads only the current tenant's assigned profile;
 // the table's tenant RLS remains in force for this restricted role.
 await c.query('GRANT SELECT (tenant_id,profile_key) ON app.tenant_access_profiles TO '+q);
 await c.query('GRANT SELECT (id,tenant_id,kind,status,credential_secret_ref,scope_manifest,expires_at) ON app.service_principals TO '+q);
 await c.query('GRANT SELECT (id,tenant_id,created_at,updated_at,version,student_id,guardian_id,relationship,status,effective_from,effective_to,authority_evidence_id,verified_by_user_id), UPDATE (status,authority_evidence_id,verified_by_user_id,version,updated_at) ON app.guardian_links TO '+q);
 await c.query('GRANT SELECT, UPDATE (verified_at,version,updated_at) ON app.guardian_contacts TO '+q);
 await c.query('GRANT SELECT, INSERT (tenant_id,guardian_contact_id,contact_version,evidence_object_id,verified_by_user_id,command_id,created_at) ON app.guardian_contact_proofs TO '+q);
 await c.query('GRANT SELECT, UPDATE (revoked_at,access_version,version,updated_at) ON app.guardian_access_grants TO '+q);
 await c.query('GRANT INSERT (tenant_id,guardian_link_id,membership_id,allowed_purposes,restrictions,access_version,effective_from,effective_to) ON app.guardian_access_grants TO '+q);
 await c.query('GRANT EXECUTE ON FUNCTION app.lock_guardian_purpose_sources(uuid,uuid,uuid) TO '+q);
 await c.query('GRANT EXECUTE ON FUNCTION app.guardian_purpose_account_source(uuid,uuid,uuid,integer,integer) TO '+q);
 await c.query('GRANT EXECUTE ON FUNCTION app.guardian_rules_valid(jsonb,boolean) TO '+q);
 await c.query('GRANT EXECUTE ON FUNCTION app.guardian_portal_children_source(uuid,uuid,uuid) TO '+q);
 await c.query('REVOKE EXECUTE ON FUNCTION app.guardian_portal_child_overview(uuid,uuid,uuid) FROM '+q);
 await c.query('GRANT EXECUTE ON FUNCTION app.guardian_portal_attendance_page(uuid,uuid,uuid,date,uuid,integer) TO '+q);
 await c.query('GRANT EXECUTE ON FUNCTION app.guardian_portal_results_page(uuid,uuid,uuid,date,uuid,integer) TO '+q);
 await c.query('GRANT EXECUTE ON FUNCTION app.guardian_report_revision(uuid,uuid,uuid) TO '+q);
 await c.query('GRANT EXECUTE ON FUNCTION app.guardian_purpose_context_source(uuid,uuid) TO '+q);
 await c.query('GRANT EXECUTE ON FUNCTION app.lock_invitation_issuer(uuid,uuid,bytea) TO '+q);
 await c.query('GRANT SELECT (id,version,security_version,display_name,status) ON app.users TO '+q);
 await c.query('GRANT SELECT, INSERT (id,tenant_id,guardian_id,membership_id,verified_at,status), UPDATE (status,verified_at,version,updated_at) ON app.guardian_user_bindings TO '+q);
 await c.query('GRANT SELECT, INSERT (tenant_id,guardian_user_binding_id,invitation_id,invitation_version,guardian_version,membership_version,user_version,user_security_version,evidence_object_id,verified_by_user_id,command_id,created_at) ON app.guardian_binding_proofs TO '+q);
 await c.query('GRANT SELECT, INSERT (tenant_id,guardian_user_binding_id,generation,invitation_id,invitation_version,guardian_version,membership_version,user_version,user_security_version,evidence_object_id,renewal_policy_id,renewal_policy_version,renewal_policy_hash,renewal_binding_id,verified_by_user_id,command_id,created_at) ON app.guardian_binding_proof_generations TO '+q);
 await c.query('GRANT SELECT, INSERT (id,tenant_id,guardian_id,guardian_version,guardian_contact_id,contact_version,contact_proof_id,invited_by_membership_id,issuer_session_hash,token_hash,command_id,status,expires_at), UPDATE (status,claimed_membership_id,claimed_user_id,claimed_at,claim_command_id,version,updated_at) ON app.guardian_account_invitations TO '+q);
 await c.query('GRANT INSERT (tenant_id,storage_key,content_type,byte_size,checksum,classification,status,retention_category,key_ref), UPDATE (storage_key,storage_version,key_ref,status,version,updated_at) ON app.objects TO '+q);
 await c.query('GRANT INSERT (tenant_id,object_id,guardian_link_id,guardian_contact_id,guardian_account_invitation_id,owner_version,membership_id,command_id,authority_digest,expires_at), UPDATE (finalized_object_version,version,updated_at) ON app.object_uploads TO '+q);
 await c.query('GRANT INSERT (tenant_id,object_id,scanner,scanned_at,result,safe_code) ON app.object_scan_results TO '+q);
 await c.query('GRANT INSERT (tenant_id,object_id,token_hash,membership_id,purpose,expires_at), UPDATE (revoked_at,version,updated_at) ON app.object_access_links TO '+q);
 await c.query('GRANT INSERT (tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at), UPDATE (status,result_resource_type,result_resource_id,safe_result,completed_at,updated_at,version) ON app.command_requests TO '+q);
 await c.query('GRANT INSERT (tenant_id,actor_user_id,action,owner_module,resource_type,resource_id,correlation_id,safe_changes,occurred_at,integrity_hash,previous_integrity_hash,audit_key_id,audit_sequence) ON app.audit_records TO '+q);
 await c.query('GRANT INSERT (tenant_id,event_id,type,schema_version,aggregate_type,aggregate_id,aggregate_sequence,occurred_at,correlation_id,privacy_class,minimal_payload,attempt_count) ON app.outbox_events TO '+q);
}
