import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {accountReviewer,accountPrincipal,accountEvidenceAuthority,accountCapability,accountRenewalCapability} from '../objects/account-owner.mjs';
import {approvedScopedPolicy} from '../setup/activation.mjs';
import {setupHistory} from '../setup/service.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
import {uuid} from '../objects/errors.mjs';
const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
function profile(text){let p;try{p=JSON.parse(text);}catch{fail('POLICY_NOT_APPROVED',409);}if(!p||Array.isArray(p)||Object.keys(p).length!==6||p.schema_version!==1||p.profile!=='guardian_account_binding_v1'||p.method!=='independent_document_review'||!Number.isInteger(p.maximum_claim_age_minutes)||p.maximum_claim_age_minutes<1||p.maximum_claim_age_minutes>1440||!Number.isInteger(p.maximum_evidence_age_days)||p.maximum_evidence_age_days<1||p.maximum_evidence_age_days>30||!['mfa','strong'].includes(p.required_auth))fail('POLICY_NOT_APPROVED',409);return p;}
function renewalProfile(text){let p;try{p=JSON.parse(text);}catch{fail('POLICY_NOT_APPROVED',409);}if(!p||Array.isArray(p)||Object.keys(p).length!==6||p.schema_version!==1||p.profile!=='guardian_account_renewal_v1'||p.method!=='independent_document_review'||!Number.isInteger(p.maximum_claim_age_minutes)||p.maximum_claim_age_minutes<1||p.maximum_claim_age_minutes>1440||!Number.isInteger(p.maximum_evidence_age_days)||p.maximum_evidence_age_days<1||p.maximum_evidence_age_days>30||!['mfa','strong'].includes(p.required_auth))fail('POLICY_NOT_APPROVED',409);return p;}
export function accountBindingService({tx,settings,pendingClaimSource,source,latestClean}){
 async function policy(c,request,reviewer){const p=await approvedScopedPolicy(c,reviewer.state,request.tenant,null,{key:'registry.guardian_account_binding',decision:'D11',parse:profile});if(p.profile.required_auth==='strong'&&reviewer.state.who.auth_level!=='strong')fail('FORBIDDEN',403);if(p.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[request.tenant,p.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);return p;}
 async function renewalPolicy(c,request,reviewer){const p=await approvedScopedPolicy(c,reviewer.state,request.tenant,null,{key:'registry.guardian_account_renewal',decision:'D11',parse:renewalProfile});if(p.profile.required_auth==='strong'&&reviewer.state.who.auth_level!=='strong')fail('FORBIDDEN',403);if(p.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[request.tenant,p.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);return p;}
 async function authority(c,request,guardian,id,allowBound=false,action='guardians.bind-account',reviewAction='bind-account'){
  const capability=reviewAction==='renew-account'?accountRenewalCapability:accountCapability;
  const auth=await accountEvidenceAuthority(c,{...request,id,action},{pendingClaimSource,allowBound,reviewAction,reviewCapability:capability});
  if(auth.claim.row.guardian_id!==guardian)fail();
  const approved=reviewAction==='renew-account'?await renewalPolicy(c,request,auth):await policy(c,request,auth);
  if(!(await c.query("SELECT $1::timestamptz BETWEEN clock_timestamp()-$2*interval '1 minute' AND clock_timestamp() AS ok",[auth.claim.row.claimed_at,approved.profile.maximum_claim_age_minutes])).rows[0].ok)fail('PREREQUISITES_NOT_MET',409);
  return{auth,approved,reviewAction,capability};
 }
 async function clean(c,request,review,data){const row=data.row,b=data.binding;if(!b||!row||b.guardian_account_invitation_id!==review.auth.claim.row.id||b.guardian_link_id||b.guardian_contact_id||!b.finalized_object_version||!Buffer.from(b.authority_digest).equals(review.auth.digest)||row.classification!=='restricted'||row.retention_category!==review.auth.profile.retention_category||Number(row.byte_size)>review.auth.profile.max_bytes||!review.auth.profile.content_types.includes(row.content_type))fail('SOURCE_CHANGED',409);const uploader=(await c.query('SELECT m.user_id,c.actor_key FROM app.tenant_memberships m JOIN app.command_requests c ON c.tenant_id=m.tenant_id AND c.id=$3 WHERE m.tenant_id=$1 AND m.id=$2',[request.tenant,b.membership_id,b.command_id])).rows[0];if(!uploader||uploader.actor_key!==uploader.user_id)fail('SOURCE_CHANGED',409);
  if(uploader.user_id===review.auth.state.who.user_id||uploader.user_id===review.auth.claim.user.id)fail('INDEPENDENT_REVIEW_REQUIRED',403);await latestClean(c,request.tenant,row,review.auth);const scan=(await c.query('SELECT scanned_at FROM app.object_scan_results WHERE tenant_id=$1 AND object_id=$2 ORDER BY scanned_at DESC,id DESC LIMIT 1',[request.tenant,row.id])).rows[0];if(!(await c.query("SELECT $1::timestamptz BETWEEN clock_timestamp()-$2*interval '1 day' AND clock_timestamp() AS ok",[scan.scanned_at,review.approved.profile.maximum_evidence_age_days])).rows[0].ok)fail('EVIDENCE_NOT_CLEAN',409);return scan;}
 return{
  async accountCases(request,guardian){return tx(request.tenant,async c=>{
   if(!uuid(guardian))fail('VALIDATION_FAILED',422);const reviewer=await accountReviewer(c,request,guardian);await accountPrincipal(c,request.tenant,'guardians.bind-account');await policy(c,request,reviewer);
   const rows=(await c.query(`SELECT i.id,i.version,i.claimed_membership_id,u.display_name,
    EXISTS(SELECT 1 FROM app.guardian_binding_proofs p WHERE p.tenant_id=i.tenant_id AND p.invitation_id=i.id) AS bound,
    (SELECT b.status FROM app.guardian_binding_proofs p JOIN app.guardian_user_bindings b ON b.tenant_id=p.tenant_id AND b.id=p.guardian_user_binding_id WHERE p.tenant_id=i.tenant_id AND p.invitation_id=i.id) AS binding_status,
    (SELECT b.status FROM app.guardian_user_bindings b WHERE b.tenant_id=i.tenant_id AND b.guardian_id=i.guardian_id AND b.membership_id=i.claimed_membership_id) AS matching_status,
    (SELECT b.version FROM app.guardian_user_bindings b WHERE b.tenant_id=i.tenant_id AND b.guardian_id=i.guardian_id AND b.membership_id=i.claimed_membership_id) AS binding_version
    FROM app.guardian_account_invitations i JOIN app.users u ON u.id=i.claimed_user_id
    WHERE i.tenant_id=$1 AND i.guardian_id=$2 AND i.status='claimed' ORDER BY i.created_at DESC,i.id LIMIT 101`,[request.tenant,guardian])).rows;
   if(rows.length>100)fail('CAPACITY_EXCEEDED',409);const items=[];
   for(const row of rows){
    if(row.bound||row.matching_status==='revoked'){
     try{const reviewer=await accountReviewer(c,request,guardian);await accountPrincipal(c,request.tenant,'guardians.bind-account');await policy(c,request,reviewer);items.push({id:row.id,version:row.version,status:row.binding_status==='revoked'||row.matching_status==='revoked'?'revoked':'bound',account_label:row.display_name});}
     catch(e){if(!(e instanceof AuthError)||![403,404,409].includes(e.status))throw e;}continue;
    }
    const renewal=row.matching_status==='active';
    try{await authority(c,request,guardian,row.id,false,'object.download',renewal?'renew-account':'bind-account');items.push({id:row.id,version:row.version,...(renewal?{binding_version:row.binding_version}:{}),status:renewal?'renewal_review':'pending_review',account_label:row.display_name});}
    catch(e){if(!(e instanceof AuthError)||![403,404,409].includes(e.status))throw e;}
   }
   return{items};
  });},
  async accountEvidence(request,guardian,id){return tx(request.tenant,async c=>{
   if(!uuid(guardian)||!uuid(id))fail('VALIDATION_FAILED',422);
   const invite=(await c.query('SELECT claimed_membership_id FROM app.guardian_account_invitations WHERE tenant_id=$1 AND guardian_id=$2 AND id=$3',[request.tenant,guardian,id])).rows[0];if(!invite)fail();
   const binding=invite.claimed_membership_id?(await c.query('SELECT status FROM app.guardian_user_bindings WHERE tenant_id=$1 AND guardian_id=$2 AND membership_id=$3',[request.tenant,guardian,invite.claimed_membership_id])).rows[0]:null;
   if(binding?.status==='revoked')fail();
   const renewal=binding?.status==='active',review=await authority(c,request,guardian,id,false,'object.download',renewal?'renew-account':'bind-account');
   await accountPrincipal(c,request.tenant,renewal?'guardians.renew-account':'guardians.bind-account',renewal?accountRenewalCapability:accountCapability);
   if(review.auth.state.who.user_id===review.auth.claim.issuer.state.who.user_id)return{items:[]};
   const rows=(await c.query('SELECT object_id FROM app.object_uploads WHERE tenant_id=$1 AND guardian_account_invitation_id=$2 ORDER BY created_at,id LIMIT 21',[request.tenant,id])).rows;
   if(rows.length>20)fail('CAPACITY_EXCEEDED',409);const items=[];
   for(const b of rows)try{const data=await source(c,request,b.object_id,'object.download'),scan=await clean(c,request,review,data);items.push({id:data.row.id,version:data.row.version,content_type:data.row.content_type,byte_size:Number(data.row.byte_size),checked_at:new Date(scan.scanned_at).toISOString()});}catch(e){if(!(e instanceof AuthError)||![403,404,409].includes(e.status))throw e;}
   return{items};
  });},
  async bindAccount(request,guardian,id,body,{key,version}){return tx(request.tenant,async c=>{
   if(!uuid(guardian)||!uuid(id)||!body||Array.isArray(body)||Object.keys(body).length!==3||body.confirm_identity!==true||!uuid(body.evidence_object_id)||typeof body.reason!=='string'||!body.reason.trim()||!body.reason.isWellFormed()||[...body.reason].length>1000||/[\u0000-\u001f\u007f]/.test(body.reason)||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!Number.isInteger(version)||version<1)fail('VALIDATION_FAILED',422);
   const review=await authority(c,request,guardian,id,true),user=review.auth.state.who.user_id,digest=hash(canonical({guardian,id,body,version}));await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,'guardians.bind-account',key])]);
   const previous=(await c.query("SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation='guardians.bind-account' AND key=$3 FOR UPDATE",[request.tenant,user,key])).rows[0];if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
   const invite=(await c.query('SELECT * FROM app.guardian_account_invitations WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];if(invite.version!==version)fail('VERSION_MISMATCH',412);
   const pins=[['verification_policy_id','uuid',review.approved.id],['verification_policy_version','decimal',String(review.approved.version)],['verification_policy_hash','text',review.approved.digest],['verification_binding_id','uuid',review.approved.binding_id]];
   if(previous){const proof=(await c.query('SELECT * FROM app.guardian_binding_proofs WHERE tenant_id=$1 AND invitation_id=$2',[request.tenant,id])).rows[0],binding=proof?(await c.query('SELECT * FROM app.guardian_user_bindings WHERE tenant_id=$1 AND id=$2',[request.tenant,proof.guardian_user_binding_id])).rows[0]:null;if(!proof||!binding||binding.status!=='active'||binding.version!==1||proof.command_id!==previous.id||proof.verified_by_user_id!==user||proof.evidence_object_id!==body.evidence_object_id||pins.some(([k,t,v])=>previous.request_payload?.entries?.filter(e=>e.key===k&&e.value_type===t&&e[t]===v).length!==1))fail('CONFLICT',409);const data={binding:(await c.query('SELECT * FROM app.object_uploads WHERE tenant_id=$1 AND object_id=$2',[request.tenant,proof.evidence_object_id])).rows[0],row:(await c.query('SELECT * FROM app.objects WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,proof.evidence_object_id])).rows[0]};await clean(c,request,review,data);return decodeReceipt(previous,'guardian_user_bindings',binding);}
   if((await c.query('SELECT 1 FROM app.guardian_binding_proofs WHERE tenant_id=$1 AND invitation_id=$2',[request.tenant,id])).rows.length||(await c.query('SELECT 1 FROM app.guardian_user_bindings WHERE tenant_id=$1 AND guardian_id=$2 AND membership_id=$3',[request.tenant,guardian,invite.claimed_membership_id])).rows.length)fail('DEPENDENT_CHANGE_REQUIRED',409);
   const data=await source(c,request,body.evidence_object_id,'guardians.bind-account'),scan=await clean(c,request,review,data);if(!(await c.query("SELECT 1 FROM app.audit_records WHERE tenant_id=$1 AND resource_type='objects' AND resource_id=$2 AND actor_user_id=$3 AND action='objects.download' AND occurred_at>=$4 LIMIT 1",[request.tenant,data.row.id,user,scan.scanned_at])).rows.length)fail('EVIDENCE_REVIEW_REQUIRED',409);
   const entries=[['target_id','uuid',id],['expected_version','decimal',String(version)],['actor_membership_id','uuid',review.auth.state.who.membership_id],['reason','text',body.reason],['evidence_object_id','uuid',data.row.id],...pins].map(([k,t,v])=>({key:k,value_type:t,[t]:v}));
   // Allocate the binding before its immutable command intent is created.
   const bindingId=(await c.query('SELECT gen_random_uuid() AS id')).rows[0].id,cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES ($1,$2,'guardians.bind-account',$3,$4,'claimed','guardian_user_bindings',$5,$6,clock_timestamp()) RETURNING id",[request.tenant,user,key,digest,bindingId,{schema_version:1,kind:'snapshot',entries}])).rows[0];
   const binding=(await c.query("INSERT INTO app.guardian_user_bindings(id,tenant_id,guardian_id,membership_id,verified_at,status) VALUES ($1,$2,$3,$4,clock_timestamp(),'active') RETURNING *",[bindingId,request.tenant,guardian,invite.claimed_membership_id])).rows[0];
   await c.query('INSERT INTO app.guardian_binding_proofs(tenant_id,guardian_user_binding_id,invitation_id,invitation_version,guardian_version,membership_version,user_version,user_security_version,evidence_object_id,verified_by_user_id,command_id,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',[request.tenant,binding.id,id,version,review.auth.row.version,review.auth.claim.member.version,review.auth.claim.user.version,review.auth.claim.user.security_version,data.row.id,user,cmd.id,binding.verified_at]);
   await setupHistory(c,settings,{tenant:request.tenant,user,table:'guardian_user_bindings',action:'bind',row:binding,before:0,fields:['verified_at','status'],correlationId:request.correlationId,resource:{tenant_id:request.tenant},descriptor:{owner:'students',module:'F03'}});
   const result={id:binding.id,version:binding.version};await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,cmd.id,encodeReceipt('guardian_user_bindings',result)]);await authority(c,request,guardian,id,true);return result;
  });},
  /** Renew only the exact active pair; revocation and existing purpose grants remain irreversible. */
  async renewAccount(request,guardian,id,body,{key,version}){return tx(request.tenant,async c=>{
   if(!uuid(guardian)||!uuid(id)||!body||Array.isArray(body)||Object.keys(body).length!==4||body.confirm_identity!==true||!uuid(body.evidence_object_id)||!Number.isInteger(body.invitation_version)||body.invitation_version<1||typeof body.reason!=='string'||!body.reason.trim()||!body.reason.isWellFormed()||[...body.reason].length>1000||/[\u0000-\u001f\u007f]/.test(body.reason)||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!Number.isInteger(version)||version<1)fail('VALIDATION_FAILED',422);
   const review=await authority(c,request,guardian,id,false,'guardians.renew-account','renew-account'),user=review.auth.state.who.user_id;
   if(user===review.auth.claim.issuer.state.who.user_id)fail('INDEPENDENT_REVIEW_REQUIRED',403);
   const digest=hash(canonical({guardian,id,body,version}));
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,'guardians.renew-account',key])]);
   const previous=(await c.query("SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation='guardians.renew-account' AND key=$3 FOR UPDATE",[request.tenant,user,key])).rows[0];
   if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
   const invite=(await c.query('SELECT * FROM app.guardian_account_invitations WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];
   if(!invite||invite.guardian_id!==guardian||invite.version!==body.invitation_version||invite.status!=='claimed')fail('VERSION_MISMATCH',412);
   const binding=(await c.query('SELECT * FROM app.guardian_user_bindings WHERE tenant_id=$1 AND guardian_id=$2 AND membership_id=$3 FOR UPDATE',[request.tenant,guardian,invite.claimed_membership_id])).rows[0];
   if(!binding||binding.status!=='active')fail('DEPENDENT_CHANGE_REQUIRED',409);
   const pins=[['renewal_policy_id','uuid',review.approved.id],['renewal_policy_version','decimal',String(review.approved.version)],['renewal_policy_hash','text',review.approved.digest],['renewal_binding_id','uuid',review.approved.binding_id]];
   if(previous){
    const generation=(await c.query('SELECT * FROM app.guardian_binding_proof_generations WHERE tenant_id=$1 AND guardian_user_binding_id=$2 AND generation=$3',[request.tenant,binding.id,version+1])).rows[0];
    if(binding.version!==version+1||!generation||generation.command_id!==previous.id||generation.invitation_id!==id||generation.invitation_version!==invite.version||generation.evidence_object_id!==body.evidence_object_id||generation.verified_by_user_id!==user||generation.renewal_policy_id!==review.approved.id||generation.renewal_policy_version!==review.approved.version||generation.renewal_binding_id!==review.approved.binding_id||!Buffer.from(generation.renewal_policy_hash).equals(Buffer.from(review.approved.digest,'hex'))||pins.some(([k,t,v])=>previous.request_payload?.entries?.filter(e=>e.key===k&&e.value_type===t&&e[t]===v).length!==1))fail('CONFLICT',409);
    const data=await source(c,request,body.evidence_object_id,'object.download');await clean(c,request,review,data);return decodeReceipt(previous,'guardian_user_bindings',binding);
   }
   if(binding.version!==version)fail('VERSION_MISMATCH',412);
   const data=await source(c,request,body.evidence_object_id,'guardians.renew-account'),scan=await clean(c,request,review,data);
   if(!(await c.query("SELECT 1 FROM app.audit_records WHERE tenant_id=$1 AND resource_type='objects' AND resource_id=$2 AND actor_user_id=$3 AND action='objects.download' AND occurred_at>=$4 LIMIT 1",[request.tenant,data.row.id,user,scan.scanned_at])).rows.length)fail('EVIDENCE_REVIEW_REQUIRED',409);
   const generation=version+1,entries=[['target_id','uuid',binding.id],['expected_version','decimal',String(version)],['invitation_id','uuid',id],['invitation_version','decimal',String(invite.version)],['proof_generation','decimal',String(generation)],['reason','text',body.reason],['evidence_object_id','uuid',data.row.id],...pins].map(([k,t,v])=>({key:k,value_type:t,[t]:v}));
   const cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES ($1,$2,'guardians.renew-account',$3,$4,'claimed','guardian_user_bindings',$5,$6,clock_timestamp()) RETURNING id",[request.tenant,user,key,digest,binding.id,{schema_version:1,kind:'snapshot',entries}])).rows[0];
   const renewedAt=(await c.query('SELECT clock_timestamp() AS renewed_at')).rows[0].renewed_at;
   await c.query('INSERT INTO app.guardian_binding_proof_generations(tenant_id,guardian_user_binding_id,generation,invitation_id,invitation_version,guardian_version,membership_version,user_version,user_security_version,evidence_object_id,renewal_policy_id,renewal_policy_version,renewal_policy_hash,renewal_binding_id,verified_by_user_id,command_id,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',[request.tenant,binding.id,generation,id,invite.version,review.auth.row.version,review.auth.claim.member.version,review.auth.claim.user.version,review.auth.claim.user.security_version,data.row.id,review.approved.id,review.approved.version,Buffer.from(review.approved.digest,'hex'),review.approved.binding_id,user,cmd.id,renewedAt]);
   const updated=(await c.query("UPDATE app.guardian_user_bindings SET verified_at=$4,version=version+1,updated_at=$4 WHERE tenant_id=$1 AND id=$2 AND status='active' AND version=$3 RETURNING *",[request.tenant,binding.id,version,renewedAt])).rows[0];
   if(!updated)fail('VERSION_MISMATCH',412);
   await setupHistory(c,settings,{tenant:request.tenant,user,table:'guardian_user_bindings',action:'renew',row:updated,before:binding.version,fields:['verified_at'],correlationId:request.correlationId,resource:{tenant_id:request.tenant},descriptor:{owner:'students',module:'F03'}});
   const result={id:updated.id,version:updated.version};await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,cmd.id,encodeReceipt('guardian_user_bindings',result)]);await authority(c,request,guardian,id,false,'guardians.renew-account','renew-account');return result;
  });}
 };
}
