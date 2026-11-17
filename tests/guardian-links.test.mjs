import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {seedGuardianLinks,linkParents,linkKeys} from './helpers/guardian-link-fixture.mjs';
import {guardianRelation} from './helpers/guardian-fixture.mjs';
import {setupBinding} from './helpers/setup-fixture.mjs';
const call=(f,session,path='',o={})=>fetch(f.base+'/api/v1/tenants/'+(o.tenant||tenantA)+'/guardian-links'+path,{method:o.method||'GET',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool',...(o.body?{'Content-Type':'application/json','Idempotency-Key':o.key||crypto.randomUUID()}:{}),...(o.etag?{'If-Match':o.etag}:{}),...o.headers},...(o.body?{body:JSON.stringify(o.body)}:{})});
/** Use fresh MFA for organization-wide guardian identity and link authority. */
async function loginMfa(f){return f.login({overrides:{acr:'fixture:mfa',auth_time:Math.floor(Date.now()/1000)}});}
test('Pending guardian links: exact safe retries, typed projection, versions, no-op and atomic registered history',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const s=await seedGuardianLinks(f),body=await linkParents(f,s),basic=(await f.login()).session,{session}=await loginMfa(f),key=crypto.randomUUID();
  assert.equal((await call(f,basic,'',{method:'POST',body,key})).status,404,'organization-wide guardian linking requires step-up');
  const created=await call(f,session,'',{method:'POST',body,key});assert.equal(created.status,201,await created.clone().text());const result=await created.json();assert.deepEqual(Object.keys(result).sort(),['id','version']);assert.equal(created.headers.get('ETag'),'"1"');
  const row=await(await call(f,session,'/'+result.id)).json();assert.equal(row.status,'pending');assert.equal(row.student_id,body.student_id);assert.equal(row.school_id,s.schools[tenantA][0]);for(const k of ['verified_by_user_id','authority_evidence_id'])assert.equal(Object.hasOwn(row,k),false);
  assert.deepEqual(await(await call(f,session,'',{method:'POST',body,key})).json(),result);
  assert.equal((await call(f,session,'',{method:'POST',body:{...body,relationship:'carer'},key})).status,409);
  const patch={relationship:'carer',effective_to:'2099-01-01'};assert.equal((await call(f,session,'/'+result.id,{method:'PATCH',body:patch,etag:'"2"'})).status,412);
  const edit=await call(f,session,'/'+result.id,{method:'PATCH',body:patch,etag:'"1"'});assert.equal(edit.status,200,await edit.clone().text());assert.equal((await edit.json()).version,2);
  const noop=await call(f,session,'/'+result.id,{method:'PATCH',body:patch,etag:'"2"'});assert.equal((await noop.json()).version,2);assert.deepEqual(await(await call(f,session,'',{method:'POST',body,key})).json(),result);
  await f.admin(async db=>{const audit=(await db.query("SELECT safe_changes FROM app.audit_records WHERE resource_type='guardian_links'")).rows;assert.equal(audit.length,2);assert.equal(JSON.stringify(audit).includes(body.student_id),false);const events=(await db.query("SELECT type,minimal_payload FROM app.outbox_events WHERE aggregate_type='guardian_links'")).rows;assert.equal(events.length,2);const types=JSON.parse(fs.readFileSync('planning/contracts/events.json')).events;for(const e of events)assert.ok(types.some(t=>t.type===e.type));const accepts=new Ajv2020({strict:false,validateFormats:false}).compile(JSON.parse(fs.readFileSync('planning/contracts/openapi.json')).components.schemas.Payload_command_requests_safe_result);for(const r of (await db.query('SELECT safe_result FROM app.command_requests')).rows){assert.equal(accepts(r.safe_result),true);assert.deepEqual(r.safe_result.entries.map(e=>e.key).sort(),['resource_id','resource_type','version']);}for(const table of ['guardian_user_bindings','guardian_access_grants'])assert.equal((await db.query('SELECT count(*)::int AS n FROM app.'+table)).rows[0].n,0);});
 }finally{await f.close();}
});
test('A school cannot bootstrap guardian access from a new pending link or a route; parents remain immutable',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const s=await seedGuardianLinks(f,{kind:'school'}),body=await linkParents(f,s),{session}=await f.login();assert.equal((await call(f,session,'',{method:'POST',body})).status,404);
  const existing=await guardianRelation(f,s,{guardian:body.guardian_id});
  const result=await call(f,session,'',{method:'POST',body});assert.equal(result.status,201,await result.clone().text());const id=(await result.json()).id;
  const other=await linkParents(f,s,{school:s.schools[tenantA][1]});assert.equal((await call(f,session,'',{method:'POST',body:other})).status,404);
  assert.equal((await call(f,session,'/'+id,{method:'PATCH',body:{student_id:existing.student},etag:'"1"'})).status,409);
  const page=await(await call(f,session,'?limit=1')).json();assert.ok(page.next_cursor);
  await f.admin(db=>db.query('UPDATE app.role_bindings SET revoked_at=clock_timestamp(),version=version+1 WHERE id=$1',[s.linkBinding.binding]));assert.equal((await call(f,session,'/'+id,{method:'PATCH',body:{relationship:'guardian'},etag:'"1"'})).status,404);
  assert.equal((await call(f,session,'?limit=1&cursor='+page.next_cursor)).status,403);
  assert.equal(Object.hasOwn(await(await call(f,session,'/'+id)).json(),'guardian_id'),false);
 }finally{await f.close();}
});
test('Link personal IDs and writes require one parent/action/field binding; shared school denials cannot be bypassed',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const keys=linkKeys.filter(k=>k.startsWith('guardian_links.')),s=await seedGuardianLinks(f,{keys}),body=await linkParents(f,s),{session}=await loginMfa(f);
  const id=await f.admin(async db=>(await db.query("INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,effective_from) VALUES ($1,$2,$3,'parent','2020-01-01') RETURNING id",[tenantA,body.student_id,body.guardian_id])).rows[0].id);
  assert.equal(Object.hasOwn(await(await call(f,session,'/'+id)).json(),'student_id'),false);assert.equal((await call(f,session,'',{method:'POST',body})).status,404);
  const complete=await setupBinding(f,{keys:linkKeys,template:'registrar'});assert.equal((await(await call(f,session,'/'+id)).json()).guardian_id,body.guardian_id);
  await guardianRelation(f,s,{school:s.schools[tenantA][1],guardian:body.guardian_id,status:'pending',verifier:null});await setupBinding(f,{keys:['guardians.view.personal'],kind:'school',school:s.schools[tenantA][1],effect:'deny',template:'registrar'});
  assert.equal(Object.hasOwn(await(await call(f,session,'/'+id)).json(),'guardian_id'),false);assert.equal((await call(f,session,'/'+id,{method:'PATCH',body:{relationship:'carer'},etag:'"1"'})).status,404);
  assert.ok(complete.binding);
 }finally{await f.close();}
});
test('Link collection enforces policy, typed inputs, overlap, retained quotas and proof-free pending edits',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const s=await seedGuardianLinks(f),body=await linkParents(f,s),{session}=await loginMfa(f);
  for(const extra of [{status:'active'},{verified_by_user_id:s.reviewer},{effective_from:'2026-02-30'},{relationship:23},{relationship:'sibling'},{effective_to:'2019-01-01'}])assert.equal((await call(f,session,'',{method:'POST',body:{...body,...extra}})).status,422);
  assert.equal((await call(f,session,'',{method:'POST',body:{...body,authority_evidence_id:crypto.randomUUID()}})).status,409);
  const r=await(await call(f,session,'',{method:'POST',body:{...body,effective_to:'2030-01-01'}})).json();
  assert.equal((await call(f,session,'',{method:'POST',body:{...body,relationship:'guardian',effective_from:'2030-01-01'}})).status,422);
  const adjacent=await call(f,session,'',{method:'POST',body:{...body,effective_from:'2030-01-02'}});assert.equal(adjacent.status,201,await adjacent.clone().text());
  await assert.rejects(f.admin(db=>db.query('UPDATE app.guardian_links SET verified_by_user_id=$2 WHERE id=$1',[r.id,s.reviewer])),e=>e.code==='23514');
  assert.equal((await call(f,session,'/'+r.id,{method:'PATCH',body:{relationship:'guardian'},etag:'"1"'})).status,200);
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET limits=$2 WHERE tenant_id=$1 AND capability_id=(SELECT id FROM app.capability_definitions WHERE key='students.guardian_links.create')",[tenantA,{schema_version:1,kind:'manifest',entries:[{key:'meter',value_type:'text',text:'guardian_links.count'},{key:'limit',value_type:'decimal',decimal:'1'}]}]));assert.equal((await call(f,session,'',{method:'POST',body:await linkParents(f,s)})).status,409);await f.admin(db=>db.query("UPDATE app.entitlement_grants SET limits=$2 WHERE tenant_id=$1 AND capability_id=(SELECT id FROM app.capability_definitions WHERE key='students.guardian_links.create')",[tenantA,{schema_version:1,kind:'manifest',entries:[]}]));
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='retired' WHERE id=$1",[s.linkPolicy]));const fresh=await linkParents(f,s);assert.equal((await call(f,session,'',{method:'POST',body:fresh})).status,201,'ordinary link profile does not read retired policy rows');
 }finally{await f.close();}
});
test('Link paging, scopes, current parent authority and transport never cross tenant or expose proof data',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const s=await seedGuardianLinks(f),{session}=await loginMfa(f);for(let n=0;n<3;n++){const r=await call(f,session,'',{method:'POST',body:await linkParents(f,s)});assert.equal(r.status,201,await r.clone().text());}
  const page=await(await call(f,session,'?limit=2')).json();assert.equal(page.items.length,2);assert.ok(page.next_cursor);assert.equal((await(await call(f,session,'?limit=2&cursor='+page.next_cursor)).json()).items.length,1);assert.equal((await call(f,session,'?status=pending&cursor='+page.next_cursor)).status,422);
  for(const q of ['?school_id=bad','?limit=101','?status=unknown','?limit=1&limit=2','?unexpected=1'])assert.equal((await call(f,session,q)).status,422);
  assert.equal((await call(f,session,'',{tenant:tenantB})).status,404);assert.equal((await call(f,session,'',{headers:{Authorization:'Bearer forbidden'}})).status,401);
  const body=await linkParents(f,s);assert.equal((await call(f,session,'',{method:'POST',body,headers:{Origin:'https://foreign.invalid'}})).status,403);
  await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id=(SELECT id FROM app.permissions WHERE key='students.view.personal')",[s.linkBinding.role]));assert.equal(Object.hasOwn((await(await call(f,session,'?limit=1')).json()).items[0],'student_id'),false);
 }finally{await f.close();}
});
test('Link save rolls back history/receipt/owner together and runtime cannot alter status, proof, parents or account grants',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const s=await seedGuardianLinks(f),body=await linkParents(f,s),{session}=await loginMfa(f),key=crypto.randomUUID(),created=await call(f,session,'',{method:'POST',body,key});assert.equal(created.status,201);const id=(await created.json()).id;
  await f.admin(db=>db.exec("CREATE FUNCTION app.reject_link_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.aggregate_type='guardian_links' THEN RAISE EXCEPTION 'fixture failure' USING ERRCODE='23514';END IF;RETURN NEW;END;$$;CREATE TRIGGER reject_link_event BEFORE INSERT ON app.outbox_events FOR EACH ROW EXECUTE FUNCTION app.reject_link_event();"));
  assert.equal((await call(f,session,'/'+id,{method:'PATCH',body:{relationship:'carer'},etag:'"1"'})).status,422);await f.admin(async db=>{assert.equal((await db.query('SELECT version FROM app.guardian_links WHERE id=$1',[id])).rows[0].version,1);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,1);});
  for(const field of ['status','student_id','guardian_id','tenant_id','authority_evidence_id','verified_by_user_id'])await assert.rejects(f.db.query('UPDATE app.guardian_links SET '+field+'='+field),e=>e.code==='42501');for(const field of ['authority_evidence_id','verified_by_user_id'])await assert.rejects(f.db.query('SELECT '+field+' FROM app.guardian_links'),e=>e.code==='42501');
  await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id=(SELECT id FROM app.permissions WHERE key='guardian_links.view.personal')",[s.linkBinding.role]));assert.equal((await call(f,session,'',{method:'POST',body,key})).status,404);
 }finally{await f.close();}
});
