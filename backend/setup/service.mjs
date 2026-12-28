import crypto from 'node:crypto';
import {AuthError} from '../auth/store.mjs';
import {canonical,hash,auditDigest} from '../auth/crypto.mjs';
import {readBindings,readCapabilities} from '../access/context.mjs';
import {authorize,authorizeSchoolScoped} from '../access/policy.mjs';
import {setupInput,setupResources} from './input.mjs';
import {readySetupGrants,quota} from './capabilities.mjs';
import {setupDescriptors,capabilityKey,ownerEventProducers} from './catalogue.mjs';
import {studentRead,studentWrite,studentQuery,studentCan} from '../registry/students.mjs';
import {guardianRead,guardianWrite,guardianQuery} from '../registry/guardians.mjs';
import {guardianLinkRead,guardianLinkWrite,guardianLinkQuery} from '../registry/guardian-links.mjs';
import {academicSetupRead,academicSetupWrite,academicSetupQuery} from './academics.mjs';
import {academicSetupResources} from './catalogue.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const errors={P0401:['UNAUTHENTICATED',401],P0404:['NOT_FOUND',404],P0412:['VERSION_MISMATCH',412],P0503:['UNAVAILABLE',503],23505:['CONFLICT',409],23503:['VALIDATION_FAILED',422],23514:['VALIDATION_FAILED',422],40001:['RETRY_REQUIRED',409],'40P01':['RETRY_REQUIRED',409],'55P03':['UNAVAILABLE',503],57014:['UNAVAILABLE',503]};
export function setupError(error){if(error instanceof AuthError)return error;const mapped=errors[error.code];return new AuthError(...(mapped||['UNAVAILABLE',503]));}
const envelope=entries=>({schema_version:1,kind:'snapshot',entries});
const text=(key,value)=>({key,value_type:'text',text:value});
const number=(key,value)=>({key,value_type:'decimal',decimal:String(value)});
const identifier=(key,value)=>({key,value_type:'uuid',uuid:value});
const resourceFor=(tenant,table,row)=>({tenant_id:tenant,school_id:table==='schools'?row.id:row.school_id||row.__school_id,campus_id:table==='campuses'?row.id:row.campus_id,entity_id:table==='accounting_entities'?row.id:row.accounting_entity_id});
const project=row=>Object.fromEntries(Object.entries(row).filter(([k])=>!k.startsWith('__')));
export {authority as setupAuthority,can as setupCan,history as setupHistory,setupPolicy};
function records(table){
 const base=`app.${table} r`;
 if(table==='terms')return{from:base+' JOIN app.academic_years y ON y.tenant_id=r.tenant_id AND y.id=r.academic_year_id',school:'y.school_id',extra:',y.school_id AS __school_id'};
 if(table==='campus_accounting_assignments')return{from:base+' JOIN app.campuses c ON c.tenant_id=r.tenant_id AND c.id=r.campus_id JOIN app.accounting_entities e ON e.tenant_id=r.tenant_id AND e.id=r.accounting_entity_id',school:'c.school_id',extra:',c.school_id AS __school_id'};
 return{from:base,school:table==='schools'?'r.id':['campuses','academic_years','enrolments'].includes(table)?'r.school_id':'NULL::uuid',extra:''};
}
const unpack=row=>row?{...row.record,...Object.fromEntries(Object.entries(row).filter(([k])=>k!=='record'))}:null;
async function authority(c,token,tenant){
 const who=(await c.query('SELECT app.lock_setup_authority($1,$2) AS actor',[token,tenant])).rows[0].actor;
 return{who,bindings:await readBindings(c,tenant,who.membership_id,{current:true}),grants:readySetupGrants(await readCapabilities(c,tenant,{current:true}))};
}
function can(state,table,action,resource,{policy=true}={}){
 if(!state.grants.some(g=>g.key===capabilityKey(table,'view')&&(g.school_id===null||g.school_id===resource.school_id)))return false;
 // The schools table uses its own id as school_id, so it is organisation-level, not school-scoped.
 const schoolScoped=!!resource.school_id&&!['campus_accounting_assignments','schools'].includes(table);
 // Password-only (basic) assurance is accepted for setup tables for now.
 const args={permission:table+'.'+action,fieldPermission:table+'.view',resource,capability:capabilityKey(table,action),grants:state.grants,authLevel:state.who.auth_level,requiredAuth:'basic',relationship:true,workflow:true,policy,operationReady:true};
 // Every current typed binding that covers both isolated campus and entity
 // resources is organisation-scoped. Keep all bindings for hard denials.
 const check=schoolScoped?authorizeSchoolScoped:authorize;
 return check(state.bindings,args)&&(table!=='campus_accounting_assignments'||authorize(state.bindings.filter(b=>b.kind==='organisation'),args));
}
// Ordinary school setup needs no per-action approved policy row once the org entitlement and role pass (MVP rule).
// Accounting tables stay behind their approved-policy gate.
const ordinarySetupTables=new Set(['schools','campuses','academic_years','terms','enrolments']);
async function setupPolicy(c,tenant,table){
 if(ordinarySetupTables.has(table))return true;
 const descriptor=setupDescriptors[table].policy;
 const p=(await c.query("SELECT p.*,w.kind AS workflow_kind,w.status AS workflow_status,w.content_version,w.policy_version_id,w.requested_by_user_id,((clock_timestamp()+interval '30 seconds') AT TIME ZONE o.timezone)::date::text AS today FROM app.policy_versions p JOIN app.organisations o ON o.id=p.tenant_id LEFT JOIN app.workflow_instances w ON w.tenant_id=p.tenant_id AND w.id=p.workflow_id WHERE p.tenant_id=$1 AND p.key=$2 AND p.status='effective' AND p.effective_at<=clock_timestamp() ORDER BY p.sequence DESC LIMIT 1",[tenant,descriptor.key])).rows[0];
 if(!p||p.workflow_kind!=='policy_versions'||!['approved','applied'].includes(p.workflow_status)||p.policy_version_id!==p.id||p.content_version!==p.version||!p.requested_by_user_id)return false;
 const rules=p.rules,keys=['decision_id','selected_option','approver_user_id','effective_on','review_on'];
 if(!rules||rules.schema_version!==1||rules.kind!=='policy'||Object.keys(rules).some(k=>!['schema_version','kind','entries'].includes(k))||!Array.isArray(rules.entries)||rules.entries.length!==keys.length)return false;
 const values=new Map();
 for(const e of rules.entries){
  if(!e||!keys.includes(e.key)||values.has(e.key))return false;
  const type=e.key==='approver_user_id'?'uuid':e.key.endsWith('_on')?'date':'text';
  if(e.value_type!==type||Object.keys(e).length!==3||typeof e[type]!=='string'||Object.keys(e).some(k=>!['key','value_type',type].includes(k)))return false;
  if(type==='uuid'&&!uuid.test(e.uuid)||type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||!Number.isFinite(Date.parse(e.date))||new Date(e.date).toISOString().slice(0,10)!==e.date))return false;
  values.set(e.key,e[type]);
 }
 const selectedOption=values.get('selected_option');
 if(values.get('decision_id')!==descriptor.decision||descriptor.option!==undefined&&selectedOption!==descriptor.option||values.get('effective_on')>p.today||values.get('review_on')<=p.today||values.get('approver_user_id')===p.requested_by_user_id)return false;
 const member=(await c.query("SELECT m.id FROM app.tenant_memberships m JOIN app.users u ON u.id=m.user_id WHERE m.tenant_id=$1 AND m.user_id=$2 AND u.status='active' AND m.status='active' AND m.effective_from<=clock_timestamp() AND (m.effective_to IS NULL OR m.effective_to>clock_timestamp()+interval '30 seconds')",[tenant,values.get('approver_user_id')])).rows[0];
 if(!member)return false;
 const bindings=await readBindings(c,tenant,member.id,{current:true});
 return authorize(bindings,{permission:'policy_versions.approve',resource:{tenant_id:tenant},relationship:true,workflow:true,policy:true,operationReady:true});
}
async function get(c,table,tenant,id,lock=false){const sql=records(table);return unpack((await c.query(`SELECT to_jsonb(r) AS record${sql.extra} FROM ${sql.from} WHERE r.tenant_id=$1 AND r.id=$2${lock?' FOR UPDATE OF r':''}`,[tenant,id])).rows[0]);}
async function relation(c,tenant,table,row,{original=null,validate=true}={}){
 let school=row.school_id;
 if(table==='enrolments'){
  const [student,programme,year,section]=await Promise.all([
   c.query('SELECT school_id,status,merged_into_id FROM app.students WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[tenant,row.student_id]),
   c.query('SELECT school_id,status FROM app.programmes WHERE tenant_id=$1 AND id=$2 FOR SHARE',[tenant,row.programme_id]),
   c.query('SELECT y.school_id,y.status,y.starts_on::text,y.ends_on::text,y.ends_on<(clock_timestamp() AT TIME ZONE s.calendar_timezone)::date AS past FROM app.academic_years y JOIN app.schools s ON s.tenant_id=y.tenant_id AND s.id=y.school_id WHERE y.tenant_id=$1 AND y.id=$2 FOR SHARE',[tenant,row.academic_year_id]),
   c.query('SELECT s.programme_id,s.academic_year_id,s.status,p.school_id FROM app.sections s JOIN app.programmes p ON p.tenant_id=s.tenant_id AND p.id=s.programme_id WHERE s.tenant_id=$1 AND s.id=$2 FOR SHARE',[tenant,row.section_id])
  ]);
  const s=student.rows[0],p=programme.rows[0],y=year.rows[0],x=section.rows[0];
  if(!s||!p||!y||!x||s.school_id!==row.school_id||p.school_id!==row.school_id||y.school_id!==row.school_id||x.school_id!==row.school_id||x.programme_id!==row.programme_id||x.academic_year_id!==row.academic_year_id)throw new AuthError('NOT_FOUND',404);
  if(validate&&(s.merged_into_id||!['prospect','active','inactive'].includes(s.status)||p.status!=='active'||(y.past?(!['draft','active'].includes(y.status)||!row.effective_to||row.billable!==false):y.status!=='active')||!['draft','active'].includes(x.status)||row.effective_from<y.starts_on||row.effective_from>y.ends_on||row.effective_to&&row.effective_to>y.ends_on||row.effective_to&&row.effective_to<row.effective_from))throw new AuthError('VALIDATION_FAILED',422);
  return resourceFor(tenant,table,row);
 }
 if(table==='terms'){
  const year=(await c.query('SELECT to_jsonb(y) AS record FROM app.academic_years y WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[tenant,row.academic_year_id])).rows[0]?.record;
  if(!year)throw new AuthError('NOT_FOUND',404);
  school=year.school_id;if(validate&&(row.starts_on<year.starts_on||row.ends_on>year.ends_on))throw new AuthError('VALIDATION_FAILED',422);
  if(validate&&row.status==='active'&&year.status!=='active')throw new AuthError('PREREQUISITES_NOT_MET',409);
  if(validate&&row.status!=='active'&&year.status!=='draft')throw new AuthError('DEPENDENT_CHANGE_REQUIRED',409);
 }
 if(table==='campus_accounting_assignments'){
  const campus=(await c.query("SELECT id,school_id,status,((clock_timestamp()+interval '30 seconds') AT TIME ZONE timezone)::date::text AS today FROM app.campuses WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[tenant,row.campus_id])).rows[0];
  const entity=(await c.query('SELECT id,status FROM app.accounting_entities WHERE tenant_id=$1 AND id=$2 FOR SHARE',[tenant,row.accounting_entity_id])).rows[0];
  if(!campus||!entity||validate&&(campus.status!=='active'||entity.status!=='active'))throw new AuthError('NOT_FOUND',404);
  school=campus.school_id;if(validate&&(row.effective_from<=campus.today||original&&original.effective_from<=campus.today))throw new AuthError('DEPENDENT_CHANGE_REQUIRED',409);
 }
 if(['academic_years','terms','campus_accounting_assignments'].includes(table)){
  const parent=(await c.query('SELECT id,status FROM app.schools WHERE tenant_id=$1 AND id=$2 FOR SHARE',[tenant,school])).rows[0];
  if(validate&&table==='terms'&&row.status==='active'&&parent?.status!=='active')throw new AuthError('PREREQUISITES_NOT_MET',409);
  if(!parent||validate&&!['draft','active'].includes(parent.status))throw new AuthError('NOT_FOUND',404);
 }
 if(validate&&(row.starts_on&&row.ends_on<row.starts_on||row.effective_to&&row.effective_to<row.effective_from))throw new AuthError('VALIDATION_FAILED',422);
 return resourceFor(tenant,table,{...row,__school_id:school});
}
async function history(c,settings,{tenant,user,table,action,row,before,fields,correlationId,resource,descriptor=setupDescriptors[table],auditOnly=false}){
 const eventType=descriptor.module+'.'+table+'.'+action+'.v1';
 if(!auditOnly&&ownerEventProducers.get(eventType)!==descriptor.owner)throw new AuthError('DEPENDENT_CHANGE_REQUIRED',409);
 // One tenant chain lock and deterministic aggregate sequence per owner version.
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',['audit:'+tenant]);
 const last=(await c.query('SELECT audit_sequence,integrity_hash FROM app.audit_records WHERE tenant_id=$1 ORDER BY audit_sequence DESC LIMIT 1',[tenant])).rows[0];
 const sequence=(BigInt(last?.audit_sequence||0)+1n).toString(),at=(await c.query('SELECT clock_timestamp() AS at')).rows[0].at;
 const changes=envelope([...fields.sort().map(k=>text('field',k)),number('before_version',before),number('after_version',row.version),text('change_kind',action)]);
 const owner=descriptor.owner;
 const payload={tenant_id:tenant,actor_user_id:user,action:table+'.'+action,owner_module:owner,resource_type:table,resource_id:row.id,correlation_id:correlationId,safe_changes:changes,occurred_at:new Date(at).toISOString(),audit_key_id:settings.auditKeyId,audit_sequence:sequence,previous_integrity_hash:last?Buffer.from(last.integrity_hash).toString('hex'):null};
 await c.query('INSERT INTO app.audit_records(tenant_id,actor_user_id,action,owner_module,resource_type,resource_id,correlation_id,safe_changes,occurred_at,integrity_hash,previous_integrity_hash,audit_key_id,audit_sequence) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[tenant,user,payload.action,owner,table,row.id,correlationId,changes,at,auditDigest(payload,settings.auditKey),last?.integrity_hash||null,settings.auditKeyId,sequence]);
 if(auditOnly)return;
 const entries=[identifier('resource_id',row.id),number('resource_version',row.version)];if(row.status)entries.push(text('state',row.status));
 if(resource.school_id)entries.push(identifier('school_id',resource.school_id));if(resource.entity_id)entries.push(identifier('entity_id',resource.entity_id));
 await c.query("INSERT INTO app.outbox_events(tenant_id,event_id,type,schema_version,aggregate_type,aggregate_id,aggregate_sequence,occurred_at,correlation_id,privacy_class,minimal_payload,attempt_count) VALUES ($1,$2,$3,1,$4,$5,$6,$7,$8,'internal',$9,0)",[tenant,crypto.randomUUID(),eventType,table,row.id,row.version,at,correlationId,envelope(entries)]);
}
function validateTarget(table,tenant,id){if(!setupResources.includes(table)||!uuid.test(tenant)||id!==undefined&&!uuid.test(id))throw new AuthError('VALIDATION_FAILED',422);}
export async function setupWrite(c,who,settings,{token,tenant,table,action,id,body,key,version,correlationId}){
 if(academicSetupResources.includes(table))return academicSetupWrite(c,who,settings,{token,tenant,table,action,id,body,key,version,correlationId});
 if(table==='guardian_links')return guardianLinkWrite(c,who,settings,{token,tenant,action,id,body,key,version,correlationId});
 if(table==='guardians')return guardianWrite(c,who,settings,{token,tenant,action,id,body,key,version,correlationId});
 if(table==='students')return studentWrite(c,who,settings,{token,tenant,action,id,body,key,version,correlationId});
 validateTarget(table,tenant,id);body=setupInput(table,action,body);
 if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||action==='edit'&&(!id||!Number.isInteger(version)||version<1))throw new AuthError('VALIDATION_FAILED',422);
 await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([tenant,who.user_id,table,action,key])]);
 let state=await authority(c,token,tenant);
 if(state.who.user_id!==who.user_id||state.who.organisation_status==='restricted')throw new AuthError('FORBIDDEN',403);
 const possible=[{tenant_id:tenant},...state.bindings.map(b=>({tenant_id:tenant,school_id:b.school_id,...(!['academic_years','terms'].includes(table)?{campus_id:b.campus_id,entity_id:b.entity_id}:{})})),...state.grants.map(g=>({tenant_id:tenant,school_id:g.school_id}))];
 if(!possible.some(r=>can(state,table,action,r)))throw new AuthError('FORBIDDEN',403);
 const operation=table+'.'+action,digest=hash(canonical({table,action,id:id||null,body,version:version||null}));
 const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[tenant,who.user_id,operation,key])).rows[0];
 if(previous&&!Buffer.from(previous.request_hash).equals(digest))throw new AuthError('CONFLICT',409);
 const existingId=previous?.result_resource_id||id;
 let row=existingId?await get(c,table,tenant,existingId,true):null;
 if(existingId&&!row)throw new AuthError('NOT_FOUND',404);
 const descriptor=setupDescriptors[table];
 const resource=row?resourceFor(tenant,table,row):await relation(c,tenant,table,body,{validate:false});
 if(!can(state,table,action,resource)||!can(state,table,'view',resource))throw new AuthError(['academic_years','terms','campus_accounting_assignments'].includes(table)?'NOT_FOUND':'FORBIDDEN',['academic_years','terms','campus_accounting_assignments'].includes(table)?404:403);
 if(table==='terms'&&body.status==='active'&&(state.who.organisation_status!=='active'||!can(state,'academic_years','activate',resource)))throw new AuthError('FORBIDDEN',403);
 if(!await setupPolicy(c,tenant,table))throw new AuthError('FORBIDDEN',403);
 if(previous){const receipt=decodeReceipt(previous,table,row);return table==='enrolments'?project(row):receipt;}
 if(action==='edit'&&row.version!==version)throw new AuthError('VERSION_MISMATCH',412);
 // Editors of drafts alone must not change an applied placement. Only opt-in is allowed.
 const enableBilling=table==='enrolments'&&action==='edit'&&row.status==='active'&&row.billable===false&&
  Object.keys(body).length===1&&body.billable===true;
 if(enableBilling){
  if(state.who.organisation_status!=='active'||!can(state,table,'apply',resource))throw new AuthError('FORBIDDEN',403);
  const eligible=await c.query(`SELECT 1 FROM app.schools s JOIN app.students st ON st.tenant_id=s.tenant_id AND st.school_id=s.id
   WHERE s.tenant_id=$1 AND s.id=$2 AND st.id=$3 AND s.status='active' AND st.status='active' AND st.merged_into_id IS NULL
   FOR SHARE OF s,st`,[tenant,row.school_id,row.student_id]);
  if(!eligible.rows.length)throw new AuthError('PREREQUISITES_NOT_MET',409);
 }
 if(!enableBilling&&row&&descriptor.hasStatus&&(!['draft','active'].includes(row.status)||['academic_years','terms','enrolments'].includes(table)&&row.status!=='draft'))throw new AuthError('CONFLICT',409);
 if(row)for(const field of descriptor.immutable){if(Object.hasOwn(body,field)&&body[field]!==row[field])throw new AuthError('DEPENDENT_CHANGE_REQUIRED',409);delete body[field];}
 // A past draft calendar can already contain reviewed history.
 if(table==='academic_years'&&row&&((body.starts_on&&body.starts_on!==row.starts_on)||(body.ends_on&&body.ends_on!==row.ends_on))){
  const linked=await c.query("SELECT 1 FROM app.enrolments WHERE tenant_id=$1 AND academic_year_id=$2 AND status='ended' LIMIT 1",[tenant,row.id]);
  if(linked.rows.length)throw new AuthError('DEPENDENT_CHANGE_REQUIRED',409);
 }
 if(['academic_years','terms','campus_accounting_assignments','enrolments'].includes(table))await relation(c,tenant,table,{...row,...body},{original:row});
 if(action==='create'){
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',['setup-count:'+tenant+':'+table]);
    // Re-read live capability grants after the shared count lock so concurrent
    // plan updates and school creates use a consistent entitlement snapshot.
    state=await authority(c,token,tenant);
  const sql=records(table),counts=(await c.query(`SELECT count(*)::int AS n,count(*) FILTER (WHERE ${sql.school}=$2)::int AS school_n FROM ${sql.from} WHERE r.tenant_id=$1`,[tenant,resource.school_id||null])).rows[0];
  const grants=state.grants.filter(g=>g.key===capabilityKey(table,'create')&&(g.school_id===null||g.school_id===resource.school_id));
  if(counts.n>=1000||!grants.some(g=>(g.school_id===null?counts.n:counts.school_n)<quota(g).limit))throw new AuthError('CAPACITY_EXCEEDED',409);
 }
 if(table==='campuses'){
  if(row&&Object.hasOwn(body,'school_id')&&body.school_id!==row.school_id)throw new AuthError('DEPENDENT_CHANGE_REQUIRED',409);
  const parent=(await c.query("SELECT id,status FROM app.schools WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenant,row?.school_id||body.school_id])).rows[0];
  if(!parent||!['draft','active'].includes(parent.status))throw new AuthError('NOT_FOUND',404);
  // Parent assignment is immutable in this slice; unchanged keys are harmless.
  if(action==='edit')delete body.school_id;
 }
 if(table==='accounting_entities'){
  if(row&&Object.hasOwn(body,'currency')&&body.currency!==row.currency)throw new AuthError('DEPENDENT_CHANGE_REQUIRED',409);
  const currency=(await c.query('SELECT code FROM app.currencies WHERE code=$1 AND active=true',[body.currency||row?.currency])).rows[0];if(!currency)throw new AuthError('VALIDATION_FAILED',422);
  if(action==='edit')delete body.currency;
 }
 if(table==='schools'&&row&&body.calendar_timezone&&body.calendar_timezone!==row.calendar_timezone&&(await c.query("SELECT 1 FROM app.academic_years WHERE tenant_id=$1 AND school_id=$2 AND status<>'draft' LIMIT 1",[tenant,row.id])).rows.length)throw new AuthError('DEPENDENT_CHANGE_REQUIRED',409);
 const before=row?.version||0,fields=Object.keys(body);
 if(table==='enrolments'&&action==='create'){
  const overlap=(await c.query(`SELECT 1 FROM app.enrolments
   WHERE tenant_id=$1 AND student_id=$2 AND status IN ('approved','scheduled','active')
    AND daterange(effective_from,COALESCE(effective_to,'infinity'::date),'[]')
     && daterange($3::date,COALESCE($4::date,'infinity'::date),'[]')
   LIMIT 1 FOR UPDATE`,[tenant,body.student_id,body.effective_from,body.effective_to||null])).rows.length;
  if(overlap)throw new AuthError('CONFLICT',409);
 }
 // Treat an unchanged PATCH as an accepted command without an owner version,
 // audit or event. Retry receipt still persists to resolve unknown outcomes.
 const changed=action==='create'||fields.some(k=>row[k]!==body[k]);
 const command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES ($1,$2,$3,$4,$5,'claimed',clock_timestamp()) RETURNING id",[tenant,who.user_id,operation,key,digest])).rows[0].id;
 if(action==='create'){
  const explicitStatus=descriptor.hasStatus&&table!=='enrolments';
  const cols=['tenant_id',...fields,...(explicitStatus?['status']:[])],values=[tenant,...fields.map(k=>body[k]),...(explicitStatus?[descriptor.initialStatus||(['schools','academic_years','terms'].includes(table)?'draft':'active')]:[])];
  row=(await c.query(`INSERT INTO app.${table}(${cols.join(',')}) VALUES (${values.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING to_jsonb(${table}) AS record`,values)).rows[0].record;
  // The creating organisation owner gets a school-scoped binding so the new school is manageable without a Platform Admin step.
  if(table==='schools')await c.query('SELECT app.grant_school_creator($1,$2,$3)',[tenant,state.who.membership_id,row.id]);
 }else if(changed){
  row=(await c.query(`UPDATE app.${table} SET ${fields.map((k,i)=>k+'=$'+(i+3)).join(',')},version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING to_jsonb(${table}) AS record`,[tenant,id,...fields.map(k=>body[k])])).rows[0].record;
 }
 if(changed)await history(c,settings,{tenant,user:who.user_id,table,action,row,before,fields,correlationId,resource});
 state=await authority(c,token,tenant);
 if(enableBilling&&(state.who.organisation_status!=='active'||!can(state,table,'apply',resource)))throw new AuthError('FORBIDDEN',403);
 if(state.who.organisation_status==='restricted'||!can(state,table,action,resource)||!can(state,table,'view',{...resource,id:row.id,school_id:table==='schools'?row.id:resource.school_id,entity_id:table==='accounting_entities'?row.id:resource.entity_id})||!await setupPolicy(c,tenant,table))throw new AuthError('FORBIDDEN',403);
 row=project(row);
 await c.query("UPDATE app.command_requests SET status='completed',result_resource_type=$3,result_resource_id=$4,safe_result=$5,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[tenant,command,table,row.id,encodeReceipt(table,table==='enrolments'?{id:row.id,version:row.version}:row)]);
 return row;
}
export function setupQuery(table,tenant,params){
 if(['students','guardians','enrolments'].includes(table)&&params.has('ids')){
  const ids=params.get('ids').split(',');
  if(ids.length>50||new Set(ids).size!==ids.length||ids.some(value=>!uuid.test(value))||params.getAll('ids').length!==1||
     [...params.keys()].some(key=>!['ids','school_id','limit'].includes(key)))throw new AuthError('VALIDATION_FAILED',422);
  const rest=new URLSearchParams(params);
  rest.delete('ids');
  const filter=setupQuery(table,tenant,rest);
  if(ids.length>filter.limit||table==='enrolments'&&!filter.schoolId)throw new AuthError('VALIDATION_FAILED',422);
  return {...filter,ids};
 }
 if(table!=='students'&&params.has('page')){
  const page=params.get('page');
  if(params.has('cursor')||params.getAll('page').length!==1||!/^[1-9][0-9]{0,5}$/.test(page))throw new AuthError('VALIDATION_FAILED',422);
  const rest=new URLSearchParams(params);
  rest.delete('page');
  const filter=setupQuery(table,tenant,rest);
  // Apply this offset only after each resource has resolved the caller's visible rows.
  return {...filter,offset:(Number(page)-1)*filter.limit};
 }
 if(academicSetupResources.includes(table))return academicSetupQuery(table,tenant,params);
 if(table==='guardian_links')return guardianLinkQuery(tenant,params);
 if(table==='guardians')return guardianQuery(tenant,params);
 if(table==='students')return studentQuery(tenant,params);
 validateTarget(table,tenant);const allowed=new Set(['limit','cursor','q',...(setupDescriptors[table].hasStatus?['status']:[]),...(['campuses','academic_years','terms','campus_accounting_assignments','enrolments'].includes(table)?['school_id']:[]),...(['terms','enrolments'].includes(table)?['academic_year_id']:[])]);
 for(const k of params.keys())if(!allowed.has(k)||params.getAll(k).length!==1)throw new AuthError('VALIDATION_FAILED',422);
 const limit=params.has('limit')?Number(params.get('limit')):50,q=params.get('q')||'',status=params.get('status')||'';
 const statuses=table==='enrolments'?['draft','approved','scheduled','active','ended','cancelled']:['schools','academic_years','terms'].includes(table)?['draft','active','closed',...(table==='schools'?['closing']:[])]:['active','closing','closed'];
 if(!Number.isInteger(limit)||limit<1||limit>100||!q.isWellFormed()||[...q].length>100||/[\u0000-\u001f]/.test(q)||status&&!statuses.includes(status))throw new AuthError('VALIDATION_FAILED',422);
 const schoolId=params.get('school_id')||null;if(params.has('school_id')&&!uuid.test(schoolId))throw new AuthError('VALIDATION_FAILED',422);
 const yearId=params.get('academic_year_id')||null;if(params.has('academic_year_id')&&!uuid.test(yearId))throw new AuthError('VALIDATION_FAILED',422);
 if(table==='enrolments'&&yearId&&!schoolId)throw new AuthError('VALIDATION_FAILED',422);
 let after=null;const fingerprint=hash(canonical({tenant,table,q,status,schoolId,yearId})).toString('hex');
 if(params.has('cursor')){const raw=params.get('cursor');try{if(!raw||raw.length>1000||!/^[A-Za-z0-9_-]+$/.test(raw))throw Error();const cursor=JSON.parse(Buffer.from(raw,'base64url').toString('utf8'));if(Object.keys(cursor).length!==2||cursor.f!==fingerprint||!uuid.test(cursor.id))throw Error();after=cursor.id;}catch{throw new AuthError('VALIDATION_FAILED',422);}}
 return{limit,q,status,after,fingerprint,schoolId,yearId};
}
export async function setupRead(c,who,{token,tenant,table,id,query}){
 if(academicSetupResources.includes(table))return academicSetupRead(c,who,{token,tenant,table,id,query});
 if(table==='guardian_links')return guardianLinkRead(c,who,{token,tenant,id,query});
 if(table==='guardians')return guardianRead(c,who,{token,tenant,id,query});
 if(table==='students')return studentRead(c,who,{token,tenant,id,query});
 validateTarget(table,tenant,id);await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
 let state=await authority(c,token,tenant);if(state.who.user_id!==who.user_id)throw new AuthError('UNAUTHENTICATED',401);
 if(id){const row=await get(c,table,tenant,id);if(!row||!can(state,table,'view',resourceFor(tenant,table,row)))throw new AuthError('NOT_FOUND',404);return project(row);}
 const filter=query||setupQuery(table,tenant,new URLSearchParams());
 if(table==='enrolments'&&filter.schoolId){
  // Enrolment list authority is school-wide. Check that scope before applying the cursor limit in SQL.
  const scope={tenant_id:tenant,school_id:filter.schoolId};
  if(!can(state,table,'list',scope))throw new AuthError('FORBIDDEN',403);
  const searchNames=!!filter.q&&studentCan(state,'list',scope,true);
  const rows=(await c.query(`SELECT to_jsonb(e) AS record FROM app.enrolments e
   WHERE e.tenant_id=$1 AND e.school_id=$2 AND ($3::uuid IS NULL OR e.id>$3)
    AND ($4='' OR e.status=$4)
    AND ($5='' OR position(lower($5) in lower(e.status))>0 OR ($9::boolean AND EXISTS(
     SELECT 1 FROM app.students s WHERE s.tenant_id=e.tenant_id AND s.school_id=e.school_id AND s.id=e.student_id
      AND (strpos(lower(s.legal_name),lower($5))>0 OR strpos(lower(s.preferred_name),lower($5))>0 OR strpos(lower(s.local_reference),lower($5))>0)
    )))
    AND ($6::uuid IS NULL OR e.academic_year_id=$6) AND ($10::uuid[] IS NULL OR e.id=ANY($10))
   ORDER BY e.id LIMIT $7 OFFSET $8`,[tenant,filter.schoolId,filter.after,filter.status,filter.q,filter.yearId,filter.limit+1,filter.offset??0,searchNames,filter.ids??null])).rows;
  state=await authority(c,token,tenant);
  if(!can(state,table,'list',scope))throw new AuthError('FORBIDDEN',403);
  if(searchNames&&!studentCan(state,'list',scope,true))throw new AuthError('FORBIDDEN',403);
  const items=rows.slice(0,filter.limit).map(({record})=>record);
  return{items,next_cursor:rows.length>filter.limit?Buffer.from(JSON.stringify({f:filter.fingerprint,id:items.at(-1).id})).toString('base64url'):null};
 }
 // Do not fetch forbidden rows into a page and let them consume its limit.
 // Bound the supported foundation to 1000 records; reject rather than truncate.
 const sql=records(table),values=[tenant,filter.after,filter.status,filter.q,filter.schoolId];if(table==='terms')values.push(filter.yearId);
 const rows=(await c.query(`SELECT to_jsonb(r) AS record${sql.extra} FROM ${sql.from} WHERE r.tenant_id=$1 AND ($2::uuid IS NULL OR r.id>$2) AND ${setupDescriptors[table].hasStatus?"($3='' OR r.status=$3)":"$3=''"} AND ($4='' OR position(lower($4) in lower(r.${setupDescriptors[table].searchField}))>0) AND ($5::uuid IS NULL OR ${sql.school}=$5)${table==='terms'?' AND ($6::uuid IS NULL OR r.academic_year_id=$6)':''} ORDER BY r.id LIMIT 1001`,values)).rows.map(unpack);
 if(rows.length>1000)throw new AuthError('CONFLICT',409);
 state=await authority(c,token,tenant);
 const visible=rows.filter(row=>can(state,table,'list',resourceFor(tenant,table,row)));
 // Without a qualifying list binding/capability, an empty list must not
 // masquerade as a successful action, even when no resources exist yet.
 const candidates=[{tenant_id:tenant},...rows.map(row=>resourceFor(tenant,table,row)),...state.bindings.map(b=>({tenant_id:tenant,school_id:b.school_id,...(!['academic_years','terms'].includes(table)?{campus_id:b.campus_id,entity_id:b.entity_id}:{})}))];
 if(!candidates.some(r=>can(state,table,'list',r)))throw new AuthError('FORBIDDEN',403);
 const start=filter.offset??0,items=visible.slice(start,start+filter.limit).map(project),last=items.at(-1);
 return{items,next_cursor:visible.length>start+filter.limit?Buffer.from(JSON.stringify({f:filter.fingerprint,id:last.id})).toString('base64url'):null};
}
