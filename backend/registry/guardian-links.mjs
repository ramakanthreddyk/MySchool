import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {authorizeSchoolScoped,allowedPermission,scopeMatches} from '../access/policy.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';
import {setupInput} from '../setup/input.mjs';
import {quota} from '../setup/capabilities.mjs';
import {ordinaryPolicy} from '../setup/ordinary-policy.mjs';
import {studentCan} from './students.mjs';
import {guardianStaffCan,guardianStaffSources} from './guardians.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fields=['id','tenant_id','created_at','updated_at','version','student_id','guardian_id','relationship','status','effective_from','effective_to'];
const select="SELECT jsonb_build_object("+fields.map(k=>"'"+k+"',l."+k).join(',')+",'school_id',s.school_id) AS record,to_jsonb(s) AS student,to_jsonb(g) AS guardian,h.status AS school_status FROM app.guardian_links l JOIN app.students s ON s.tenant_id=l.tenant_id AND s.id=l.student_id JOIN app.guardians g ON g.tenant_id=l.tenant_id AND g.id=l.guardian_id JOIN app.schools h ON h.tenant_id=s.tenant_id AND h.id=s.school_id";
const fail=(code='VALIDATION_FAILED',status=422)=>{throw new AuthError(code,status);};
// Trusted evidence preparation reuses the actual parent projection and denial
// rules. Exporting these helpers does not release verification/status writes.
export {get as guardianLinkSource,can as guardianLinkCan};
function validate(tenant,id){if(!uuid.test(tenant)||id!==undefined&&!uuid.test(id))fail();}
async function stateFor(c,who,token,tenant){
 await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
 const state=await setupAuthority(c,token,tenant);if(state.who.user_id!==who.user_id)fail('UNAUTHENTICATED',401);
 await c.query('SELECT app.lock_activation_authority($1,$2)',[tenant,state.who.membership_id]);return state;
}
async function get(c,tenant,id,lock=false){return(await c.query(select+' WHERE l.tenant_id=$1 AND l.id=$2'+(lock?' FOR UPDATE OF l':''),[tenant,id])).rows[0];}
async function parents(c,tenant,body){
 const student=(await c.query('SELECT to_jsonb(s) AS record FROM app.students s WHERE tenant_id=$1 AND id=$2 FOR SHARE',[tenant,body.student_id])).rows[0]?.record;
 const guardian=(await c.query('SELECT to_jsonb(g) AS record FROM app.guardians g WHERE tenant_id=$1 AND id=$2 FOR SHARE',[tenant,body.guardian_id])).rows[0]?.record;
 if(!student||!guardian)fail('NOT_FOUND',404);
 const school=(await c.query('SELECT status FROM app.schools WHERE tenant_id=$1 AND id=$2 FOR SHARE',[tenant,student.school_id])).rows[0];
 if(!school)fail('NOT_FOUND',404);return{record:{...body,school_id:student.school_id},student,guardian,school_status:school.status};
}
function can(state,tenant,action,data,source,personal=false){
 const row=data.record,r={tenant_id:tenant,school_id:row.school_id};
 const args={permission:'guardian_links.'+action,fieldPermission:'guardian_links.view',resource:r,capability:'students.guardian_links.'+action,grants:state.grants,authLevel:state.who.auth_level,relationship:true,workflow:true,policy:true,operationReady:true};
 if(!state.grants.some(g=>g.key==='students.guardian_links.view'&&(g.school_id===null||g.school_id===r.school_id))||!authorizeSchoolScoped(state.bindings,args))return false;
 if(!personal)return true;
 if(state.bindings.some(b=>scopeMatches(b,r)&&b.effects['guardian_links.view.personal']==='deny'))return false;
 const write=['create','edit'].includes(action),parentActions=write?['view','list']:['view'];
 // The target is a deny resource even before insert; it never supplies a live allow.
 const actual={...source,schools:[...new Set([...source.schools,r.school_id])]};
 for(const a of parentActions)if(!studentCan(state,a,r,true)||!guardianStaffCan(state,tenant,a,data.guardian,actual,{personal:true,school:r.school_id}))return false;
 const required=['guardian_links.'+action,'guardian_links.view','guardian_links.view.personal','students.view','students.view.personal','guardians.view','guardians.view.personal',...(write?['students.list','guardians.list']:[])];
 return state.bindings.filter(b=>required.every(k=>allowedPermission(b,k))).some(b=>{
  const single={...state,bindings:[b]};
  return authorizeSchoolScoped([b],args)&&parentActions.every(a=>studentCan(single,a,r,true)&&guardianStaffCan(single,tenant,a,data.guardian,actual,{personal:true,school:r.school_id}));
 });
}
function project(state,tenant,action,data,source){
 const clear=can(state,tenant,action,data,source,true),row={...data.record};
 if(!clear){delete row.student_id;delete row.guardian_id;}
 // Evidence and verifier IDs are not selected by the runtime role at all.
 return row;
}
/** Ordinary guardian-link collection uses the fixed MVP profile; entitlement, role and scope gate access. */
function policy(){
 return ordinaryPolicy('registry.guardian_links').profile;
}
export function guardianLinkQuery(tenant,params){
 validate(tenant);for(const k of params.keys())if(!['limit','cursor','q','status','school_id'].includes(k)||params.getAll(k).length!==1)fail();
 const limit=params.has('limit')?Number(params.get('limit')):50,q=params.get('q')||'',status=params.get('status')||'',school=params.get('school_id')||null;
 if(!Number.isInteger(limit)||limit<1||limit>100||!q.isWellFormed()||[...q].length>100||/[\u0000-\u001f\u007f]/u.test(q)||status&&!['pending','verified','active','restricted','rejected','revoked','ended'].includes(status)||params.has('school_id')&&!uuid.test(school))fail();return{limit,q,status,school,cursor:params.get('cursor')};
}
export async function guardianLinkRead(c,who,{token,tenant,id,query}){
 validate(tenant,id);const state=await stateFor(c,who,token,tenant);
 if(id){const data=await get(c,tenant,id);if(!data||!can(state,tenant,'view',data))fail('NOT_FOUND',404);return project(state,tenant,'view',data,await guardianStaffSources(c,tenant,data.record.guardian_id));}
 const filter=query||guardianLinkQuery(tenant,new URLSearchParams());
 const rows=(await c.query(select+" WHERE l.tenant_id=$1 AND ($2::uuid IS NULL OR s.school_id=$2) AND ($3='' OR l.status=$3) AND ($4='' OR position(lower($4) in lower(l.relationship))>0) ORDER BY l.id LIMIT 1001",[tenant,filter.school,filter.status,filter.q])).rows;
 if(rows.length>1000)fail('CONFLICT',409);
 const candidates=filter.school?[filter.school]:[null,...state.bindings.filter(b=>b.kind==='school').map(b=>b.school_id)];
 const visible=rows.filter(d=>can(state,tenant,'list',d));
 if(!visible.length&&!candidates.some(s=>can(state,tenant,'list',{record:{school_id:s}})))fail(filter.school?'NOT_FOUND':'FORBIDDEN',filter.school?404:403);
 const items=[],cache=new Map();for(const data of visible){const guardian=data.record.guardian_id;if(!cache.has(guardian))cache.set(guardian,await guardianStaffSources(c,tenant,guardian));items.push(project(state,tenant,'list',data,cache.get(guardian)));}
 const fingerprint=hash(canonical({tenant,actor:state.who.membership_id,q:filter.q,status:filter.status,school:filter.school,visible:items.map(r=>[r.id,!!r.student_id])})).toString('hex');let after=null;
 if(filter.cursor!==null&&filter.cursor!==undefined){try{if(!filter.cursor||filter.cursor.length>1000||!/^[A-Za-z0-9_-]+$/.test(filter.cursor))throw Error();const cur=JSON.parse(Buffer.from(filter.cursor,'base64url').toString('utf8'));if(Object.keys(cur).length!==2||cur.f!==fingerprint||!uuid.test(cur.id))throw Error();after=cur.id;}catch{fail();}}
 const remaining=items.filter(r=>!after||r.id>after),page=remaining.slice(0,filter.limit);
 return{items:page,next_cursor:remaining.length>filter.limit?Buffer.from(JSON.stringify({f:fingerprint,id:page.at(-1).id})).toString('base64url'):null};
}
export async function guardianLinkWrite(c,who,settings,{token,tenant,action,id,body,key,version,correlationId}){
 validate(tenant,id);body=setupInput('guardian_links',action,body);
 if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||action==='edit'&&(!id||!Number.isInteger(version)||version<1))fail();
 if(body.authority_evidence_id!=null)fail('DEPENDENT_CHANGE_REQUIRED',409);delete body.authority_evidence_id;
 if(!Object.keys(body).length)fail();
 let state=await stateFor(c,who,token,tenant);if(state.who.organisation_status==='restricted')fail('FORBIDDEN',403);
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([tenant,who.user_id,'guardian_links',action,key])]);
 const digest=hash(canonical({table:'guardian_links',action,id:id||null,body,version:version||null})),operation='guardian_links.'+action;
 const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[tenant,who.user_id,operation,key])).rows[0];
 if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
 let data=id||previous?.result_resource_id?await get(c,tenant,previous?.result_resource_id||id,true):await parents(c,tenant,body);
 if(!data)fail('NOT_FOUND',404);let row=data.record;
 if(!can(state,tenant,action,data,await guardianStaffSources(c,tenant,row.guardian_id),true))fail('NOT_FOUND',404);
 const approved=await policy(c,state,tenant,row.school_id),proposed={...row,...body};
 if(!approved.school_states.includes(data.school_status)||data.guardian.status!=='active'||data.student.status==='merged')fail('INVALID_TRANSITION',409);
 if(!approved.relationships.includes(proposed.relationship))fail('POLICY_NOT_APPROVED',409);
 if(proposed.effective_to&&proposed.effective_to<proposed.effective_from)fail();
 if(previous)return decodeReceipt(previous,'guardian_links',row);
 if(action==='edit'){
  if(row.version!==version)fail('VERSION_MISMATCH',412);
  if(row.status!=='pending'||(await c.query('SELECT app.guardian_link_proof_retained($1,$2) AS retained',[tenant,row.id])).rows[0].retained)fail('DEPENDENT_CHANGE_REQUIRED',409);
  for(const field of ['student_id','guardian_id'])if(Object.hasOwn(body,field)){if(body[field]!==row[field])fail('DEPENDENT_CHANGE_REQUIRED',409);delete body[field];}
 }
 if(action==='create'){
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',['guardian-link-count:'+tenant]);
  const counts=(await c.query('SELECT count(*)::int AS n,count(*) FILTER (WHERE s.school_id=$2)::int AS school_n,count(*) FILTER (WHERE l.student_id=$3)::int AS student_n FROM app.guardian_links l JOIN app.students s ON s.tenant_id=l.tenant_id AND s.id=l.student_id WHERE l.tenant_id=$1',[tenant,row.school_id,row.student_id])).rows[0];
  if(counts.n>=1000||counts.student_n>=approved.max_links_per_student||!state.grants.some(g=>g.key==='students.guardian_links.create'&&(g.school_id===null||g.school_id===row.school_id)&&(g.school_id===null?counts.n:counts.school_n)<quota(g).limit))fail('CAPACITY_EXCEEDED',409);
 }
 const changed=Object.keys(body).filter(k=>action==='create'||row[k]!==body[k]),before=action==='create'?0:row.version;
 const command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES ($1,$2,$3,$4,$5,'claimed',clock_timestamp()) RETURNING id",[tenant,who.user_id,operation,key,digest])).rows[0].id;
 if(action==='create'){const cols=['tenant_id',...Object.keys(body)],values=[tenant,...Object.values(body)];row=(await c.query('INSERT INTO app.guardian_links('+cols.join(',')+') VALUES ('+values.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING id,version',values)).rows[0];}
 else if(changed.length)await c.query('UPDATE app.guardian_links SET '+changed.map((k,i)=>k+'=$'+(i+3)+',').join('')+'version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2',[tenant,id,...changed.map(k=>body[k])]);
 data=await get(c,tenant,row.id);row=data.record;
 if(action==='create'||changed.length)await setupHistory(c,settings,{tenant,user:who.user_id,table:'guardian_links',action,row,before,fields:changed,correlationId,resource:{tenant_id:tenant,school_id:row.school_id}});
 state=await stateFor(c,who,token,tenant);if(state.who.organisation_status==='restricted'||!can(state,tenant,action,data,await guardianStaffSources(c,tenant,row.guardian_id),true))fail('FORBIDDEN',403);await policy(c,state,tenant,row.school_id);
 const receipt={id:row.id,version:row.version};await c.query("UPDATE app.command_requests SET status='completed',result_resource_type='guardian_links',result_resource_id=$3,safe_result=$4,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[tenant,command,row.id,encodeReceipt('guardian_links',receipt)]);return receipt;
}
