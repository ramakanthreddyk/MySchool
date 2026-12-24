import fs from 'node:fs';
import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {authorizeSchoolScoped,allowedPermission,scopeMatches} from '../access/policy.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';
import {setupInput} from '../setup/input.mjs';
import {quota} from '../setup/capabilities.mjs';
import {ordinaryPolicy} from '../setup/ordinary-policy.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
const fields=JSON.parse(fs.readFileSync(new URL('../../planning/contracts/field-policy.json',import.meta.url))).tables.find(t=>t.table==='students').fields;
const personal=new Set(fields.filter(f=>f.classification==='personal').map(f=>f.name));
export {can as studentCan};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=(code='VALIDATION_FAILED',status=422)=>{throw new AuthError(code,status);};
const resource=(tenant,row)=>({tenant_id:tenant,school_id:row.school_id});
function validate(tenant,id){if(!uuid.test(tenant)||id!==undefined&&!uuid.test(id))fail();}
async function stateFor(c,who,token,tenant){
 await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
 const state=await setupAuthority(c,token,tenant);if(state.who.user_id!==who.user_id)fail('UNAUTHENTICATED',401);
 // Freeze the actual scoped policy bindings as well as existing actor authority.
 await c.query('SELECT app.lock_activation_authority($1,$2)',[tenant,state.who.membership_id]);return state;
}
function can(state,action,r,privateFields=false){
 if(!state.grants.some(g=>g.key==='students.students.view'&&(g.school_id===null||g.school_id===r.school_id)))return false;
 const args={permission:'students.'+action,fieldPermission:'students.view',resource:r,capability:'students.students.'+action,grants:state.grants,authLevel:state.who.auth_level,relationship:true,workflow:true,policy:true,operationReady:true};
 if(!authorizeSchoolScoped(state.bindings,args))return false;
 if(!privateFields)return true;
 if(state.bindings.some(b=>scopeMatches(b,r)&&b.effects['students.view.personal']==='deny'))return false;
 const eligible=state.bindings.filter(b=>allowedPermission(b,'students.view'));
 return authorizeSchoolScoped(eligible,{...args,fieldPermission:'students.view.personal'});
}
async function get(c,tenant,id,lock=false){return(await c.query('SELECT to_jsonb(s) AS record FROM app.students s WHERE tenant_id=$1 AND id=$2'+(lock?' FOR UPDATE':''),[tenant,id])).rows[0]?.record;}
async function project(c,state,tenant,row,action){
 const r=resource(tenant,row),clear=can(state,action,r,true),result={};
 for(const field of fields)if(!personal.has(field.name)||clear)result[field.name]=row[field.name];
 if(result.merged_into_id){const target=await get(c,tenant,result.merged_into_id);if(!target||!can(state,'view',resource(tenant,target)))delete result.merged_into_id;}
 return result;
}
/** Ordinary student registration uses the fixed MVP profile; entitlement, role and scope gate access. */
function policy(){
 return ordinaryPolicy('registry.identity').profile;
}
export function studentQuery(tenant,params){
 validate(tenant);for(const key of params.keys())if(!['limit','cursor','page','q','status','school_id','academic_year_id','section_id','sort','order'].includes(key)||params.getAll(key).length!==1)fail();
 const limit=params.has('limit')?Number(params.get('limit')):50,q=params.get('q')||'',status=params.get('status')||'',schoolId=params.get('school_id')||null,academicYearId=params.get('academic_year_id')||null,sectionId=params.get('section_id')||null,sort=params.get('sort')||'',order=params.get('order')||'asc';
 if(!Number.isInteger(limit)||limit<1||limit>100||!q.isWellFormed()||[...q].length>100||/[\u0000-\u001f\u007f]/u.test(q)||status&&!['prospect','active','inactive','alumni','merged'].includes(status)||params.has('school_id')&&!uuid.test(schoolId)||params.has('academic_year_id')&&!uuid.test(academicYearId)||params.has('section_id')&&!uuid.test(sectionId)||sort&&!['name','student_number','status'].includes(sort)||!['asc','desc'].includes(order))fail();
 const page=params.get('page')??'1';
 if(!/^[1-9][0-9]{0,5}$/.test(page)||params.has('page')&&(!schoolId||params.has('cursor')))fail();
 return{limit,q,status,schoolId,academicYearId,sectionId,sort,order,page:Number(page),cursor:params.get('cursor')};
}
export async function studentRead(c,who,{token,tenant,id,query}){
 validate(tenant,id);const state=await stateFor(c,who,token,tenant);
 if(id){const row=await get(c,tenant,id);if(!row||!can(state,'view',resource(tenant,row)))fail('NOT_FOUND',404);return project(c,state,tenant,row,'view');}
 const filter=query||studentQuery(tenant,new URLSearchParams()),schools=(await c.query("SELECT id FROM app.schools WHERE tenant_id=$1 ORDER BY id LIMIT 1001",[tenant])).rows;
 if(schools.length>1000)fail('CONFLICT',409);
 const allowed=schools.filter(s=>(!filter.schoolId||filter.schoolId===s.id)&&can(state,'list',{tenant_id:tenant,school_id:s.id})).map(s=>s.id);
 if(!allowed.length)fail(filter.schoolId?'NOT_FOUND':'FORBIDDEN',filter.schoolId?404:403);
 const privateSchools=allowed.filter(id=>can(state,'list',{tenant_id:tenant,school_id:id},true));
 if(filter.q&&!privateSchools.length)fail('FORBIDDEN',403);
 const fingerprint=hash(canonical({tenant,actor:state.who.membership_id,q:filter.q,status:filter.status,school:filter.schoolId,academicYear:filter.academicYearId,section:filter.sectionId,sort:filter.sort,order:filter.order,allowed,privateSchools})).toString('hex');let after=null;
 if(filter.cursor!==null&&filter.cursor!==undefined){try{if(!filter.cursor||filter.cursor.length>1000||!/^[A-Za-z0-9_-]+$/.test(filter.cursor))throw Error();const cur=JSON.parse(Buffer.from(filter.cursor,'base64url').toString('utf8'));if(Object.keys(cur).length!==2||cur.f!==fingerprint||!uuid.test(cur.id))throw Error();after=cur.id;}catch{fail();}}
 const sort={name:"lower(coalesce(preferred_name,legal_name))",student_number:'lower(local_reference)',status:'status'}[filter.sort]||'id',direction=filter.order==='desc'?'DESC':'ASC',comparison=filter.order==='desc'?'<':'>';
 const afterValue=after?(await c.query(`SELECT ${sort} AS value FROM app.students WHERE tenant_id=$1 AND id=$2`,[tenant,after])).rows[0]?.value:null;
 const afterClause=after?(filter.sort?`AND ((${sort})${comparison}$9::text OR (${sort}=$9::text AND id${comparison}$10::uuid))`:'AND id'+comparison+'$9::uuid'):'';
 const values=[tenant,allowed,filter.status,filter.q,privateSchools,filter.academicYearId||null,filter.sectionId||null,filter.limit+1,...(after?(filter.sort?[afterValue,after]:[after]):[])];
 // Apply scope and filters before paging. Resolve class labels only for the visible rows.
 const subset=filter.ids?'AND s.id=ANY($'+values.push(filter.ids)+'::uuid[])':'';
 const offset=values.push(((filter.page??1)-1)*filter.limit);
 const rows=(await c.query(`SELECT (to_jsonb(s) || jsonb_build_object('_class_label',placement.class_label)) AS record FROM (
  SELECT s.* FROM app.students s
  WHERE tenant_id=$1 AND school_id=ANY($2::uuid[]) ${afterClause} ${subset}
   AND ($3='' OR status=$3)
   AND ($4='' OR school_id=ANY($5::uuid[]) AND (position(lower($4) in lower(local_reference))>0 OR position(lower($4) in lower(legal_name))>0 OR position(lower($4) in lower(coalesce(preferred_name,'')))>0))
   AND (($6::uuid IS NULL AND $7::uuid IS NULL) OR EXISTS(SELECT 1 FROM app.enrolments e WHERE e.tenant_id=s.tenant_id AND e.student_id=s.id AND e.school_id=s.school_id AND e.status IN ('active','ended') AND ($6::uuid IS NULL OR e.academic_year_id=$6) AND ($7::uuid IS NULL OR e.section_id=$7)))
  ORDER BY ${sort} ${direction},id ${direction} LIMIT $8 OFFSET $${offset}
 ) s
  LEFT JOIN LATERAL (
   SELECT g.name || ' / Section ' || sec.name || ' · ' || y.label AS class_label
   FROM app.enrolments e
   JOIN app.sections sec ON sec.tenant_id=e.tenant_id AND sec.id=e.section_id
   JOIN app.grades g ON g.tenant_id=sec.tenant_id AND g.id=sec.grade_id
   JOIN app.academic_years y ON y.tenant_id=e.tenant_id AND y.id=e.academic_year_id
   WHERE e.tenant_id=s.tenant_id AND e.student_id=s.id AND e.status='active'
   ORDER BY e.effective_from DESC,e.id DESC LIMIT 1
  ) placement ON true
  ORDER BY ${sort} ${direction},id ${direction}`,values)).rows.map(r=>r.record);
 const items=[];for(const row of rows.slice(0,filter.limit)){const item=await project(c,state,tenant,row,'list');if(row._class_label)item._class_label=row._class_label;items.push(item);}
 return{items,next_cursor:rows.length>filter.limit?Buffer.from(JSON.stringify({f:fingerprint,id:items.at(-1).id})).toString('base64url'):null};
}
/** Apply the same organisation ceiling and school-scoped subscription limits at preview and write time. */
export async function studentCapacity(c,state,tenant,school){
 const count=(await c.query('SELECT count(*)::int AS n,count(*) FILTER (WHERE school_id=$2)::int AS school_n FROM app.students WHERE tenant_id=$1',[tenant,school])).rows[0];
 let available=0;
 for(const grant of state.grants){
  if(grant.key!=='students.students.create'||grant.school_id!==null&&grant.school_id!==school)continue;
  const limit=quota(grant)?.limit??0;
  available=Math.max(available,limit-(grant.school_id===null?count.n:count.school_n));
 }
 return Math.max(0,Math.min(1000-count.n,available));
}
export async function studentWrite(c,who,settings,{token,tenant,action,id,body,key,version,correlationId}){
 validate(tenant,id);body=setupInput('students',action,body);
 if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||action==='edit'&&(!id||!Number.isInteger(version)||version<1))fail();
 let state=await stateFor(c,who,token,tenant);if(state.who.organisation_status==='restricted')fail('FORBIDDEN',403);
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([tenant,who.user_id,'students',action,key])]);
 const digest=hash(canonical({table:'students',action,id:id||null,body,version:version||null})),operation='students.'+action;
 const previous=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation=$3 AND key=$4 FOR UPDATE',[tenant,who.user_id,operation,key])).rows[0];
 if(previous&&!Buffer.from(previous.request_hash).equals(digest))fail('CONFLICT',409);
 let row=id||previous?.result_resource_id?await get(c,tenant,previous?.result_resource_id||id,true):null;
 if((id||previous)&&!row)fail('NOT_FOUND',404);
 const schoolId=row?.school_id||body.school_id,r={tenant_id:tenant,school_id:schoolId};
 if(!can(state,action,r,true))fail('NOT_FOUND',404);
 const school=(await c.query("SELECT id,status,(clock_timestamp() AT TIME ZONE calendar_timezone)::date::text AS today FROM app.schools WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenant,schoolId])).rows[0];
 if(!school)fail('NOT_FOUND',404);const approved=await policy(c,state,tenant,schoolId);
 if(!approved.school_states.includes(school.status))fail('INVALID_TRANSITION',409);
 for(const field of ['preferred_name','birth_date','gender_code'])if(body[field]!=null&&!approved.optional_fields.includes(field))fail('POLICY_NOT_APPROVED',409);
 if(body.photo_asset_id!=null)fail('DEPENDENT_CHANGE_REQUIRED',409);
 if(previous)return decodeReceipt(previous,'students',row);
 if(row&&row.version!==version)fail('VERSION_MISMATCH',412);
 if(row?.status==='merged')fail('INVALID_TRANSITION',409);
 for(const field of ['school_id','local_reference'])if(row&&Object.hasOwn(body,field)){if(body[field]!==row[field])fail('DEPENDENT_CHANGE_REQUIRED',409);delete body[field];}
 delete body.photo_asset_id;
 if(body.birth_date&&body.birth_date>school.today)fail();
 const fieldsChanged=Object.keys(body).filter(k=>!row||row[k]!==body[k]);
 if(row&&fieldsChanged.some(k=>['legal_name','birth_date'].includes(k))){
  const retained=(await c.query("SELECT EXISTS(SELECT 1 FROM app.guardian_links WHERE tenant_id=$1 AND student_id=$2 AND status IN ('verified','active','restricted')) OR EXISTS(SELECT 1 FROM app.student_contact_authorities WHERE tenant_id=$1 AND student_id=$2 AND status='active') AS retained",[tenant,row.id])).rows[0].retained;
  if(retained)fail('DEPENDENT_CHANGE_REQUIRED',409);
 }
 if(action==='create'){
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',['registry-count:'+tenant]);
  if(!await studentCapacity(c,state,tenant,schoolId))fail('CAPACITY_EXCEEDED',409);
 }
 const before=row?.version||0,command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES ($1,$2,$3,$4,$5,'claimed',clock_timestamp()) RETURNING id",[tenant,who.user_id,operation,key,digest])).rows[0].id;
 if(row)for(const field of ['legal_name','preferred_name'])if(fieldsChanged.includes(field)&&row[field])await c.query("INSERT INTO app.student_aliases(tenant_id,student_id,kind,value) SELECT $1,$2,'previous_name',$3 WHERE NOT EXISTS(SELECT 1 FROM app.student_aliases WHERE tenant_id=$1 AND student_id=$2 AND kind='previous_name' AND value=$3)",[tenant,row.id,row[field]]);
 const changed=action==='create'||fieldsChanged.length>0;
 if(action==='create'){const cols=['tenant_id',...Object.keys(body)],values=[tenant,...Object.values(body)];row=(await c.query('INSERT INTO app.students('+cols.join(',')+') VALUES ('+values.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING to_jsonb(students) AS record',values)).rows[0].record;}
 else if(changed)row=(await c.query('UPDATE app.students SET '+fieldsChanged.map((k,i)=>k+'=$'+(i+3)).join(',')+',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING to_jsonb(students) AS record',[tenant,id,...fieldsChanged.map(k=>body[k])])).rows[0].record;
 if(changed)await setupHistory(c,settings,{tenant,user:who.user_id,table:'students',action,row,before,fields:fieldsChanged,correlationId,resource:r});
 state=await stateFor(c,who,token,tenant);if(state.who.organisation_status==='restricted'||!can(state,action,r,true))fail('FORBIDDEN',403);await policy(c,state,tenant,schoolId);
 // Exact durable outcome contains no name, birth date, gender or prior-name data.
 const receipt={id:row.id,version:row.version};
 const stored=encodeReceipt('students',receipt);
 await c.query("UPDATE app.command_requests SET status='completed',result_resource_type='students',result_resource_id=$3,safe_result=$4,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[tenant,command,row.id,stored]);return receipt;
}
