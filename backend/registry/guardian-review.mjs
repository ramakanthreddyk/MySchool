import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {guardianEvidenceAuthority} from '../objects/guardian-owner.mjs';
import {approvedScopedPolicy} from '../setup/activation.mjs';
import {setupHistory} from '../setup/service.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
import {uuid} from '../objects/errors.mjs';
const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
function profile(text){
 let p;try{p=JSON.parse(text);}catch{fail('POLICY_NOT_APPROVED',409);}
 const subset=(a,options)=>Array.isArray(a)&&a.length&&new Set(a).size===a.length&&a.every(v=>options.includes(v));
 if(!p||Array.isArray(p)||Object.keys(p).length!==5||p.schema_version!==1||p.profile!=='guardian_link_verification_v1'||!subset(p.relationships,['parent','guardian','carer'])||!subset(p.school_states,['draft','active'])||!Number.isInteger(p.maximum_evidence_age_days)||p.maximum_evidence_age_days<1||p.maximum_evidence_age_days>90)fail('POLICY_NOT_APPROVED',409);return p;
}
export function guardianReviewService({tx,source,latestClean,settings}){
 async function authority(c,request,id,replay=false){
  const auth=await guardianEvidenceAuthority(c,{...request,id,action:'guardian_links.verify'},{reviewReplay:replay});
  const policy=await approvedScopedPolicy(c,auth.state,request.tenant,auth.data.record.school_id,{key:'registry.guardian_link_verification',decision:'D05',parse:profile});
  if(!policy.profile.relationships.includes(auth.data.record.relationship)||!policy.profile.school_states.includes(auth.data.school_status))fail('POLICY_NOT_APPROVED',409);
  if(policy.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[request.tenant,policy.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);
  // The deciding user cannot have authored this link, including pending edits.
  if(!(await c.query("SELECT 1 FROM app.command_requests WHERE tenant_id=$1 AND result_resource_type='guardian_links' AND result_resource_id=$2 AND operation='guardian_links.create' AND status='completed' LIMIT 1",[request.tenant,id])).rows.length)fail('DEPENDENT_CHANGE_REQUIRED',409);
  if((await c.query("SELECT 1 FROM app.command_requests WHERE tenant_id=$1 AND result_resource_type='guardian_links' AND result_resource_id=$2 AND actor_key=$3 AND operation IN ('guardian_links.create','guardian_links.edit') LIMIT 1",[request.tenant,id,auth.state.who.user_id])).rows.length)fail('INDEPENDENT_REVIEW_REQUIRED',403);
  return{auth,policy};
 }
 async function proof(c,request,review,binding,row){
  if(!binding.finalized_object_version||!Buffer.from(binding.authority_digest).equals(review.auth.replayDigest)||row.classification!=='restricted'||row.retention_category!==review.auth.profile.retention_category||Number(row.byte_size)>review.auth.profile.max_bytes||!review.auth.profile.content_types.includes(row.content_type))fail('SOURCE_CHANGED',409);
  const uploader=(await c.query('SELECT m.user_id,c.actor_key FROM app.tenant_memberships m JOIN app.command_requests c ON c.tenant_id=m.tenant_id AND c.id=$3 WHERE m.tenant_id=$1 AND m.id=$2',[request.tenant,binding.membership_id,binding.command_id])).rows[0];
  if(!uploader||uploader.actor_key!==uploader.user_id)fail('SOURCE_CHANGED',409);
  if(uploader.user_id===review.auth.state.who.user_id)fail('INDEPENDENT_REVIEW_REQUIRED',403);
  await latestClean(c,request.tenant,row,review.auth);
  const scan=(await c.query("SELECT scanned_at FROM app.object_scan_results WHERE tenant_id=$1 AND object_id=$2 ORDER BY scanned_at DESC,id DESC LIMIT 1",[request.tenant,row.id])).rows[0];
  const timely=(await c.query("SELECT $1::timestamptz>=clock_timestamp()-$2*interval '1 day' AND $1::timestamptz<=clock_timestamp() AS ok",[scan.scanned_at,review.policy.profile.maximum_evidence_age_days])).rows[0].ok;
  if(!timely)fail('EVIDENCE_NOT_CLEAN',409);
  return scan;
 }
 return{
  async candidates(request,id){return tx(request.tenant,async c=>{
   if(!uuid(id))fail('VALIDATION_FAILED',422);const review=await authority(c,request,id);
   const bindings=(await c.query('SELECT object_id FROM app.object_uploads WHERE tenant_id=$1 AND guardian_link_id=$2 ORDER BY created_at,id LIMIT 21',[request.tenant,id])).rows;
   if(bindings.length>20)fail('CAPACITY_EXCEEDED',409);const items=[];
   for(const b of bindings){try{const data=await source(c,request,b.object_id,'object.download');const scan=await proof(c,request,review,data.binding,data.row);items.push({id:data.row.id,version:data.row.version,content_type:data.row.content_type,byte_size:Number(data.row.byte_size),checked_at:new Date(scan.scanned_at).toISOString()});}catch(e){if(!(e instanceof AuthError)||![403,404,409].includes(e.status))throw e;}}
   return{items};
  });},
  async verify(request,id,body,{key,version}){return tx(request.tenant,async c=>{
   if(!uuid(id)||!body||Array.isArray(body)||Object.keys(body).length!==2||!uuid(body.evidence_object_id)||typeof body.reason!=='string'||!body.reason.trim()||!body.reason.isWellFormed()||[...body.reason].length>1000||/[\u0000-\u001f\u007f]/.test(body.reason)||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!Number.isInteger(version)||version<1)fail('VALIDATION_FAILED',422);
   const digest=hash(canonical({id,body,version}));
   const review=await authority(c,request,id,true),user=review.auth.state.who.user_id;
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,'guardian_links.verify',key])]);
   const previous=(await c.query("SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation='guardian_links.verify' AND key=$3 FOR UPDATE",[request.tenant,user,key])).rows[0];
   if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
   const row=(await c.query('SELECT * FROM app.guardian_links WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];
   if(previous){
    const saved=previous.request_payload?.entries,expectedPins={verification_policy_id:review.policy.id,verification_policy_version:String(review.policy.version),verification_policy_hash:review.policy.digest,verification_binding_id:review.policy.binding_id};
    if(!Array.isArray(saved)||Object.entries(expectedPins).some(([key,value])=>saved.filter(e=>e.key===key&&e[e.value_type]===value).length!==1))fail('POLICY_CHANGED',409);
    if(row.status!=='verified'||row.authority_evidence_id!==body.evidence_object_id||row.verified_by_user_id!==user||row.version!==version+1)fail('CONFLICT',409);
    const binding=(await c.query('SELECT * FROM app.object_uploads WHERE tenant_id=$1 AND object_id=$2 AND guardian_link_id=$3',[request.tenant,body.evidence_object_id,id])).rows[0];
    const object=(await c.query('SELECT * FROM app.objects WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,body.evidence_object_id])).rows[0];
    if(!binding||!object||binding.owner_version!==version)fail();await proof(c,request,review,binding,object);
    return decodeReceipt(previous,'guardian_links',row);
   }
   if(row.version!==version)fail('VERSION_MISMATCH',412);
   if(row.status!=='pending'||row.authority_evidence_id||row.verified_by_user_id)fail('INVALID_TRANSITION',409);
   const data=await source(c,request,body.evidence_object_id,'guardian_links.verify');
   if(data.binding.guardian_link_id!==id)fail();const scan=await proof(c,request,review,data.binding,data.row);
   if(!(await c.query("SELECT 1 FROM app.audit_records WHERE tenant_id=$1 AND resource_type='objects' AND resource_id=$2 AND actor_user_id=$3 AND action='objects.download' AND occurred_at>=$4 LIMIT 1",[request.tenant,data.row.id,user,scan.scanned_at])).rows.length)fail('EVIDENCE_REVIEW_REQUIRED',409);
   const intent={schema_version:1,kind:'snapshot',entries:[{key:'target_id',value_type:'uuid',uuid:id},{key:'expected_version',value_type:'decimal',decimal:String(version)},{key:'actor_membership_id',value_type:'uuid',uuid:review.auth.state.who.membership_id},{key:'reason',value_type:'text',text:body.reason}]};
   for(const [key,type,value] of [['evidence_object_id','uuid',data.row.id],['verification_policy_id','uuid',review.policy.id],['verification_policy_version','decimal',String(review.policy.version)],['verification_policy_hash','text',review.policy.digest],['verification_binding_id','uuid',review.policy.binding_id]])intent.entries.push({key,value_type:type,[type]:value});
   const command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES ($1,$2,'guardian_links.verify',$3,$4,'claimed','guardian_links',$5,$6,clock_timestamp()) RETURNING id",[request.tenant,user,key,digest,id,intent])).rows[0];
   const verified=(await c.query("UPDATE app.guardian_links SET status='verified',authority_evidence_id=$3,verified_by_user_id=$4,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING id,version",[request.tenant,id,data.row.id,user])).rows[0];
   await setupHistory(c,settings,{tenant:request.tenant,user,table:'guardian_links',action:'verify',row:verified,before:version,fields:['status','authority_evidence_id','verified_by_user_id'],correlationId:request.correlationId,resource:{tenant_id:request.tenant,school_id:review.auth.data.record.school_id}});
   await c.query("UPDATE app.command_requests SET status='completed',result_resource_type='guardian_links',result_resource_id=$3,safe_result=$4,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,command.id,id,encodeReceipt('guardian_links',verified)]);
   // Recheck current authority/policy after owner effects; no portal grant follows.
   await authority(c,request,id,true);return verified;
  });}
 };
}
