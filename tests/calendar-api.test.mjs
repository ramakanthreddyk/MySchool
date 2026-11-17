import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {seedCalendar,calendarTables} from './helpers/calendar-api-fixture.mjs';
import {setupBinding} from './helpers/setup-fixture.mjs';
function transport(f,session){return async(table,{method='GET',id,body,key=crypto.randomUUID(),version,query='',tenant=tenantA}={})=>{const response=await fetch(f.base+'/api/v1/tenants/'+tenant+'/'+table.replaceAll('_','-')+(id?'/'+id:'')+query,{method,headers:{Cookie:session,...(method==='GET'?{}:{Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':key}),...(version?{'If-Match':'"'+version+'"'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:response.status,data:await response.json()};};}
const yearBody=school=>({school_id:school,label:'2090/91',starts_on:'2090-09-01',ends_on:'2091-06-30'});
test('Calendar APIs implement typed create/edit/list/view, exact retries, version guards and commit rollback',async()=>{
 const f=await fixture();try{
  const seeded=await seedCalendar(f),request=transport(f,(await f.login()).session),key=crypto.randomUUID(),body=yearBody(seeded.schools[tenantA]);
  const year=await request('academic_years',{method:'POST',body,key});assert.equal(year.status,201,JSON.stringify(year.data));assert.equal(year.data.starts_on,body.starts_on);assert.equal(year.data.status,'draft');
  assert.deepEqual((await request('academic_years',{method:'POST',body,key})).data,year.data);
  assert.equal((await request('academic_years',{method:'POST',body:{...body,label:'Changed'},key})).status,409);
  const termBody={academic_year_id:year.data.id,name:'Autumn',sequence:1,starts_on:'2090-09-01',ends_on:'2090-12-31'};
  const term=await request('terms',{method:'POST',body:termBody});assert.equal(term.status,201,JSON.stringify(term.data));assert.equal(term.data.sequence,1);assert.equal(Object.keys(term.data).some(k=>k.startsWith('__')),false);
  assert.equal((await request('terms',{method:'POST',body:{...termBody,sequence:'2'}})).status,422);
  assert.equal((await request('terms',{method:'POST',body:{...termBody,sequence:2,starts_on:'2090-08-01'}})).status,422);
  assert.equal((await request('terms',{method:'POST',body:{...termBody,sequence:2,ends_on:'2090-02-30'}})).status,422);
  assert.equal((await request('academic_years',{method:'PATCH',id:year.data.id,version:1,body:{starts_on:'2090-10-01'}})).status,422);
  assert.equal((await request('academic_years',{method:'PATCH',id:year.data.id,version:1,body:{label:'Revised'}})).data.version,2);
  assert.equal((await request('academic_years',{method:'PATCH',id:year.data.id,version:1,body:{label:'Stale'}})).status,412);
  assert.equal((await request('terms',{method:'PATCH',id:term.data.id,version:1,body:{name:'Revised autumn'}})).data.version,2);
  const assignmentBody={campus_id:seeded.campus,accounting_entity_id:seeded.entity,charge_category:'tuition',effective_from:'2090-01-01',effective_to:'2090-06-30'};
  const assignment=await request('campus_accounting_assignments',{method:'POST',body:assignmentBody});assert.equal(assignment.status,201,JSON.stringify(assignment.data));assert.equal(assignment.data.effective_from,'2090-01-01');assert.equal('status' in assignment.data,false);
  assert.equal((await request('campus_accounting_assignments',{method:'POST',body:{...assignmentBody,effective_from:'2090-06-30',effective_to:null}})).status,422);
  assert.equal((await request('campus_accounting_assignments',{method:'PATCH',id:assignment.data.id,version:1,body:{effective_to:'2090-07-31'}})).data.version,2);
  assert.equal((await request('campus_accounting_assignments',{method:'PATCH',id:assignment.data.id,version:2,body:{charge_category:'other'}})).status,409);
  for(const [table,id] of [['academic_years',year.data.id],['terms',term.data.id],['campus_accounting_assignments',assignment.data.id]]){assert.equal((await request(table,{id})).status,200);assert.equal((await request(table,{query:'?school_id='+seeded.schools[tenantA]})).data.items.length,1);assert.equal((await request(table,{tenant:tenantB})).status,404);}
  assert.equal((await request('terms',{query:'?academic_year_id='+year.data.id})).data.items.length,1);
  await f.admin(async db=>{assert.equal((await db.query('SELECT count(*)::int AS n FROM app.audit_records')).rows[0].n,6);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.outbox_events')).rows[0].n,6);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,6);assert.equal((await db.query("SELECT count(*)::int AS n FROM app.audit_records WHERE owner_module='academic-structure'")).rows[0].n,4);});
 }finally{await f.close();}
});
test('Calendar policies are independent; scope/role/dual-parent and active/history edits remain guarded',async()=>{
 const f=await fixture();try{
  const seeded=await seedCalendar(f),request=transport(f,(await f.login()).session),body=yearBody(seeded.schools[tenantA]);
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='retired' WHERE id=$1",[seeded.policies.academic_years]));assert.equal((await request('academic_years',{method:'POST',body})).status,403);
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='effective' WHERE id=$1",[seeded.policies.academic_years]));
  assert.equal((await request('academic_years',{method:'POST',body:{...body,school_id:seeded.schools[tenantB]}})).status,404);
  const year=(await request('academic_years',{method:'POST',body})).data;
  await f.admin(db=>db.query("UPDATE app.academic_years SET status='active' WHERE id=$1",[year.id]));
  assert.equal((await request('academic_years',{method:'PATCH',id:year.id,version:1,body:{label:'Active change'}})).status,409);
  assert.equal((await request('schools',{method:'PATCH',id:body.school_id,version:1,body:{calendar_timezone:'Europe/Berlin'}})).status,409);
  assert.equal((await request('terms',{method:'POST',body:{academic_year_id:year.id,name:'Late',sequence:1,starts_on:'2090-09-01',ends_on:'2090-12-31'}})).status,409);
  const assignmentBody={campus_id:seeded.campus,accounting_entity_id:seeded.entity,charge_category:'tuition',effective_from:'2020-01-01',effective_to:null};
  assert.equal((await request('campus_accounting_assignments',{method:'POST',body:assignmentBody})).status,409);
  await f.admin(db=>db.query('UPDATE app.role_bindings SET revoked_at=now() WHERE id=$1',[seeded.assignments.binding]));
  await setupBinding(f,{kind:'school',school:body.school_id,keys:['campus_accounting_assignments.create','campus_accounting_assignments.view']});
  await setupBinding(f,{kind:'entity',entity:seeded.entity,keys:['campus_accounting_assignments.create','campus_accounting_assignments.view']});
  assert.equal((await request('campus_accounting_assignments',{method:'POST',body:{...assignmentBody,effective_from:'2090-01-01'}})).status,403);
  await f.admin(db=>db.query('UPDATE app.role_bindings SET revoked_at=now() WHERE id=$1',[seeded.academic.binding]));
  await setupBinding(f,{keys:['academic_years.create','academic_years.view']});
  assert.equal((await request('academic_years',{method:'POST',body:{...body,label:'Wrong role'}})).status,403);
  await setupBinding(f,{template:'academic_head',kind:'school',school:body.school_id,keys:['academic_years.list','academic_years.create','academic_years.view']});
  const otherSchool=await f.admin(async db=>(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Hidden school','HIDDEN','draft','en','UTC') RETURNING id",[tenantA])).rows[0].id);
  for(const parent of [otherSchool,crypto.randomUUID()])assert.equal((await request('academic_years',{method:'POST',body:{...body,school_id:parent}})).status,404);
  assert.equal((await request('academic_years',{method:'POST',body:{...body,label:'Invalid zero date',starts_on:'0000-01-01'}})).status,422);
  for(const table of calendarTables)await assert.rejects(f.db.query('UPDATE app.'+table+' SET tenant_id=$1',[tenantB]),e=>e.code==='42501');
 }finally{await f.close();}
});
