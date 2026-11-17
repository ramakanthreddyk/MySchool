import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';
import {readCapabilities} from '../access/context.mjs';
import {readySetupGrants} from '../setup/capabilities.mjs';
import {authorize,allowedPermission,scopeMatches} from '../access/policy.mjs';
import {approvedScopedPolicy} from '../setup/activation.mjs';
import {guardianLinkSource,guardianLinkCan} from './guardian-links.mjs';
import {guardianStaffSources} from './guardians.mjs';
import {accountPrincipal} from '../objects/account-owner.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
import {uuid} from '../objects/errors.mjs';

const owner='guardian_access_grants',descriptor={owner:'students',module:'F03'};
export const guardianPurposes=['academic','attendance','communication','documents','care_summary'];
const fail=(code='VALIDATION_FAILED',status=422)=>{throw new AuthError(code,status);};
const reason=v=>typeof v==='string'&&v.trim()&&v.isWellFormed()&&[...v].length<=1000&&!/[\u0000-\u001f\u007f]/u.test(v);
const version=v=>Number.isInteger(v)&&v>0&&v<=2147483647;
export function purposeInput(action,body){
 const accountKey=Object.hasOwn(body||{},'guardian_binding_id')?'guardian_binding_id':'membership_id';
 const keys=action==='grant'?['reason','guardian_link_id',accountKey,'purposes','guardian_link_version','guardian_binding_version']:action==='revoke'?['reason']:[];
 if(!keys.length||!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k))||!reason(body.reason))fail();
 if(action==='grant'&&(!uuid(body.guardian_link_id)||!uuid(body[accountKey])||!version(body.guardian_link_version)||!version(body.guardian_binding_version)||!Array.isArray(body.purposes)||!body.purposes.length||body.purposes.length>5||new Set(body.purposes).size!==body.purposes.length||body.purposes.some(p=>!guardianPurposes.includes(p))))fail();
 return body;
}
export function purposeProfile(text){
 let p;try{p=JSON.parse(text);}catch{fail('POLICY_NOT_APPROVED',409);}
 const keys=['schema_version','profile','required_auth','purposes','review_days','maximum_days'];
 if(!p||Array.isArray(p)||Object.keys(p).length!==keys.length||keys.some(k=>!Object.hasOwn(p,k))||p.schema_version!==1||p.profile!=='guardian_purpose_grant_v1'||!['mfa','strong'].includes(p.required_auth)||!Array.isArray(p.purposes)||!p.purposes.length||p.purposes.length>5||new Set(p.purposes).size!==p.purposes.length||p.purposes.some(v=>!guardianPurposes.includes(v))||!Number.isInteger(p.review_days)||p.review_days<1||p.review_days>90||!Number.isInteger(p.maximum_days)||p.maximum_days<p.review_days||p.maximum_days>365)fail('POLICY_NOT_APPROVED',409);
 return p;
}
export function purposeCan(state,tenant,action,data,sources){
 const resource={tenant_id:tenant,school_id:data.record.school_id};
 const required=['guardian_access_grants.'+action,'guardian_access_grants.view','guardian_access_grants.view.restricted','guardians.view.account'];
 const resources=[resource,{tenant_id:tenant},...sources.schools.map(s=>({tenant_id:tenant,school_id:s}))];
 if(state.bindings.some(b=>resources.some(r=>scopeMatches(b,r))&&required.some(k=>b.effects[k]==='deny')))return false;
 const args={permission:required[0],fieldPermission:'guardian_access_grants.view',resource,capability:'students.guardian_access_grants.'+action,grants:state.grants,authLevel:state.who.auth_level,requiredAuth:'mfa',relationship:true,workflow:true,policy:true,operationReady:true};
 if(!authorize(state.bindings,args)||!state.grants.some(g=>g.key==='students.guardian_access_grants.view'&&(g.school_id===null||g.school_id===resource.school_id)))return false;
 // One organisation safeguarding binding must cover action, account field,
 // child/link personal access and the shared guardian's current denials.
 return state.bindings.some(b=>b.kind==='organisation'&&b.template_key==='safeguarding_reviewer'&&required.every(k=>allowedPermission(b,k))&&authorize([b],args)&&guardianLinkCan({...state,bindings:[b]},tenant,'view',data,sources,true))&&guardianLinkCan(state,tenant,'view',data,sources,true);
}

