module.exports=function({schema,api,catalogue,fieldPolicy}){
 const table=schema.tables.find(t=>t.name==='guardian_binding_proof_generations');
 for(const column of table.columns)if(!['id','tenant_id','created_at','updated_at','version'].includes(column.name)){
  column.classification='system_only';
  const field=fieldPolicy.tables.find(t=>t.table===table.name).fields.find(f=>f.name===column.name);
  field.classification='system_only';field.read_permission=null;field.export='Never generic export; reviewed account renewal owner only';
 }
 table.implementation_constraints.push({id:'guardian.binding.proof_generation',kind:'owner_deferred_constraint',expression:'Append-only generation for an already-active exact guardian/account pair; fresh claimed invitation and independently reviewed clean evidence; exact completed renewal command/audit/event; revoked bindings and invalidated purposes cannot be restored',contract:'59_Account_Binding_Renewal.md'});
 schema.tables.find(t=>t.name==='guardian_user_bindings').implementation_constraints.push({id:'guardian.binding.renewal',kind:'owner_deferred_constraint',expression:'Only active-to-active exact versioned renewal may advance verified_at; exact immutable proof generation and audited command required at commit; revoked status cannot transition back to active',contract:'59_Account_Binding_Renewal.md'});
 const permission={key:'guardians.renew-account',module:'F03',action:'renew-account',roles:['safeguarding_reviewer'],scope:'Current organisation same-binding guardian renew/view/personal/contact personal and guardians.view.account; all actual related-school denials win; actual MFA/current capability/independent D11 approval'};
 if(!catalogue.permissions.some(p=>p.key===permission.key))catalogue.permissions.push(permission);
 const requirements=[
  'Renewal applies only to an existing active binding and preserves its exact guardian and claimed membership/user pair; source IDs and membership are resolved from current server records, never request-authored',
  'Require current organisation safeguarding same-binding guardian renew/view/personal/contact personal and separate account-field clearance; actual related-school denials, MFA/strong session, exact renewal capability and trusted evidence principal permission/capability/organisation scope',
  'Require current independently approved registry.guardian_account_renewal/D11 guardian_account_renewal_v1 profile, current effective/reviewed policy binding, exact policy pins and current evidence approval when configured; never seed role, principal, policy or approval',
  'Require a fresh live claimed invitation for the same guardian and exact existing membership/user, current original issuer authority/session, current source contact proof, bounded claim age and exact invitation version',
  'Require distinct reviewer from invitation issuer, claimant and evidence uploader; separate restricted immutable identity evidence, latest clean scan/current provenance and reviewer download after scan; explicit human identity attestation',
  'Append one immutable proof generation and atomically advance only verified_at/version on the active binding; exact If-Match, invitation version and idempotency receipt; audit/event/history/command receipt share the transaction',
  'Never renew a revoked binding, change account identity, reactivate status, restore or create purpose grants, or expose proof/member/user identifiers; retry reauthorizes exact source and pinned policies without repeating effects',
  'Forward SQL physically rejects any active binding update without the exact generation, completed owner command, matching audit/event and unchanged guardian/member identity; proof generations cannot be updated or deleted'
 ];
 const original=catalogue.operations.find(o=>o.id==='guardian_account_bind');
 const path='/api/v1/tenants/{tenantId}/guardians/{id}/account-claims/{invitationId}/renew';
 const operation=JSON.parse(JSON.stringify(original));
 Object.assign(operation,{id:'guardian_account_renew',path,permission:permission.key,request:'AccountBindingRenewalInput',capability:'students.guardians.renew-account',async:false,transaction:'Current scoped access, independent D11 renewal policy, exact proof source, atomic binding/history/audit/event/receipt'});
 operation.guards=['G-SESSION','G-MEMBERSHIP','G-CONTEXT','G-ACTION','G-FIELD','G-CAPABILITY','G-POLICY','G-RETRY','G-WORKFLOW','G-OBJECT'];
 operation.implementation_prerequisites={tables:['guardian_binding_proof_generations','guardian_binding_proofs','guardian_user_bindings','guardian_account_invitations','guardian_contacts','guardian_contact_proofs','guardian_links','students','schools','guardians','tenant_memberships','users','sessions','object_uploads','objects','object_scan_results','service_principals','policy_versions','policy_bindings','workflow_instances','command_requests','audit_records','outbox_events'],requirements};
 operation.rbac_relations=requirements.join('; ');
 operation.evaluation=['active exact-pair renewal','revoked binding denial','guardian/account mismatch','unrelated school denial','freshness and proof denial','stale binding/invitation version','same-key replay','changed same-key conflict','concurrent renewal/revocation','immutable generation and rollback'];
 catalogue.operations.push(operation);
 const input={type:'object',additionalProperties:false,required:['reason','evidence_object_id','confirm_identity','invitation_version'],properties:{reason:{type:'string',minLength:1,maxLength:1000},evidence_object_id:{type:'string',format:'uuid'},confirm_identity:{type:'boolean',const:true},invitation_version:{type:'integer',minimum:1}}};
 api.components.schemas.AccountBindingRenewalInput=input;
 const source=api.paths[original.path].post,post=JSON.parse(JSON.stringify(source));
 post.operationId=operation.id;post.tags=['shared'];post.summary='Renew active guardian account identity proof';post.description='Append a fresh, independently reviewed proof generation for the same active guardian/account binding. Revoked bindings and purpose grants are never restored.';
 post.requestBody={required:true,content:{'application/json':{schema:{$ref:'#/components/schemas/AccountBindingRenewalInput'}}}};
 post.parameters=post.parameters.map(p=>p.name==='If-Match'?{...p,description:'Exact active binding version'}:p);
 post['x-permission']=permission.key;post['x-capability']=operation.capability;post['x-guards']=operation.guards;post['x-field-permissions']=['guardians.view.personal','guardian_contacts.view.personal','guardians.view.account'];post['x-implementation-stage']='Active binding renewal only; revoked bindings and purposes cannot be restored';
 api.paths[path]={post};
};
