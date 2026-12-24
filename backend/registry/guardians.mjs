import fs from 'node:fs';
import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {authorize,authorizeSchoolScoped,allowedPermission,scopeMatches} from '../access/policy.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';
import {setupInput} from '../setup/input.mjs';
import {quota} from '../setup/capabilities.mjs';
import {ordinaryPolicy} from '../setup/ordinary-policy.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
const tables=JSON.parse(fs.readFileSync(new URL('../../planning/contracts/field-policy.json',import.meta.url))).tables;
const fields=table=>tables.find(t=>t.table===table).fields;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=(code='VALIDATION_FAILED',status=422)=>{throw new AuthError(code,status);};
const empty={schools:[],live_schools:[],identity_in_use:false};
export {can as guardianStaffCan,sources as guardianStaffSources};
function validate(tenant,id){if(!uuid.test(tenant)||id!==undefined&&!uuid.test(id))fail();}
async function stateFor(c,who,token,tenant){
 await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
 const state=await setupAuthority(c,token,tenant);if(state.who.user_id!==who.user_id)fail('UNAUTHENTICATED',401);
 await c.query('SELECT app.lock_activation_authority($1,$2)',[tenant,state.who.membership_id]);return state;
}
async function sources(c,tenant,id){return(await c.query('SELECT app.guardian_staff_sources($1,$2) AS source',[tenant,id])).rows[0].source||empty;}
async function get(c,tenant,id,lock=false){return(await c.query('SELECT to_jsonb(g) AS record FROM app.guardians g WHERE tenant_id=$1 AND id=$2'+(lock?' FOR UPDATE':''),[tenant,id])).rows[0]?.record;}
// A shared identity/contact affects every related school. Retained/pending school
// denials still win; only actual current verified links may supply an allow.
// Organisation-wide guardians (no school link) and all writes use the plain authorizer,
// so password-only (basic) sessions can read and save them. School-linked guardians stay school-scoped.
function can(state,tenant,action,row,source,{personal=false,contacts=false,school=null}={}){
 const write=['create','edit'].includes(action),permission='guardians.'+action;
 const authorizeFor=write||!source.live_schools.length?authorize:authorizeSchoolScoped;
 const required=['guardians.view',permission,...(personal?['guardians.view.personal']:[]),...(contacts?['guardian_contacts.view.personal']:[])];
 const denyResources=[{tenant_id:tenant},...source.schools.map(s=>({tenant_id:tenant,school_id:s}))];
 if(state.bindings.some(b=>denyResources.some(r=>scopeMatches(b,r))&&required.some(k=>b.effects[k]==='deny')))return false;
 const resources=write?[{tenant_id:tenant}]:[{tenant_id:tenant},...source.live_schools.filter(s=>!school||school===s).map(s=>({tenant_id:tenant,school_id:s}))];
 return resources.some(resource=>{
  if(!state.grants.some(g=>g.key==='students.guardians.view'&&(g.school_id===null||g.school_id===resource.school_id)))return false;
  const args={permission,fieldPermission:'guardians.view',resource,capability:'students.guardians.'+action,grants:state.grants,authLevel:state.who.auth_level,relationship:true,workflow:true,policy:true,operationReady:true};
  if(!authorizeFor(state.bindings,args))return false;
  const eligible=state.bindings.filter(b=>(!write||b.kind==='organisation')&&required.every(k=>allowedPermission(b,k))&&(!personal||row.contact_visibility!=='restricted'||b.template_key==='safeguarding_reviewer'));
  return authorizeFor(eligible,args);
 });
}
async function project(state,tenant,row,source,action,school){
 const clear=can(state,tenant,action,row,source,{personal:true,school});
 const result={};for(const f of fields('guardians'))if(f.classification!=='personal'||clear)result[f.name]=row[f.name];
 result.scope_school_ids=source.live_schools.filter(s=>can(state,tenant,action,row,{...source,live_schools:[s]},{school:s}));return result;
}
/** Ordinary guardian collection uses the fixed MVP profile; entitlement, role and scope gate access. */
function policy(){
 return ordinaryPolicy('registry.guardians').profile;
}
function contactKey(row){const value=row.value.trim();return canonical([row.kind,row.purpose,row.kind==='email'?value.toLowerCase():value]);}
function normalizeContact(row){
 if(row.channel_allowed!==false)fail('DEPENDENT_CHANGE_REQUIRED',409);
 const result={...row,value:row.value.trim()};
 if(row.kind==='email'){
  if(result.value.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(result.value))fail();
  const at=result.value.lastIndexOf('@');result.value=result.value.slice(0,at)+'@'+result.value.slice(at+1).toLowerCase();
 }
 if(row.kind==='phone'&&!/^\+[1-9][0-9]{6,14}$/.test(result.value))fail();return result;
}
export function guardianQuery(tenant,params,{contacts=false}={}){
 validate(tenant);const allowed=contacts?['limit','cursor']:['limit','cursor','q','status','school_id'];
 for(const key of params.keys())if(!allowed.includes(key)||params.getAll(key).length!==1)fail();
 const limit=params.has('limit')?Number(params.get('limit')):50,q=params.get('q')||'',status=params.get('status')||'',school=params.get('school_id')||null;
 if(!Number.isInteger(limit)||limit<1||limit>100||!q.isWellFormed()||[...q].length>100||/[\u0000-\u001f\u007f]/u.test(q)||status&&!['active','ended'].includes(status)||params.has('school_id')&&!uuid.test(school))fail();
 return{limit,q,status,school,cursor:params.get('cursor')};
}
function page(filter,fingerprint,rows){
 let after=null;if(filter.cursor!==null&&filter.cursor!==undefined){try{if(!filter.cursor||filter.cursor.length>1000||!/^[A-Za-z0-9_-]+$/.test(filter.cursor))throw Error();const cur=JSON.parse(Buffer.from(filter.cursor,'base64url').toString('utf8'));if(Object.keys(cur).length!==2||cur.f!==fingerprint||!uuid.test(cur.id))throw Error();after=cur.id;}catch{fail();}}
 const remaining=rows.filter(r=>!after||r.id>after).slice(filter.offset??0),items=remaining.slice(0,filter.limit);
 return{items,next_cursor:remaining.length>filter.limit?Buffer.from(JSON.stringify({f:fingerprint,id:items.at(-1).id})).toString('base64url'):null};
}
/**
 * Read bounded batches until one authorised page and its lookahead are known.
 * The cursor is only a position. Recheck every row on every request.
 */
