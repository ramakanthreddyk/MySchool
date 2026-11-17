import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import {encodeReceipt,decodeReceipt} from '../backend/commands/receipts.mjs';
import {fixture,tenantA} from './helpers/auth-fixture.mjs';
import {seedCalendar} from './helpers/calendar-api-fixture.mjs';
import crypto from 'node:crypto';
const grammar=JSON.parse(fs.readFileSync('planning/contracts/openapi.json')).components.schemas.Payload_command_requests_safe_result;
// Independent standards validator checks the generated grammar; owner services additionally validate formats/current context.
const accepts=new Ajv2020({strict:false,validateFormats:false}).compile(grammar);
const id='10000000-0000-0000-0000-000000000011',parent='10000000-0000-0000-0000-000000000012';
const base={id,tenant_id:tenantA,version:1,created_at:'2026-10-14T09:00:00.123456+00:00',updated_at:'2026-10-14T09:00:00.123456+00:00'};
const samples={
 schools:{...base,name:'Fixture school',code:'F',status:'draft',board_code:null,primary_language:'en',calendar_timezone:'UTC'},
 campuses:{...base,school_id:parent,name:'Fixture campus',code:'C',address:'Fixture address',timezone:'UTC',status:'active'},
 accounting_entities:{...base,name:'Fixture entity',legal_identifier:null,currency:'USD',country_code:'US',status:'active'},
 academic_years:{...base,school_id:parent,label:'2026–27',starts_on:'2026-09-01',ends_on:'2027-08-31',status:'draft'},
 terms:{...base,academic_year_id:parent,name:'Autumn',sequence:1,starts_on:'2026-09-01',ends_on:'2026-12-31',status:'draft'},
 campus_accounting_assignments:{...base,campus_id:parent,accounting_entity_id:parent,charge_category:'tuition',effective_from:'2026-11-01',effective_to:null},
 students:{id,version:1},guardians:{id,version:1},guardian_links:{id,version:1},guardian_contacts:{id,version:1},guardian_account_invitations:{id,version:1},guardian_user_bindings:{id,version:1},programmes:{id,version:1},grades:{id,version:1},sections:{id,version:1},object_uploads:{id,version:1},objects:{id,version:1,status:'clean'},admissions_consent_evidence:{id,version:1},job_runs:{id,status:'queued'}
};
const command=(owner,saved)=>({status:'completed',result_resource_type:owner,result_resource_id:id,safe_result:saved});

test('All released receipt profiles match independent JSON Schema and preserve exact values/legacy outcomes',()=>{
 for(const [owner,result]of Object.entries(samples)){
  const saved=encodeReceipt(owner,result);assert.equal(accepts(saved),true,JSON.stringify(accepts.errors));
  const current={...result,version:3,...(owner==='job_runs'?{status:'completed'}:{})};
  assert.deepEqual(decodeReceipt(command(owner,saved),owner,current),result);
  if(!['students','guardians','guardian_links','guardian_contacts','guardian_account_invitations','guardian_user_bindings','programmes','grades','sections','object_uploads','objects','admissions_consent_evidence'].includes(owner))assert.deepEqual(decodeReceipt(command(owner,result),owner,current),result);
  else assert.throws(()=>decodeReceipt(command(owner,result),owner,current),e=>e.code==='CONFLICT');
 }
 assert.throws(()=>encodeReceipt('unreleased_owner',{id,version:1}));
});

test('Closed receipt grammar rejects wrong owner fields, duplicates, missing/null values and unrestricted snapshots',()=>{
 const api=JSON.parse(fs.readFileSync('planning/contracts/openapi.json')),policy=JSON.parse(fs.readFileSync('planning/contracts/field-policy.json')).tables.find(t=>t.table==='command_requests');
 for(const key of ['safe_result','request_payload']){assert.equal(Object.hasOwn(api.components.schemas.command_requestsRead.properties,key),false);const field=policy.fields.find(f=>f.name===key);assert.equal(field.classification,'system_only');assert.equal(field.read_permission,null);}
 const saved=encodeReceipt('students',samples.students),extra={key:'legal_name',value_type:'text',text:'Unrelated secret'};
 for(const corrupt of [
  {...saved,entries:[...saved.entries,extra]},
  {...saved,entries:[...saved.entries.slice(0,2),saved.entries[1]]},
  {...saved,entries:saved.entries.slice(1)},
  {...saved,entries:saved.entries.map(e=>e.key==='resource_id'?{...e,uuid:null}:e)},
  {...saved,entries:saved.entries.map(e=>e.key==='version'?{...e,decimal:'1e2'}:e)},
  {...saved,entries:saved.entries.map(e=>e.key==='version'?{...e,decimal:'01'}:e)},
  {...saved,entries:saved.entries.map(e=>e.key==='version'?{...e,decimal:'1',text:'Unrelated secret'}:e)},
  {...saved,kind:'configuration'}, {...saved,schema_version:2}, {...saved,raw:samples.schools},
  {...saved,entries:saved.entries.map(e=>e.key==='resource_type'?{...e,text:'schools'}:e)}
 ]){assert.equal(accepts(corrupt),false);assert.throws(()=>decodeReceipt(command('students',corrupt),'students',samples.students),e=>e.code==='CONFLICT');}
 const assignment=encodeReceipt('campus_accounting_assignments',samples.campus_accounting_assignments);
 assert.equal(accepts(assignment),true);assert.equal(accepts({...assignment,entries:assignment.entries.map(e=>e.key==='effective_to'?{...e,date:'invalid'}:e)}),true); // Format validation belongs to the owner, below.
 assert.throws(()=>decodeReceipt(command('campus_accounting_assignments',{...assignment,entries:assignment.entries.map(e=>e.key==='effective_to'?{...e,date:'2026-02-30'}:e)}),'campus_accounting_assignments',samples.campus_accounting_assignments));
});

