import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {seedGuardians,guardianRelation,guardianKeys} from './helpers/guardian-fixture.mjs';
import {setupBinding} from './helpers/setup-fixture.mjs';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {ownerEventProducers} from '../backend/setup/catalogue.mjs';
const call=(f,session,path='',o={})=>fetch(f.base+'/api/v1/tenants/'+(o.tenant||tenantA)+'/guardians'+path,{method:o.method||'GET',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool',...(o.body?{'Content-Type':'application/json','Idempotency-Key':o.key||crypto.randomUUID()}:{}),...(o.etag?{'If-Match':o.etag}:{}),...o.headers},...(o.body?{body:JSON.stringify(o.body)}:{})});
const migrationCount=fs.readdirSync('database/migrations').filter(n=>/^\d{4}_.*\.sql$/.test(n)).length;
const contact=(extra={})=>({kind:'email',value:'Fixture@EXAMPLE.TEST',channel_allowed:false,purpose:'communication',is_primary:true,...extra});
const input=(extra={})=>({legal_name:'Fixture guardian',preferred_language:'en',contact_visibility:'normal',...extra});
/** Use fresh MFA for organization-wide guardian identity and contact authority. */
async function loginMfa(f){return f.login({overrides:{acr:'fixture:mfa',auth_time:Math.floor(Date.now()/1000)}});}
test('Guardian collection is atomic, append-only and safe on retry, conflict and no-op',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  await seedGuardians(f);const basic=(await f.login()).session,{session}=await loginMfa(f),body=input({children:{guardian_contacts:[contact()]}}),key=crypto.randomUUID();
  const response=await call(f,basic,'',{method:'POST',body,key});assert.equal(response.status,201,await response.clone().text());const result=await response.json();assert.deepEqual(Object.keys(result).sort(),['id','version']);assert.equal(response.headers.get('ETag'),'"1"');
  assert.deepEqual(await(await call(f,session,'',{method:'POST',body,key})).json(),result);
  const view=await(await call(f,session,'/'+result.id)).json();assert.equal(view.status,'active');assert.equal(view.legal_name,'Fixture guardian');assert.deepEqual(view.scope_school_ids,[]);
  const page=await(await call(f,session,'/'+result.id+'/children/guardian-contacts')).json();assert.equal(page.items[0].value,'Fixture@example.test');assert.equal(page.items[0].verified_at,null);assert.equal(page.items[0].channel_allowed,false);
  assert.equal((await call(f,session,'/'+result.id,{method:'PATCH',body:{legal_name:'Changed'},etag:'"2"'})).status,412);
  const edited=await call(f,session,'/'+result.id,{method:'PATCH',body:{legal_name:'Changed'},etag:'"1"'});assert.equal(edited.status,200,await edited.clone().text());assert.equal((await edited.json()).version,2);
  const noop=await call(f,session,'/'+result.id,{method:'PATCH',body:{legal_name:'Changed'},etag:'"2"'});assert.equal((await noop.json()).version,2);
  assert.deepEqual(await(await call(f,session,'',{method:'POST',body,key})).json(),result);
  for(const child of [contact({value:'fixture@example.test'}),contact({value:'another@example.test'})]){const conflict=await call(f,session,'/'+result.id,{method:'PATCH',body:{children:{guardian_contacts:[child]}},etag:'"2"'});assert.equal(conflict.status,409,await conflict.clone().text());}
  const added=await call(f,session,'/'+result.id,{method:'PATCH',body:{children:{guardian_contacts:[contact({kind:'phone',value:'+12345678901',is_primary:false})]}},etag:'"2"'});assert.equal(added.status,200,await added.clone().text());assert.equal((await added.json()).version,3);
  const ajv=new Ajv2020({strict:false,validateFormats:false}),schemas=JSON.parse(fs.readFileSync('planning/contracts/openapi.json')).components.schemas,validate=ajv.compile(schemas.Payload_command_requests_safe_result);
  await f.admin(async db=>{
   const receipts=(await db.query('SELECT safe_result FROM app.command_requests WHERE result_resource_id=$1',[result.id])).rows;for(const r of receipts){assert.equal(validate(r.safe_result),true,JSON.stringify(validate.errors));assert.equal(JSON.stringify(r).includes('Fixture'),false);assert.deepEqual(r.safe_result.entries.map(e=>e.key).sort(),['resource_id','resource_type','version']);}
   const audit=(await db.query("SELECT safe_changes FROM app.audit_records WHERE resource_type IN ('guardians','guardian_contacts')")).rows;assert.equal(audit.length,5);assert.equal(JSON.stringify(audit).includes('example.test'),false);assert.equal(JSON.stringify(audit).includes('Fixture guardian'),false);
   const catalogue=JSON.parse(fs.readFileSync('planning/contracts/events.json')).events;
   for(const event of (await db.query('SELECT type FROM app.outbox_events')).rows)assert.ok(catalogue.some(e=>e.type===event.type),'Unregistered emitted event '+event.type);
  });
 }finally{await f.close();}
});
test('Guardian transport accepts the full bounded UTF-8 contact contract and rejects oversized requests',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  await seedGuardians(f);const {session}=await loginMfa(f);
  const children=Array.from({length:20},(_,n)=>contact({kind:'address',value:String(n).padStart(2,'0')+'\u{1F3E0}'.repeat(3998),is_primary:false}));
  const body=input({children:{guardian_contacts:children}});assert.ok(Buffer.byteLength(JSON.stringify(body))>32768);
  const result=await call(f,session,'',{method:'POST',body});assert.equal(result.status,201,await result.clone().text());const id=(await result.json()).id;
  assert.equal((await(await call(f,session,'/'+id+'/children/guardian-contacts')).json()).items.length,20);
  const oversized=await call(f,session,'',{method:'POST',body:input({legal_name:'a'.repeat(393216)})});assert.equal(oversized.status,422);
 }finally{await f.close();}
});
test('An unregistered owner event rolls back collection instead of publishing an undocumented effect',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']}),type='F03.guardians.create.v1',producer=ownerEventProducers.get(type);try{
  await seedGuardians(f);const {session}=await loginMfa(f);ownerEventProducers.delete(type);
  const result=await call(f,session,'',{method:'POST',body:input({children:{guardian_contacts:[contact()]}})});assert.equal(result.status,409);assert.equal((await result.json()).code,'DEPENDENT_CHANGE_REQUIRED');
  await f.admin(async db=>{for(const table of ['guardians','guardian_contacts','command_requests','audit_records','outbox_events'])assert.equal((await db.query('SELECT count(*)::int AS n FROM app.'+table)).rows[0].n,0);});
 }finally{ownerEventProducers.set(type,producer);await f.close();}
});
test('Guardian school reads require a live verified actual student link; pending, expired, merged and foreign paths cannot grant access',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const s=await seedGuardians(f,{kind:'school'}),{session}=await f.login();
  const pending=await guardianRelation(f,s,{status:'pending',verifier:null}),live=await guardianRelation(f,s),expired=await guardianRelation(f,s,{to:'2020-01-02'}),other=await guardianRelation(f,s,{school:s.schools[tenantA][1]});
  const page=await(await call(f,session)).json();assert.deepEqual(page.items.map(r=>r.id),[live.guardian]);assert.equal(page.items[0].legal_name,'Linked guardian');
  const subset=await(await call(f,session,'?ids='+[live,pending,expired,other].map(r=>r.guardian).join(','))).json();
  assert.deepEqual(subset.items,page.items);
  for(const id of [pending.guardian,expired.guardian,other.guardian])assert.equal((await call(f,session,'/'+id)).status,404);
  assert.equal((await call(f,session,'',{method:'POST',body:input()})).status,404);
  assert.equal((await call(f,session,'/'+live.guardian,{method:'PATCH',body:{preferred_language:'de'},etag:'"1"'})).status,404);
  assert.equal((await call(f,session,'',{tenant:tenantB})).status,404);
  await assert.rejects(f.admin(db=>db.query("UPDATE app.guardian_links SET status='revoked' WHERE id=$1",[live.link])),e=>e.code==='23514');
  await f.admin(db=>db.query("UPDATE app.students SET status='merged',merged_into_id=$2 WHERE id=$1",[live.student,pending.student]));assert.equal((await call(f,session,'/'+live.guardian)).status,404);
 }finally{await f.close();}
});
test('Guardian projection and children never compose split clearance; related school hard denials also mask organisation readers',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const s=await seedGuardians(f,{personal:false,contacts:false}),{session}=await loginMfa(f),r=await guardianRelation(f,s);
  await f.admin(db=>db.query("INSERT INTO app.guardian_contacts(tenant_id,guardian_id,kind,value,purpose,is_primary,channel_allowed) VALUES ($1,$2,'email','private@example.test','communication',true,false)",[tenantA,r.guardian]));
  assert.equal(Object.hasOwn(await(await call(f,session,'/'+r.guardian)).json(),'legal_name'),false);
  await setupBinding(f,{keys:['guardians.view.personal','guardian_contacts.view.personal'],template:'registrar'});
  assert.equal(Object.hasOwn(await(await call(f,session,'/'+r.guardian)).json(),'legal_name'),false);assert.equal((await call(f,session,'?q=Linked')).status,403);
  const contacts=await(await call(f,session,'/'+r.guardian+'/children/guardian-contacts')).json();assert.equal(Object.hasOwn(contacts.items[0],'value'),false);
  await f.admin(async db=>{for(const k of ['guardians.view.personal','guardian_contacts.view.personal'])await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key=$3",[tenantA,s.role,k]);await db.query('UPDATE app.roles SET permission_ceiling=$2 WHERE id=$1',[s.role,{schema_version:1,kind:'manifest',entries:[...guardianKeys.map(text=>({key:'permission',value_type:'text',text})),{key:'scope_kind',value_type:'text',text:'organisation'}]}]);});
  assert.equal((await(await call(f,session,'/'+r.guardian)).json()).legal_name,'Linked guardian');
  await guardianRelation(f,s,{guardian:r.guardian,school:s.schools[tenantA][1],status:'pending',verifier:null});await setupBinding(f,{keys:['guardians.view.personal'],kind:'school',school:s.schools[tenantA][1],effect:'deny',template:'registrar'});
  assert.equal(Object.hasOwn(await(await call(f,session,'/'+r.guardian)).json(),'legal_name'),false);assert.equal(Object.hasOwn((await(await call(f,session,'/'+r.guardian+'/children/guardian-contacts')).json()).items[0],'value'),false);
  assert.equal((await call(f,session,'/'+r.guardian,{method:'PATCH',body:{preferred_language:'de'},etag:'"1"'})).status,404);
 }finally{await f.close();}
});
test('Guardian policy, typed child input, retained identity and contact grants reject unsupported changes',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const s=await seedGuardians(f),{session}=await loginMfa(f);
  for(const body of [input({status:'active'}),input({contact_visibility:'unknown'}),input({preferred_language:'bad language'}),input({children:{unknown:[]}}),input({children:{guardian_contacts:[contact({verified_at:'2020-01-01'})]}}),input({children:{guardian_contacts:[contact({is_primary:'true'})]}}),input({children:{guardian_contacts:[contact({kind:'phone',value:'123'})]}}),input({children:{guardian_contacts:Array.from({length:21},()=>contact())}})])assert.equal((await call(f,session,'',{method:'POST',body})).status,422);
  assert.equal((await call(f,session,'',{method:'POST',body:input({children:{guardian_contacts:[contact({channel_allowed:true})]}})})).status,409);
  assert.equal((await call(f,session,'',{method:'POST',body:input({contact_visibility:'restricted'})})).status,404);
  const r=await guardianRelation(f,s);assert.equal((await call(f,session,'/'+r.guardian,{method:'PATCH',body:{legal_name:'Changed verified identity'},etag:'"1"'})).status,409);
  await assert.rejects(f.admin(db=>db.query("UPDATE app.guardian_links SET status='revoked' WHERE id=$1",[r.link])),e=>e.code==='23514');assert.equal((await call(f,session,'/'+r.guardian,{method:'PATCH',body:{legal_name:'Reuse old proof'},etag:'"1"'})).status,409);
  assert.equal((await call(f,session,'/'+r.guardian,{method:'PATCH',body:{contact_visibility:'restricted'},etag:'"1"'})).status,409);
 }finally{await f.close();}
});
test('Twelve-to-thirteen guardian upgrade preserves legacy contacts/receipts and rejects new duplicate/channel/primary writes',async()=>{
 const db=new PGlite();try{
  await db.exec('CREATE SCHEMA app_meta;CREATE TABLE app_meta.migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  for(const name of fs.readdirSync('database/migrations').filter(n=>/^00(?:0[1-9]|1[012])_.*\.sql$/.test(n)).sort()){
   const sql=fs.readFileSync('database/migrations/'+name,'utf8');await db.exec(sql);await db.query('INSERT INTO app_meta.migrations(name,checksum) VALUES ($1,$2)',[name,crypto.createHash('sha256').update(sql).digest('hex')]);
  }
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Upgrade fixture','US','UTC','active','US','USD')",[tenantA]);
  const guardian=(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility,status) VALUES ($1,'Upgrade identity','en','normal','active') RETURNING id",[tenantA])).rows[0].id;
  const legacy=(await db.query("INSERT INTO app.guardian_contacts(tenant_id,guardian_id,kind,value,purpose,is_primary,channel_allowed) VALUES ($1,$2,'email','Legacy@EXAMPLE.TEST','communication',true,true) RETURNING to_jsonb(guardian_contacts) AS record",[tenantA,guardian])).rows[0].record;
  assert.equal(await migrate(db),migrationCount);assert.equal(await migrate(db),migrationCount);assert.deepEqual((await db.query('SELECT to_jsonb(c) AS record FROM app.guardian_contacts c WHERE id=$1',[legacy.id])).rows[0].record,legacy);
  const insert=(value,primary=false,channel=false)=>db.query("INSERT INTO app.guardian_contacts(tenant_id,guardian_id,kind,value,purpose,is_primary,channel_allowed) VALUES ($1,$2,'email',$3,'communication',$4,$5)",[tenantA,guardian,value,primary,channel]);
  for(const args of [['legacy@example.test'],['new@example.test',true],['new@example.test',false,true],[' new@example.test ']])await assert.rejects(insert(...args),e=>e.code==='23514');
  await db.query('BEGIN');await insert('second@example.test');await insert('SECOND@EXAMPLE.TEST');await db.query("SELECT set_config('app.tenant_id',$1,true)",[tenantB]);await assert.rejects(db.query('COMMIT'),e=>e.code==='23514');await db.query('ROLLBACK');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_contacts')).rows[0].n,1);
 }finally{await db.close();}
});
test('Guardian contact/owner/history/receipt rollback together; transport, replay and SQL grants remain narrow',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const s=await seedGuardians(f),{session}=await loginMfa(f),body=input(),key=crypto.randomUUID();
  assert.equal((await call(f,session,'',{method:'POST',body,headers:{Origin:'https://foreign.invalid'}})).status,403);assert.equal((await call(f,session,'',{headers:{Authorization:'Bearer forbidden'}})).status,401);
  const result=await(await call(f,session,'',{method:'POST',body,key})).json();
  await f.admin(db=>db.exec("CREATE FUNCTION app.reject_guardian_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.aggregate_type='guardians' THEN RAISE EXCEPTION 'Fixture rollback' USING ERRCODE='23514';END IF;RETURN NEW;END;$$;CREATE TRIGGER reject_guardian_event BEFORE INSERT ON app.outbox_events FOR EACH ROW EXECUTE FUNCTION app.reject_guardian_event();"));
  const edit=await call(f,session,'/'+result.id,{method:'PATCH',body:{children:{guardian_contacts:[contact()]}},etag:'"1"'});assert.equal(edit.status,422,await edit.clone().text());
  await f.admin(async db=>{assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_contacts')).rows[0].n,0);assert.equal((await db.query('SELECT version FROM app.guardians WHERE id=$1',[result.id])).rows[0].version,1);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,1);});
  for(const field of ['status','tenant_id','contact_visibility'])await assert.rejects(f.db.query('UPDATE app.guardians SET '+field+'='+field),e=>e.code==='42501');
  for(const field of ['verified_at','channel_allowed','value'])await assert.rejects(f.db.query('UPDATE app.guardian_contacts SET '+field+'='+field),e=>e.code==='42501');
  for(const table of ['guardian_user_bindings','guardian_access_grants'])await assert.rejects(f.db.query('SELECT * FROM app.'+table),e=>e.code==='42501');
  await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id=(SELECT id FROM app.permissions WHERE key='guardians.view.personal')",[s.role]));assert.equal((await call(f,session,'',{method:'POST',body,key})).status,404);
 }finally{await f.close();}
});
