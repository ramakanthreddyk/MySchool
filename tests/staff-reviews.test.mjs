import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fixture,tenantA} from './helpers/auth-fixture.mjs';
import {prepareEmployees} from './helpers/employee-fixture.mjs';
import {browserSetupPrerequisites} from './helpers/browser-setup-prerequisites.mjs';

/** Exercise the real owner transaction, not a preapproved employee policy. */
test('School staff review separates principals, rejects stale roles and issues a usable school policy',async()=>{
 const f=await fixture({mfaAcrValues:['test-mfa']});
 try{
  const seed=await prepareEmployees(f,{},{reviewedPolicy:false});
  await browserSetupPrerequisites(f,{profile:'complete'});
  await f.admin(async db=>{
   await db.query("INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,'https://fixture.example.test/issuer','reviewer',now())",[seed.reviewer]);
   await db.query("INSERT INTO app.local_credentials(user_id,username,salt,verifier,must_change) VALUES($1,'review.test',$2,$3,false)",[seed.user,crypto.randomBytes(32),crypto.randomBytes(64)]);
   await db.query("INSERT INTO app.school_local_account_issues(tenant_id,school_id,issuer_membership_id,user_id,membership_id,command_hash,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7)",[tenantA,seed.school,f.member,seed.user,seed.member,crypto.randomBytes(32),crypto.randomBytes(32)]);
  });
  const login=async sub=>(await f.login({overrides:{sub,acr:'test-mfa',auth_time:Math.floor(Date.now()/1000)}})).session;
  const owner=await login('subject-one'),reviewer=await login('reviewer'),employee=await login('employee-subject');
  /** Match the generated client's session, origin and retry contract. */
  async function send(cookie,body,key=crypto.randomUUID(),school=seed.school,path='/reviews'){
   const r=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/schools/'+school+'/employee-access'+path,{method:body?'POST':'GET',headers:{Cookie:cookie,...body&&{Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':key}},body:body&&JSON.stringify(body)});
   return {status:r.status,data:await r.json()};
  }
  const get=await send(owner);assert.equal(get.status,200,JSON.stringify(get.data));
  assert.equal(get.data.members[0].id,seed.member);
  assert.equal((await send(employee)).status,404);
  const submit={action:'submit',members:[seed.member],roles:[seed.role],note:'School registrar request',prior:null};
  const id=crypto.randomUUID(),approve={action:'approved',id,note:'Checked role scope'};
  assert.equal((await send(owner,{...submit,members:[f.member]})).status,412);
  const created=await send(owner,submit,id);assert.equal(created.status,200,JSON.stringify(created));
  assert.deepEqual(await send(owner,submit,id),created);
  assert.equal((await send(owner,approve)).status,403);
  assert.equal((await send(reviewer,approve,crypto.randomUUID(),seed.other)).status,404);
  const queue=await send(reviewer);assert.equal(queue.data.items[0].can_decide,true);assert.deepEqual(queue.data.members,[]);
  assert.equal((await send(reviewer,{...approve,action:'rejected'})).status,200);
  assert.equal((await send(reviewer,approve)).status,412);
  const second=await send(owner,submit);
  const decision={...approve,id:second.data.id};
  const result=await send(reviewer,decision);assert.equal(result.status,200,JSON.stringify(result));
  assert.deepEqual(await send(reviewer,decision),result);
  const context=await send(owner,null,undefined,seed.school,'');assert.equal(context.status,200,JSON.stringify(context));
  assert.equal(context.data.members[0].id,seed.member);assert.equal(context.data.roles[0].id,seed.role);
  const renew={...submit,prior:(await send(owner)).data.current.id};
  const renewal=await send(owner,renew);
  const renewed=await send(reviewer,{...approve,id:renewal.data.id});
  assert.equal(renewed.status,200,JSON.stringify(renewed));
  const prior=(await send(owner)).data.current.id;
  assert.notEqual(prior,renew.prior);
  const next=await send(owner,{...renew,prior});
  await f.admin(db=>db.query("UPDATE app.roles SET version=version+1 WHERE id=$1",[seed.role]));
  assert.equal((await send(reviewer,{...approve,id:next.data.id})).status,412);
  assert.equal((await send(owner,{...approve,action:'withdrawn',id:next.data.id})).status,200);
 }finally{await f.close();}
});
