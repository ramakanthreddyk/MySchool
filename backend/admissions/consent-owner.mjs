import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';
import {readCapabilities} from '../access/context.mjs';
import {authorize} from '../access/policy.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
import {approvedIndiaAdmissionsConsentPolicy} from './policy.mjs';
import {consentSubjectDigestInput} from './consent.mjs';

const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const descriptor={owner:'admissions-consent',module:'F12'};
const key=value=>typeof value==='string'&&/^[\x21-\x7e]{16,100}$/.test(value);
const pinned=(row,policy)=>row.policy_version_id===policy.id&&row.policy_binding_id===policy.binding_id&&row.purpose===policy.profile.purpose&&row.notice_revision===policy.profile.notice_revision;

// Private, unmounted owner. Its caller supplies a SERIALIZABLE tenant-scoped
// transaction; no browser request shape or runtime route is exposed here.
export function admissionsConsentOwner({tx,settings,authority:loadAuthority=setupAuthority,capabilities=readCapabilities,permitted=authorize,consentPolicy=approvedIndiaAdmissionsConsentPolicy,history=setupHistory}={}){
 if(typeof tx!=='function'||!settings)throw Error('Invalid admissions consent owner configuration');
 async function authority(c,request,school,action){
  const state=await loadAuthority(c,request.token,request.tenant);
  if(state.who.organisation_status==='restricted'||!['mfa','strong'].includes(state.who.auth_level))fail('FORBIDDEN',403);
  await c.query('SELECT app.lock_activation_authority($1,$2)',[request.tenant,state.who.membership_id]);
  const row=(await c.query("SELECT id,status FROM app.schools WHERE tenant_id=$1 AND id=$2 FOR SHARE",[request.tenant,school])).rows[0];
  if(!row||!['draft','active'].includes(row.status))fail();
  state.grants=await capabilities(c,request.tenant,{current:true});
  const policy=await consentPolicy(c,state,request.tenant,school);
  const args={permission:'admissions_consent_evidence.'+action,resource:{tenant_id:request.tenant,school_id:school},capability:'students.admissions_consent_evidence.'+action,grants:state.grants,authLevel:state.who.auth_level,requiredAuth:policy.profile.required_auth,relationship:true,workflow:true,policy:true,operationReady:true};
  if(!permitted(state.bindings,args))fail('FORBIDDEN',403);
  return{state,policy};
 }
 return Object.freeze({
  async create(request,body,{idempotencyKey}={}){return tx(request.tenant,async c=>{
   const keys=['school_id','purpose','notice_revision','subject_digest','representative_role','verification_method'];
   if(!body||Array.isArray(body)||Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k))||!uuid.test(body.school_id)||!['self','parent','lawful_guardian'].includes(body.representative_role)||!['independent_adult','existing_verified_guardian','authorised_virtual_token','lawful_guardian_order'].includes(body.verification_method)||!key(idempotencyKey))fail('VALIDATION_FAILED',422);
   const input=consentSubjectDigestInput(body),auth=await authority(c,request,input.school_id,'create');
   if(input.notice_revision!==auth.policy.profile.notice_revision||input.purpose!==auth.policy.profile.purpose)fail('POLICY_NOT_APPROVED',409);
   if((body.representative_role==='self')!==(body.verification_method==='independent_adult')||body.representative_role==='parent'&&!['existing_verified_guardian','authorised_virtual_token'].includes(body.verification_method)||body.representative_role==='lawful_guardian'&&body.verification_method!=='lawful_guardian_order')fail('VALIDATION_FAILED',422);
   const user=auth.state.who.user_id,operation='admissions_consent_evidence.create',digest=hash(canonical({body}));
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,operation,idempotencyKey])]);
   const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[request.tenant,user,operation,idempotencyKey])).rows[0];
   if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
   if(previous){
    const row=(await c.query('SELECT * FROM app.admissions_consent_evidence WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,previous.result_resource_id])).rows[0];
    if(!row||row.status!=='pending'||row.school_id!==input.school_id||!Buffer.from(row.subject_digest).equals(Buffer.from(input.subject_digest,'hex')))fail('CONFLICT',409);
    await authority(c,request,input.school_id,'create');return decodeReceipt(previous,'admissions_consent_evidence',row);
   }
   const command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES($1,$2,$3,$4,$5,'claimed',clock_timestamp()) RETURNING id",[request.tenant,user,operation,idempotencyKey,digest])).rows[0];
   const row=(await c.query("INSERT INTO app.admissions_consent_evidence(tenant_id,school_id,purpose,notice_revision,subject_digest,representative_role,verification_method,policy_version_id,policy_binding_id,created_by_membership_id,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending') RETURNING id,version,status,tenant_id,school_id",[request.tenant,input.school_id,input.purpose,input.notice_revision,Buffer.from(input.subject_digest,'hex'),body.representative_role,body.verification_method,auth.policy.id,auth.policy.binding_id,auth.state.who.membership_id])).rows[0];
   await history(c,settings,{tenant:request.tenant,user,table:'admissions_consent_evidence',action:'create',row,before:0,fields:['school_id','purpose','notice_revision','subject_digest','representative_role','verification_method','policy_version_id','policy_binding_id','status'],correlationId:request.correlationId,resource:{tenant_id:request.tenant,school_id:input.school_id},descriptor});
   await c.query("UPDATE app.command_requests SET status='completed',result_resource_type='admissions_consent_evidence',result_resource_id=$3,safe_result=$4,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,command.id,row.id,encodeReceipt('admissions_consent_evidence',{id:row.id,version:row.version})]);
   await authority(c,request,input.school_id,'create');return{id:row.id,version:row.version};
  });}
  ,async attachEvidence(request,id,body,{idempotencyKey,version}={}){return tx(request.tenant,async c=>{
   if(!uuid.test(id)||!body||Array.isArray(body)||Object.keys(body).length!==1||!uuid.test(body.evidence_object_id)||!key(idempotencyKey)||!Number.isInteger(version)||version<1)fail('VALIDATION_FAILED',422);
   const row=(await c.query('SELECT * FROM app.admissions_consent_evidence WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];if(!row)fail();
   const auth=await authority(c,request,row.school_id,'create');if(!pinned(row,auth.policy))fail('POLICY_CHANGED',409);
   const user=auth.state.who.user_id,operation='admissions_consent_evidence.attach',digest=hash(canonical({id,body,version}));
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,operation,idempotencyKey])]);
   const prior=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[request.tenant,user,operation,idempotencyKey])).rows[0];if(prior&&!Buffer.from(prior.request_hash).equals(digest))fail('CONFLICT',409);
   if(prior){const current=(await c.query('SELECT * FROM app.admissions_consent_evidence WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];if(!current||current.evidence_object_id!==body.evidence_object_id)fail('CONFLICT',409);return decodeReceipt(prior,'admissions_consent_evidence',current);}
   if(row.status!=='pending'||row.version!==version||row.evidence_object_id)fail('CONFLICT',409);
   const object=(await c.query("SELECT o.id,o.status,o.classification,u.admissions_consent_evidence_id FROM app.objects o JOIN app.object_uploads u ON u.tenant_id=o.tenant_id AND u.object_id=o.id WHERE o.tenant_id=$1 AND o.id=$2 FOR UPDATE OF o,u",[request.tenant,body.evidence_object_id])).rows[0];
   const clean=(await c.query("SELECT 1 FROM app.object_scan_results WHERE tenant_id=$1 AND object_id=$2 AND result='clean' ORDER BY scanned_at DESC,id DESC LIMIT 1",[request.tenant,body.evidence_object_id])).rows[0];
   if(!object||object.admissions_consent_evidence_id!==id||object.classification!=='restricted'||object.status!=='clean'||!clean)fail('EVIDENCE_NOT_CLEAN',409);
   const cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES($1,$2,$3,$4,$5,'claimed',clock_timestamp()) RETURNING id",[request.tenant,user,operation,idempotencyKey,digest])).rows[0];
   const changed=(await c.query('UPDATE app.admissions_consent_evidence SET evidence_object_id=$3,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING id,version,status,tenant_id,school_id',[request.tenant,id,body.evidence_object_id])).rows[0];
   await history(c,settings,{tenant:request.tenant,user,table:'admissions_consent_evidence',action:'attach',row:changed,before:version,fields:['evidence_object_id'],correlationId:request.correlationId,resource:{tenant_id:request.tenant,school_id:row.school_id},descriptor});
   await c.query("UPDATE app.command_requests SET status='completed',result_resource_type='admissions_consent_evidence',result_resource_id=$3,safe_result=$4,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,cmd.id,id,encodeReceipt('admissions_consent_evidence',{id:changed.id,version:changed.version})]);
   return{id:changed.id,version:changed.version};
  });}
  ,async verify(request,id,body,{idempotencyKey,version}={}){return tx(request.tenant,async c=>{
   if(!uuid.test(id)||!body||Array.isArray(body)||Object.keys(body).length!==1||typeof body.reason!=='string'||!body.reason.trim()||[...body.reason].length>1000||!key(idempotencyKey)||!Number.isInteger(version)||version<1)fail('VALIDATION_FAILED',422);
   const row=(await c.query('SELECT * FROM app.admissions_consent_evidence WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];if(!row)fail();
   const auth=await authority(c,request,row.school_id,'verify');if(!pinned(row,auth.policy))fail('POLICY_CHANGED',409);
   const user=auth.state.who.user_id,operation='admissions_consent_evidence.verify',digest=hash(canonical({id,body,version}));await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,operation,idempotencyKey])]);
   const prior=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[request.tenant,user,operation,idempotencyKey])).rows[0];if(prior&&!Buffer.from(prior.request_hash).equals(digest))fail('CONFLICT',409);
   if(prior){const current=(await c.query('SELECT * FROM app.admissions_consent_evidence WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];if(!current||current.status!=='verified'||current.verified_by_user_id!==user)fail('CONFLICT',409);return decodeReceipt(prior,'admissions_consent_evidence',current);}
   if(row.status!=='pending'||row.version!==version||!row.evidence_object_id||row.created_by_membership_id===auth.state.who.membership_id)fail('INDEPENDENT_REVIEW_REQUIRED',403);
   const proof=(await c.query("SELECT o.status,o.classification,u.admissions_consent_evidence_id FROM app.objects o JOIN app.object_uploads u ON u.tenant_id=o.tenant_id AND u.object_id=o.id WHERE o.tenant_id=$1 AND o.id=$2 FOR UPDATE OF o,u",[request.tenant,row.evidence_object_id])).rows[0];
   const clean=(await c.query("SELECT 1 FROM app.object_scan_results WHERE tenant_id=$1 AND object_id=$2 AND result='clean' ORDER BY scanned_at DESC,id DESC LIMIT 1",[request.tenant,row.evidence_object_id])).rows[0];if(!proof||proof.admissions_consent_evidence_id!==id||proof.classification!=='restricted'||proof.status!=='clean'||!clean)fail('EVIDENCE_NOT_CLEAN',409);
   const cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES($1,$2,$3,$4,$5,'claimed',clock_timestamp()) RETURNING id",[request.tenant,user,operation,idempotencyKey,digest])).rows[0];
   const changed=(await c.query("UPDATE app.admissions_consent_evidence SET status='verified',consented_at=clock_timestamp(),verified_by_user_id=$3,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING id,version,status,tenant_id,school_id",[request.tenant,id,user])).rows[0];
   await history(c,settings,{tenant:request.tenant,user,table:'admissions_consent_evidence',action:'verify',row:changed,before:version,fields:['status','consented_at','verified_by_user_id'],correlationId:request.correlationId,resource:{tenant_id:request.tenant,school_id:row.school_id},descriptor});
   await c.query("UPDATE app.command_requests SET status='completed',result_resource_type='admissions_consent_evidence',result_resource_id=$3,safe_result=$4,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,cmd.id,id,encodeReceipt('admissions_consent_evidence',{id:changed.id,version:changed.version})]);return{id:changed.id,version:changed.version};
  });}
  ,async withdraw(request,id,body,{idempotencyKey,version}={}){return tx(request.tenant,async c=>{
   // The immutable consent record has no free-text withdrawal field.  Keep the
   // private command closed rather than accepting a reason we cannot retain.
   if(!uuid.test(id)||!body||Array.isArray(body)||Object.keys(body).length!==0||!key(idempotencyKey)||!Number.isInteger(version)||version<1)fail('VALIDATION_FAILED',422);
   const row=(await c.query('SELECT * FROM app.admissions_consent_evidence WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];if(!row)fail();
   const auth=await authority(c,request,row.school_id,'withdraw');
   const user=auth.state.who.user_id,operation='admissions_consent_evidence.withdraw',digest=hash(canonical({id,body,version}));
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,operation,idempotencyKey])]);
   const prior=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[request.tenant,user,operation,idempotencyKey])).rows[0];
   if(prior&&!Buffer.from(prior.request_hash).equals(digest))fail('CONFLICT',409);
   if(prior){
    const current=(await c.query('SELECT * FROM app.admissions_consent_evidence WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];
    if(!current||current.status!=='withdrawn'||current.version!==version+1)fail('CONFLICT',409);
    await authority(c,request,current.school_id,'withdraw');return decodeReceipt(prior,'admissions_consent_evidence',current);
   }
   if(row.status!=='verified')fail('INVALID_TRANSITION',409);
   if(row.version!==version)fail('VERSION_MISMATCH',412);
   const cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES($1,$2,$3,$4,$5,'claimed',clock_timestamp()) RETURNING id",[request.tenant,user,operation,idempotencyKey,digest])).rows[0];
   const changed=(await c.query("UPDATE app.admissions_consent_evidence SET status='withdrawn',withdrawn_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 AND version=$3 AND status='verified' RETURNING id,version,status,tenant_id,school_id",[request.tenant,id,version])).rows[0];
   if(!changed)fail('VERSION_MISMATCH',412);
   await history(c,settings,{tenant:request.tenant,user,table:'admissions_consent_evidence',action:'withdraw',row:changed,before:version,fields:['status','withdrawn_at'],correlationId:request.correlationId,resource:{tenant_id:request.tenant,school_id:row.school_id},descriptor});
   await c.query("UPDATE app.command_requests SET status='completed',result_resource_type='admissions_consent_evidence',result_resource_id=$3,safe_result=$4,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,cmd.id,id,encodeReceipt('admissions_consent_evidence',{id:changed.id,version:changed.version})]);
   await authority(c,request,row.school_id,'withdraw');return{id:changed.id,version:changed.version};
  });}
 });
}
