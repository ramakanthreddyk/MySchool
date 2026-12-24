import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupAuthority,setupCan,setupHistory} from '../setup/service.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const decisions=new Set(['promote','repeat','transfer','leave','graduate','hold']);
/** Raise a bounded public error for invalid or unavailable rollover state. */
const problem=(code='VALIDATION_FAILED',status=422)=>{throw new AuthError(code,status);};

/** Validate the bounded rollover plan before accessing school records. */
export function rolloverInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['source_year_id','target_year_id','mappings','exceptions'].includes(k))||!uuid.test(body.source_year_id)||!uuid.test(body.target_year_id)||body.source_year_id===body.target_year_id||!Array.isArray(body.mappings)||body.mappings.length>500||!Array.isArray(body.exceptions)||body.exceptions.length>10000)problem();
 const seenMap=new Set(),seenException=new Set();
 for(const m of body.mappings){if(!m||Object.keys(m).sort().join(',')!=='source_section_id,target_section_id'||!uuid.test(m.source_section_id)||!uuid.test(m.target_section_id)||seenMap.has(m.source_section_id))problem();seenMap.add(m.source_section_id);}
 for(const e of body.exceptions){if(!e||Object.keys(e).some(k=>!['student_id','decision','target_section_id'].includes(k))||!uuid.test(e.student_id)||!decisions.has(e.decision)||seenException.has(e.student_id)||e.target_section_id!==undefined&&!uuid.test(e.target_section_id)||['leave','graduate','hold'].includes(e.decision)&&e.target_section_id!==undefined||['repeat','transfer'].includes(e.decision)&&!e.target_section_id)problem();seenException.add(e.student_id);}
 return{source_year_id:body.source_year_id,target_year_id:body.target_year_id,mappings:body.mappings,exceptions:body.exceptions};
}

/** Require the existing school-scoped enrolment and student read/write authority. */
async function authority(c,who,token,tenant,school,write){
 const state=await setupAuthority(c,token,tenant),resource={tenant_id:tenant,school_id:school};
 const actions=write?['view','list','create','edit','apply']:['view','list'];
 if(state.who.user_id!==who.user_id||state.who.organisation_status!=='active'||!actions.every(action=>setupCan(state,'enrolments',action,resource))||!setupCan(state,'students','view',resource)||!setupCan(state,'academic_years','view',resource)||!setupCan(state,'sections','view',resource))problem('NOT_FOUND',404);
 if(write)await c.query('SELECT app.lock_activation_authority($1,$2)',[tenant,state.who.membership_id]);
 return resource;
}

