import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fixture,tenantA} from './helpers/auth-fixture.mjs';
import {assignModuleProfile,seedSetup} from './helpers/setup-fixture.mjs';

/** Builds an authenticated request helper for the tenant-scoped setup API. */
function transport(f,session){return async(table,{method='GET',id,body,key=crypto.randomUUID(),version,query=''}={})=>{
 const path='/api/v1/tenants/'+tenantA+'/'+table+(id?'/'+id:'')+query;
 const response=await fetch(f.base+path,{method,headers:{Cookie:session,...(method==='GET'?{}:{Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':key}),...(version?{'If-Match':'"'+version+'"'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 return{status:response.status,data:await response.json()};
};}

/** Logs in with fresh MFA, as the fixture organisation owner used for school administration. */
async function loginMfa(f){return f.login({overrides:{acr:'fixture:mfa',auth_time:Math.floor(Date.now()/1000)}});}

test('School creator owner access is limited to the created school and revocable',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  await seedSetup(f);await assignModuleProfile(f,'core');
  const request=transport(f,(await loginMfa(f)).session);
  const first=await request('schools',{method:'POST',body:{name:'Creator school 1',code:'CR1',primary_language:'en',calendar_timezone:'UTC'}});
  assert.equal(first.status,201,JSON.stringify(first.data));
  const second=await request('schools',{method:'POST',body:{name:'Creator school 2',code:'CR2',primary_language:'en',calendar_timezone:'UTC'}});
  assert.equal(second.status,201,JSON.stringify(second.data));

  // The creator can read and edit a school they created, without a Platform Admin step.
  assert.equal((await request('schools',{id:first.data.id})).status,200);
  assert.equal((await request('schools',{method:'PATCH',id:first.data.id,version:1,body:{name:'Creator school 1 edited'}})).status,200);

  // Each created school gets its own school-scoped owner binding (the schools table itself is organisation-scoped).
  const bindingCount=async(schoolId)=>(await f.admin(db=>db.query(`SELECT count(*)::int AS n FROM app.role_bindings b JOIN app.scope_bindings s ON s.id=b.scope_id JOIN app.roles r ON r.id=b.role_id
   WHERE s.kind='school' AND s.school_id=$1 AND r.name='School owner (school-scoped)' AND b.revoked_at IS NULL`,[schoolId]))).rows[0].n;
  assert.equal(await bindingCount(first.data.id),1);
  assert.equal(await bindingCount(second.data.id),1);

  // Revoking one school's binding removes only that school's binding; the sibling keeps its own.
  await f.admin(db=>db.query(`UPDATE app.role_bindings b SET revoked_at=now() FROM app.scope_bindings s, app.roles r
   WHERE s.id=b.scope_id AND r.id=b.role_id AND s.kind='school' AND s.school_id=$1 AND r.name='School owner (school-scoped)' AND b.revoked_at IS NULL`,[first.data.id]));
  assert.equal(await bindingCount(first.data.id),0);
  assert.equal(await bindingCount(second.data.id),1);
 }finally{await f.close();}
});

test('School creator owner binding is not created for a school that does not exist',async()=>{
 const f=await fixture({mfaAcrValues:['fixture:mfa']});try{
  await seedSetup(f);
  const missing=crypto.randomUUID();
  await assert.rejects(f.admin(db=>db.query('SELECT app.grant_school_creator($1,$2,$3)',[tenantA,crypto.randomUUID(),missing])));
  const rows=await f.admin(db=>db.query('SELECT count(*)::int AS n FROM app.scope_bindings WHERE school_id=$1',[missing]));
  assert.equal(rows.rows[0].n,0);
 }finally{await f.close();}
});
