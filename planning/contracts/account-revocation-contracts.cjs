module.exports=function({schema,api,catalogue}){
 const permission=catalogue.permissions.find(p=>p.key==='guardians.revoke-account');
 Object.assign(permission,{module:'F03',action:'revoke-account',roles:['safeguarding_reviewer'],scope:'Current organisation same-binding guardian revoke/view/personal/contact personal and guardians.view.account; all actual related-school denials win; actual MFA/current capability/independent D11 policy. Eligibility does not assign authority.'});
 const requirements=[
  'Current organisation safeguarding same-binding guardian revoke-account/view/personal/contact-personal/account-field clearance, actual related-school denials, current capability and MFA/strong session; exact separately provisioned trusted principal permission/capability/organisation scope',
  'Independent current registry.guardian_account_revocation/D11 guardian_account_revocation_v1 closed profile: schema_version=1, profile, required_auth=mfa|strong; current evidence approval if present; no role/policy/principal seeded',
  'Actual binding guardian/member identity is immutable and derived server-side. Revocation works for inactive guardian/member and expired original invitation or issuer session; no old invitation/proof dependency can prevent withdrawal',
  'Active-to-revoked only; exact binding If-Match and stable key, strict reason-only input, unchanged original verified_at and immutable proof. Current authority and pinned policy plus no remaining exact-pair grants on replay; no repeated effects',
  'Every unrevoked grant for the actual guardian/member pair, including future/expired grants across all actual guardian links, permanently revoked with access-version/history/audit/events in the same SERIALIZABLE binding/command/result transaction; unrelated pairs excluded',
  'Forward SQL requires exact completed audited revoke command and no retained unrevoked pair grants at commit; renewal and restoration remain physically gated. Private bounded account labels only, no member/evidence/provider IDs; no role/purpose/portal grants',
  'Responsive current-version reason/decision controls reuse generated typed routes, pin unknown-result retries and clear/abort private state on context/session/view/access loss'
 ];
 for(const id of ['guardian_account_bindings','guardian_account_revoke']){
  const o=catalogue.operations.find(o=>o.id===id),h=api.paths[o.path][o.method];
  o.capability='students.guardians.revoke-account';o.async=false;
  o.implementation_prerequisites={tables:['guardian_user_bindings','guardian_access_grants','guardian_links','guardians','tenant_memberships','users','sessions','schools','students','service_principals','policy_versions','policy_bindings','workflow_instances','command_requests','audit_records','outbox_events'],requirements};
  o.rbac_relations=requirements.join('; ');o.guards=['G-SESSION','G-MEMBERSHIP','G-CONTEXT','G-ACTION','G-FIELD','G-CAPABILITY','G-POLICY',...(o.method==='post'?['G-RETRY','G-WORKFLOW']:[])];
  h['x-guards']=o.guards;h['x-capability']=o.capability;h['x-field-permissions']=['guardians.view.personal','guardian_contacts.view.personal','guardians.view.account'];h.security=[{browserSession:[]}];h['x-implementation-stage']='Immediate account revocation with permanent exact-pair purpose invalidation; renewal remains gated';
  if(o.method==='post'){
   for(const name of ['Origin','X-Requested-With'])h.parameters.push({name,in:'header',required:true,schema:name==='Origin'?{type:'string'}:{type:'string',const:'MySchool'}});
   h.parameters.push({name:'If-Match',in:'header',required:true,schema:{type:'string',pattern:'^"[1-9][0-9]*"$'},description:'Exact binding version'});h.responses['200'].headers={ETag:{schema:{type:'string'}}};
  }
 }
 schema.tables.find(t=>t.name==='guardian_user_bindings').implementation_constraints.push({id:'guardian.binding.revocation',kind:'owner_deferred_constraint',expression:'Reviewed exact active-to-revoked command/version/audit; original verified_at and private proof immutable; no unrevoked actual guardian/member purpose grants at commit; renewal remains gated',contract:'50_Account_Revocation.md'});
};
