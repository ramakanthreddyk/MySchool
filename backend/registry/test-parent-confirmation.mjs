import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';
import {guardianLinkCan,guardianLinkSource} from './guardian-links.mjs';
import {guardianStaffSources} from './guardians.mjs';
import {scopeMatches} from '../access/policy.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
import {testParentConfirmationEnabled,testParentContext} from '../config.mjs';

/** Reuse activate/revoke receipts, history and grants for the approved single-link test policy. */
export function testParentConfirmationService({store,settings,fallback=null}){
 return{...fallback,
  /** Confirm or revoke only the configured test link; all other actions keep their original owner. */
  async lifecycle(request,id,action,body,{key,version}){
   if(!testParentConfirmationEnabled()||id!==process.env.MYSCHOOL_TEST_PARENT_LINK_ID||!['activate','revoke'].includes(action)){
    if(!fallback?.lifecycle)throw new AuthError('UNAVAILABLE',503);
    return fallback.lifecycle(request,id,action,body,{key,version});
   }
   if(!body||Object.keys(body).length!==1||typeof body.reason!=='string'||!body.reason.trim()||!body.reason.isWellFormed()||[...body.reason].length>1000||/[\u0000-\u001f\u007f]/.test(body.reason)||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!Number.isInteger(version)||version<1)throw new AuthError('VALIDATION_FAILED',422);
   return store.tenantTx(request.tenant,async c=>{
    await testParentContext(c);
    const state=await setupAuthority(c,request.token,request.tenant);
    await c.query('SELECT app.lock_activation_authority($1,$2)',[request.tenant,state.who.membership_id]);
    const identity=(await c.query('SELECT * FROM app.current_session_identity($1)',[hash(request.token)])).rows[0];
    const data=await guardianLinkSource(c,request.tenant,id);
    if(identity?.username!==process.env.TEST_USERNAME_ORGADMIN||state.who.organisation_status!=='active'||!data)throw new AuthError('NOT_FOUND',404);
    const source=await guardianStaffSources(c,request.tenant,data.record.guardian_id);
    const resource={tenant_id:request.tenant,school_id:data.record.school_id};
    if(state.bindings.some(b=>scopeMatches(b,resource)&&b.effects['guardian_links.'+action]==='deny')||
     !guardianLinkCan(state,request.tenant,'create',data,source,true)||
     !state.bindings.some(b=>b.template_key==='owner'&&guardianLinkCan({...state,bindings:[b]},request.tenant,'create',data,source,true)))throw new AuthError('NOT_FOUND',404);
    const operation='guardian_links.'+action,digest=hash(canonical({id,action,body,version,policy:'test_orgadmin_confirmation_v1'}));
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,state.who.user_id,operation,key])]);
    const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[request.tenant,state.who.user_id,operation,key])).rows[0];
    if(previous){if(!Buffer.from(previous.request_hash).equals(digest))throw new AuthError('CONFLICT',409);return decodeReceipt(previous,'guardian_links',data.record);}
    const intent={schema_version:1,kind:'snapshot',entries:[
     {key:'policy',value_type:'text',text:'test_orgadmin_confirmation_v1'},
     {key:'target_id',value_type:'uuid',uuid:id},
     {key:'expected_version',value_type:'decimal',decimal:String(version)},
     {key:'actor_membership_id',value_type:'uuid',uuid:state.who.membership_id},
     {key:'reason',value_type:'text',text:body.reason}
    ]};
    const receipt={id,version:version+1};
    const command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES($1,$2,$3,$4,$5,'claimed','guardian_links',$6,$7,clock_timestamp()) RETURNING id",[request.tenant,state.who.user_id,operation,key,digest,id,intent])).rows[0];
    await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,command.id,encodeReceipt('guardian_links',receipt)]);
    const changed=(await c.query('SELECT app.test_parent_link_transition($1,$2,$3,$4,$5,$6,$7,$8) AS result',[request.token,request.tenant,id,version,action,command.id,process.env.TEST_USERNAME_ORGADMIN,process.env.TEST_USERNAME_PARENT])).rows[0].result;
    await setupHistory(c,settings,{tenant:request.tenant,user:state.who.user_id,table:'guardian_links',action,row:changed.link,before:version,fields:action==='activate'?['status','verified_by_user_id']:['status'],correlationId:request.correlationId,resource});
    for(const grant of changed.grants){
     const grantAction=action==='activate'?'grant':'revoke';
     if(grantAction==='grant'){
      const grantCommand=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES($1,$2,'guardian_access_grants.grant',$3,$4,'claimed','guardian_access_grants',$5,$6,clock_timestamp()) RETURNING id",[request.tenant,state.who.user_id,key,digest,grant.id,intent])).rows[0];
      await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,grantCommand.id,encodeReceipt('guardian_access_grants',{id:grant.id,version:grant.version})]);
     }
     await setupHistory(c,settings,{tenant:request.tenant,user:state.who.user_id,table:'guardian_access_grants',action:grantAction,row:grant,before:grantAction==='grant'?0:grant.version-1,fields:grantAction==='grant'?['allowed_purposes','restrictions','effective_from','effective_to']:['revoked_at','access_version'],correlationId:request.correlationId,resource,descriptor:{owner:'students',module:'F03'}});
    }
    return receipt;
   });
  }
 };
}
