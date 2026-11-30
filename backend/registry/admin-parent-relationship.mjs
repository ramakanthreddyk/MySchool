import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';
import {guardianLinkCan,guardianLinkSource} from './guardian-links.mjs';
import {guardianStaffSources} from './guardians.mjs';
import {encodeReceipt} from '../commands/receipts.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=(code='VALIDATION_FAILED',status=422)=>{throw new AuthError(code,status);};

/** Use the same scoped student and guardian authority as ordinary link creation. */
async function authorised(c,request,id){
 if(!uuid.test(request.tenant)||!uuid.test(id))fail();
 const state=await setupAuthority(c,request.token,request.tenant);
 await c.query('SELECT app.lock_activation_authority($1,$2)',[request.tenant,state.who.membership_id]);
 const data=await guardianLinkSource(c,request.tenant,id);
 if(!data||state.who.organisation_status!=='active')fail('NOT_FOUND',404);
 const source=await guardianStaffSources(c,request.tenant,data.record.guardian_id);
 if(!guardianLinkCan(state,request.tenant,'create',data,source,true)||
  !state.bindings.some(b=>b.template_key==='owner'&&b.kind==='organisation'&&guardianLinkCan({...state,bindings:[b]},request.tenant,'create',data,source,true)))fail('NOT_FOUND',404);
 return{state,data};
}

/** Expose issued Parent accounts and any current Admin approval for one scoped link. */
export function adminParentRelationshipService({store,settings}){
 return{
  async context(request,id){return store.tenantTx(request.tenant,async c=>{
   await authorised(c,request,id);
   return(await c.query('SELECT app.school_parent_relationship_context($1,$2,$3) AS result',[request.token,request.tenant,id])).rows[0].result;
  });},
  /** Confirm or revoke a relationship with a version-pinned attributed command and audit. */
  async decide(request,id,decision,body,{key,version}){return store.tenantTx(request.tenant,async c=>{
   if(!['confirm','revoke'].includes(decision)||!body||Array.isArray(body)||body.confirm!==true||
    typeof body.reason!=='string'||!body.reason.trim()||!body.reason.isWellFormed()||[...body.reason].length>1000||/[\u0000-\u001f\u007f]/.test(body.reason)||
    typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!Number.isInteger(version)||version<1||
    (decision==='confirm'?(Object.keys(body).length!==3||!uuid.test(body.parent_membership_id)):Object.keys(body).length!==2))fail();
   const {state,data}=await authorised(c,request,id);
   const parent=decision==='confirm'?body.parent_membership_id:null;
   const operation='guardian_admin_approvals.'+decision,digest=hash(canonical({id,decision,body,version}));
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,state.who.user_id,operation,key])]);
   const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[request.tenant,state.who.user_id,operation,key])).rows[0];
   if(previous){if(!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);const current=(await c.query('SELECT app.school_parent_relationship_context($1,$2,$3) AS result',[request.token,request.tenant,id])).rows[0].result?.approval;if(!current||current.status!==(decision==='confirm'?'active':'revoked'))fail('CONFLICT',409);return current;}
   const intent={schema_version:1,kind:'snapshot',entries:[
    {key:'target_id',value_type:'uuid',uuid:id},
    {key:'expected_version',value_type:'decimal',decimal:String(version)},
    {key:'actor_membership_id',value_type:'uuid',uuid:state.who.membership_id},
    {key:'reason',value_type:'text',text:body.reason},
    ...(parent?[{key:'parent_membership_id',value_type:'uuid',uuid:parent}]:[])
   ]};
   const command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES($1,$2,$3,$4,$5,'claimed','guardian_links',$6,$7,clock_timestamp()) RETURNING id",[request.tenant,state.who.user_id,operation,key,digest,id,intent])).rows[0];
   await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,command.id,encodeReceipt('guardian_links',{id,version:data.record.version})]);
   const result=(await c.query('SELECT app.school_parent_relationship_decide($1,$2,$3,$4,$5,$6,$7) AS result',[request.token,request.tenant,id,parent,version,decision,command.id])).rows[0].result;
   await setupHistory(c,settings,{tenant:request.tenant,user:state.who.user_id,table:'guardian_admin_approvals',action:decision,row:result,before:decision==='confirm'?0:version,fields:decision==='confirm'?['student_id','guardian_id','parent_membership_id','relationship','status','approved_by_user_id','approved_at']:['status','revoked_by_user_id','revoked_at'],correlationId:request.correlationId,resource:{tenant_id:request.tenant,school_id:data.record.school_id},descriptor:{module:'F03',owner:'students'},auditOnly:true});
   return result;
  });}
 };
}
