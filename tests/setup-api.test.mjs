import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {assignModuleProfile,seedSetup,setupBinding} from './helpers/setup-fixture.mjs';
import {auditDigest} from '../backend/auth/crypto.mjs';
const school={name:'Fixture school',code:'A',primary_language:'en',calendar_timezone:'UTC'};
test('Subject setup enforces scoped permissions, uniqueness and retained status',async()=>{
 const f=await fixture();try{
  const seed=await seedSetup(f);await assignModuleProfile(f,'learning');
  const schoolId=await f.admin(async db=>{
   const id=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Subjects school','SUB','active','en','UTC') RETURNING id",[tenantA])).rows[0].id;
   await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Other subject school','OTHER','active','en','UTC')",[tenantA]);
   for(const action of ['list','view','create','edit']){
    await db.query("INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES ($1,'F04',$2,'internal',false) ON CONFLICT (key) DO NOTHING",['subjects.'+action,action]);
    const cap=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,'F04',$2,false,$3) ON CONFLICT (key) DO UPDATE SET module='F04' RETURNING id",['academic-structure.subjects.'+action,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
    await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,seed.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);
   }
   for(const [table,owner,module] of [['assessments','assessment','F09'],['attendance_sessions','attendance','F06']])for(const action of ['list','view']){
    await db.query("INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES ($1,$2,$3,'internal',false) ON CONFLICT (key) DO NOTHING",[table+'.'+action,module,action]);
    const cap=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,$2,$3,false,$4) ON CONFLICT (key) DO UPDATE SET module=EXCLUDED.module RETURNING id",[owner+'.'+table+'.'+action,module,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
    await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,seed.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);
   }return id;
  });
  const subjectRole=await setupBinding(f,{keys:['subjects.list','subjects.view','subjects.create','subjects.edit'],kind:'school',school:schoolId});
  await f.admin(async db=>assert.equal((await db.query('SELECT count(*)::int AS n FROM app.role_permissions WHERE role_id=$1',[subjectRole.role])).rows[0].n,4));
  await setupBinding(f,{keys:['assessments.list','assessments.view','attendance_sessions.list','attendance_sessions.view'],kind:'school',school:schoolId});
  const session=(await f.login()).session,request=transport(f,session),body={school_id:schoolId,code:'MATH',name:'Mathematics'};
  let r=await request('subjects',{method:'POST',body});assert.equal(r.status,201,JSON.stringify(r.data));const id=r.data.id;
  assert.equal((await request('subjects',{method:'POST',body})).status,409);
  r=await request('subjects',{method:'PATCH',id,version:1,body:{name:'Maths',status:'retired'}});assert.equal(r.status,200,JSON.stringify(r.data));
  assert.equal((await request('subjects',{id})).data.status,'retired');
  assert.equal((await request('subjects',{id,tenant:tenantB})).status,404);
  const otherSchool=await f.admin(async db=>(await db.query("SELECT id FROM app.schools WHERE tenant_id=$1 AND code='OTHER'",[tenantA])).rows[0].id);
  assert.equal((await request('subjects',{method:'POST',body:{...body,school_id:otherSchool}})).status,404);
  r=await request('subjects',{method:'PATCH',id,version:2,body:{status:'active',code:'MAT'}});assert.equal(r.status,200,JSON.stringify(r.data));
  assert.equal((await request('subjects',{query:'?school_id='+schoolId})).data.items[0].code,'MAT');
  const picker=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/teacher-subjects?schoolId='+schoolId,{headers:{Cookie:session}});assert.equal(picker.status,200);assert.equal((await picker.json()).data[0].id,id);
  await f.admin(async db=>assert.equal((await db.query("SELECT count(*)::int AS n FROM app.audit_records WHERE resource_type='subjects' AND tenant_id=$1",[tenantA])).rows[0].n,3));
  await f.admin(db=>db.query("UPDATE app.roles SET template_key='teacher' WHERE tenant_id=$1 AND id=$2",[tenantA,subjectRole.role]));
  assert.equal((await request('subjects',{method:'POST',body:{...body,code:'SCI'}})).status,404);
 }finally{await f.close();}
});
function transport(f,session){return async(table,{method='GET',id,body,key=crypto.randomUUID(),version,tenant=tenantA,query='',headers={}}={})=>{
 const path='/api/v1/tenants/'+tenant+'/'+table+(id?'/'+id:'')+query;
 const response=await fetch(f.base+path,{method,headers:{Cookie:session,...(method==='GET'?{}:{Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':key}),...(version?{'If-Match':'"'+version+'"'}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 return{status:response.status,data:await response.json(),etag:response.headers.get('ETag')};
};}
/** Use fresh MFA for organization-wide school and accounting administration. */
async function loginMfa(f){return f.login({overrides:{acr:'fixture:mfa',auth_time:Math.floor(Date.now()/1000)}});}
test('Setup APIs: create/edit/list/view, retry/version, audit/event atomicity and restricted SQL grants',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const seeded=await seedSetup(f);await assignModuleProfile(f,'core');const session=(await loginMfa(f)).session,request=transport(f,session),key=crypto.randomUUID();
  let r=await request('schools',{method:'POST',body:school,key});assert.equal(r.status,201,JSON.stringify(r.data));const id=r.data.id;assert.equal(r.data.status,'draft');assert.equal(r.etag,'"1"');
  const replay=await request('schools',{method:'POST',body:school,key});assert.deepEqual(replay.data,r.data);
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET state='restricted' WHERE capability_id IN (SELECT id FROM app.capability_definitions WHERE key='tenancy.schools.view')"));
  assert.equal((await request('schools',{method:'POST',body:school,key})).status,403);
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET state='active' WHERE capability_id IN (SELECT id FROM app.capability_definitions WHERE key='tenancy.schools.view')"));
  assert.equal((await request('schools',{method:'POST',body:{...school,name:'Changed'},key})).status,409);
  assert.equal((await request('schools',{id})).status,200);
  const editKey=crypto.randomUUID();r=await request('schools',{method:'PATCH',id,version:1,body:{name:'Updated'},key:editKey});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.version,2);
  assert.deepEqual((await request('schools',{method:'PATCH',id,version:1,body:{name:'Updated'},key:editKey})).data,r.data);
  assert.equal((await request('schools',{method:'PATCH',id,version:1,body:{name:'Stale'}})).status,412);
  const noop=await request('schools',{method:'PATCH',id,version:2,body:{name:'Updated'}});assert.equal(noop.data.version,2);
  r=await request('campuses',{method:'POST',body:{school_id:id,name:'Campus',code:'C',address:'Private address',timezone:'UTC'}});assert.equal(r.status,201,JSON.stringify(r.data));const campus=r.data.id;
  assert.equal((await request('campuses',{method:'PATCH',id:campus,version:1,body:{address:'Updated address'}})).data.version,2);
  assert.equal((await request('campuses',{method:'PATCH',id:campus,version:2,body:{school_id:crypto.randomUUID()}})).data.code,'DEPENDENT_CHANGE_REQUIRED');
  r=await request('accounting-entities',{method:'POST',body:{name:'Entity',currency:'USD',country_code:'US'}});assert.equal(r.status,201,JSON.stringify(r.data));const entity=r.data.id;
  assert.equal((await request('accounting-entities',{method:'PATCH',id:entity,version:1,body:{legal_identifier:'L1'}})).data.version,2);
  assert.equal((await request('accounting-entities',{method:'PATCH',id:entity,version:2,body:{currency:'EUR'}})).data.code,'DEPENDENT_CHANGE_REQUIRED');
  for(const table of ['schools','campuses','accounting-entities']){assert.equal((await request(table)).data.items.length,1);assert.equal((await request(table,{id:crypto.randomUUID()})).status,404);}
  for(const options of [{tenant:tenantB},{tenant:crypto.randomUUID()}])assert.equal((await request('schools',options)).status,404);
  assert.equal((await request('schools',{method:'POST',body:school,headers:{Origin:'https://bad.example'}})).status,403);
  assert.equal((await request('schools',{method:'PATCH',id,body:{name:'No version'}})).status,422);
  assert.equal((await request('schools',{method:'POST',body:{...school,status:'active'}})).status,422);
  assert.equal((await request('campuses',{method:'POST',body:{school_id:crypto.randomUUID(),name:'Bad',code:'X',address:'x',timezone:'UTC'}})).status,404);
  await f.admin(async db=>{
   const audits=(await db.query('SELECT * FROM app.audit_records WHERE tenant_id=$1 ORDER BY audit_sequence',[tenantA])).rows;
   assert.equal(audits.length,6);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.outbox_events')).rows[0].n,6);
   assert.equal(audits.every(a=>a.actor_user_id===f.user),true);
   for(const [i,a] of audits.entries()){
    assert.equal(a.previous_integrity_hash?Buffer.from(a.previous_integrity_hash).toString('hex'):null,i?Buffer.from(audits[i-1].integrity_hash).toString('hex'):null);
    const payload={tenant_id:a.tenant_id,actor_user_id:a.actor_user_id,action:a.action,owner_module:a.owner_module,resource_type:a.resource_type,resource_id:a.resource_id,correlation_id:a.correlation_id,safe_changes:a.safe_changes,occurred_at:new Date(a.occurred_at).toISOString(),audit_key_id:a.audit_key_id,audit_sequence:String(a.audit_sequence),previous_integrity_hash:a.previous_integrity_hash?Buffer.from(a.previous_integrity_hash).toString('hex'):null};
    assert.equal(Buffer.from(a.integrity_hash).equals(auditDigest(payload,f.settings.auditKey)),true);
   }
   const events=(await db.query('SELECT minimal_payload FROM app.outbox_events')).rows;assert.equal(JSON.stringify(events).includes('Private address'),false);assert.equal(JSON.stringify(events).includes('Fixture school'),false);
   assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,7);
  });
  await assert.rejects(f.db.query("UPDATE app.schools SET status='active' WHERE tenant_id=$1 AND id=$2",[tenantA,id]),e=>e.code==='42501');
  await assert.rejects(f.db.query('UPDATE app.campuses SET school_id=$2 WHERE tenant_id=$1',[tenantA,id]),e=>e.code==='42501');
  await assert.rejects(f.db.query("UPDATE app.accounting_entities SET currency='EUR' WHERE tenant_id=$1",[tenantA]),e=>e.code==='42501');
  await assert.rejects(f.db.query('DELETE FROM app.audit_records'),e=>e.code==='42501');
  await f.admin(db=>db.exec('REVOKE INSERT ON app.outbox_events FROM identity_runtime; REVOKE INSERT (tenant_id,event_id,type,schema_version,aggregate_type,aggregate_id,aggregate_sequence,occurred_at,correlation_id,privacy_class,minimal_payload,attempt_count) ON app.outbox_events FROM identity_runtime;'));
  assert.equal((await request('schools',{method:'POST',body:{...school,code:'ROLLBACK'}})).status,503);
  await f.admin(async db=>{assert.equal((await db.query("SELECT count(*)::int AS n FROM app.schools WHERE code='ROLLBACK'")).rows[0].n,0);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.audit_records')).rows[0].n,6);});
  await f.admin(db=>db.query("UPDATE app.subscription_contracts SET status='closed' WHERE id=$1",[seeded.contract]));assert.equal((await request('schools',{method:'POST',body:school,key})).status,403);
 }finally{await f.close();}
});
test('Setup fails closed on near-expiry authority, malformed/expired policy and failed audit',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const seeded=await seedSetup(f);await assignModuleProfile(f,'core');const request=transport(f,(await loginMfa(f)).session);
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET effective_to=now()+interval '10 seconds' WHERE tenant_id=$1",[tenantA]));
  assert.equal((await request('schools',{method:'POST',body:school})).status,403);
  await f.admin(db=>db.query('UPDATE app.entitlement_grants SET effective_to=NULL WHERE tenant_id=$1',[tenantA]));
  await f.admin(db=>db.query("UPDATE app.role_bindings SET effective_to=now()+interval '10 seconds' WHERE id=$1",[seeded.binding]));
  assert.equal((await request('schools',{method:'POST',body:school})).status,403);
  await f.admin(db=>db.query('UPDATE app.role_bindings SET effective_to=NULL WHERE id=$1',[seeded.binding]));
  await f.admin(db=>db.exec('REVOKE INSERT (tenant_id,actor_user_id,action,owner_module,resource_type,resource_id,correlation_id,safe_changes,occurred_at,integrity_hash,previous_integrity_hash,audit_key_id,audit_sequence) ON app.audit_records FROM identity_runtime;'));
  assert.equal((await request('schools',{method:'POST',body:school})).status,503);
  await f.admin(async db=>{for(const t of ['schools','command_requests','audit_records','outbox_events'])assert.equal((await db.query('SELECT count(*)::int AS n FROM app.'+t)).rows[0].n,0);});
  await f.admin(db=>db.query("UPDATE app.sessions SET expires_at=now()+interval '10 seconds' WHERE user_id=$1",[f.user]));assert.equal((await request('schools')).status,401);
 }finally{await f.close();}
});
test('Setup capabilities resolve released dependencies and enforce scoped count quotas',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  await seedSetup(f);await assignModuleProfile(f,'core');const request=transport(f,(await loginMfa(f)).session);
  const manifest=entries=>({schema_version:1,kind:'manifest',entries});
  await f.admin(db=>db.query("UPDATE app.capability_definitions SET dependency_manifest=$1 WHERE key='tenancy.schools.create'",[manifest([{key:'capability_key',value_type:'text',text:'tenancy.schools.activate'},{key:'dependency_kind',value_type:'text',text:'required'}])]));
  assert.equal((await request('schools',{method:'POST',body:school})).status,403);
  await f.admin(db=>db.query("UPDATE app.capability_definitions SET dependency_manifest=$1 WHERE key='tenancy.schools.create'",[manifest([{key:'capability_key',value_type:'text',text:'tenancy.schools.view'},{key:'dependency_kind',value_type:'text',text:'required'}])]));
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET limits=$1 WHERE capability_id IN (SELECT id FROM app.capability_definitions WHERE key='tenancy.schools.create')",[manifest([{key:'meter',value_type:'text',text:'schools.count'},{key:'limit',value_type:'decimal',decimal:'1'},{key:'overage_enabled',value_type:'boolean',boolean:false}])]));
  assert.equal((await request('schools',{method:'POST',body:school})).status,201);
  assert.equal((await request('schools',{method:'POST',body:{...school,code:'OVER'}})).status,409);
  assert.equal((await request('schools')).status,200);
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET limits=$1 WHERE capability_id IN (SELECT id FROM app.capability_definitions WHERE key='tenancy.schools.create')",[manifest([])]));
  const schools=(await request('schools')).data.items;
  const second=(await request('schools',{method:'POST',body:{...school,code:'SECOND'}})).data;
  const campusLimit=manifest([{key:'meter',value_type:'text',text:'campuses.count'},{key:'limit',value_type:'decimal',decimal:'1'},{key:'overage_enabled',value_type:'boolean',boolean:false}]);
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET limits=$1 WHERE capability_id IN (SELECT id FROM app.capability_definitions WHERE key='tenancy.campuses.create')",[campusLimit]));
  const campus={school_id:schools[0].id,name:'Scoped quota campus',code:'Q1',address:'Fixture',timezone:'UTC'};
  assert.equal((await request('campuses',{method:'POST',body:campus})).status,201);
  assert.equal((await request('campuses',{method:'POST',body:{...campus,school_id:second.id}})).status,409);
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET school_id=$1 WHERE capability_id IN (SELECT id FROM app.capability_definitions WHERE key='tenancy.campuses.create')",[second.id]));
  assert.equal((await request('campuses',{method:'POST',body:{...campus,school_id:second.id}})).status,201);
  assert.equal((await request('campuses',{method:'POST',body:{...campus,school_id:second.id,code:'Q2'}})).status,409);
  await f.admin(db=>db.query("UPDATE app.capability_definitions SET dependency_manifest=$1 WHERE key='tenancy.schools.view'",[manifest([{key:'capability_key',value_type:'text',text:'tenancy.schools.create'},{key:'dependency_kind',value_type:'text',text:'required'}])]));
  assert.equal((await request('schools')).status,403);
 }finally{await f.close();}
});
test('Setup scope, same-binding field policy, current denials, policy review and pagination',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  const seeded=await seedSetup(f);await assignModuleProfile(f,'core');const request=transport(f,(await loginMfa(f)).session);
  const first=await request('schools',{method:'POST',body:school});assert.equal(first.status,201,JSON.stringify(first.data));
  const second=await request('schools',{method:'POST',body:{...school,code:'B'}});assert.equal(second.status,201);
  let page=await request('schools',{query:'?limit=1'});assert.equal(page.data.items.length,1);assert.ok(page.data.next_cursor);
  const next=await request('schools',{query:'?limit=1&cursor='+page.data.next_cursor});assert.equal(next.data.items.length,1);assert.notEqual(next.data.items[0].id,page.data.items[0].id);assert.equal(next.data.next_cursor,null);
  assert.equal((await request('campuses',{query:'?cursor='+page.data.next_cursor})).status,422);
  assert.equal((await request('schools',{query:'?limit=101'})).status,422);assert.equal((await request('schools',{query:'?limit=1&limit=2'})).status,422);assert.equal((await request('schools',{query:'?q=absent'})).data.items.length,0);
  const deny=await setupBinding(f,{kind:'school',school:first.data.id,keys:['schools.edit','schools.view'],effect:'deny'});
  assert.equal((await request('schools',{id:first.data.id})).status,404);assert.equal((await request('schools')).data.items.length,1);
  assert.equal((await request('schools',{method:'PATCH',id:first.data.id,version:1,body:{name:'Denied'}})).status,403);
  await f.admin(db=>db.query('UPDATE app.role_bindings SET revoked_at=now() WHERE id=$1',[deny.binding]));
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='retired' WHERE id=$1",[seeded.policy]));assert.equal((await request('schools',{method:'PATCH',id:first.data.id,version:1,body:{name:'Ordinary edit'}})).status,200);
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='effective' WHERE id=$1",[seeded.policy]));
  await f.admin(db=>db.query("UPDATE app.users SET status='suspended' WHERE id=$1",[seeded.reviewer]));assert.equal((await request('schools',{method:'PATCH',id:first.data.id,version:2,body:{name:'Revoked reviewer'}})).status,200,'ordinary school edits do not depend on the reviewer');
  await f.admin(db=>db.query("UPDATE app.users SET status='active' WHERE id=$1",[seeded.reviewer]));
  await f.admin(db=>db.query('UPDATE app.role_bindings SET revoked_at=now() WHERE id=$1',[seeded.binding]));
  // The creator's automatic school-owner binding (migration 0075) would grant edit on its own; revoke it so only the split bindings below are tested.
  await f.admin(db=>db.query(`UPDATE app.role_bindings b SET revoked_at=now() FROM app.scope_bindings s, app.roles r WHERE s.id=b.scope_id AND r.id=b.role_id AND s.kind='school' AND r.name='School owner (school-scoped)' AND b.revoked_at IS NULL`));
  await setupBinding(f,{keys:['schools.edit'],kind:'school',school:first.data.id});await setupBinding(f,{keys:['schools.view'],kind:'school',school:first.data.id});
  assert.equal((await request('schools',{method:'PATCH',id:first.data.id,version:3,body:{name:'Composed'}})).status,403);
  const scoped=await setupBinding(f,{keys:['schools.list','schools.view','schools.edit'],kind:'school',school:first.data.id});
  assert.equal((await request('schools')).data.items.length,1);assert.equal((await request('schools',{id:second.data.id})).status,404);
  assert.equal((await request('schools',{method:'POST',body:{...school,code:'C'}})).status,403);
  assert.equal((await request('schools',{method:'PATCH',id:first.data.id,version:3,body:{name:'Scoped update'}})).status,200);
  await f.admin(db=>db.query('UPDATE app.role_bindings SET effective_to=now()-interval \'1 second\' WHERE id=$1',[scoped.binding]));assert.equal((await request('schools',{method:'PATCH',id:first.data.id,version:4,body:{name:'Expired'}})).status,403);
 }finally{await f.close();}
});
