import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {accountReviewer,accountPrincipal} from '../objects/account-owner.mjs';
import {approvedScopedPolicy} from '../setup/activation.mjs';
import {setupHistory} from '../setup/service.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
import {invalidateGuardianPurposes} from './purpose-invalidation.mjs';
import {uuid} from '../objects/errors.mjs';

const operation='guardians.revoke-account',capability='students.guardians.revoke-account';
const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
function profile(text){
 let p;try{p=JSON.parse(text);}catch{fail('POLICY_NOT_APPROVED',409);}
 if(!p||Array.isArray(p)||Object.keys(p).length!==3||p.schema_version!==1||
  p.profile!=='guardian_account_revocation_v1'||!['mfa','strong'].includes(p.required_auth))fail('POLICY_NOT_APPROVED',409);
 return p;
}
export function accountRevocationService({tx,settings}){
 async function authority(c,request,guardian){
  const reviewer=await accountReviewer(c,request,guardian,{action:'revoke-account',capability,allowInactive:true});
  await accountPrincipal(c,request.tenant,operation,capability);
  const policy=await approvedScopedPolicy(c,reviewer.state,request.tenant,null,{key:'registry.guardian_account_revocation',decision:'D11',parse:profile});
  if(policy.profile.required_auth==='strong'&&reviewer.state.who.auth_level!=='strong')fail('FORBIDDEN',403);
  if(policy.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[request.tenant,policy.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);
  return{...reviewer,policy};
 }
 return{
  async accountBindings(request,guardian){return tx(request.tenant,async c=>{
   if(!uuid(guardian))fail('VALIDATION_FAILED',422);await authority(c,request,guardian);
   const rows=(await c.query(`SELECT b.id,b.version,b.status,u.display_name
    FROM app.guardian_user_bindings b JOIN app.tenant_memberships m ON m.tenant_id=b.tenant_id AND m.id=b.membership_id
    JOIN app.users u ON u.id=m.user_id WHERE b.tenant_id=$1 AND b.guardian_id=$2
    ORDER BY b.created_at DESC,b.id LIMIT 101`,[request.tenant,guardian])).rows;
   if(rows.length>100)fail('CAPACITY_EXCEEDED',409);
   return{items:rows.map(r=>({id:r.id,version:r.version,status:r.status,account_label:r.display_name}))};
  });},
  async revokeAccount(request,guardian,id,body,{key,version}){return tx(request.tenant,async c=>{
   if(!uuid(guardian)||!uuid(id)||!body||Array.isArray(body)||Object.keys(body).length!==1||
    typeof body.reason!=='string'||!body.reason.trim()||!body.reason.isWellFormed()||[...body.reason].length>1000||/[\u0000-\u001f\u007f]/.test(body.reason)||
    typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!Number.isInteger(version)||version<1)fail('VALIDATION_FAILED',422);
   const auth=await authority(c,request,guardian),user=auth.state.who.user_id,digest=hash(canonical({guardian,id,body,version}));
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,operation,key])]);
   const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[request.tenant,user,operation,key])).rows[0];
   if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
   const row=(await c.query('SELECT * FROM app.guardian_user_bindings WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];
   if(!row||row.guardian_id!==guardian)fail();
   const pins=[['verification_policy_id','uuid',auth.policy.id],['verification_policy_version','decimal',String(auth.policy.version)],['verification_policy_hash','text',auth.policy.digest],['verification_binding_id','uuid',auth.policy.binding_id]];
   if(previous){
    if(row.status!=='revoked'||row.version!==version+1)fail('CONFLICT',409);
    if(pins.some(([k,t,v])=>previous.request_payload?.entries?.filter(e=>e.key===k&&e.value_type===t&&e[t]===v).length!==1))fail('POLICY_CHANGED',409);
    if((await c.query(`SELECT 1 FROM app.guardian_access_grants g JOIN app.guardian_links l ON l.tenant_id=g.tenant_id AND l.id=g.guardian_link_id
     WHERE g.tenant_id=$1 AND l.guardian_id=$2 AND g.membership_id=$3 AND g.revoked_at IS NULL LIMIT 1`,[request.tenant,guardian,row.membership_id])).rows.length)fail('DEPENDENT_CHANGE_REQUIRED',409);
    return decodeReceipt(previous,'guardian_user_bindings',row);
   }
   if(row.version!==version)fail('VERSION_MISMATCH',412);
   if(row.status!=='active')fail('INVALID_TRANSITION',409);
   const entries=[['target_id','uuid',id],['expected_version','decimal',String(version)],['actor_membership_id','uuid',auth.state.who.membership_id],['reason','text',body.reason],...pins].map(([k,t,v])=>({key:k,value_type:t,[t]:v}));
   const cmd=(await c.query(`INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at)
    VALUES ($1,$2,$3,$4,$5,'claimed','guardian_user_bindings',$6,$7,clock_timestamp()) RETURNING id`,[request.tenant,user,operation,key,digest,id,{schema_version:1,kind:'snapshot',entries}])).rows[0];
   const changed=(await c.query(`UPDATE app.guardian_user_bindings SET status='revoked',version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=$1 AND id=$2 AND version=$3 AND status='active' RETURNING *`,[request.tenant,id,version])).rows[0];
   if(!changed)fail('VERSION_MISMATCH',412);
   await invalidateGuardianPurposes(c,settings,{tenant:request.tenant,user,correlationId:request.correlationId,bindingId:id,bindingVersion:changed.version});
   await setupHistory(c,settings,{tenant:request.tenant,user,table:'guardian_user_bindings',action:'revoke',row:changed,before:version,fields:['status'],correlationId:request.correlationId,resource:{tenant_id:request.tenant},descriptor:{owner:'students',module:'F03'}});
   const result={id:changed.id,version:changed.version};
   await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,cmd.id,encodeReceipt('guardian_user_bindings',result)]);
   await authority(c,request,guardian);return result;
  });}
 };
}
