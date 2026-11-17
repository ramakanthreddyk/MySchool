import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupAuthority} from '../setup/service.mjs';
import {readCapabilities} from '../access/context.mjs';
import {readySetupGrants} from '../setup/capabilities.mjs';
import {guardianStaffCan,guardianStaffSources} from '../registry/guardians.mjs';
import {scopeMatches,allowedPermission} from '../access/policy.mjs';
import {approvedScopedPolicy} from '../setup/activation.mjs';
import {evidenceProfile} from './guardian-owner.mjs';
import {workerManifest} from '../jobs/engine.mjs';
const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
export const accountCapability='students.guardians.bind-account';
export const accountRenewalCapability='students.guardians.renew-account';
export async function accountReviewer(c,request,guardian,{action='bind-account',capability=accountCapability,allowInactive=false}={}){
 const state=await setupAuthority(c,request.token,request.tenant);await c.query('SELECT app.lock_activation_authority($1,$2)',[request.tenant,state.who.membership_id]);if(state.who.organisation_status==='restricted'||!['mfa','strong'].includes(state.who.auth_level))fail();state.grants=readySetupGrants(await readCapabilities(c,request.tenant,{current:true}),{additional:[capability]});
 const row=(await c.query('SELECT * FROM app.guardians WHERE tenant_id=$1 AND id=$2',[request.tenant,guardian])).rows[0];if(!row||!allowInactive&&row.status!=='active')fail();const sources=await guardianStaffSources(c,request.tenant,guardian),resources=[{tenant_id:request.tenant},...sources.schools.map(s=>({tenant_id:request.tenant,school_id:s}))];
 if(state.bindings.some(b=>resources.some(r=>scopeMatches(b,r))&&b.effects['guardians.view.account']==='deny')||!guardianStaffCan(state,request.tenant,action,row,sources,{personal:true,contacts:true})||!state.bindings.some(b=>b.kind==='organisation'&&b.template_key==='safeguarding_reviewer'&&allowedPermission(b,'guardians.view.account')&&guardianStaffCan({...state,bindings:[b]},request.tenant,action,row,sources,{personal:true,contacts:true})))fail();return{state,row};
}
export async function accountPrincipal(c,tenant,action,capability=accountCapability){const rows=(await c.query("SELECT id FROM app.service_principals WHERE tenant_id=$1 AND kind='worker' AND status='active' AND credential_secret_ref='postgres-role:'||current_user::text LIMIT 2",[tenant])).rows;if(rows.length!==1)fail('UNAVAILABLE',503);const p=(await c.query('SELECT app.lock_job_authority($1,NULL) AS principal',[rows[0].id])).rows[0].principal,m=workerManifest(p.scope_manifest),scopes=(await c.query('SELECT * FROM app.scope_bindings WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[tenant,m.scopes])).rows;if(!m.permissions.includes(action)||!m.capabilities.includes(capability)||scopes.length!==new Set(m.scopes).size||!scopes.some(s=>s.kind==='organisation'&&scopeMatches(s,{tenant_id:tenant})))fail();return p.id;}
export async function accountEvidenceAuthority(c,request,{pendingClaimSource,allowBound=false,reviewAction=null,reviewCapability=null}){
 const routing=(await c.query('SELECT guardian_id,claimed_membership_id FROM app.guardian_account_invitations WHERE tenant_id=$1 AND id=$2',[request.tenant,request.id])).rows[0];if(!routing)fail();
 if(!reviewAction)reviewAction=request.action==='object.download'&&routing.claimed_membership_id&&(await c.query("SELECT 1 FROM app.guardian_user_bindings WHERE tenant_id=$1 AND guardian_id=$2 AND membership_id=$3 AND status='active'",[request.tenant,routing.guardian_id,routing.claimed_membership_id])).rows.length?'renew-account':'bind-account';
 reviewCapability??=reviewAction==='renew-account'?accountRenewalCapability:accountCapability;
 const reviewer=await accountReviewer(c,request,routing.guardian_id,{action:reviewAction,capability:reviewCapability}),claim=await pendingClaimSource(c,request,request.id);
 if(!allowBound&&(await c.query('SELECT 1 FROM app.guardian_binding_proofs WHERE tenant_id=$1 AND invitation_id=$2',[request.tenant,request.id])).rows.length)fail('DEPENDENT_CHANGE_REQUIRED',409);
 if(reviewer.state.who.user_id===claim.user.id||request.action==='guardians.bind-account'&&reviewer.state.who.user_id===claim.issuer.state.who.user_id)fail('INDEPENDENT_REVIEW_REQUIRED',403);
 const policy=await approvedScopedPolicy(c,reviewer.state,request.tenant,null,{key:'registry.guardian_account_evidence',decision:'D11',parse:evidenceProfile}),p=policy.profile;
 if((await c.query('SELECT membership_id FROM app.policy_bindings WHERE tenant_id=$1 AND id=$2',[request.tenant,policy.binding_id])).rows[0]?.membership_id!==null)fail('POLICY_NOT_APPROVED',409);
 if(policy.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[request.tenant,policy.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);
 if(p.required_auth==='strong'&&reviewer.state.who.auth_level!=='strong')fail('FORBIDDEN',403);
 if(typeof p.scanner_engine!=='string'||p.scanner_engine.length>32||! /^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9_.-]+)?$/.test(p.scanner_engine)||!Number.isInteger(p.minimum_signature_version)||p.minimum_signature_version<1||p.minimum_signature_version>2147483647||!Number.isInteger(p.max_scans_per_object)||p.max_scans_per_object<1||p.max_scans_per_object>20)fail('POLICY_NOT_APPROVED',409);
 const principalId=await accountPrincipal(c,request.tenant,request.action,reviewCapability),digest=hash(canonical({ownerType:'guardian_account_invitations',owner:claim.row.id,version:claim.row.version,guardian:claim.row.guardian_id,guardianVersion:reviewer.row.version,contactVersion:claim.row.contact_version,claimCommand:claim.row.claim_command_id,member:claim.member.id,memberVersion:claim.member.version,user:claim.user.id,userVersion:claim.user.version,securityVersion:claim.user.security_version,policy:policy.id,policyVersion:policy.version,policyHash:policy.digest,policyBinding:policy.binding_id,reviewAction,principal:principalId}));
 return{...reviewer,claim,policy,profile:p,principalId,digest,data:{record:{...claim.row,school_id:null},guardian:reviewer.row}};
}