export function purposeGrantService({tx,settings}){
 async function authority(c,request,linkId,action){
  const state=await setupAuthority(c,request.token,request.tenant);
  await c.query('SELECT app.lock_activation_authority($1,$2)',[request.tenant,state.who.membership_id]);
  if(state.who.organisation_status!=='active'||!['mfa','strong'].includes(state.who.auth_level))fail('NOT_FOUND',404);
  state.grants=readySetupGrants(await readCapabilities(c,request.tenant,{current:true}),{additional:['grant','revoke','view'].map(a=>'students.guardian_access_grants.'+a)});
  const data=await guardianLinkSource(c,request.tenant,linkId);if(!data)fail('NOT_FOUND',404);
  const sources=await guardianStaffSources(c,request.tenant,data.record.guardian_id);
  if(!purposeCan(state,request.tenant,action,data,sources))fail('NOT_FOUND',404);
  await accountPrincipal(c,request.tenant,owner+'.'+action,'students.guardian_access_grants.'+action);
  const policy=await approvedScopedPolicy(c,state,request.tenant,data.record.school_id,{key:'registry.guardian_purpose',decision:'D11',parse:purposeProfile});
  if(policy.profile.required_auth==='strong'&&state.who.auth_level!=='strong')fail('FORBIDDEN',403);
  if(policy.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[request.tenant,policy.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);
  return{state,data,policy};
 }
 async function source(c,request,body,auth){
  // Proof must come from the independent account binding owner, never a
  // matching email, an arbitrary membership or the staff request itself.
  const s=(await c.query('SELECT app.guardian_purpose_account_source($1,$2,$3,$4,$5) AS source',[request.tenant,body.membership_id,body.guardian_link_id,auth.policy.profile.maximum_days,auth.policy.profile.review_days])).rows[0].source;
  if(!s)fail('PREREQUISITES_NOT_MET',409);
  if(s.user_id===auth.state.who.user_id)fail('INDEPENDENT_REVIEW_REQUIRED',403);
  if(auth.data.record.version!==body.guardian_link_version||s.version!==body.guardian_binding_version)fail('VERSION_MISMATCH',412);
  if(body.purposes.some(p=>!auth.policy.profile.purposes.includes(p)))fail('POLICY_NOT_APPROVED',409);
  if(new Date(s.ends_at).getTime()<=new Date(s.starts_at).getTime()+30000)fail('PREREQUISITES_NOT_MET',409);
  return s;
 }
 return{async context(request,link){
  if(!uuid(request.tenant)||!uuid(link))fail();
  return tx(request.tenant,async c=>{
   const auth=await authority(c,request,link,'view');
   const rows=(await c.query('SELECT app.guardian_purpose_context_source($1,$2) AS source',[request.tenant,link])).rows[0].source;
   if(rows.accounts.length>100||rows.grants.length>100)fail('CAPACITY_EXCEEDED',409);
   const accounts=[];
   for(const a of rows.accounts){
    try{await source(c,request,{guardian_link_id:link,membership_id:a.membership_id,guardian_link_version:auth.data.record.version,guardian_binding_version:a.version,purposes:[]},auth);accounts.push({binding_id:a.id,version:a.version,account_label:a.account_label});}
    catch(e){if(!(e instanceof AuthError)||!['PREREQUISITES_NOT_MET','INDEPENDENT_REVIEW_REQUIRED','VERSION_MISMATCH'].includes(e.code))throw e;}
   }
   const permitted=async action=>{if(!purposeCan(auth.state,request.tenant,action,auth.data,await guardianStaffSources(c,request.tenant,auth.data.record.guardian_id)))return false;try{await accountPrincipal(c,request.tenant,owner+'.'+action,'students.guardian_access_grants.'+action);return true;}catch(e){if(e instanceof AuthError&&[403,404,503].includes(e.status))return false;throw e;}};
   return{guardian_link_id:link,guardian_link_version:auth.data.record.version,allowed_purposes:[...auth.policy.profile.purposes],accounts,grants:rows.grants.map(g=>({id:g.id,version:g.version,account_label:g.account_label,purposes:g.allowed_purposes.entries.filter(e=>e.boolean===true).map(e=>e.key),effective_from:g.effective_from,effective_to:g.effective_to,revoked:g.revoked_at!==null})),can_grant:await permitted('grant'),can_revoke:await permitted('revoke')};
  });
 },async command(request,action,id,body,{key,version:expected}={}){
  if(!uuid(request.tenant)||action==='revoke'&&!uuid(id)||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||action==='revoke'&&!version(expected)||action==='grant'&&expected!==undefined)fail();
  purposeInput(action,body);
  return tx(request.tenant,async c=>{
   // The existing registry graph lock serializes source and overlapping grants.
   await c.query('SELECT app.lock_guardian_purpose_sources($1,$2,$3)',[request.tenant,action==='grant'?body.guardian_link_id:null,action==='grant'?body.membership_id:null]);
   let resolved=body;
   if(action==='grant'&&body.guardian_binding_id){
    const binding=(await c.query('SELECT b.membership_id FROM app.guardian_user_bindings b JOIN app.guardian_links l ON l.tenant_id=b.tenant_id AND l.guardian_id=b.guardian_id WHERE b.tenant_id=$1 AND b.id=$2 AND l.id=$3',[request.tenant,body.guardian_binding_id,body.guardian_link_id])).rows[0];
    if(!binding)fail('NOT_FOUND',404);resolved={...body,membership_id:binding.membership_id};
    await c.query('SELECT app.lock_guardian_purpose_sources($1,$2,$3)',[request.tenant,body.guardian_link_id,binding.membership_id]);
   }
   let row=action==='revoke'?(await c.query('SELECT * FROM app.guardian_access_grants WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0]:null;
   if(action==='revoke'&&!row)fail('NOT_FOUND',404);
   const link=action==='grant'?body.guardian_link_id:row.guardian_link_id;
   const auth=await authority(c,request,link,action),user=auth.state.who.user_id,operation=owner+'.'+action;
   const digest=hash(canonical({action,id:id||null,body,version:expected??null}));
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,user,operation,key])]);
   const prior=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[request.tenant,user,operation,key])).rows[0];
   if(prior&&!Buffer.from(prior.request_hash).equals(digest))fail('CONFLICT',409);
   const pins=[['verification_policy_id','uuid',auth.policy.id],['verification_policy_version','decimal',String(auth.policy.version)],['verification_policy_hash','text',auth.policy.digest],['verification_binding_id','uuid',auth.policy.binding_id]];
   const account=action==='grant'?await source(c,request,resolved,auth):null;
   if(prior){
    if(pins.some(([k,t,v])=>prior.request_payload?.entries?.filter(e=>e.key===k&&e.value_type===t&&e[t]===v).length!==1))fail('POLICY_CHANGED',409);
    row=(await c.query('SELECT * FROM app.guardian_access_grants WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,prior.result_resource_id])).rows[0];
    if(!row||row.guardian_link_id!==link||action==='grant'&&(row.revoked_at||row.membership_id!==resolved.membership_id)||action==='revoke'&&!row.revoked_at)fail('CONFLICT',409);
    return decodeReceipt(prior,owner,row);
   }
   if(action==='revoke'&&row.version!==expected)fail('VERSION_MISMATCH',412);
   if(action==='revoke'&&row.revoked_at)fail('INVALID_TRANSITION',409);
   const before=row?.version||0;
   const intent={schema_version:1,kind:'snapshot',entries:[{key:'reason',value_type:'text',text:body.reason},{key:'actor_membership_id',value_type:'uuid',uuid:auth.state.who.membership_id},...pins.map(([key,value_type,v])=>({key,value_type,[value_type]:v}))]};
   if(action==='grant'){
    const manifest=entries=>({schema_version:1,kind:'manifest',entries});
    row=(await c.query(`INSERT INTO app.guardian_access_grants(tenant_id,guardian_link_id,membership_id,allowed_purposes,restrictions,access_version,effective_from,effective_to)
     VALUES($1,$2,$3,$4,$5,1,$6,$7) RETURNING *`,[request.tenant,link,resolved.membership_id,manifest(body.purposes.map(key=>({key,value_type:'boolean',boolean:true}))),manifest([{key:'review_on',value_type:'date',date:account.review_on}]),account.starts_at,account.ends_at])).rows[0];
   }
   intent.entries.push({key:'target_id',value_type:'uuid',uuid:row.id},{key:'expected_version',value_type:'decimal',decimal:String(expected||1)});
   const cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES($1,$2,$3,$4,$5,'claimed',$6,$7,$8,clock_timestamp()) RETURNING id",[request.tenant,user,operation,key,digest,owner,row.id,intent])).rows[0];
   if(action==='revoke')row=(await c.query('UPDATE app.guardian_access_grants SET revoked_at=clock_timestamp(),access_version=access_version+1,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 AND version=$3 RETURNING *',[request.tenant,id,expected])).rows[0];
   if(!row)fail('VERSION_MISMATCH',412);
   await setupHistory(c,settings,{tenant:request.tenant,user,table:owner,action,row,before,fields:action==='grant'?['allowed_purposes','restrictions','effective_from','effective_to']:['revoked_at','access_version'],correlationId:request.correlationId,resource:{tenant_id:request.tenant,school_id:auth.data.record.school_id},descriptor});
   const result={id:row.id,version:row.version};
   await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,cmd.id,encodeReceipt(owner,result)]);
   const final=await authority(c,request,link,action);
   if(final.policy.id!==auth.policy.id||final.policy.version!==auth.policy.version||final.policy.digest!==auth.policy.digest)fail('POLICY_CHANGED',409);
   return result;
  });
 }};
}