test('Receipt decoding binds current tenant/resource/parent and version, and fails closed on corrupt legacy fields',()=>{
 const original=samples.academic_years,saved=encodeReceipt('academic_years',original);
 for(const current of [{...original,id:parent},{...original,tenant_id:parent},{...original,school_id:id},{...original,version:0}])assert.throws(()=>decodeReceipt(command('academic_years',saved),'academic_years',current));
 for(const corrupt of [{...original,private_notes:'Unrelated secret'},{...original,school_id:id},{...original,version:999},{...original,starts_on:'2026-02-30'},{...original,created_at:'infinity'},{...original,label:'x'.repeat(201)},{...original,status:'forged'},{...original,version:'1'},[original],null])assert.throws(()=>decodeReceipt(command('academic_years',corrupt),'academic_years',original));
 assert.throws(()=>decodeReceipt({...command('academic_years',saved),result_resource_type:'schools'},'academic_years',original));
 assert.throws(()=>decodeReceipt({...command('academic_years',saved),status:'claimed'},'academic_years',original));
 assert.throws(()=>decodeReceipt({...command('academic_years',saved),result_resource_id:parent},'academic_years',original));
});

test('Metadata APIs preserve six legacy receipts after upgrades/edits and reject corrupt replay without side effects',async()=>{
 const f=await fixture();try{
  const seed=await seedCalendar(f),{session}=await f.login();
  const send=async(owner,body,key,method='POST',suffix='',version)=>fetch(f.base+'/api/v1/tenants/'+tenantA+'/'+owner.replaceAll('_','-')+suffix,{method,headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':key,...(version?{'If-Match':'"'+version+'"'}:{})},body:JSON.stringify(body)});
  const school={name:'New fixture school',code:'REC',primary_language:'en',calendar_timezone:'UTC'};
  const records=[];
  for(const [owner,body]of [
   ['schools',school],['campuses',{school_id:seed.schools[tenantA],name:'New campus',code:'REC',address:'Fixture address',timezone:'UTC'}],
   ['accounting_entities',{name:'New entity',currency:'USD',country_code:'US'}],
   ['academic_years',{school_id:seed.schools[tenantA],label:'2090–91',starts_on:'2090-09-01',ends_on:'2091-08-31'}],
   ['terms',{academic_year_id:()=>records.find(r=>r.owner==='academic_years').result.id,name:'Autumn',sequence:1,starts_on:'2090-09-01',ends_on:'2090-12-31'}],
   ['campus_accounting_assignments',{campus_id:seed.campus,accounting_entity_id:seed.entity,charge_category:'tuition',effective_from:'2090-01-01',effective_to:null}]
  ]){
   if(typeof body.academic_year_id==='function')body.academic_year_id=body.academic_year_id();
   const key=crypto.randomUUID(),response=await send(owner,body,key);assert.equal(response.status,201,await response.clone().text());const result=await response.json();
   const saved=await f.admin(async db=>(await db.query('SELECT safe_result FROM app.command_requests WHERE key=$1',[key])).rows[0].safe_result);
   assert.equal(accepts(saved),true,JSON.stringify(accepts.errors));records.push({owner,body,key,result,saved});
  }
  const first=records[0],changed=await send('schools',{name:'Later fixture name'},crypto.randomUUID(),'PATCH','/'+first.result.id,1);assert.equal(changed.status,200);
  const before=await f.admin(async db=>({commands:(await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,audits:(await db.query('SELECT count(*)::int AS n FROM app.audit_records')).rows[0].n,events:(await db.query('SELECT count(*)::int AS n FROM app.outbox_events')).rows[0].n}));
  for(const r of records){
   assert.deepEqual(await(await send(r.owner,r.body,r.key)).json(),r.result);
   // Existing installations retain their bare completed outcome; replay never rewrites it or creates another command.
   await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[r.key,r.result]));
   assert.deepEqual(await(await send(r.owner,r.body,r.key)).json(),r.result);
   await f.admin(async db=>assert.deepEqual((await db.query('SELECT safe_result FROM app.command_requests WHERE key=$1',[r.key])).rows[0].safe_result,r.result));
   for(const corrupt of [{...r.result,legal_name:'Unrelated secret'}, {...r.result,tenant_id:crypto.randomUUID()}, {...r.result,version:999999}, {...r.saved,entries:[...r.saved.entries,{key:'legal_name',value_type:'text',text:'Unrelated secret'}]}]){
    await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[r.key,corrupt]));const rejected=await send(r.owner,r.body,r.key);assert.equal(rejected.status,409);assert.equal((await rejected.text()).includes('Unrelated secret'),false);
   }
   await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[r.key,r.saved]));
  }
  await f.admin(async db=>assert.deepEqual({commands:(await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,audits:(await db.query('SELECT count(*)::int AS n FROM app.audit_records')).rows[0].n,events:(await db.query('SELECT count(*)::int AS n FROM app.outbox_events')).rows[0].n},before));
 }finally{await f.close();}
});
