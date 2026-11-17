import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {contactEvidenceAuthority} from '../objects/contact-owner.mjs';
import {approvedScopedPolicy} from '../setup/activation.mjs';
import {setupHistory} from '../setup/service.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
import {uuid} from '../objects/errors.mjs';
const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
function profile(text){let p;try{p=JSON.parse(text);}catch{fail('POLICY_NOT_APPROVED',409);}const subset=(v,allowed)=>Array.isArray(v)&&v.length&&new Set(v).size===v.length&&v.every(k=>allowed.includes(k));if(!p||Array.isArray(p)||Object.keys(p).length!==5||p.schema_version!==1||p.profile!=='guardian_contact_verification_v1'||!subset(p.contact_kinds,['email','phone','address'])||!subset(p.contact_purposes,['communication','emergency'])||!Number.isInteger(p.maximum_evidence_age_days)||p.maximum_evidence_age_days<1||p.maximum_evidence_age_days>90)fail('POLICY_NOT_APPROVED',409);return p;}
export function contactReviewService({tx,source,latestClean,settings}){
 async function authorize(c,request,guardian,id,replay=false){
  if(!uuid(guardian)||!uuid(id))fail('VALIDATION_FAILED',422);const auth=await contactEvidenceAuthority(c,{...request,id,action:'guardians.verify-contact'},{replay});if(auth.data.record.guardian_id!==guardian)fail();
  const policy=await approvedScopedPolicy(c,auth.state,request.tenant,null,{key:'registry.guardian_contact_verification',decision:'D11',parse:profile});
  if(!policy.profile.contact_kinds.includes(auth.data.record.kind)||!policy.profile.contact_purposes.includes(auth.data.record.purpose))fail('POLICY_NOT_APPROVED',409);
  if(policy.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[request.tenant,policy.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);
  const authors=(await c.query("SELECT actor_user_id FROM app.audit_records WHERE tenant_id=$1 AND resource_type='guardian_contacts' AND resource_id=$2 AND action='guardian_contacts.create'",[request.tenant,id])).rows;
  if(authors.length!==1||!authors[0].actor_user_id)fail('DEPENDENT_CHANGE_REQUIRED',409);if(authors[0].actor_user_id===auth.state.who.user_id)fail('INDEPENDENT_REVIEW_REQUIRED',403);
  return{auth,policy};
 }
 async function clean(c,request,review,binding,object){
  if(!binding||!object||binding.guardian_contact_id!==review.auth.data.record.id||binding.guardian_link_id||!binding.finalized_object_version||!Buffer.from(binding.authority_digest).equals(review.auth.replayDigest)||object.classification!=='restricted'||object.retention_category!==review.auth.profile.retention_category||Number(object.byte_size)>review.auth.profile.max_bytes||!review.auth.profile.content_types.includes(object.content_type))fail('SOURCE_CHANGED',409);
  const uploader=(await c.query('SELECT m.user_id,c.actor_key FROM app.tenant_memberships m JOIN app.command_requests c ON c.tenant_id=m.tenant_id AND c.id=$3 WHERE m.tenant_id=$1 AND m.id=$2',[request.tenant,binding.membership_id,binding.command_id])).rows[0];if(!uploader||uploader.actor_key!==uploader.user_id)fail('SOURCE_CHANGED',409);
  if(uploader.user_id===review.auth.state.who.user_id)fail('INDEPENDENT_REVIEW_REQUIRED',403);
  await latestClean(c,request.tenant,object,review.auth);const scan=(await c.query('SELECT scanned_at FROM app.object_scan_results WHERE tenant_id=$1 AND object_id=$2 ORDER BY scanned_at DESC,id DESC LIMIT 1',[request.tenant,object.id])).rows[0];
  if(!(await c.query("SELECT $1::timestamptz BETWEEN clock_timestamp()-$2*interval '1 day' AND clock_timestamp() AS ok",[scan.scanned_at,review.policy.profile.maximum_evidence_age_days])).rows[0].ok)fail('EVIDENCE_NOT_CLEAN',409);return scan;
 }
 return{
  async contactCandidates(request,guardian,id){return tx(request.tenant,async c=>{const review=await authorize(c,request,guardian,id),bindings=(await c.query('SELECT object_id FROM app.object_uploads WHERE tenant_id=$1 AND guardian_contact_id=$2 ORDER BY created_at,id LIMIT 21',[request.tenant,id])).rows;if(bindings.length>20)fail('CAPACITY_EXCEEDED',409);const items=[];for(const b of bindings)try{const data=await source(c,request,b.object_id,'object.download'),scan=await clean(c,request,review,data.binding,data.row);items.push({id:data.row.id,version:data.row.version,content_type:data.row.content_type,byte_size:Number(data.row.byte_size),checked_at:new Date(scan.scanned_at).toISOString()});}catch(e){if(!(e instanceof AuthError)||![403,404,409].includes(e.status))throw e;}return{items};});},
  async verifyContact(request,guardian,body,{key,version}){return tx(request.tenant,async c=>{
   if(!body||Array.isArray(body)||Object.keys(body).length!==3||!uuid(body.guardian_contact_id)||!uuid(body.verification_evidence_id)||typeof body.reason!=='string'||!body.reason.trim()||!body.reason.isWellFormed()||[...body.reason].length>1000||/[\u0000-\u001f\u007f]/.test(body.reason)||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!Number.isInteger(version)||version<1)fail('VALIDATION_FAILED',422);
   const id=body.guardian_contact_id,review=await authorize(c,request,guardian,id,true),user=review.auth.state.who.user_id,digest=hash(canonical({guardian,body,version}));
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,'guardians.verify-contact',key])]);
   const previous=(await c.query("SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation='guardians.verify-contact' AND key=$3 FOR UPDATE",[request.tenant,user,key])).rows[0];if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
   const contact=(await c.query('SELECT * FROM app.guardian_contacts WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];
   const pins=[['verification_policy_id','uuid',review.policy.id],['verification_policy_version','decimal',String(review.policy.version)],['verification_policy_hash','text',review.policy.digest],['verification_binding_id','uuid',review.policy.binding_id]];
   if(previous){
    if(pins.some(([key,type,value])=>previous.request_payload?.entries?.filter(e=>e.key===key&&e.value_type===type&&e[type]===value).length!==1))fail('POLICY_CHANGED',409);
    const proof=(await c.query('SELECT * FROM app.guardian_contact_proofs WHERE tenant_id=$1 AND guardian_contact_id=$2',[request.tenant,id])).rows[0];if(!proof||proof.command_id!==previous.id||proof.verified_by_user_id!==user||proof.evidence_object_id!==body.verification_evidence_id||contact.version!==version+1||proof.contact_version!==version||!contact.verified_at)fail('CONFLICT',409);
    const binding=(await c.query('SELECT * FROM app.object_uploads WHERE tenant_id=$1 AND object_id=$2',[request.tenant,proof.evidence_object_id])).rows[0],object=(await c.query('SELECT * FROM app.objects WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,proof.evidence_object_id])).rows[0];await clean(c,request,review,binding,object);return decodeReceipt(previous,'guardian_contacts',contact);
   }
   if(contact.version!==version)fail('VERSION_MISMATCH',412);if(contact.verified_at||contact.channel_allowed)fail('INVALID_TRANSITION',409);
   const data=await source(c,request,body.verification_evidence_id,'guardians.verify-contact'),scan=await clean(c,request,review,data.binding,data.row);
   if(!(await c.query("SELECT 1 FROM app.audit_records WHERE tenant_id=$1 AND resource_type='objects' AND resource_id=$2 AND actor_user_id=$3 AND action='objects.download' AND occurred_at>=$4 LIMIT 1",[request.tenant,data.row.id,user,scan.scanned_at])).rows.length)fail('EVIDENCE_REVIEW_REQUIRED',409);
   const entries=[['target_id','uuid',id],['expected_version','decimal',String(version)],['actor_membership_id','uuid',review.auth.state.who.membership_id],['reason','text',body.reason],['evidence_object_id','uuid',data.row.id],...pins].map(([key,type,value])=>({key,value_type:type,[type]:value}));
   const command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES ($1,$2,'guardians.verify-contact',$3,$4,'claimed','guardian_contacts',$5,$6,clock_timestamp()) RETURNING id",[request.tenant,user,key,digest,id,{schema_version:1,kind:'snapshot',entries}])).rows[0];
   const row=(await c.query('UPDATE app.guardian_contacts SET verified_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING *',[request.tenant,id])).rows[0];
   await c.query('INSERT INTO app.guardian_contact_proofs(tenant_id,guardian_contact_id,contact_version,evidence_object_id,verified_by_user_id,command_id,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',[request.tenant,id,version,data.row.id,user,command.id,row.verified_at]);
   await setupHistory(c,settings,{tenant:request.tenant,user,table:'guardian_contacts',action:'verify',row,before:version,fields:['verified_at'],correlationId:request.correlationId,resource:{tenant_id:request.tenant},descriptor:{owner:'students',module:'F03'}});
   const result={id:row.id,version:row.version};await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,command.id,encodeReceipt('guardian_contacts',result)]);await authorize(c,request,guardian,id,true);return result;
  });}
 };
}
