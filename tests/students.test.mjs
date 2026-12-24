import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {seedStudents,studentKeys} from './helpers/student-fixture.mjs';
import {setupBinding} from './helpers/setup-fixture.mjs';
const call=(f,session,path='',options={})=>fetch(f.base+'/api/v1/tenants/'+(options.tenant||tenantA)+'/students'+path,{method:options.method||'GET',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool',...(options.body?{'Content-Type':'application/json','Idempotency-Key':options.key||crypto.randomUUID()}:{}),...(options.etag?{'If-Match':options.etag}:{}),...options.headers},...(options.body?{body:JSON.stringify(options.body)}:{})});
const input=(s,extra={})=>({school_id:s.schools[tenantA][0],local_reference:'R-'+crypto.randomUUID(),legal_name:'Fixture student',...extra});
test('Student CRUD retains personal aliases and atomic safe receipts with exact replay/version checks',async()=>{
 const f=await fixture();try{
  const s=await seedStudents(f),{session}=await f.login(),body=input(s,{preferred_name:'First name',birth_date:'2014-01-02'}),key=crypto.randomUUID();
  const created=await call(f,session,'',{method:'POST',body,key});assert.equal(created.status,201,await created.clone().text());const result=await created.json();assert.deepEqual(Object.keys(result).sort(),['id','version']);
  const replay=await call(f,session,'',{method:'POST',body,key});assert.equal(replay.status,201);assert.deepEqual(await replay.json(),result);
  assert.equal((await call(f,session,'',{method:'POST',body:{...body,legal_name:'Different'},key})).status,409);
  const view=await call(f,session,'/'+result.id);assert.equal(view.status,200);assert.equal((await view.json()).status,'prospect');
  const change={legal_name:'Updated student',preferred_name:'Updated preferred'};
  assert.equal((await call(f,session,'/'+result.id,{method:'PATCH',body:change,etag:'"2"'})).status,412);
  const edit=await call(f,session,'/'+result.id,{method:'PATCH',body:change,etag:'"1"'});assert.equal(edit.status,200,await edit.clone().text());assert.equal((await edit.json()).version,2);
  assert.equal((await call(f,session,'/'+result.id,{method:'PATCH',body:change,etag:'"2"'})).status,200);
  assert.deepEqual(await(await call(f,session,'',{method:'POST',body,key})).json(),result);
  const history=await f.admin(async db=>({aliases:(await db.query('SELECT value FROM app.student_aliases WHERE student_id=$1 ORDER BY value',[result.id])).rows,records:(await db.query('SELECT * FROM app.audit_records WHERE resource_id=$1 ORDER BY audit_sequence',[result.id])).rows,events:(await db.query('SELECT minimal_payload FROM app.outbox_events WHERE aggregate_id=$1',[result.id])).rows,receipts:(await db.query('SELECT safe_result FROM app.command_requests WHERE result_resource_id=$1',[result.id])).rows}));
  assert.deepEqual(history.aliases.map(r=>r.value),['First name','Fixture student']);assert.equal(history.records.length,2);assert.equal(history.events.length,2);
  const shape=JSON.parse(fs.readFileSync('planning/contracts/openapi.json')).components.schemas.Payload_command_requests_safe_result;
  for(const row of history.receipts){const saved=row.safe_result;assert.deepEqual(Object.keys(saved).sort(),shape.required.slice().sort());assert.equal(saved.schema_version,1);assert.ok(shape.properties.kind.enum.includes(saved.kind));assert.deepEqual(saved.entries.map(e=>e.key).sort(),['resource_id','resource_type','version']);for(const entry of saved.entries){const variant=shape.properties.entries.items.oneOf.find(v=>v.properties.key.const===entry.key);assert.deepEqual(Object.keys(entry).sort(),variant.required.slice().sort());assert.equal(entry.value_type,variant.properties.value_type.const);}}
  assert.equal(JSON.stringify(history.records).includes('Fixture student'),false);assert.equal(JSON.stringify(history.events).includes('Updated student'),false);
  const schemas=JSON.parse(fs.readFileSync('planning/contracts/openapi.json')).components.schemas,ajv=new Ajv2020({strict:false,validateFormats:false});
  const auditShape=ajv.compile(schemas.Payload_audit_records_safe_changes),eventShape=ajv.compile(schemas.Payload_outbox_events_minimal_payload),policyShape=ajv.compile(schemas.Payload_policy_versions_rules);
  for(const record of history.records)assert.equal(auditShape(record.safe_changes),true,JSON.stringify(auditShape.errors));
  for(const event of history.events)assert.equal(eventShape(event.minimal_payload),true,JSON.stringify(eventShape.errors));
  assert.equal(policyShape(s.rules),true,JSON.stringify(policyShape.errors));
  assert.equal((await call(f,session,'/'+result.id,{method:'PATCH',body:{local_reference:'CHANGED'},etag:'"2"'})).status,409);
  assert.equal((await call(f,session,'/'+result.id,{method:'PATCH',body:{school_id:s.schools[tenantA][1]},etag:'"2"'})).status,409);
  assert.equal((await call(f,session,'/'+result.id,{method:'PATCH',body:{status:'active'},etag:'"2"'})).status,422);
 }finally{await f.close();}
});
test('Student personal projections/search and writes require the same scoped action/view/clearance binding',async()=>{
 const f=await fixture();try{
  const s=await seedStudents(f,{personal:false}),{session}=await f.login();
  const id=await f.admin(async db=>(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,birth_date,gender_code) VALUES ($1,$2,'SECRET-REF','Secret student','2014-01-02','PRIVATE') RETURNING id",[tenantA,s.schools[tenantA][0]])).rows[0].id);
  const masked=await call(f,session,'/'+id);assert.equal(masked.status,200);const row=await masked.json();for(const key of ['local_reference','legal_name','birth_date','gender_code'])assert.equal(Object.hasOwn(row,key),false);
  assert.equal((await call(f,session,'?q=Secret')).status,403);
  const context=await(await fetch(f.base+'/api/v1/tenants/'+tenantA+'/access-context',{headers:{Cookie:session}})).json();assert.ok(!context.field_grants.includes('students.view.personal'));
  assert.equal((await call(f,session,'',{method:'POST',body:input(s)})).status,404);
  await setupBinding(f,{keys:['students.view.personal'],kind:'school',school:s.schools[tenantA][0],template:'registrar'});
  assert.equal(Object.hasOwn(await(await call(f,session,'/'+id)).json(),'legal_name'),false);
  const split=await setupBinding(f,{keys:['students.list','students.create','students.view.personal'],kind:'school',school:s.schools[tenantA][0],template:'registrar'});
  await f.admin(db=>db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'deny' FROM app.permissions WHERE key='schools.edit'",[tenantA,split.role]));
  assert.equal(Object.hasOwn((await(await call(f,session,'')).json()).items[0],'legal_name'),false);
  assert.equal((await call(f,session,'?q=Secret')).status,403);
  assert.equal((await call(f,session,'',{method:'POST',body:input(s)})).status,404);
  await f.admin(db=>db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='students.view.personal'",[tenantA,s.role]));
  await f.admin(db=>db.query('UPDATE app.roles SET permission_ceiling=$2 WHERE id=$1',[s.role,{schema_version:1,kind:'manifest',entries:[...studentKeys.map(text=>({key:'permission',value_type:'text',text})),{key:'scope_kind',value_type:'text',text:'school'}]}]));
  assert.equal((await(await call(f,session,'/'+id)).json()).legal_name,'Secret student');
  await setupBinding(f,{keys:['students.view.personal'],kind:'school',school:s.schools[tenantA][0],effect:'deny',template:'registrar'});
  assert.equal(Object.hasOwn(await(await call(f,session,'/'+id)).json(),'legal_name'),false);
  assert.equal((await call(f,session,'?q=Secret')).status,403);
 }finally{await f.close();}
});
test('Student paging and detail never expose another school/tenant, and invalid cursor/filter context fails',async()=>{
 const f=await fixture();try{
  const s=await seedStudents(f),{session}=await f.login();const ids=await f.admin(async db=>{
   const ids=[];for(let n=0;n<3;n++)ids.push((await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES ($1,$2,$3,'Visible student') RETURNING id",[tenantA,s.schools[tenantA][0],'PAGE-'+n])).rows[0].id);
   const other=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES ($1,$2,'HIDDEN','Hidden student') RETURNING id",[tenantA,s.schools[tenantA][1]])).rows[0].id;return{ids,other};
  });
  const page=await(await call(f,session,'?limit=2')).json();assert.equal(page.items.length,2);assert.ok(page.next_cursor);assert.ok(page.items.every(r=>ids.ids.includes(r.id)));
  const next=await(await call(f,session,'?limit=2&cursor='+page.next_cursor)).json();assert.equal(next.items.length,1);
  const sorted=await(await call(f,session,'?limit=2&sort=student_number&order=desc')).json();
  assert.deepEqual(sorted.items.map(r=>r.local_reference),['PAGE-2','PAGE-1']);
  const sortedNext=await(await call(f,session,'?limit=2&sort=student_number&order=desc&cursor='+sorted.next_cursor)).json();
  assert.equal(sortedNext.items[0].local_reference,'PAGE-0');
  const directory='?school_id='+s.schools[tenantA][0]+'&limit=2&sort=student_number&order=desc&page=';
  assert.deepEqual((await (await call(f,session,directory+'2')).json()).items,sortedNext.items);
  for(const value of ['0','-1','1.5','1000000','2&cursor='+sorted.next_cursor,'2&page=3'])assert.equal((await call(f,session,directory+value)).status,422);
  assert.equal((await call(f,session,'?page=2')).status,422);
  assert.equal((await call(f,session,'?school_id='+s.schools[tenantA][1]+'&page=2')).status,404);
  assert.equal((await call(f,session,'?status=active&cursor='+page.next_cursor)).status,422);
  assert.equal((await call(f,session,'/'+ids.other)).status,404);assert.equal((await call(f,session,'?school_id='+s.schools[tenantA][1])).status,404);
  assert.equal((await call(f,session,'',{tenant:tenantB})).status,404);
  for(const query of ['?limit=101','?limit=1&limit=2','?status=invalid','?school_id=bad','?sort=unsafe','?order=sideways','?unexpected=1'])assert.equal((await call(f,session,query)).status,422);
 }finally{await f.close();}
});
test('Student privacy policy, types, quotas and verified authority guards reject unsafe identity edits',async()=>{
 const f=await fixture();try{
  const s=await seedStudents(f),{session}=await f.login();
  for(const extra of [{birth_date:'2099-01-01'},{birth_date:'2026-02-30'},{birth_date:'0000-01-01'},{legal_name:123},{photo_asset_id:crypto.randomUUID()}])assert.ok([409,422].includes((await call(f,session,'',{method:'POST',body:input(s,extra)})).status));
  const result=await(await call(f,session,'',{method:'POST',body:input(s)})).json();
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET limits=$2 WHERE tenant_id=$1 AND capability_id=(SELECT id FROM app.capability_definitions WHERE key='students.students.create')",[tenantA,{schema_version:1,kind:'manifest',entries:[{key:'meter',value_type:'text',text:'students.count'},{key:'limit',value_type:'decimal',decimal:'1'}]}]));
  const quota=await call(f,session,'',{method:'POST',body:input(s)});assert.equal(quota.status,409);assert.equal((await quota.json()).code,'CAPACITY_EXCEEDED');
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET limits=$2 WHERE tenant_id=$1 AND capability_id=(SELECT id FROM app.capability_definitions WHERE key='students.students.create')",[tenantA,{schema_version:1,kind:'manifest',entries:[]}])) ;
  await f.admin(async db=>{const guardian=(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility,status) VALUES ($1,'Fixture guardian','en','normal','active') RETURNING id",[tenantA])).rows[0].id;await db.query("INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,status,effective_from,verified_by_user_id) VALUES ($1,$2,$3,'guardian','verified','2026-01-01',$4)",[tenantA,result.id,guardian,s.reviewer]);});
  assert.equal((await call(f,session,'/'+result.id,{method:'PATCH',body:{legal_name:'New identity'},etag:'"1"'})).status,409);
  assert.equal((await call(f,session,'',{method:'POST',body:input(s,{birth_date:'2014-01-02'})})).status,201);
 }finally{await f.close();}
});
test('Student owner/alias/receipt/audit effects roll back together when event persistence fails',async()=>{
 const f=await fixture();try{
  const s=await seedStudents(f),{session}=await f.login(),result=await(await call(f,session,'',{method:'POST',body:input(s)})).json();
  const before=await f.admin(async db=>(await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n);
  await f.admin(db=>db.exec("CREATE FUNCTION app.reject_student_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.aggregate_type='students' THEN RAISE EXCEPTION 'fixture persistence failure' USING ERRCODE='23514';END IF;RETURN NEW;END;$$;CREATE TRIGGER reject_student_event BEFORE INSERT ON app.outbox_events FOR EACH ROW EXECUTE FUNCTION app.reject_student_event();"));
  assert.equal((await call(f,session,'/'+result.id,{method:'PATCH',body:{legal_name:'Must roll back'},etag:'"1"'})).status,422);
  await f.admin(async db=>{assert.equal((await db.query('SELECT legal_name,version FROM app.students WHERE id=$1',[result.id])).rows[0].legal_name,'Fixture student');assert.equal((await db.query('SELECT count(*)::int AS n FROM app.student_aliases')).rows[0].n,0);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,before);});
 }finally{await f.close();}
});
test('Student transport and replay reauthorize current authority and cannot use browser bearer or CSRF bypass',async()=>{
 const f=await fixture();try{
  const s=await seedStudents(f),{session}=await f.login(),body=input(s),key=crypto.randomUUID();
  assert.equal((await call(f,session,'',{method:'POST',body,headers:{Origin:'https://foreign.invalid'}})).status,403);
  assert.equal((await call(f,session,'',{method:'POST',body,headers:{'X-Requested-With':''}})).status,403);
  assert.equal((await call(f,session,'',{headers:{Authorization:'Bearer forbidden'}})).status,401);
  assert.equal((await call(f,session,'',{method:'POST',body,headers:{'If-Match':'"1"'}})).status,422);
  assert.equal((await call(f,session,'?school_id='+s.schools[tenantA][0],{method:'POST',body})).status,422);
  assert.equal((await call(f,session,'',{method:'POST',body,key})).status,201);
  await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id=(SELECT id FROM app.permissions WHERE key='students.view.personal')",[s.role]));
  assert.equal((await call(f,session,'',{method:'POST',body,key})).status,404);
  await f.admin(db=>db.query('UPDATE app.sessions SET revoked_at=now() WHERE user_id=$1',[f.user]));
  assert.equal((await call(f,session,'')).status,401);
 }finally{await f.close();}
});
test('Student SQL grants default prospect and prohibit status/reference/tenant/photo/merge writes or history rewriting',async()=>{
 const f=await fixture();try{
  const s=await seedStudents(f),{session}=await f.login(),result=await(await call(f,session,'',{method:'POST',body:input(s)})).json();
  for(const field of ['status','school_id','local_reference','tenant_id','merged_into_id','photo_asset_id'])await assert.rejects(f.db.query('UPDATE app.students SET '+field+'='+field+' WHERE id=$1',[result.id]),e=>e.code==='42501');
  await assert.rejects(f.db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES ($1,$2,'BY-PASS','Fixture','active')",[tenantA,s.schools[tenantA][0]]),e=>e.code==='42501');
  await assert.rejects(f.db.query("UPDATE app.student_aliases SET value='Rewritten'"),e=>e.code==='42501');
  await assert.rejects(f.db.query('SELECT * FROM app.guardian_links'),e=>e.code==='42501');
 }finally{await f.close();}
});
test('Student retry rejects corrupt or unregistered saved results without exposing their payload',async()=>{
 const f=await fixture();try{
  const s=await seedStudents(f),{session}=await f.login(),body=input(s),key=crypto.randomUUID(),result=await(await call(f,session,'',{method:'POST',body,key})).json();
  const valid={schema_version:1,kind:'snapshot',entries:[{key:'resource_type',value_type:'text',text:'students'},{key:'resource_id',value_type:'uuid',uuid:result.id},{key:'version',value_type:'decimal',decimal:'1'}]};
  for(const saved of [{id:result.id,version:1,legal_name:'Unrelated secret'}, {...valid,entries:[...valid.entries,{key:'legal_name',value_type:'text',text:'Unrelated secret'}]}, {...valid,entries:valid.entries.map(e=>e.key==='version'?{...e,decimal:'999999'}:e)}]){
   await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE result_resource_id=$1',[result.id,saved]));
   const response=await call(f,session,'',{method:'POST',body,key});assert.equal(response.status,409);assert.equal((await response.text()).includes('Unrelated secret'),false);
  }
  await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE result_resource_id=$1',[result.id,valid]));assert.deepEqual(await(await call(f,session,'',{method:'POST',body,key})).json(),result);
 }finally{await f.close();}
});
