import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';
import {readCapabilities} from '../access/context.mjs';
import {readySetupGrants} from '../setup/capabilities.mjs';
import {approvedScopedPolicy} from '../setup/activation.mjs';
import {guardianLinkCan,guardianLinkSource} from './guardian-links.mjs';
import {guardianStaffSources} from './guardians.mjs';
import {workerManifest} from '../jobs/engine.mjs';
import {scopeMatches} from '../access/policy.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
import {uuid} from '../objects/errors.mjs';
import {evidenceProfile} from '../objects/guardian-owner.mjs';
import {invalidateGuardianPurposes} from './purpose-invalidation.mjs';
const actions=['activate','restrict','revoke'],target={activate:'active',restrict:'restricted',revoke:'revoked'};
const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
function profile(text){let p;try{p=JSON.parse(text);}catch{fail('POLICY_NOT_APPROVED',409);}const subset=(v,a)=>Array.isArray(v)&&v.length&&new Set(v).size===v.length&&v.every(k=>a.includes(k));if(!p||Array.isArray(p)||Object.keys(p).length!==5||p.schema_version!==1||p.profile!=='guardian_link_lifecycle_v1'||!subset(p.school_states,['draft','active'])||!subset(p.relationships,['parent','guardian','carer'])||!Number.isInteger(p.maximum_proof_age_days)||p.maximum_proof_age_days<1||p.maximum_proof_age_days>365)fail('POLICY_NOT_APPROVED',409);return p;}
export function linkLifecycleService({tx,settings}){
 async function authority(c,request,id,action){
  const state=await setupAuthority(c,request.token,request.tenant);await c.query('SELECT app.lock_activation_authority($1,$2)',[request.tenant,state.who.membership_id]);
  if(state.who.organisation_status==='restricted'||!['mfa','strong'].includes(state.who.auth_level))fail();
  state.grants=readySetupGrants(await readCapabilities(c,request.tenant,{current:true}),{additional:actions.map(a=>'students.guardian_links.'+a)});
  const data=await guardianLinkSource(c,request.tenant,id);if(!data)fail();const sources=await guardianStaffSources(c,request.tenant,data.record.guardian_id);
  if(!guardianLinkCan(state,request.tenant,action,data,sources,true)||!state.bindings.some(b=>b.kind==='organisation'&&b.template_key==='safeguarding_reviewer'&&guardianLinkCan({...state,bindings:[b]},request.tenant,action,data,sources,true)))fail();
  const policy=await approvedScopedPolicy(c,state,request.tenant,data.record.school_id,{key:'registry.guardian_link_lifecycle',decision:'D05',parse:profile});
  if(policy.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[request.tenant,policy.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);
  const candidates=(await c.query("SELECT id FROM app.service_principals WHERE tenant_id=$1 AND kind='worker' AND status='active' AND credential_secret_ref='postgres-role:'||current_user::text LIMIT 2",[request.tenant])).rows;if(candidates.length!==1)fail('UNAVAILABLE',503);
  const principal=(await c.query('SELECT app.lock_job_authority($1,NULL) AS principal',[candidates[0].id])).rows[0].principal,manifest=workerManifest(principal.scope_manifest),scopes=(await c.query('SELECT * FROM app.scope_bindings WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[request.tenant,manifest.scopes])).rows;
  if(!manifest.permissions.includes('guardian_links.'+action)||!manifest.capabilities.includes('students.guardian_links.'+action)||scopes.length!==new Set(manifest.scopes).size||!scopes.some(s=>scopeMatches(s,{tenant_id:request.tenant,school_id:data.record.school_id})))fail();
  return{state,data,policy,principalId:principal.id};
 }
 return{async lifecycle(request,id,action,body,{key,version}){return tx(request.tenant,async c=>{
  if(!uuid(id)||!actions.includes(action)||!body||Array.isArray(body)||Object.keys(body).length!==1||typeof body.reason!=='string'||!body.reason.trim()||!body.reason.isWellFormed()||[...body.reason].length>1000||/[\u0000-\u001f\u007f]/.test(body.reason)||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!Number.isInteger(version)||version<1)fail('VALIDATION_FAILED',422);
  const auth=await authority(c,request,id,action),user=auth.state.who.user_id,operation='guardian_links.'+action,digest=hash(canonical({id,action,body,version}));
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,operation,key])]);
  const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[request.tenant,user,operation,key])).rows[0];if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
  const row=(await c.query('SELECT * FROM app.guardian_links WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];
  const pins=[['verification_policy_id','uuid',auth.policy.id],['verification_policy_version','decimal',String(auth.policy.version)],['verification_policy_hash','text',auth.policy.digest],['verification_binding_id','uuid',auth.policy.binding_id]];
  if(previous){if(row.status!==target[action]||row.version!==version+1)fail('CONFLICT',409);if(pins.some(([k,t,v])=>previous.request_payload?.entries?.filter(e=>e.key===k&&e.value_type===t&&e[t]===v).length!==1))fail('POLICY_CHANGED',409);if(action!=='activate'&&(await c.query('SELECT 1 FROM app.guardian_access_grants WHERE tenant_id=$1 AND guardian_link_id=$2 AND revoked_at IS NULL LIMIT 1',[request.tenant,id])).rows.length)fail('DEPENDENT_CHANGE_REQUIRED',409);return decodeReceipt(previous,'guardian_links',row);}
  if(row.version!==version)fail('VERSION_MISMATCH',412);
  if(!(action==='activate'?row.status==='verified':action==='restrict'?['verified','active'].includes(row.status):['pending','verified','active','restricted'].includes(row.status)))fail('INVALID_TRANSITION',409);
  if(action==='activate'){
   if(!auth.policy.profile.school_states.includes(auth.data.school_status)||!auth.policy.profile.relationships.includes(row.relationship)||auth.data.guardian.status!=='active'||auth.data.student.status==='merged'||!row.authority_evidence_id||!row.verified_by_user_id)fail('PREREQUISITES_NOT_MET',409);
   const evidencePolicy=await approvedScopedPolicy(c,auth.state,request.tenant,auth.data.record.school_id,{key:'registry.guardian_evidence',decision:'D11',parse:evidenceProfile});
   if(evidencePolicy.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[request.tenant,evidencePolicy.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);
   const ep=evidencePolicy.profile;if(typeof ep.scanner_engine!=='string'||ep.scanner_engine.length>32||! /^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9_.-]+)?$/.test(ep.scanner_engine)||!Number.isInteger(ep.minimum_signature_version)||ep.minimum_signature_version<1||ep.minimum_signature_version>2147483647||ep.required_auth==='strong'&&auth.state.who.auth_level!=='strong')fail('POLICY_NOT_APPROVED',409);
   const proof=(await c.query("SELECT b.owner_version,b.authority_digest,b.finalized_object_version,o.status,o.classification,o.storage_version,o.retention_category,o.content_type,o.byte_size,s.result,s.scanned_at,s.scanner FROM app.object_uploads b JOIN app.objects o ON o.tenant_id=b.tenant_id AND o.id=b.object_id LEFT JOIN LATERAL (SELECT result,scanned_at,scanner FROM app.object_scan_results WHERE tenant_id=o.tenant_id AND object_id=o.id ORDER BY scanned_at DESC,id DESC LIMIT 1) s ON true WHERE b.tenant_id=$1 AND b.object_id=$2 AND b.guardian_link_id=$3 AND b.guardian_contact_id IS NULL FOR SHARE OF b,o",[request.tenant,row.authority_evidence_id,id])).rows[0];
   if(!proof||proof.owner_version+1!==version||!proof.finalized_object_version||proof.classification!=='restricted'||!['clean','retained'].includes(proof.status)||!proof.storage_version||proof.result!=='clean')fail('EVIDENCE_NOT_CLEAN',409);
   const provenance=proof.scanner?.split('/'),expectedDigest=hash(canonical({owner:id,version:proof.owner_version,student:auth.data.student.id,studentVersion:auth.data.student.version,guardian:auth.data.guardian.id,guardianVersion:auth.data.guardian.version,school:auth.data.record.school_id,policy:evidencePolicy.id,policyVersion:evidencePolicy.version,policyHash:evidencePolicy.digest,policyBinding:evidencePolicy.binding_id,principal:auth.principalId}));
   if(!Buffer.from(proof.authority_digest).equals(expectedDigest)||proof.retention_category!==ep.retention_category||Number(proof.byte_size)>ep.max_bytes||!ep.content_types.includes(proof.content_type)||provenance?.length!==2||provenance[0]!=='clamav:'+ep.scanner_engine||! /^[1-9][0-9]*$/.test(provenance[1])||Number(provenance[1])<ep.minimum_signature_version)fail('SOURCE_CHANGED',409);
   const dates=(await c.query("SELECT (clock_timestamp() AT TIME ZONE s.calendar_timezone)::date BETWEEN $3::date AND coalesce($4::date,'infinity'::date) AS covered,$5::timestamptz BETWEEN clock_timestamp()-$6*interval '1 day' AND clock_timestamp() AS fresh FROM app.schools s WHERE s.tenant_id=$1 AND s.id=$2",[request.tenant,auth.data.record.school_id,row.effective_from,row.effective_to,proof.scanned_at,auth.policy.profile.maximum_proof_age_days])).rows[0];if(!dates?.covered||!dates.fresh)fail('PREREQUISITES_NOT_MET',409);
   if(!(await c.query("SELECT 1 FROM app.command_requests WHERE tenant_id=$1 AND operation='guardian_links.verify' AND status='completed' AND result_resource_type='guardian_links' AND result_resource_id=$2 AND actor_key=$3 LIMIT 1",[request.tenant,id,row.verified_by_user_id])).rows.length)fail('DEPENDENT_CHANGE_REQUIRED',409);
  }
  const entries=[['target_id','uuid',id],['expected_version','decimal',String(version)],['actor_membership_id','uuid',auth.state.who.membership_id],['reason','text',body.reason],...pins].map(([k,t,v])=>({key:k,value_type:t,[t]:v}));
  const command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES ($1,$2,$3,$4,$5,'claimed','guardian_links',$6,$7,clock_timestamp()) RETURNING id",[request.tenant,user,operation,key,digest,id,{schema_version:1,kind:'snapshot',entries}])).rows[0];
  if(action!=='activate'){
   await invalidateGuardianPurposes(c,settings,{tenant:request.tenant,user,correlationId:request.correlationId,linkId:id});
  }
  const changed=(await c.query('UPDATE app.guardian_links SET status=$3,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING id,version',[request.tenant,id,target[action]])).rows[0];
  await setupHistory(c,settings,{tenant:request.tenant,user,table:'guardian_links',action,row:changed,before:version,fields:['status'],correlationId:request.correlationId,resource:{tenant_id:request.tenant,school_id:auth.data.record.school_id}});
  await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,command.id,encodeReceipt('guardian_links',changed)]);await authority(c,request,id,action);return changed;
 });}};
}