export async function guardianDirectoryPage(state,tenant,resource,filter,read,visible,projectRow){
 const fingerprint=hash(canonical({tenant,resource,actor:state.who.membership_id,q:filter.q,status:filter.status,school:filter.school})).toString('hex');
 let after=null,skip=filter.offset??0;
 if(filter.cursor!=null){
  try{
   if(!/^[A-Za-z0-9_-]{1,1000}$/.test(filter.cursor))throw Error();
   const cur=JSON.parse(Buffer.from(filter.cursor,'base64url').toString('utf8'));
   if(Object.keys(cur).length!==2||cur.f!==fingerprint||!uuid.test(cur.id))throw Error();
   after=cur.id;
  }catch{fail();}
 }
 const items=[];
 for(;;){
  const limit=Math.min(200,Math.max(50,skip+filter.limit+1));
  const rows=await read(after,limit);
  for(const row of rows){
   after=row.record.id;
   if(!visible(row))continue;
   if(skip){skip--;continue;}
   if(items.length===filter.limit)return{items,next_cursor:Buffer.from(JSON.stringify({f:fingerprint,id:items.at(-1).id})).toString('base64url')};
   items.push(await projectRow(row));
  }
  if(rows.length<limit)return{items,next_cursor:null};
 }
}
export async function guardianRead(c,who,{token,tenant,id,query,contacts=false}){
 validate(tenant,id);const state=await stateFor(c,who,token,tenant);
 if(id){
  const row=await get(c,tenant,id);if(!row)fail('NOT_FOUND',404);const source=await sources(c,tenant,id);
  if(!can(state,tenant,'view',row,source))fail('NOT_FOUND',404);
  if(!contacts)return project(state,tenant,row,source,'view');
  const clear=can(state,tenant,'view',row,source,{personal:true,contacts:true}),filter=query||guardianQuery(tenant,new URLSearchParams(),{contacts:true});
  const rows=(await c.query('SELECT to_jsonb(c) AS record FROM app.guardian_contacts c WHERE tenant_id=$1 AND guardian_id=$2 ORDER BY id LIMIT 1001',[tenant,id])).rows.map(r=>r.record);
  if(rows.length>1000)fail('CONFLICT',409);
  const projected=rows.map(r=>Object.fromEntries(fields('guardian_contacts').filter(f=>f.classification!=='personal'||clear).map(f=>[f.name,r[f.name]])));
  return page(filter,hash(canonical({tenant,actor:state.who.membership_id,id,clear})).toString('hex'),projected);
 }
 const filter=query||guardianQuery(tenant,new URLSearchParams());
 const candidates=filter.school?[filter.school]:[null,...state.bindings.filter(b=>b.kind==='school').map(b=>b.school_id)];
 /** Empty searches must still require a valid list binding. */
 function permitted(personal){
  return candidates.some(s=>can(state,tenant,'list',{},s?{...empty,schools:[s],live_schools:[s]}:empty,{personal,school:filter.school}));
 }
 let visible=false,privateAccess=false;
 const result=await guardianDirectoryPage(state,tenant,'guardians',filter,async(after,limit)=>{
  const {rows}=await c.query(`SELECT to_jsonb(g) AS record,app.guardian_staff_sources($1,g.id) AS source FROM (
   SELECT * FROM app.guardians WHERE tenant_id=$1 AND ($2::uuid IS NULL OR id>$2)
    AND ($3='' OR status=$3) AND ($4='' OR strpos(lower(legal_name),lower($4))>0)
    AND ($5::uuid[] IS NULL OR id=ANY($5)) ORDER BY id LIMIT $6
  ) g ORDER BY g.id`,[tenant,after,filter.status,filter.q,filter.ids??null,limit]);
  return rows;
 },({record,source})=>{
  if(!source||filter.school&&!source.live_schools.includes(filter.school)||!can(state,tenant,'list',record,source,{school:filter.school}))return false;
  visible=true;
  if(!filter.q)return true;
  if(!can(state,tenant,'list',record,source,{school:filter.school,personal:true}))return false;
  privateAccess=true;
  return true;
 },({record,source})=>project(state,tenant,record,source,'list',filter.school));
 if(!visible&&!permitted(false))fail(filter.school?'NOT_FOUND':'FORBIDDEN',filter.school?404:403);
 if(filter.q&&!privateAccess&&!permitted(true))fail('FORBIDDEN',403);
 return result;
}
export async function guardianWrite(c,who,settings,{token,tenant,action,id,body,key,version,correlationId}){
 validate(tenant,id);body=setupInput('guardians',action,body);
 if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||action==='edit'&&(!id||!Number.isInteger(version)||version<1))fail();
 const children=(body.children?.guardian_contacts||[]).map(normalizeContact);delete body.children;
 if(!Object.keys(body).length&&!children.length)fail();
 let state=await stateFor(c,who,token,tenant);if(state.who.organisation_status==='restricted')fail('FORBIDDEN',403);
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([tenant,who.user_id,'guardians',action,key])]);
 const digest=hash(canonical({table:'guardians',action,id:id||null,body,children,version:version||null})),operation='guardians.'+action;
 const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[tenant,who.user_id,operation,key])).rows[0];
 if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
 let row=id||previous?.result_resource_id?await get(c,tenant,previous?.result_resource_id||id,true):null;if((id||previous)&&!row)fail('NOT_FOUND',404);
 const source=row?await sources(c,tenant,row.id):empty;
 if(!can(state,tenant,action,row||body,source,{personal:true,contacts:children.length>0}))fail('NOT_FOUND',404);
 const approved=await policy(c,state,tenant);
 for(const child of children)if(!approved.contact_kinds.includes(child.kind)||!approved.contact_purposes.includes(child.purpose))fail('POLICY_NOT_APPROVED',409);
 if(previous)return decodeReceipt(previous,'guardians',row);
 if(row&&row.version!==version)fail('VERSION_MISMATCH',412);if(row?.status==='ended')fail('INVALID_TRANSITION',409);
 if(row&&Object.hasOwn(body,'contact_visibility')){if(body.contact_visibility!==row.contact_visibility)fail('DEPENDENT_CHANGE_REQUIRED',409);delete body.contact_visibility;}
 const changed=Object.keys(body).filter(k=>!row||row[k]!==body[k]);
 if(row&&changed.includes('legal_name')&&source.identity_in_use)fail('DEPENDENT_CHANGE_REQUIRED',409);
 // The locked tenant registry root serializes appends; contacts deliberately
 // have no UPDATE privilege, which SELECT FOR UPDATE would otherwise require.
 const existing=row?(await c.query('SELECT kind,value,purpose,is_primary FROM app.guardian_contacts WHERE tenant_id=$1 AND guardian_id=$2 ORDER BY id LIMIT 1001',[tenant,row.id])).rows:[];
 if(children.length&&existing.length+children.length>approved.max_contacts)fail('CAPACITY_EXCEEDED',409);
 const keys=new Set(existing.map(contactKey)),primary=new Set(existing.filter(r=>r.is_primary).map(r=>canonical([r.kind,r.purpose])));
 for(const child of children){const k=contactKey(child),p=canonical([child.kind,child.purpose]);if(keys.has(k)||child.is_primary&&primary.has(p))fail('CONFLICT',409);keys.add(k);if(child.is_primary)primary.add(p);}
 if(action==='create'){
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',['guardian-count:'+tenant]);
  const count=(await c.query('SELECT count(*)::int AS n FROM app.guardians WHERE tenant_id=$1',[tenant])).rows[0].n;
  if(count>=1000||!state.grants.some(g=>g.key==='students.guardians.create'&&g.school_id===null&&count<quota(g).limit))fail('CAPACITY_EXCEEDED',409);
 }
 const before=row?.version||0,command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES ($1,$2,$3,$4,$5,'claimed',clock_timestamp()) RETURNING id",[tenant,who.user_id,operation,key,digest])).rows[0].id;
 if(action==='create'){const cols=['tenant_id',...Object.keys(body)],values=[tenant,...Object.values(body)];row=(await c.query('INSERT INTO app.guardians('+cols.join(',')+') VALUES ('+values.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING to_jsonb(guardians) AS record',values)).rows[0].record;}
 else if(changed.length||children.length)row=(await c.query('UPDATE app.guardians SET '+changed.map((k,i)=>k+'=$'+(i+3)+',').join('')+'version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING to_jsonb(guardians) AS record',[tenant,id,...changed.map(k=>body[k])])).rows[0].record;
 for(const child of children){
  const contact=(await c.query('INSERT INTO app.guardian_contacts(tenant_id,guardian_id,kind,value,purpose,is_primary,channel_allowed) VALUES ($1,$2,$3,$4,$5,$6,false) RETURNING to_jsonb(guardian_contacts) AS record',[tenant,row.id,child.kind,child.value,child.purpose,child.is_primary])).rows[0].record;
  await setupHistory(c,settings,{tenant,user:who.user_id,table:'guardian_contacts',action:'create',row:contact,before:0,fields:Object.keys(child),correlationId,resource:{tenant_id:tenant},descriptor:{owner:'students',module:'F03'}});
 }
 if(action==='create'||changed.length||children.length)await setupHistory(c,settings,{tenant,user:who.user_id,table:'guardians',action,row,before,fields:[...changed,...(children.length?['guardian_contacts']:[])],correlationId,resource:{tenant_id:tenant}});
 state=await stateFor(c,who,token,tenant);if(state.who.organisation_status==='restricted'||!can(state,tenant,action,row,await sources(c,tenant,row.id),{personal:true,contacts:children.length>0}))fail('FORBIDDEN',403);await policy(c,state,tenant);
 const receipt={id:row.id,version:row.version};await c.query("UPDATE app.command_requests SET status='completed',result_resource_type='guardians',result_resource_id=$3,safe_result=$4,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[tenant,command,row.id,encodeReceipt('guardians',receipt)]);return receipt;
}
