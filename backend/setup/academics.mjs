import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupAuthority,setupCan,setupHistory} from './service.mjs';
import {setupInput} from './input.mjs';
import {academicSetupResources,setupDescriptors,capabilityKey} from './catalogue.mjs';
import {quota} from './capabilities.mjs';
import {ordinaryPolicy} from './ordinary-policy.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=(code='VALIDATION_FAILED',status=422)=>{throw new AuthError(code,status);};
const resource=(tenant,row)=>({tenant_id:tenant,school_id:row.school_id,campus_id:row.campus_id});
const receipt=row=>({id:row.id,version:row.version});
function validate(table,tenant,id){if(!academicSetupResources.includes(table)||!uuid.test(tenant)||id!==undefined&&!uuid.test(id))fail();}
async function stateFor(c,who,token,tenant){
 await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
 const state=await setupAuthority(c,token,tenant);if(state.who.user_id!==who.user_id)fail('UNAUTHENTICATED',401);
 await c.query('SELECT app.lock_activation_authority($1,$2)',[tenant,state.who.membership_id]);return state;
}
function select(table){return table==='sections'?{from:'app.sections r JOIN app.programmes p ON p.tenant_id=r.tenant_id AND p.id=r.programme_id',extra:',p.school_id',school:'p.school_id'}:{from:'app.'+table+' r',extra:'',school:'r.school_id'};}
async function get(c,table,tenant,id,lock=false){const sql=select(table);return(await c.query('SELECT to_jsonb(r) AS record'+sql.extra+' FROM '+sql.from+' WHERE r.tenant_id=$1 AND r.id=$2'+(lock?' FOR UPDATE OF r':''),[tenant,id])).rows.map(r=>({...r.record,...(table==='sections'?{school_id:r.school_id}:{})}))[0];}
// Ordinary school setup uses the fixed placement profile; no per-school approval row is required.
function policy(){return ordinaryPolicy('academics.placement_setup');}
async function parent(c,state,tenant,table,id,{write=false}={}){
 if(!uuid.test(id))fail();
 // Table names are exclusively the fixed source-owner names below.
 const row=(await c.query('SELECT to_jsonb(p) AS record FROM app.'+table+' p WHERE tenant_id=$1 AND id=$2 FOR SHARE',[tenant,id])).rows[0]?.record;
 const source=row?{...resource(tenant,row),...(table==='campuses'?{campus_id:row.id}:{})}:null;
 if(!row||!setupCan(state,table,'view',source)||write&&!setupCan(state,table,'list',source))fail('NOT_FOUND',404);return row;
}
async function relations(c,state,tenant,table,row,approved){
 let school=row.school_id;
 if(table==='grades'){
  const p=await parent(c,state,tenant,'programmes',row.programme_id,{write:true});
  if(p.school_id!==school||p.status!=='active')fail('INVALID_TRANSITION',409);
 }
 if(table==='sections'){
  const p=await parent(c,state,tenant,'programmes',row.programme_id,{write:true}),g=await parent(c,state,tenant,'grades',row.grade_id,{write:true}),y=await parent(c,state,tenant,'academic_years',row.academic_year_id,{write:true}),campus=await parent(c,state,tenant,'campuses',row.campus_id,{write:true});
  school=p.school_id;
  if(g.programme_id!==p.id||[g.school_id,y.school_id,campus.school_id].some(s=>s!==school))fail();
  if(p.status!=='active'||g.status!=='active'||!['draft','active'].includes(y.status)||campus.status!=='active')fail('INVALID_TRANSITION',409);
  if(row.status==='active'&&y.status!=='active')fail('PREREQUISITES_NOT_MET',409);
  if(!Number.isInteger(row.capacity)||row.capacity<1||row.capacity>approved.max_section_capacity)fail('CAPACITY_EXCEEDED',409);
 }
 const s=(await c.query('SELECT id,status FROM app.schools WHERE tenant_id=$1 AND id=$2 FOR SHARE',[tenant,school])).rows[0];
 if(table==='sections'&&row.status==='active'&&s?.status!=='active')fail('PREREQUISITES_NOT_MET',409);
 if(!s||!approved.school_states.includes(s.status))fail('INVALID_TRANSITION',409);
 return{...row,school_id:school};
}
function project(state,tenant,table,row){
 const result={...row};
 for(const [field,target] of table==='grades'?[['programme_id','programmes']]:table==='sections'?[['programme_id','programmes'],['grade_id','grades'],['academic_year_id','academic_years'],['campus_id','campuses']]:[]){
  // The record owner authorizes the metadata row; parent labels/IDs additionally
  // require their current source view. Parent services authorize label requests.
  if(!setupCan(state,target,'view',{tenant_id:tenant,school_id:row.school_id,...(target==='campuses'?{campus_id:row.campus_id}:{})}))delete result[field];
 }
 return result;
}
export function academicSetupQuery(table,tenant,params){
 validate(table,tenant);const allowed=['limit','cursor','q','status','school_id',...(['grades','sections'].includes(table)?['programme_id']:[]),...(table==='sections'?['grade_id','academic_year_id']:[])];
 for(const key of params.keys())if(!allowed.includes(key)||params.getAll(key).length!==1)fail();
 const limit=params.has('limit')?Number(params.get('limit')):50,q=params.get('q')||'',status=params.get('status')||'';
 if(!Number.isInteger(limit)||limit<1||limit>100||!q.isWellFormed()||[...q].length>100||/[\u0000-\u001f\u007f]/u.test(q)||status&&!(table==='sections'?['draft','active','closed']:['active','retired']).includes(status))fail();
 const filter={limit,q,status};for(const key of ['school_id','programme_id','grade_id','academic_year_id'])if(params.has(key)){const value=params.get(key);if(!uuid.test(value))fail();filter[key]=value;}
 return{...filter,cursor:params.get('cursor')};
}
export async function academicSetupRead(c,who,{token,tenant,table,id,query}){
 validate(table,tenant,id);const state=await stateFor(c,who,token,tenant);
 if(id){const row=await get(c,table,tenant,id);if(!row||!setupCan(state,table,'view',resource(tenant,row)))fail('NOT_FOUND',404);return project(state,tenant,table,row);}
 const filter=query||academicSetupQuery(table,tenant,new URLSearchParams()),sql=select(table),values=[tenant],conditions=['r.tenant_id=$1'];
 for(const key of ['school_id','programme_id','grade_id','academic_year_id'])if(filter[key]){values.push(filter[key]);conditions.push((key==='school_id'?sql.school:'r.'+key)+'=$'+values.length);}
 if(filter.status){values.push(filter.status);conditions.push('r.status=$'+values.length);}
 if(filter.q){values.push(filter.q);conditions.push('position(lower($'+values.length+') in lower(r.name))>0');}
 const rows=(await c.query('SELECT to_jsonb(r) AS record'+sql.extra+' FROM '+sql.from+' WHERE '+conditions.join(' AND ')+' ORDER BY r.id LIMIT 1001',values)).rows.map(r=>({...r.record,...(table==='sections'?{school_id:r.school_id}:{})}));
 if(rows.length>1000)fail('CONFLICT',409);
 const visible=rows.filter(r=>setupCan(state,table,'list',resource(tenant,r))),candidates=filter.school_id?[resource(tenant,{school_id:filter.school_id})]:[{tenant_id:tenant},...state.bindings.map(b=>({tenant_id:tenant,school_id:b.school_id,campus_id:b.campus_id}))];
 if(!visible.length&&!candidates.some(r=>setupCan(state,table,'list',r)))fail('FORBIDDEN',403);
 const items=visible.map(r=>project(state,tenant,table,r));
 const {offset=0,...cursorFilter}=filter;
 const fingerprint=hash(canonical({tenant,table,actor:state.who.membership_id,filter:{...cursorFilter,cursor:null},visible:items.map(r=>[r.id,Object.keys(r).sort()])})).toString('hex');
 let after=null;if(filter.cursor!==null&&filter.cursor!==undefined){try{if(!filter.cursor||filter.cursor.length>1000||!/^[A-Za-z0-9_-]+$/.test(filter.cursor))throw Error();const cur=JSON.parse(Buffer.from(filter.cursor,'base64url').toString());if(Object.keys(cur).length!==2||cur.f!==fingerprint||!uuid.test(cur.id))throw Error();after=cur.id;}catch{fail();}}
 const remaining=items.filter(r=>!after||r.id>after).slice(offset),page=remaining.slice(0,filter.limit);return{items:page,next_cursor:remaining.length>filter.limit?Buffer.from(JSON.stringify({f:fingerprint,id:page.at(-1).id})).toString('base64url'):null};
}
export async function academicSetupWrite(c,who,settings,{token,tenant,table,action,id,body,key,version,correlationId}){
 validate(table,tenant,id);body=setupInput(table,action,body);
 if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||action==='edit'&&(!id||!Number.isInteger(version)||version<1))fail();
 let state=await stateFor(c,who,token,tenant);if(state.who.organisation_status==='restricted')fail('FORBIDDEN',403);
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([tenant,who.user_id,table,action,key])]);
 const operation=table+'.'+action,digest=hash(canonical({table,action,id:id||null,body,version:version||null}));
 const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[tenant,who.user_id,operation,key])).rows[0];
 if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
 let row=id||previous?.result_resource_id?await get(c,table,tenant,previous?.result_resource_id||id,true):null;if((id||previous)&&!row)fail('NOT_FOUND',404);
 let proposed={...row,...body};
 if(table==='sections'&&!row){const p=await parent(c,state,tenant,'programmes',body.programme_id,{write:true});proposed.school_id=p.school_id;}
 if(!setupCan(state,table,action,resource(tenant,proposed))||!setupCan(state,table,'view',resource(tenant,proposed)))fail('NOT_FOUND',404);
 if(table==='sections'&&body.status==='active'&&(state.who.organisation_status!=='active'||!setupCan(state,'academic_years','activate',{tenant_id:tenant,school_id:proposed.school_id})))fail('FORBIDDEN',403);
 const approved=await policy(c,state,tenant,proposed.school_id);
 if(previous){await relations(c,state,tenant,table,row,approved.profile);return decodeReceipt(previous,table,row);}
 if(row&&row.version!==version)fail('VERSION_MISMATCH',412);
 if(row&&(table==='sections'?row.status!=='draft':table==='subjects'?!['active','retired'].includes(row.status):row.status!=='active'))fail('INVALID_TRANSITION',409);
 if(row)for(const field of setupDescriptors[table].immutable)if(Object.hasOwn(body,field)){if(body[field]!==row[field])fail('DEPENDENT_CHANGE_REQUIRED',409);delete body[field];}
 if(table==='programmes'&&proposed.parallel_allowed!==false)fail('DEPENDENT_CHANGE_REQUIRED',409);
 if(table==='grades'&&proposed.progression_sequence!=null&&(!Number.isInteger(proposed.progression_sequence)||proposed.progression_sequence<1||proposed.progression_sequence>1000))fail();
 proposed=await relations(c,state,tenant,table,proposed,approved.profile);
 if(action==='create'){
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',['academic-setup-count:'+tenant]);
  const sql=select(table),counts=(await c.query('SELECT count(*)::int AS n,count(*) FILTER (WHERE '+sql.school+'=$2)::int AS school_n FROM '+sql.from+' WHERE r.tenant_id=$1',[tenant,proposed.school_id])).rows[0];
  const parentColumn=table==='grades'?'programme_id':table==='sections'?'grade_id':null;
  const parentCount=parentColumn?(await c.query('SELECT count(*)::int AS n FROM app.'+table+' WHERE tenant_id=$1 AND '+parentColumn+'=$2',[tenant,proposed[parentColumn]])).rows[0].n:counts.school_n;
  const bound=table==='subjects'?1000:table==='programmes'?approved.profile.max_programmes:table==='grades'?approved.profile.max_grades_per_programme:approved.profile.max_sections_per_grade;
  if(counts.n>=1000||parentCount>=bound||!state.grants.some(g=>g.key===capabilityKey(table,'create')&&(g.school_id===null||g.school_id===proposed.school_id)&&(g.school_id===null?counts.n:counts.school_n)<quota(g).limit))fail('CAPACITY_EXCEEDED',409);
 }
 const changed=Object.keys(body).filter(k=>!row||row[k]!==body[k]),before=row?.version||0;
 const cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES ($1,$2,$3,$4,$5,'claimed',clock_timestamp()) RETURNING id",[tenant,who.user_id,operation,key,digest])).rows[0].id;
 if(action==='create'){
  const columns=['tenant_id',...Object.keys(body),...(table==='subjects'?['status']:[])],values=[tenant,...Object.values(body),...(table==='subjects'?['active']:[])];
  row=(await c.query('INSERT INTO app.'+table+'('+columns.join(',')+') VALUES ('+values.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING id,version',values)).rows[0];
 }else if(changed.length)await c.query('UPDATE app.'+table+' SET '+changed.map((k,i)=>k+'=$'+(i+3)+',').join('')+'version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2',[tenant,id,...changed.map(k=>body[k])]);
 row=await get(c,table,tenant,row.id);
 if(action==='create'||changed.length)await setupHistory(c,settings,{tenant,user:who.user_id,table,action,row,before,fields:changed,correlationId,resource:resource(tenant,row),auditOnly:table==='subjects'});
 state=await stateFor(c,who,token,tenant);const currentPolicy=await policy(c,state,tenant,row.school_id);
 if(state.who.organisation_status==='restricted'||!setupCan(state,table,action,resource(tenant,row))||!setupCan(state,table,'view',resource(tenant,row))||currentPolicy.id!==approved.id||currentPolicy.digest!==approved.digest)fail('FORBIDDEN',403);
 await relations(c,state,tenant,table,row,currentPolicy.profile);
 await c.query("UPDATE app.command_requests SET status='completed',result_resource_type=$3,result_resource_id=$4,safe_result=$5,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[tenant,cmd,table,row.id,encodeReceipt(table,receipt(row))]);return receipt(row);
}
