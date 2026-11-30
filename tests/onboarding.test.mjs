import {test} from 'node:test';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fixture} from './helpers/auth-fixture.mjs';
import {prepareOnboarding as prepare} from './helpers/onboarding-fixture.mjs';
async function post(f,session,body,key='onboard-fixture-key-001'){return fetch(f.base+'/api/v1/platform/organisations/onboard',{method:'POST',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':key,'Content-Type':'application/json'},body:JSON.stringify(body)});}
test('Onboarding requires strong operator; creates bounded owner once without a review gate',async()=>{
 const f=await fixture({strongAcrValues:['urn:fixture:strong']});try{
  const setup=await prepare(f),basic=await f.login();assert.equal((await post(f,basic.session,setup.body)).status,403);
  await assert.rejects(f.db.query("UPDATE app.sessions SET auth_level='strong'"),e=>e.code==='42501');
  const {session}=await f.login({overrides:{acr:'urn:fixture:strong',auth_time:Math.floor(Date.now()/1000)}});
  const response=await post(f,session,setup.body);assert.equal(response.status,200,await response.clone().text());const result=await response.json();assert.equal(result.status,'onboarding');
  assert.deepEqual(await(await post(f,session,setup.body)).json(),result);
  assert.equal((await post(f,session,{...setup.body,name:'Changed'})).status,409);
  assert.equal((await post(f,session,setup.body,'different-onboard-key-002')).status,409);
  assert.equal((await post(f,session,{...setup.body,actor_user_id:f.user})).status,422);
  const persisted=await f.admin(async db=>({members:(await db.query('SELECT user_id FROM app.tenant_memberships WHERE tenant_id=$1',[result.tenant_id])).rows,permissions:(await db.query('SELECT p.key FROM app.role_permissions rp JOIN app.permissions p ON p.id=rp.permission_id WHERE rp.tenant_id=$1',[result.tenant_id])).rows,audit:(await db.query("SELECT count(*)::int AS n FROM app.platform_audit_records WHERE action='platform.onboard'")).rows[0].n,review:(await db.query('SELECT status,tenant_id FROM app.onboarding_reviews')).rows[0]}));
  assert.deepEqual(persisted.members,[{user_id:setup.owner}]);assert.ok(persisted.permissions.some(p=>p.key==='academic_years.activate'));assert.equal(persisted.permissions.some(p=>/salary|clinical|platform\./.test(p.key)),false);assert.equal(persisted.audit,1);assert.equal(persisted.review.status,'approved');
  const ownerLogin=await f.login({overrides:{sub:'owner-subject',acr:'urn:fixture:strong',auth_time:Math.floor(Date.now()/1000)}});assert.equal(ownerLogin.response.status,302);const memberships=await(await fetch(f.base+'/api/v1/me/memberships',{headers:{Cookie:ownerLogin.session}})).json();assert.deepEqual(memberships.map(m=>m.tenant_id),[result.tenant_id]);
  assert.equal((await post(f,ownerLogin.session,setup.body,'owner-cannot-bootstrap-01')).status,403);
  await f.admin(db=>db.query("INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,assigned_by_user_id,command_hash,request_hash) VALUES ($1,'complete',$2,$3,$4)",[result.tenant_id,f.user,crypto.randomBytes(32),crypto.randomBytes(32)]));
  const ownerContext=await(await fetch(f.base+'/api/v1/tenants/'+result.tenant_id+'/access-context',{headers:{Cookie:ownerLogin.session}})).json();assert.ok(ownerContext.permission_keys.includes('schools.create'));assert.deepEqual(ownerContext.capability_keys,[]);
  await f.admin(db=>db.query('UPDATE app.platform_operator_bindings SET effective_to=now()-interval \'1 hour\' WHERE user_id=$1',[f.user]));assert.equal((await post(f,session,setup.body)).status,403);
 }finally{await f.close();}
});
test('Suspended owner and failed audit leave no partial organisation',async()=>{
 const f=await fixture({strongAcrValues:['urn:fixture:strong']});try{
  const {body,owner}=await prepare(f),{session}=await f.login({overrides:{acr:'urn:fixture:strong',auth_time:Math.floor(Date.now()/1000)}});
  await f.admin(db=>db.query("UPDATE app.users SET status='suspended' WHERE id=$1",[owner]));assert.equal((await post(f,session,body)).status,403);await f.admin(db=>db.query("UPDATE app.users SET status='active' WHERE id=$1",[owner]));
  await f.admin(db=>db.exec('REVOKE INSERT ON app.platform_audit_records FROM identity_runtime'));
  assert.notEqual((await post(f,session,body)).status,200);
  const counts=await f.admin(db=>db.query('SELECT count(*)::int AS n FROM app.organisations'));assert.equal(counts.rows[0].n,2);
 }finally{await f.close();}
});
