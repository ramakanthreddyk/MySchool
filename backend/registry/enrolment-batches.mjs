import {AuthError} from '../auth/store.mjs';
import {setupAuthority,setupCan} from '../setup/service.mjs';
import {studentCan,studentCapacity} from './students.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Reject non-string and malformed identifiers before querying. */
const validId=value=>typeof value==='string'&&uuid.test(value);
/** Forbid extra fields, including student or guardian details. */
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.split(' ').sort().join(',');
/** Reject impossible calendar dates. */
const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
/** Return a public validation error. */
const invalid=()=>{throw new AuthError('VALIDATION_FAILED',422);};
/** Avoid disclosing whether a foreign batch exists. */
const unavailable=()=>{throw new AuthError('NOT_FOUND',404);};
/** Keep names, CSV contents and free-form reasons out of the recovery plan. */
function validate(plan){
 const {kind,items}=plan||{},file=['import','place'].includes(kind),place=kind==='place';
 if(!['approve','apply','place','import'].includes(kind)||!exact(plan,'id kind items'+(file?' file_hash':'')+(place?' year start end billable':''))||
  !validId(plan.id)||!Array.isArray(items)||!items.length||items.length>1000)invalid();
 if(file&&(typeof plan.file_hash!=='string'||!/^[a-f0-9]{64}$/.test(plan.file_hash)))invalid();
 if(place&&(!validId(plan.year)||!date(plan.start)||!date(plan.end)||plan.end<plan.start||typeof plan.billable!=='boolean'))invalid();
 const seen=new Set();
 for(const item of items){
  if(!exact(item,place?'line section programme':file?'line':'id version'))invalid();
  if(file?(!Number.isInteger(item.line)||item.line<2||item.line>2097153):(!validId(item.id)||!Number.isSafeInteger(item.version)||item.version<1||item.version>2147483647))invalid();
  if(place&&(!validId(item.section)||!validId(item.programme)))invalid();
  const value=file?item.line:item.id;
  if(seen.has(value))invalid();
  seen.add(value);
 }
}
/** Restrict even the history counts to the initiating account and current school permissions. */
export async function enrolmentBatches(c,who,{token,tenant,school,body,id,offset,submit=false,check=false,kind=null,limit=10}){
 if(!validId(tenant)||!validId(school)||id&&!validId(id)||!Number.isSafeInteger(offset)||offset<0||offset>1000000||![10,25,50].includes(limit))invalid();
 const state=await setupAuthority(c,token,tenant),scope={tenant_id:tenant,school_id:school};
 if(state.who.user_id!==who.user_id||state.who.organisation_status!=='active'||!studentCan(state,'list',scope,true))unavailable();
 const kinds=[];
 /** Match the current school action grant. */
 const enrol=action=>setupCan(state,'enrolments',action,scope);
 if(studentCan(state,'create',scope,true)){
  kinds.push('import');
  if(enrol('view')&&enrol('create'))kinds.push('place');
 }
 if(enrol('view')&&enrol('list'))for(const action of ['approve','apply'])if(enrol(action))kinds.push(action);
 if(!kinds.length)unavailable();
 const params=[tenant,school,who.user_id];
 if(submit){
  if(!kinds.includes('approve'))unavailable();
  if(!exact(body,'id items reason')||!validId(body.id)||!Array.isArray(body.items)||body.items.length<1||body.items.length>10)invalid();
  const {rows}=await c.query("SELECT plan FROM app.enrolment_batches WHERE tenant_id=$1 AND school_id=$2 AND actor_user_id=$3 AND id=$4 AND kind='approve'",[...params,body.id]);
  if(!rows.length)unavailable();
  const seen=new Set();
  for(const item of body.items){
   if(!exact(item,'index id version')||!Number.isInteger(item.index)||seen.has(item.index))invalid();
   const saved=rows[0].plan.items[item.index];
   if(!saved||saved.id!==item.id||saved.version!==item.version)invalid();
   seen.add(item.index);
  }
  return who.user_id;
 }
 if(check){
  if(!kinds.includes('import'))unavailable();
  if(!exact(body,'references')||!Array.isArray(body.references)||body.references.length>1000||
   body.references.some(value=>typeof value!=='string'||!value||[...value].length>64||value.includes('\0')))invalid();
  const remaining=await studentCapacity(c,state,tenant,school);
  const matches=await c.query('SELECT local_reference FROM app.students WHERE tenant_id=$1 AND school_id=$2 AND local_reference=ANY($3::text[])',[tenant,school,body.references]);
  return {remaining,existing:matches.rows.map(r=>r.local_reference)};
 }
 if(body!==undefined){
  validate(body);
  if(!kinds.includes(body.kind))unavailable();
  if(['approve','apply'].includes(body.kind)){
   const rows=await c.query('SELECT id FROM app.enrolments WHERE tenant_id=$1 AND school_id=$2 AND id=ANY($3::uuid[])',[tenant,school,body.items.map(r=>r.id)]);
   if(rows.rows.length!==body.items.length)unavailable();
  }
  if(body.kind==='place'){
   const sections=await c.query(`SELECT x.id,x.programme_id FROM app.sections x JOIN app.academic_years y ON y.tenant_id=x.tenant_id AND y.id=x.academic_year_id
    WHERE x.tenant_id=$1 AND y.school_id=$2 AND y.id=$3 AND y.ends_on=$4::date AND y.starts_on<=$5::date`,[tenant,school,body.year,body.end,body.start]);
   const programmes=new Map(sections.rows.map(x=>[x.id,x.programme_id]));
   if(body.items.some(x=>programmes.get(x.section)!==x.programme))unavailable();
  }
  if(['place','import'].includes(body.kind)&&body.items.length>await studentCapacity(c,state,tenant,school)){
   // An idempotent retry after some successful writes must still find the original plan.
   const prior=await c.query('SELECT 1 FROM app.enrolment_batches WHERE tenant_id=$1 AND school_id=$2 AND actor_user_id=$3 AND id=$4',[...params,body.id]);
   if(!prior.rows.length)throw new AuthError('CAPACITY_EXCEEDED',409);
  }
  const values=[...params,body.id,body.kind,body];
  await c.query('INSERT INTO app.enrolment_batches(tenant_id,school_id,actor_user_id,id,kind,plan) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',values);
  const same=await c.query('SELECT id FROM app.enrolment_batches WHERE tenant_id=$1 AND school_id=$2 AND actor_user_id=$3 AND id=$4 AND kind=$5 AND plan=$6::jsonb',values);
  if(!same.rows.length)throw new AuthError('CONFLICT',409);
  return {id:body.id};
 }
 // Resolve exact command keys, never infer success from a similar placement or another actor's work.
 const allowed=kind?kinds.filter(value=>value===kind):kinds;
 const total=id?1:(await c.query('SELECT count(*)::int AS total FROM app.enrolment_batches WHERE tenant_id=$1 AND school_id=$2 AND actor_user_id=$3 AND kind=ANY($4::text[])',[...params,allowed])).rows[0].total;
 const result=await c.query(`WITH batches AS (
   SELECT * FROM app.enrolment_batches WHERE tenant_id=$1 AND school_id=$2 AND actor_user_id=$3 AND kind=ANY($4::text[])
    AND ($5::uuid IS NULL OR id=$5) ORDER BY created_at DESC,id DESC LIMIT $7 OFFSET $6
  )
  SELECT b.id,b.kind,b.created_at,
   CASE WHEN $5::uuid IS NOT NULL THEN b.plan END AS plan,progress.*
  FROM batches b CROSS JOIN LATERAL (
   -- The summary needs only completed imports. Match canonical row keys in the
   -- command index instead of expanding thousands of unsent CSV rows.
   SELECT jsonb_array_length(b.plan->'items') AS total,
    count(*) FILTER(WHERE b.kind='import' OR placed.id IS NOT NULL)::int AS completed,0 AS changed,NULL::jsonb AS receipts
   FROM app.command_requests profile
   JOIN app.students student ON student.tenant_id=b.tenant_id AND student.school_id=b.school_id AND student.id=profile.result_resource_id
   LEFT JOIN app.command_requests draft ON b.kind='place' AND draft.tenant_id=b.tenant_id AND draft.actor_key=b.actor_user_id::text
    AND draft.operation='enrolments.create' AND draft.status='completed' AND draft.key=b.id::text||':placement:'||split_part(profile.key,':',3)
   LEFT JOIN app.enrolments placed ON placed.tenant_id=b.tenant_id AND placed.school_id=b.school_id AND placed.id=draft.result_resource_id AND placed.student_id=student.id
   WHERE profile.tenant_id=b.tenant_id AND profile.actor_key=b.actor_user_id::text AND profile.status='completed' AND profile.operation='students.create'
    AND profile.key>=(b.id::text||':student:1') AND profile.key<(b.id::text||':student:9999')
    AND profile.key=b.id::text||':student:'||split_part(profile.key,':',3)
    AND CASE WHEN split_part(profile.key,':',3) ~ '^[1-9][0-9]{0,3}$' THEN split_part(profile.key,':',3)::int<=jsonb_array_length(b.plan->'items') ELSE false END
   HAVING $5::uuid IS NULL AND b.kind IN ('import','place')
   UNION ALL
   SELECT count(*)::int AS total,count(*) FILTER(WHERE CASE WHEN b.kind='import' THEN s.id IS NOT NULL ELSE e.id IS NOT NULL END)::int AS completed,
    count(*) FILTER(WHERE b.kind IN ('approve','apply') AND e.id IS NULL AND pending.id IS NULL)::int AS changed,
    CASE WHEN $5::uuid IS NOT NULL THEN jsonb_agg(jsonb_build_object('student',s.id,'enrolment',e.id) ORDER BY i.n) END AS receipts
   FROM jsonb_array_elements(CASE WHEN $5::uuid IS NULL AND b.kind IN ('import','place') THEN '[]'::jsonb ELSE b.plan->'items' END) WITH ORDINALITY AS i(item,n)
   LEFT JOIN app.command_requests p ON b.kind IN ('import','place') AND p.tenant_id=b.tenant_id AND p.actor_key::text=b.actor_user_id::text AND p.operation='students.create'
    AND p.key=b.id::text||':student:'||i.n AND p.status='completed'
   LEFT JOIN app.students s ON s.tenant_id=b.tenant_id AND s.school_id=b.school_id AND s.id=p.result_resource_id
   LEFT JOIN app.command_requests r ON b.kind<>'import' AND r.tenant_id=b.tenant_id AND r.actor_key::text=b.actor_user_id::text AND r.status='completed'
    AND r.operation='enrolments.'||CASE WHEN b.kind='place' THEN 'create' ELSE b.kind END AND r.key=b.id::text||':placement:'||i.n
   LEFT JOIN app.enrolments e ON e.tenant_id=b.tenant_id AND e.school_id=b.school_id AND e.id=r.result_resource_id
    AND (CASE WHEN b.kind='place' THEN e.student_id=s.id ELSE e.id::text=i.item->>'id' END)
   LEFT JOIN app.enrolments pending ON pending.tenant_id=b.tenant_id AND pending.school_id=b.school_id
    AND pending.id=(i.item->>'id')::uuid AND pending.version=(i.item->>'version')::integer
    AND pending.status=CASE b.kind WHEN 'approve' THEN 'draft' ELSE 'approved' END
   HAVING $5::uuid IS NOT NULL OR b.kind IN ('approve','apply')
  ) progress ORDER BY b.created_at DESC,b.id DESC`,[...params,allowed,id,offset,limit]);
 if(id&&!result.rows.length)unavailable();
 return {items:result.rows,more:offset+result.rows.length<total,total};
}
