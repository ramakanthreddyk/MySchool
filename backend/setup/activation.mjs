import crypto from 'node:crypto';
import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {readBindings,readCapabilities} from '../access/context.mjs';
import {authorize,scopeMatches} from '../access/policy.mjs';
import {readySetupGrants} from './capabilities.mjs';
import {setupAuthority,setupCan,setupHistory} from './service.mjs';
import {capabilityKey} from './catalogue.mjs';
import {enqueueJob,jobRegistry,workerManifest} from '../jobs/engine.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
export const activationTables=['schools','academic_years'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number(v.slice(0,4))>=1&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const error=(code='POLICY_NOT_APPROVED',status=409)=>{throw new AuthError(code,status);};
export function activationInput(body){
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>!['reason','effective_on','evidence_object_id'].includes(k))||typeof body.reason!=='string'||!body.reason.trim()||[...body.reason].length>1000||!body.reason.isWellFormed()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body.reason)||Object.hasOwn(body,'effective_on')&&!date(body.effective_on)||Object.hasOwn(body,'evidence_object_id')&&!uuid.test(body.evidence_object_id))error('VALIDATION_FAILED',422);
 return body;
}
function rules(value){
 if(!value||value.schema_version!==1||value.kind!=='policy'||Object.keys(value).length!==3||!Array.isArray(value.entries))error();
 const map={};for(const e of value.entries){const type=['approver_user_id','evidence_object_id'].includes(e?.key)?'uuid':['effective_on','review_on'].includes(e?.key)?'date':['decision_id','selected_option'].includes(e?.key)?'text':null;
  if(!type||e.value_type!==type||Object.keys(e).length!==3||Object.hasOwn(map,e.key)||typeof e[type]!=='string'||type==='uuid'&&!uuid.test(e.uuid)||type==='date'&&!date(e.date))error();map[e.key]=e[type];}
 if(['decision_id','selected_option','approver_user_id','effective_on','review_on'].some(k=>!map[k]))error();return map;
}
function profile(text,kind){
 let p;try{p=JSON.parse(text);}catch{error();}
 const fields=kind==='school'?['schema_version','profile','academic_year_id','minimum_campuses']:kind==='calendar'?['schema_version','profile','minimum_terms','require_nonoverlap']:['schema_version','profile','charge_categories'];
 if(!p||Array.isArray(p)||Object.keys(p).length!==fields.length||fields.some(k=>!Object.hasOwn(p,k))||p.schema_version!==1||p.profile!==({school:'school_activation_v1',calendar:'calendar_activation_v1',accounting:'accounting_assignment_activation_v1'})[kind])error();
 if(kind==='school'&&(!uuid.test(p.academic_year_id)||!Number.isInteger(p.minimum_campuses)||p.minimum_campuses<1||p.minimum_campuses>50)||kind==='calendar'&&(!Number.isInteger(p.minimum_terms)||p.minimum_terms<1||p.minimum_terms>12||typeof p.require_nonoverlap!=='boolean')||kind==='accounting'&&(!Array.isArray(p.charge_categories)||!p.charge_categories.length||p.charge_categories.length>16||new Set(p.charge_categories).size!==p.charge_categories.length||p.charge_categories.some(k=>typeof k!=='string'||!/^[a-z][a-z0-9_.-]{0,63}$/.test(k))))error();return p;
}
const decisions={school:'D01',calendar:'D09',accounting:'D06'};
export async function approvedScopedPolicy(c,state,tenant,school,{key,decision,parse}){
 const rows=(await c.query("SELECT p.*,b.id AS binding_id,s.kind AS scope_kind,s.school_id,w.kind AS workflow_kind,w.status AS workflow_status,w.content_version,w.policy_version_id,w.requested_by_user_id,(clock_timestamp() AT TIME ZONE o.timezone)::date::text AS today FROM app.policy_bindings b JOIN app.policy_versions p ON p.tenant_id=b.tenant_id AND p.id=b.policy_version_id JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id JOIN app.organisations o ON o.id=b.tenant_id LEFT JOIN app.workflow_instances w ON w.tenant_id=p.tenant_id AND w.id=p.workflow_id WHERE b.tenant_id=$1 AND p.key=$2 AND p.status='effective' AND p.effective_at<=clock_timestamp() AND b.effective_from<=clock_timestamp() AND (b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds') AND (b.membership_id IS NULL OR b.membership_id=$3) AND (s.kind='organisation' OR s.kind='school' AND s.school_id=$4) ORDER BY s.kind DESC,b.id LIMIT 1001",[tenant,key,state.who.membership_id,school])).rows;
 if(!rows.length||rows.length>1000||new Set(rows.map(p=>p.id)).size!==1)error();
 const p=rows[0],r=rules(p.rules);
 if(p.workflow_kind!=='policy_versions'||!['approved','applied'].includes(p.workflow_status)||p.policy_version_id!==p.id||p.content_version!==p.version||!p.requested_by_user_id||r.approver_user_id===p.requested_by_user_id||r.decision_id!==decision||r.effective_on>p.today||r.review_on<=p.today)error();
 const reviewer=(await c.query('SELECT app.activation_reviewer($1,$2) AS id',[tenant,r.approver_user_id])).rows[0].id;
 if(!reviewer||!authorize(await readBindings(c,tenant,reviewer,{current:true}),{permission:'policy_versions.approve',resource:{tenant_id:tenant,school_id:school},relationship:true,workflow:true,policy:true,operationReady:true}))error();
 return{...p,rules:r,profile:parse(r.selected_option),digest:hash(canonical(p.rules)).toString('hex')};
}
const policy=(c,state,tenant,school,kind)=>approvedScopedPolicy(c,state,tenant,school,{key:'activation.'+kind,decision:decisions[kind],parse:text=>profile(text,kind)});
/** Keep explicitly bound calendar review mandatory while allowing the fixed ordinary MVP calendar profile elsewhere. */
async function calendarPolicy(c,state,tenant,school){
 const bound=(await c.query("SELECT 1 FROM app.policy_bindings b JOIN app.policy_versions p ON p.tenant_id=b.tenant_id AND p.id=b.policy_version_id JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id WHERE b.tenant_id=$1 AND p.key='activation.calendar' AND (b.membership_id IS NULL OR b.membership_id=$3) AND (s.kind='organisation' OR s.kind='school' AND s.school_id=$2) LIMIT 1",[tenant,school,state.who.membership_id])).rowCount;
 return bound?policy(c,state,tenant,school,'calendar'):ordinarySchoolPolicy(c,tenant,school,'calendar');
}
const stableUuid=(...parts)=>{const h=crypto.createHash('sha256').update(parts.join('|')).digest('hex');return`${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
/**
 * Fixed MVP school-activation profiles. The Organisation Admin activates a school without
 * per-action approval; the profile is derived from the school's single draft academic year, so the
 * pins stay deterministic. Accounting assignments are not required here (empty categories).
 */
async function ordinarySchoolPolicy(c,tenant,school,kind){
 const years=kind==='school'?(await c.query("SELECT id FROM app.academic_years WHERE tenant_id=$1 AND school_id=$2 AND status='draft'",[tenant,school])).rows:[];
 if(kind==='school'&&years.length!==1)error('PREREQUISITES_NOT_MET');
 const profile=kind==='school'?{schema_version:1,profile:'school_activation_v1',academic_year_id:years[0].id,minimum_campuses:1}
  :kind==='calendar'?{schema_version:1,profile:'calendar_activation_v1',minimum_terms:1,require_nonoverlap:true}
  :{schema_version:1,profile:'accounting_assignment_activation_v1',charge_categories:[]};
 const digest=hash(canonical({kind,profile})).toString('hex');
 return{id:stableUuid('policy',kind,digest),version:1,digest,binding_id:stableUuid('binding',tenant,school,kind),rules:{},profile};
}
async function actorState(c,tenant,member){const who=(await c.query('SELECT app.lock_activation_authority($1,$2) AS actor',[tenant,member])).rows[0].actor;return{who,bindings:await readBindings(c,tenant,member,{current:true}),grants:readySetupGrants(await readCapabilities(c,tenant,{current:true}))};}
async function target(c,tenant,table,id){return(await c.query('SELECT app.lock_activation_target($1,$2,$3) AS record',[tenant,table,id])).rows[0].record;}
async function authorization(c,state,tenant,table,row,evidenceId,pins){
 const school=table==='schools'?row.id:row.school_id,resource={tenant_id:tenant,school_id:school};
 if(!setupCan(state,table,'activate',resource)||!setupCan(state,table,'view',resource))error('NOT_FOUND',404);
 const policies={};for(const kind of table==='schools'?['school','calendar','accounting']:['calendar']){
  const p=table==='schools'?await ordinarySchoolPolicy(c,tenant,school,kind):await calendarPolicy(c,state,tenant,school);policies[kind]=p;
  if(pins&&(pins[kind+'_policy_id']!==p.id||pins[kind+'_policy_version']!==String(p.version)||pins[kind+'_policy_hash']!==p.digest||pins[kind+'_binding_id']!==p.binding_id))error('POLICY_CHANGED');
  if(p.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[tenant,p.rules.evidence_object_id])).rows[0].evidence)error(evidenceId?'NOT_FOUND':'POLICY_NOT_APPROVED',evidenceId?404:409);
 }
 if(evidenceId){
  if(!Object.values(policies).some(p=>p.rules.evidence_object_id===evidenceId)||!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[tenant,evidenceId])).rows[0].evidence)error('NOT_FOUND',404);
 }
 return{resource,policies};
}
async function prerequisites(c,tenant,table,row,policies,effectiveOn){
 if(row.status!=='draft')error('INVALID_TRANSITION');
 const school=table==='schools'?row:await target(c,tenant,'schools',row.school_id);if(!school||table==='academic_years'&&school.status!=='active')error('PREREQUISITES_NOT_MET');
 await c.query('SELECT app.lock_activation_relations($1,$2)',[tenant,school.id]);
 const year=table==='academic_years'?row:await target(c,tenant,'academic_years',policies.school.profile.academic_year_id);
 if(!year||year.school_id!==school.id||year.status!=='draft'||year.ends_on<effectiveOn)error('PREREQUISITES_NOT_MET');
 const terms=(await c.query('SELECT to_jsonb(t) AS record FROM app.terms t WHERE tenant_id=$1 AND academic_year_id=$2 ORDER BY starts_on,id',[tenant,year.id])).rows.map(r=>r.record);
 const p=policies.calendar.profile;
 if(terms.length<p.minimum_terms||terms.length>100||terms.some(t=>t.status!=='draft'||t.starts_on<year.starts_on||t.ends_on>year.ends_on||t.ends_on<t.starts_on)||p.require_nonoverlap&&terms.some((t,i)=>i>0&&t.starts_on<=terms[i-1].ends_on))error('PREREQUISITES_NOT_MET');
 if(table==='schools'){
  if((await c.query("SELECT 1 FROM app.academic_years WHERE tenant_id=$1 AND school_id=$2 AND status<>'draft' LIMIT 1",[tenant,school.id])).rows.length)error('DEPENDENT_CHANGE_REQUIRED');
  const campuses=(await c.query("SELECT id FROM app.campuses WHERE tenant_id=$1 AND school_id=$2 AND status='active' ORDER BY id",[tenant,school.id])).rows;
  if(campuses.length<policies.school.profile.minimum_campuses||campuses.length>50)error('PREREQUISITES_NOT_MET');
  for(const campus of campuses){
   // A closed or inactive accounting entity blocks activation even when the ordinary profile lists no charge categories.
   const inactive=(await c.query("SELECT 1 FROM app.campus_accounting_assignments a JOIN app.accounting_entities e ON e.tenant_id=a.tenant_id AND e.id=a.accounting_entity_id WHERE a.tenant_id=$1 AND a.campus_id=$2 AND a.effective_from<=$3::date AND (a.effective_to IS NULL OR a.effective_to>=$3::date) AND e.status<>'active' LIMIT 1",[tenant,campus.id,effectiveOn])).rows;
   if(inactive.length)error('PREREQUISITES_NOT_MET');
  }
  for(const campus of campuses)for(const category of policies.accounting.profile.charge_categories){
   const assigned=(await c.query("SELECT a.id,e.status FROM app.campus_accounting_assignments a JOIN app.accounting_entities e ON e.tenant_id=a.tenant_id AND e.id=a.accounting_entity_id WHERE a.tenant_id=$1 AND a.campus_id=$2 AND a.charge_category=$3 AND a.effective_from<=$4::date AND (a.effective_to IS NULL OR a.effective_to>=$4::date)",[tenant,campus.id,category,effectiveOn])).rows;
   if(assigned.length!==1||assigned[0].status!=='active')error('PREREQUISITES_NOT_MET');
  }
 }
 // Unowned forced-RLS foundations are deliberately inaccessible here. Their
 // owner must register a scoped retained-use guard before it grants any write.
 return school;
}
const entry=(key,value,type)=>({key,value_type:type,[type]:value});
function intent(row,who,body,on,policies,school){return{schema_version:1,kind:'snapshot',entries:[entry('target_id',row.id,'uuid'),entry('expected_version',String(row.version),'decimal'),entry('actor_membership_id',who.membership_id,'uuid'),entry('school_id',school.id,'uuid'),entry('school_version',String(school.version),'decimal'),entry('school_timezone',school.calendar_timezone,'text'),entry('reason',body.reason,'text'),entry('effective_on',on,'date'),entry('effective_on_explicit',Object.hasOwn(body,'effective_on'),'boolean'),...(body.evidence_object_id?[entry('evidence_object_id',body.evidence_object_id,'uuid')]:[]),...Object.entries(policies).flatMap(([kind,p])=>[entry(kind+'_policy_id',p.id,'uuid'),entry(kind+'_policy_version',String(p.version),'decimal'),entry(kind+'_policy_hash',p.digest,'text'),entry(kind+'_binding_id',p.binding_id,'uuid')])]};}
export function decodeActivationIntent(cmd){
 const p=cmd.request_payload;if(!p||p.schema_version!==1||p.kind!=='snapshot'||Object.keys(p).length!==3||!Array.isArray(p.entries))error('CONFLICT');
 const value={};for(const e of p.entries){const type=['target_id','actor_membership_id','school_id','evidence_object_id'].includes(e?.key)||/_policy_id$|_binding_id$/.test(e?.key)?'uuid':['expected_version','school_version'].includes(e?.key)||/_policy_version$/.test(e?.key)?'decimal':e?.key==='effective_on'?'date':e?.key==='effective_on_explicit'?'boolean':'text';if(!e||Object.keys(e).length!==3||Object.hasOwn(value,e.key)||e.value_type!==type||!Object.hasOwn(e,type))error('CONFLICT');value[e.key]=e[type];}
 const table=cmd.operation?.replace('.activate','');if(!activationTables.includes(table)||!uuid.test(value.target_id)||!uuid.test(value.actor_membership_id)||!/^\d{1,9}$/.test(value.expected_version)||Number(value.expected_version)<1||!date(value.effective_on)||typeof value.effective_on_explicit!=='boolean')error('CONFLICT');
 const body={reason:value.reason,...(value.effective_on_explicit?{effective_on:value.effective_on}:{}),...(value.evidence_object_id?{evidence_object_id:value.evidence_object_id}:{})};activationInput(body);
 const allowed=new Set(['target_id','expected_version','actor_membership_id','school_id','school_version','school_timezone','reason','effective_on','effective_on_explicit','evidence_object_id']);
 if(!uuid.test(value.school_id)||!/^\d{1,9}$/.test(value.school_version)||typeof value.school_timezone!=='string'||!value.school_timezone)error('CONFLICT');
 for(const kind of table==='schools'?['school','calendar','accounting']:['calendar']){for(const suffix of ['policy_id','policy_version','policy_hash','binding_id'])allowed.add(kind+'_'+suffix);if(!uuid.test(value[kind+'_policy_id'])||!uuid.test(value[kind+'_binding_id'])||!/^\d{1,9}$/.test(value[kind+'_policy_version'])||!/^[a-f0-9]{64}$/.test(value[kind+'_policy_hash']))error('CONFLICT');}
 if(Object.keys(value).some(k=>!allowed.has(k))||cmd.result_resource_id!==value.target_id||!Buffer.from(cmd.request_hash).equals(hash(canonical({table,action:'activate',id:value.target_id,body,version:Number(value.expected_version)}))))error('CONFLICT');
 return{table,value,body};
}
async function apply(c,settings,cmd,state,row,context,correlationId){
 const after=(await c.query('SELECT app.apply_activation($1,$2) AS record',[cmd.tenant_id,cmd.id])).rows[0].record;
 await setupHistory(c,settings,{tenant:cmd.tenant_id,user:state.who.user_id,table:cmd.operation.replace('.activate',''),action:'activate',row:after,before:row.version,fields:['status'],correlationId,resource:context.resource});return after;
}
export async function activate(c,who,settings,{token,tenant,table,id,body,key,version,correlationId}){
 if(!activationTables.includes(table)||!uuid.test(tenant)||!uuid.test(id)||!Number.isInteger(version)||version<1||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key))error('VALIDATION_FAILED',422);body=activationInput(body);
 await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',['activation:'+tenant+':'+table+':'+id]);
 const authenticated=await setupAuthority(c,token,tenant);if(authenticated.who.user_id!==who.user_id)error('FORBIDDEN',403);
 const state=await actorState(c,tenant,authenticated.who.membership_id);state.who.auth_level=authenticated.who.auth_level;
 const row=await target(c,tenant,table,id);if(!row)error('NOT_FOUND',404);
 const operation=table+'.activate',digest=hash(canonical({table,action:'activate',id,body,version}));
 const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[tenant,who.user_id,operation,key])).rows[0];
 if(previous&&!Buffer.from(previous.request_hash).equals(digest))error('CONFLICT');
 const pins=previous?decodeActivationIntent(previous).value:null;
 const context=await authorization(c,state,tenant,table,row,body.evidence_object_id,pins);
 if(previous){const record=decodeReceipt(previous,table,row);const job=(await c.query('SELECT id FROM app.job_runs WHERE tenant_id=$1 AND kind=$2 AND source_key=$3',[tenant,operation,previous.id])).rows[0];return{record,jobId:job?.id};}
 if(row.version!==version)error('VERSION_MISMATCH',412);
 const school=table==='schools'?row:await target(c,tenant,'schools',row.school_id);
 const dates=(await c.query("SELECT (clock_timestamp() AT TIME ZONE $1)::date::text AS today,($2::date::timestamp AT TIME ZONE $1) AS due,($2::date+1)::timestamp AT TIME ZONE $1 AS expiry",[school.calendar_timezone,body.effective_on||new Date().toISOString().slice(0,10)])).rows[0];
 const on=body.effective_on||dates.today;
 if(on<dates.today||Date.parse(on)-Date.parse(dates.today)>365*86400000)error('VALIDATION_FAILED',422);
 await prerequisites(c,tenant,table,row,context.policies,on);
 if((await c.query("SELECT 1 FROM app.job_runs j JOIN app.command_requests r ON r.tenant_id=j.tenant_id AND r.id::text=j.source_key WHERE j.tenant_id=$1 AND j.kind=$2 AND r.result_resource_id=$3 AND j.status IN ('queued','running') LIMIT 1",[tenant,operation,id])).rows.length)error('COMMAND_PENDING');
 const cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,request_payload,status,result_resource_type,result_resource_id,claimed_at) VALUES ($1,$2,$3,$4,$5,$6,'claimed',$7,$8,clock_timestamp()) RETURNING *",[tenant,who.user_id,operation,key,digest,intent(row,state.who,body,on,context.policies,school),table,id])).rows[0];
 let record=row,jobId;
 if(on>dates.today){
  if(!settings.workerRole)error('SCHEDULER_NOT_CONFIGURED',503);
  const candidates=(await c.query("SELECT id,scope_manifest FROM app.service_principals WHERE tenant_id=$1 AND kind='worker' AND status='active' AND credential_secret_ref=$2 AND (expires_at IS NULL OR expires_at>$3::timestamptz+interval '30 seconds') ORDER BY id LIMIT 101",[tenant,'postgres-role:'+settings.workerRole,dates.due])).rows;
  if(candidates.length>100)error('SCHEDULER_NOT_CONFIGURED',503);
  const workers=[];for(const p of candidates){let grants;try{grants=workerManifest(p.scope_manifest);}catch{continue;}
   if(!grants.permissions.includes(operation)||!grants.capabilities.includes(capabilityKey(table,'activate')))continue;
   const scopes=(await c.query('SELECT * FROM app.scope_bindings WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[tenant,grants.scopes])).rows;
   if(scopes.length===new Set(grants.scopes).size&&scopes.some(s=>scopeMatches(s,context.resource)))workers.push(p);
  }
  if(workers.length!==1)error('SCHEDULER_NOT_CONFIGURED',503);
  const job=await enqueueJob(c,{tenant,kind:operation,sourceKey:cmd.id,principalId:workers[0].id,actorMembershipId:state.who.membership_id,scheduledAt:new Date(dates.due).toISOString(),expiresAt:new Date(dates.expiry).toISOString()});jobId=job.id;
 }else record=await apply(c,settings,cmd,state,row,context,correlationId);
 await authorization(c,state,tenant,table,record,body.evidence_object_id,decodeActivationIntent(cmd).value);
 await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[tenant,cmd.id,encodeReceipt(table,record)]);return{record,jobId};
}
async function workerSource(c,job,p){
 const cmd=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND id::text=$2',[job.tenant_id,job.source_key])).rows[0];if(!cmd||cmd.operation!==job.kind||cmd.status!=='completed')error('NOT_FOUND',404);
 const decoded=decodeActivationIntent(cmd);if(decoded.value.actor_membership_id!==job.actor_membership_id)error('FORBIDDEN',403);
 const state=await actorState(c,job.tenant_id,job.actor_membership_id);if(state.who.user_id!==cmd.actor_key)error('FORBIDDEN',403);
 const row=await target(c,job.tenant_id,decoded.table,decoded.value.target_id);if(!row)error('NOT_FOUND',404);
 const school=decoded.table==='schools'?row:await target(c,job.tenant_id,'schools',row.school_id);if(school.id!==decoded.value.school_id||school.calendar_timezone!==decoded.value.school_timezone||decoded.table==='academic_years'&&String(school.version)!==decoded.value.school_version)error('POLICY_CHANGED');
 const context=await authorization(c,state,job.tenant_id,decoded.table,row,decoded.body.evidence_object_id,decoded.value);
 const scopes=(await c.query('SELECT * FROM app.scope_bindings WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[job.tenant_id,p.grants.scopes])).rows;if(!scopes.some(s=>scopeMatches(s,context.resource)))error('FORBIDDEN',403);
 return{cmd,decoded,state,row,context};
}
export function activationOwners(settings){return jobRegistry(activationTables.map(table=>({kind:table+'.activate',permission:table+'.activate',capability:capabilityKey(table,'activate'),mode:'local_transaction',
 authorize:async(c,job,p)=>{try{await workerSource(c,job,p);return true;}catch(e){if(e instanceof AuthError)return false;throw e;}},
 run:async(c,job,p)=>{const source=await workerSource(c,job,p),{cmd,decoded,state,row,context}=source;
  const school=table==='schools'?row:await target(c,job.tenant_id,'schools',row.school_id);
  const today=(await c.query('SELECT (clock_timestamp() AT TIME ZONE $1)::date::text AS today',[school.calendar_timezone])).rows[0].today;
  if(today!==decoded.value.effective_on||row.version!==Number(decoded.value.expected_version))error('VERSION_MISMATCH',412);
  await prerequisites(c,job.tenant_id,table,row,context.policies,today);await apply(c,settings,cmd,state,row,context,crypto.randomUUID());
 }
})));}

export async function humanActivationJob(c,who,token,tenant,id){
 if(!uuid.test(tenant)||!uuid.test(id))error('VALIDATION_FAILED',422);
 const authenticated=await setupAuthority(c,token,tenant),state=await actorState(c,tenant,authenticated.who.membership_id);
 const job=(await c.query('SELECT * FROM app.job_runs WHERE tenant_id=$1 AND id=$2',[tenant,id])).rows[0];if(!job||job.actor_membership_id!==state.who.membership_id)error('NOT_FOUND',404);
 const cmd=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND id::text=$2',[tenant,job.source_key])).rows[0];if(!cmd||cmd.actor_key!==who.user_id||cmd.operation!==job.kind)error('NOT_FOUND',404);
 const decoded=decodeActivationIntent(cmd),row=await target(c,tenant,decoded.table,decoded.value.target_id);if(!row)error('NOT_FOUND',404);
 const context=await authorization(c,state,tenant,decoded.table,row,decoded.body.evidence_object_id,decoded.value);
 return{job,cmd,decoded,row,state,context};
}
