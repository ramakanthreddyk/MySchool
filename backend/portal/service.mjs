import {AuthError} from '../auth/store.mjs';
import {setupAuthority} from '../setup/service.mjs';
import {authorize,profileAllows} from '../access/policy.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
const denied=()=>{throw new AuthError('NOT_FOUND',404);};
/** Keep shortcuts stable through date or label corrections without exposing school IDs. */
function yearKey(tenant,school,student,id){
 return hash(canonical(['family-year',tenant,school,student,id])).toString('hex');
}
/** Project one purpose only after its portal page has verified the current child link and grant. */
async function historical(c,tenant,school,student,field){
 const rows=(await c.query(`SELECT e.id AS placement,y.id,y.label AS academic_year_label,g.name AS grade_name,x.name AS section_name,h.value,h.mark_ids
  FROM app.enrolments e
  JOIN app.academic_years y ON y.tenant_id=e.tenant_id AND y.id=e.academic_year_id AND y.school_id=e.school_id
  JOIN app.sections x ON x.tenant_id=e.tenant_id AND x.id=e.section_id AND x.academic_year_id=y.id
  JOIN app.grades g ON g.tenant_id=e.tenant_id AND g.id=x.grade_id AND g.school_id=e.school_id
  JOIN LATERAL (SELECT snapshot->($4::text) AS value,CASE WHEN $4::text='marks' THEN snapshot->'mark_ids' END AS mark_ids FROM app.school_history
   WHERE tenant_id=e.tenant_id AND enrolment_id=e.id ORDER BY revision DESC LIMIT 1) h ON true
  WHERE e.tenant_id=$1 AND e.school_id=$2 AND e.student_id=$3 AND e.status='ended'
  ORDER BY e.effective_to DESC,e.id`,[tenant,school,student,field])).rows;
 const years=rows.filter(r=>field==='marks'?r.value?.length:r.value).map(({id,placement,mark_ids,value,...year})=>{
  // Legacy snapshots use the same initial IDs as the school history editor.
  const records=field!=='marks'?value:value.map((mark,i)=>{
   const identity=mark_ids?.[i]??placement.slice(0,-3)+i.toString(16).padStart(3,'0');
   return {...mark,mark_key:hash(canonical(['family-archive',tenant,school,student,placement,identity])).toString('hex')};
  });
  return {...year,year_key:yearKey(tenant,school,student,id),archive:{[field]:records}};
 });
 return years.length?{historical:years}:{};
}
/** Only expose the linked child's school dates after the purpose-specific page is authorised. */
async function schoolYears(c,tenant,school,student){
 const {rows}=await c.query(`SELECT DISTINCT y.id,y.label,y.starts_on::text AS starts_on,y.ends_on::text AS ends_on
  FROM app.enrolments e JOIN app.academic_years y
   ON y.tenant_id=e.tenant_id AND y.school_id=e.school_id AND y.id=e.academic_year_id
  WHERE e.tenant_id=$1 AND e.school_id=$2 AND e.student_id=$3 AND e.status IN ('active','ended')
  ORDER BY starts_on DESC,ends_on DESC,label`,[tenant,school,student]);
 return rows.length?{academic_years:rows.map(({id,...year})=>({...year,year_key:yearKey(tenant,school,student,id)}))}:{};
}
/** Resolve the same current class for the linked child list and the final print check. */
async function placements(c,tenant,page){
 return page.length?(await c.query(`SELECT permitted.id,s.name AS school_name,placement.class_name,placement.section_name,placement.placement_id
   FROM jsonb_to_recordset($2::jsonb) AS permitted(id uuid,school_id uuid)
   JOIN app.schools s ON s.tenant_id=$1 AND s.id=permitted.school_id
   LEFT JOIN LATERAL (
    SELECT g.name AS class_name,x.name AS section_name,e.id AS placement_id
    FROM app.enrolments e
    JOIN app.academic_years y ON y.tenant_id=e.tenant_id AND y.id=e.academic_year_id AND y.school_id=e.school_id
    JOIN app.sections x ON x.tenant_id=e.tenant_id AND x.id=e.section_id AND x.academic_year_id=e.academic_year_id
    JOIN app.grades g ON g.tenant_id=e.tenant_id AND g.id=x.grade_id AND g.school_id=e.school_id
    WHERE e.tenant_id=$1 AND e.student_id=permitted.id AND e.school_id=permitted.school_id
     AND e.status='active' AND e.effective_from<=(now() AT TIME ZONE s.calendar_timezone)::date
     AND (e.effective_to IS NULL OR e.effective_to>=(now() AT TIME ZONE s.calendar_timezone)::date)
    ORDER BY e.effective_from DESC,e.id DESC LIMIT 1
   ) placement ON true`,[tenant,JSON.stringify(page.map(({id,school_id})=>({id,school_id})))] )).rows:[];
}
export function guardianPortalService({tx}){return{async children({tenant,token,studentId=null,limit=50,cursor=null}){
 return tx(tenant,async c=>{
  const state=await setupAuthority(c,token,tenant);await c.query('SELECT app.lock_activation_authority($1::uuid,$2::uuid)',[tenant,state.who.membership_id]);
  if(state.who.organisation_status!=='active')denied();
  // A blocked module is unavailable, not an empty family relationship. Apply
  // the same all-binding module gate as authorize before reading child sources.
  if(!profileAllows(state.bindings,['portal.children']))denied();
  const rows=(await c.query('SELECT app.guardian_portal_children_source($1::uuid,$2::uuid,$3::uuid) AS source',[tenant,state.who.membership_id,studentId])).rows[0].source;
  if(rows.length>1000)throw new AuthError('CAPACITY_EXCEEDED',409);
  const can=school=>authorize(state.bindings,{permission:'portal.children',resource:{tenant_id:tenant,school_id:school},capability:'students.students.view',grants:state.grants,authLevel:state.who.auth_level,relationship:true,workflow:true,policy:true,operationReady:true});
  // A portal role never contributes staff field clearances. The closed DTO
  // below is the only family projection even for dual staff/guardian users.
  const visible=rows.filter(r=>can(r.school_id));
  if(studentId&&!visible.length)denied();
  const unique=[...new Map(visible.map(r=>[r.id,r])).values()].sort((a,b)=>a.id.localeCompare(b.id));
  const fingerprint=hash(canonical({tenant,member:state.who.membership_id,studentId,bindings:state.bindings,grants:state.grants,sources:visible})).toString('hex');
  let after=null;
  if(cursor){try{const decoded=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));if(Object.keys(decoded).length!==2||decoded.f!==fingerprint||!unique.some(r=>r.id===decoded.id))throw Error();after=decoded.id;}catch{throw new AuthError('VALIDATION_FAILED',422);}}
  const remaining=unique.filter(r=>!after||r.id>after),page=remaining.slice(0,limit);
  // Enrich only children already cleared by the guardian source and school-scoped permission check.
  const details=await placements(c,tenant,page);
  const byChild=new Map(details.map(row=>[row.id,row]));
  // A child can be re-linked while the browser is offline. Do not expose grant identifiers.
  const links=new Map();
  for(const r of visible){
   if(!links.has(r.id))links.set(r.id,[]);
   links.get(r.id).push([r.link_id,r.link_version,r.grant_id,r.grant_version,r.access_version,r.binding_id,r.binding_version]);
  }
  const accessStamp=id=>hash(canonical([tenant,state.who.membership_id,id,links.get(id)])).toString('hex');
  return{items:page.map(({id,display_name,school_id})=>({id,access_stamp:accessStamp(id),display_name,school_id,school_name:byChild.get(id)?.school_name??null,class_name:byChild.get(id)?.class_name??null,section_name:byChild.get(id)?.section_name??null})),next_cursor:remaining.length>limit?Buffer.from(JSON.stringify({f:fingerprint,id:page.at(-1).id})).toString('base64url'):null};
 });
},
 /** Published daily attendance only; the SQL source rechecks the child's current attendance purpose on every page. */
 async attendance({tenant,token,studentId,limit=50,cursor=null}){
  return tx(tenant,async c=>{
   const state=await setupAuthority(c,token,tenant);await c.query('SELECT app.lock_activation_authority($1::uuid,$2::uuid)',[tenant,state.who.membership_id]);
   if(state.who.organisation_status!=='active')denied();
   const source=(await c.query('SELECT app.guardian_portal_children_source($1::uuid,$2::uuid,$3::uuid) AS source',[tenant,state.who.membership_id,studentId])).rows[0]?.source;
   const school=source?.[0]?.school_id;
   if(!school||!authorize(state.bindings,{permission:'portal.attendance',resource:{tenant_id:tenant,school_id:school},capability:'students.students.view',grants:state.grants,authLevel:state.who.auth_level,relationship:true,workflow:true,policy:true,operationReady:true}))denied();
   const fingerprint=hash(canonical({tenant,member:state.who.membership_id,studentId,bindings:state.bindings,grants:state.grants,source})).toString('hex');
   let beforeDate=null,beforeItem=null;
   if(cursor){try{
    const decoded=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));
    if(Object.keys(decoded).length!==3||decoded.f!==fingerprint||typeof decoded.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(decoded.date)||!Number.isFinite(Date.parse(decoded.date))||new Date(decoded.date).toISOString().slice(0,10)!==decoded.date||typeof decoded.id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(decoded.id))throw Error();
    beforeDate=decoded.date;beforeItem=decoded.id;
   }catch{throw new AuthError('VALIDATION_FAILED',422);}}
   const rows=(await c.query('SELECT app.guardian_portal_attendance_page($1::uuid,$2::uuid,$3::uuid,$4::date,$5::uuid,$6::integer) AS page',[tenant,state.who.membership_id,studentId,beforeDate,beforeItem,limit])).rows[0]?.page;
   if(!rows)denied();
   const page=rows.slice(0,limit),last=page.at(-1);
   const archive=!cursor?await historical(c,tenant,school,studentId,'attendance'):{};
   return{...archive,...(!cursor&&(page.length||archive.historical)?await schoolYears(c,tenant,school,studentId):{}),items:page.map(({local_date,code})=>({local_date,code})),next_cursor:rows.length>limit?Buffer.from(JSON.stringify({f:fingerprint,date:last.local_date,id:last.id})).toString('base64url'):null};
  });
 },
 /** Published assessment marks/grades only; every page rechecks the current academic purpose. */
 async results({tenant,token,studentId,limit=50,cursor=null,reportVersion=false}){
  return tx(tenant,async c=>{
   const state=await setupAuthority(c,token,tenant);await c.query('SELECT app.lock_activation_authority($1::uuid,$2::uuid)',[tenant,state.who.membership_id]);
   if(state.who.organisation_status!=='active')denied();
   const source=(await c.query('SELECT app.guardian_portal_children_source($1::uuid,$2::uuid,$3::uuid) AS source',[tenant,state.who.membership_id,studentId])).rows[0]?.source;
   const school=source?.[0]?.school_id;
   if(!school||!authorize(state.bindings,{permission:'portal.results',resource:{tenant_id:tenant,school_id:school},capability:'students.students.view',grants:state.grants,authLevel:state.who.auth_level,relationship:true,workflow:true,policy:true,operationReady:true}))denied();
   const fingerprint=hash(canonical({tenant,member:state.who.membership_id,studentId,bindings:state.bindings,grants:state.grants,source})).toString('hex');
   let beforeDate=null,beforeItem=null;
   if(cursor){try{
    const decoded=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));
    if(Object.keys(decoded).length!==3||decoded.f!==fingerprint||typeof decoded.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(decoded.date)||!Number.isFinite(Date.parse(decoded.date))||new Date(decoded.date).toISOString().slice(0,10)!==decoded.date||typeof decoded.id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(decoded.id))throw Error();
    beforeDate=decoded.date;beforeItem=decoded.id;
   }catch{throw new AuthError('VALIDATION_FAILED',422);}}
   const rows=(await c.query('SELECT app.guardian_portal_results_page($1::uuid,$2::uuid,$3::uuid,$4::date,$5::uuid,$6::integer) AS page',[tenant,state.who.membership_id,studentId,beforeDate,beforeItem,limit])).rows[0]?.page;
   if(!rows)denied();
   // Only after the guardian projection authorises this child. Corrections increment the
   // individual result version, so edits to classmates do not invalidate this report.
   const archive=!cursor?await historical(c,tenant,school,studentId,'marks'):{};
   if(reportVersion&&!cursor){
    // A report includes the current child identity. Never use an academic grant alone
    // to infer attendance history or class details.
    const allowed=permission=>authorize(state.bindings,{permission,resource:{tenant_id:tenant,school_id:school},capability:'students.students.view',grants:state.grants,authLevel:state.who.auth_level,relationship:true,workflow:true,policy:true,operationReady:true});
    if(!profileAllows(state.bindings,['portal.children'])||!allowed('portal.children'))denied();
    const [placement]=await placements(c,tenant,[source[0]]);
    if(!placement)denied();
    let attendance=null;
    if(allowed('portal.attendance')){
     const check=await c.query('SELECT app.guardian_portal_attendance_page($1::uuid,$2::uuid,$3::uuid,NULL,NULL,1) IS NOT NULL AS permitted',[tenant,state.who.membership_id,studentId]);
     if(check.rows[0].permitted)attendance=await historical(c,tenant,school,studentId,'attendance');
    }
    const revision=await c.query('SELECT app.guardian_report_revision($1::uuid,$2::uuid,$3::uuid) AS token',[tenant,state.who.membership_id,studentId]);
    if(!revision.rows[0]?.token)denied();
    archive.report_version=hash(canonical({published:revision.rows[0].token,placement,name:source[0].display_name,
     marks:archive.historical||[],attendance})).toString('hex');
   }
   const page=rows.slice(0,limit),last=page.at(-1);
   // Scope stable comparison keys to this family. Never expose internal assessment IDs.
   const items=page.map(({id,subject_id,subject,title,assessed_on,max_mark,mark,absent,grade_label,remark,published_at})=>({
    ...(subject_id?{subject_key:hash(canonical(['family-subject',tenant,state.who.membership_id,school,studentId,subject_id])).toString('hex')}:{}),
    result_key:hash(canonical(['family-result',tenant,state.who.membership_id,school,studentId,id])).toString('hex'),
    subject,title,assessed_on,max_mark,mark,absent,grade_label,remark,published_at
   }));
   return{...archive,...(!cursor&&(page.length||archive.historical)?await schoolYears(c,tenant,school,studentId):{}),items,next_cursor:rows.length>limit?Buffer.from(JSON.stringify({f:fingerprint,date:last.assessed_on,id:last.id})).toString('base64url'):null};
  });
 },
 // Generated by GitHub Copilot - Oct-23-2026
 /** Release only the current linked child's closed identity and placement projection. */
 async childOverview({tenant,token,studentId}){
  if(!studentId)denied();
  const {items}=await this.children({tenant,token,studentId,limit:1});
  if(items.length!==1)denied();
  const {id,display_name,school_name,class_name,section_name}=items[0];
  return{child:{id,display_name,school_name,class_name,section_name}};
 },
 /** Portal notices (fee reminders, report notes) for the guardian's currently linked children only. */
 async notices({tenant,token,studentId=null,limit=50,cursor=null,purpose=null}){
  return tx(tenant,async c=>{
   const state=await setupAuthority(c,token,tenant);await c.query('SELECT app.lock_activation_authority($1::uuid,$2::uuid)',[tenant,state.who.membership_id]);
   if(state.who.organisation_status!=='active')denied();
   if(!profileAllows(state.bindings,['portal.children']))denied();
   const can=school=>authorize(state.bindings,{permission:'portal.children',resource:{tenant_id:tenant,school_id:school},capability:'students.students.view',grants:state.grants,authLevel:state.who.auth_level,relationship:true,workflow:true,policy:true,operationReady:true});
   const member=state.who.membership_id;
   const linked=(await c.query('SELECT app.guardian_portal_children_source($1,$2,$3) AS source',[tenant,member,studentId])).rows[0].source.filter(row=>can(row.school_id));
   if(studentId&&!linked.length)denied();
   const scope=hash(canonical({children:linked.map(row=>row.id).sort(),bindings:state.bindings,grants:state.grants})).toString('hex');
   const fingerprint=hash(canonical({tenant,member,studentId,purpose})).toString('hex');
   let time=null,id=null;
   if(cursor){
    let previousScope;
    try{
     const point=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));
     if(point.f!==fingerprint||typeof point.time!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(point.time)||!Number.isFinite(Date.parse(point.time))||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(point.id))throw Error();
     ({time,id}=point);previousScope=point.scope;
    }catch{throw new AuthError('VALIDATION_FAILED',422);}
    if(previousScope!==scope)denied();
   }
   // Continue past out-of-scope schools before deciding whether another page exists.
   const visible=[];
   while(visible.length<=limit){
    const size=limit+1;
    const rows=(await c.query('SELECT app.guardian_portal_notices_source($1,$2,$3,$4,$5,$6,$7) AS source',[tenant,member,studentId,purpose,time,id,size])).rows[0].source;
    visible.push(...rows.filter(r=>can(r.school_id)));
    if(rows.length<size)break;
    ({sent_at:time,id}=rows.at(-1));
   }
   const items=visible.slice(0,limit).map(({id,title,body,purpose,sent_at,student_id})=>({id,title,body,purpose,sent_at,student_id}));
   const last=items.at(-1);
   return{items,next_cursor:visible.length>limit?Buffer.from(JSON.stringify({f:fingerprint,scope,time:last.sent_at,id:last.id})).toString('base64url'):null};
  });
 }
 };}