/** Resolve the current roster and year-specific sections without exposing another school. */
async function sources(c,tenant,school,input){
 const years=(await c.query('SELECT id,school_id,label,status,starts_on::text,ends_on::text FROM app.academic_years WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[tenant,[input.source_year_id,input.target_year_id]])).rows;
 const source=years.find(y=>y.id===input.source_year_id),target=years.find(y=>y.id===input.target_year_id);
 if(!source||!target||source.school_id!==school||target.school_id!==school)problem('NOT_FOUND',404);
 if(source.status!=='active'||target.status!=='active'||!source.starts_on||!source.ends_on||!target.starts_on||!target.ends_on||source.ends_on>=target.starts_on||target.starts_on>target.ends_on)problem('PREREQUISITES_NOT_MET',409);
 const sections=(await c.query(`SELECT x.id,x.academic_year_id,x.programme_id,x.grade_id,x.name,x.capacity,x.status,g.status AS grade_status,g.name AS grade_name,g.progression_sequence,p.status AS programme_status
  FROM app.sections x JOIN app.programmes p ON p.tenant_id=x.tenant_id AND p.id=x.programme_id JOIN app.grades g ON g.tenant_id=x.tenant_id AND g.id=x.grade_id
  WHERE x.tenant_id=$1 AND p.school_id=$2 AND x.academic_year_id=ANY($3::uuid[]) ORDER BY x.id`,[tenant,school,[source.id,target.id]])).rows;
 const roster=(await c.query(`SELECT e.id,e.version,e.student_id,e.section_id,e.programme_id,e.effective_from::text,e.effective_to::text,e.billable,s.legal_name,s.preferred_name,s.status AS student_status,s.merged_into_id
  FROM app.enrolments e JOIN app.students s ON s.tenant_id=e.tenant_id AND s.id=e.student_id
  WHERE e.tenant_id=$1 AND e.school_id=$2 AND e.academic_year_id=$3 AND e.status='active' AND e.effective_from<=$4::date
   AND (e.effective_to IS NULL OR e.effective_to>=$4::date) ORDER BY e.student_id,e.id`,[tenant,school,source.id,source.ends_on])).rows;
 const existing=(await c.query(`SELECT e.id,e.student_id,e.section_id,e.academic_year_id,e.status,e.effective_from::text,e.effective_to::text
  FROM app.enrolments e WHERE e.tenant_id=$1 AND e.school_id=$2 AND e.status IN ('draft','approved','scheduled','active','ended')
   AND e.effective_from<=$4::date AND (e.effective_to IS NULL OR e.effective_to>=$3::date) ORDER BY e.id`,[tenant,school,target.starts_on,target.ends_on])).rows;
 return{source,target,sections,roster,existing};
}

/** Build a deterministic preview with per-student validation and section totals. */
export async function rolloverPreview(c,who,{token,tenant,school,body}){
 if(!uuid.test(tenant)||!uuid.test(school))problem();
 const input=rolloverInput(body);await authority(c,who,token,tenant,school,true);
 const data=await sources(c,tenant,school,input),bySection=new Map(data.sections.map(s=>[s.id,s])),mapped=new Map(input.mappings.map(m=>[m.source_section_id,m.target_section_id])),exceptions=new Map(input.exceptions.map(e=>[e.student_id,e])),rosterIds=new Set(data.roster.map(e=>e.student_id));
 if(input.exceptions.some(e=>!rosterIds.has(e.student_id))||input.mappings.some(m=>bySection.get(m.source_section_id)?.academic_year_id!==data.source.id))problem();
 const targetExisting=new Map(),existingByStudent=new Map();
 for(const e of data.existing){if(e.status!=='draft'&&e.status!=='ended')targetExisting.set(e.section_id,(targetExisting.get(e.section_id)||0)+1);if(!existingByStudent.has(e.student_id))existingByStudent.set(e.student_id,[]);existingByStudent.get(e.student_id).push(e);}
 const counts=new Map(),rows=[];
 for(const e of data.roster){
  const sourceSection=bySection.get(e.section_id),override=exceptions.get(e.student_id),decision=override?.decision||'promote',targetId=override?.target_section_id||mapped.get(e.section_id)||null,targetSection=targetId?bySection.get(targetId):null,errors=[];
  if(!sourceSection||sourceSection.academic_year_id!==data.source.id)errors.push('Invalid source section');
  if(e.student_status!=='active'||e.merged_into_id)errors.push('Student is not active');
  // Every decision must account for a placement already covering the target year.
  if((existingByStudent.get(e.student_id)||[]).some(x=>x.id!==e.id))errors.push('Duplicate or overlapping enrolment');
  if(!['leave','graduate','hold'].includes(decision)){
   if(!targetId)errors.push('Missing class mapping');
   else if(!targetSection||targetSection.academic_year_id!==data.target.id||targetSection.status!=='active'||targetSection.grade_status!=='active'||targetSection.programme_status!=='active')errors.push('Invalid target section');
   else{
    if(decision==='repeat'&&targetSection.grade_id!==sourceSection?.grade_id)errors.push('Repeater must stay in the same grade');
    if(decision==='promote'&&Number(targetSection.progression_sequence)<=Number(sourceSection?.progression_sequence))errors.push('Promotion must advance a grade');
    counts.set(targetId,(counts.get(targetId)||0)+1);
   }
  }
  rows.push({student_id:e.student_id,student_name:e.preferred_name||e.legal_name,source_enrolment_id:e.id,source_section_id:e.section_id,source_label:sourceSection?`${sourceSection.grade_name} / Section ${sourceSection.name}`:'Unavailable',decision,target_section_id:['leave','graduate','hold'].includes(decision)?null:targetId,target_label:targetSection?`${targetSection.grade_name} / Section ${targetSection.name}`:null,errors});
 }
 for(const row of rows)if(row.target_section_id){const s=bySection.get(row.target_section_id);if(s&&(targetExisting.get(s.id)||0)+(counts.get(s.id)||0)>s.capacity)row.errors.push('Target class capacity exceeded');}
 // Group once for large rosters. Never skip a grade just to match a section name.
 const groups=new Map(),seen=new Map();
 for(const row of rows){
  const group=groups.get(row.source_section_id)||{label:row.source_label,students:0};
  group.students++;groups.set(row.source_section_id,group);
  const previous=seen.get(row.student_id);
  if(previous){
   const message='Multiple source placements';
   if(!previous.errors.includes(message))previous.errors.push(message);
   row.errors.push(message);
  }
  seen.set(row.student_id,row);
 }
 const targets=data.sections.filter(s=>s.academic_year_id===data.target.id&&s.status==='active'&&s.grade_status==='active'&&s.programme_status==='active');
 const programmes=new Map();
 for(const section of targets){
  const grades=programmes.get(section.programme_id)||new Map(),sequence=Number(section.progression_sequence);
  const names=grades.get(sequence)||new Map(),name=section.name.trim().toLowerCase();
  names.set(name,names.has(name)?null:section.id);
  grades.set(sequence,names);programmes.set(section.programme_id,grades);
 }
 const classes=[...groups].map(([id,{label,students}])=>{
  const source=bySection.get(id),grades=programmes.get(source?.programme_id);
  let next=Infinity;
  for(const sequence of grades?.keys()||[])if(sequence>Number(source.progression_sequence)&&sequence<next)next=sequence;
  const suggestion=grades?.get(next)?.get(source.name.trim().toLowerCase())||null;
  return{source_section_id:id,label,section_name:source?.name||null,grade_id:source?.grade_id||null,progression_sequence:source?.progression_sequence??null,students,target_section_id:mapped.get(id)||null,suggested_target_section_id:suggestion};
 });
 const target_sections=targets.map(s=>({id:s.id,label:`${s.grade_name} / Section ${s.name}`,section_name:s.name,grade_id:s.grade_id,progression_sequence:s.progression_sequence,capacity:s.capacity,occupied:targetExisting.get(s.id)||0,proposed:counts.get(s.id)||0,status:s.status}));
 const digest=hash(canonical({input,source:data.source,target:data.target,sections:data.sections,roster:data.roster,existing:data.existing})).toString('hex');
 return{school_id:school,source_year:data.source,target_year:data.target,classes,target_sections,rows,total:rows.length,ready:rows.length>0&&rows.every(r=>!r.errors.length),digest};
}

/** Apply a preview in one transaction, retaining idempotent batch and item receipts. */
export async function rolloverApply(c,who,settings,{token,tenant,school,body,key,correlationId}){
 if(!body||typeof body!=='object'||Object.keys(body).some(k=>!['source_year_id','target_year_id','mappings','exceptions','digest','confirm'].includes(k))||typeof body.digest!=='string'||!/^[0-9a-f]{64}$/.test(body.digest)||body.confirm!==true||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key))problem();
 const input=rolloverInput({source_year_id:body.source_year_id,target_year_id:body.target_year_id,mappings:body.mappings,exceptions:body.exceptions}),requestHash=hash(canonical({input,digest:body.digest}));
 await c.query("SET LOCAL statement_timeout='15min'");await c.query("SET LOCAL lock_timeout='5s'");
 await authority(c,who,token,tenant,school,true);
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[`rollover:${tenant}:${school}:${input.target_year_id}`]);
 const prior=(await c.query('SELECT id,school_id,request_hash,summary FROM app.academic_rollover_batches WHERE tenant_id=$1 AND actor_user_id=$2 AND request_key=$3',[tenant,who.user_id,key])).rows[0];
 if(prior){if(prior.school_id!==school)problem('NOT_FOUND',404);if(!Buffer.from(prior.request_hash).equals(requestHash))problem('CONFLICT',409);return{id:prior.id,...prior.summary,replayed:true};}
 const preview=await rolloverPreview(c,who,{token,tenant,school,body:input});
 if(preview.digest!==body.digest)problem('VERSION_MISMATCH',412);
 if(!preview.ready)problem('PREREQUISITES_NOT_MET',409);
 const sourceByStudent=new Map((await c.query('SELECT id,student_id,version,effective_to::text,billable FROM app.enrolments WHERE tenant_id=$1 AND id=ANY($2::uuid[]) FOR UPDATE',[tenant,preview.rows.map(r=>r.source_enrolment_id)])).rows.map(e=>[e.student_id,e]));
 /** Count one explicit exception without changing the roster. */
 const tally=decision=>preview.rows.filter(row=>row.decision===decision).length;
 const resource={tenant_id:tenant,school_id:school},summary={total:preview.total,placed:preview.rows.filter(row=>row.target_section_id).length,repeated:tally('repeat'),transferred:tally('transfer'),left:tally('leave'),graduated:tally('graduate'),held:tally('hold'),source_year_id:input.source_year_id,target_year_id:input.target_year_id};
 const batch=(await c.query('INSERT INTO app.academic_rollover_batches(tenant_id,school_id,source_year_id,target_year_id,actor_user_id,request_key,request_hash,preview_digest,summary) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[tenant,school,input.source_year_id,input.target_year_id,who.user_id,key,requestHash,preview.digest,summary])).rows[0];
 for(const row of preview.rows){
  const old=sourceByStudent.get(row.student_id),action=row.decision;let targetId=null;
  if(old.effective_to===null){const updated=(await c.query('UPDATE app.enrolments SET effective_to=$3::date,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING to_jsonb(enrolments) AS record',[tenant,old.id,preview.source_year.ends_on])).rows[0].record;await setupHistory(c,settings,{tenant,user:who.user_id,table:'enrolments',action:'edit',row:updated,before:old.version,fields:['effective_to'],correlationId,resource});}
  if(row.target_section_id){
   const created=(await c.query('SELECT app.create_rollover_placement($1,$2,$3,$4,$5,$6::date,$7::date) AS record',[token,tenant,old.id,input.target_year_id,row.target_section_id,preview.target_year.starts_on,preview.target_year.ends_on])).rows[0].record;
   targetId=created.id;await setupHistory(c,settings,{tenant,user:who.user_id,table:'enrolments',action:'create',row:created,before:0,fields:['student_id','school_id','programme_id','academic_year_id','section_id','effective_from','effective_to','status','billable'],correlationId,resource});
  }
  await c.query('INSERT INTO app.academic_rollover_items(tenant_id,batch_id,student_id,source_enrolment_id,source_section_id,target_year_id,target_section_id,target_enrolment_id,decision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[tenant,batch.id,row.student_id,row.source_enrolment_id,row.source_section_id,input.target_year_id,row.target_section_id,targetId,action]);
 }
 await setupHistory(c,settings,{tenant,user:who.user_id,table:'academic_rollover_batches',action:'create',row:{id:batch.id,version:1},before:0,fields:['source_year_id','target_year_id','summary'],correlationId,resource,descriptor:{owner:'students',module:'F03'},auditOnly:true});
 await authority(c,who,token,tenant,school,true);
 return{id:batch.id,...summary,replayed:false};
}

/** Return only applied rollover receipts inside the caller's school scope. */
export async function rolloverRead(c,who,{token,tenant,school,id}){
 if(!uuid.test(tenant)||!uuid.test(school)||id!==null&&!uuid.test(id))problem();
 await authority(c,who,token,tenant,school,false);
 if(id){const batch=(await c.query('SELECT id,source_year_id,target_year_id,summary,created_at FROM app.academic_rollover_batches WHERE tenant_id=$1 AND school_id=$2 AND id=$3',[tenant,school,id])).rows[0];if(!batch)problem('NOT_FOUND',404);const items=(await c.query('SELECT student_id,source_section_id,target_section_id,target_enrolment_id,decision FROM app.academic_rollover_items WHERE tenant_id=$1 AND batch_id=$2 ORDER BY student_id',[tenant,id])).rows;return{...batch,items};}
 const items=(await c.query('SELECT id,source_year_id,target_year_id,summary,created_at FROM app.academic_rollover_batches WHERE tenant_id=$1 AND school_id=$2 ORDER BY created_at DESC LIMIT 20',[tenant,school])).rows;return{items};
}
