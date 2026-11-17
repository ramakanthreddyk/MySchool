import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {fixture} from './helpers/auth-fixture.mjs';
import {prepareOnboarding} from './helpers/onboarding-fixture.mjs';
import {grantLocalIdentity} from '../database/access.mjs';
import {localAuthStore} from '../backend/auth/local-store.mjs';
import {hash,canonical} from '../backend/auth/crypto.mjs';
import {platformLocalAccountSql} from '../database/generate-platform-local-account.mjs';

test('strong platform operator creates a temporary administrator login, then reviewed onboarding links only that owner',async()=>{
 assert.equal(fs.readFileSync('database/migrations/0053_platform_local_account.sql','utf8'),platformLocalAccountSql());
 const f=await fixture({strongAcrValues:['urn:fixture:strong']});
 try{
  const seed=await prepareOnboarding(f);f.settings.localEnabled=true;
  await f.admin(db=>grantLocalIdentity(db,'identity_runtime'));
  const strong=(await f.login({overrides:{acr:'urn:fixture:strong',auth_time:Math.floor(Date.now()/1000)}})).session;
  const body={display_name:'Cedar administrator',username:'cedar.admin',temporary_password:'Temporary-'+crypto.randomBytes(20).toString('base64url')},key=crypto.randomUUID();
  const post=(path,payload,session=strong,idempotency=key)=>fetch(f.base+path,{method:'POST',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':idempotency,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const route='/api/v1/platform/local-accounts';
  const first=await post(route,body);assert.equal(first.status,201);const created=await first.json();assert.equal(created.status,'temporary_password_issued');
  const replay=await post(route,body);assert.equal(replay.status,201);assert.deepEqual(await replay.json(),created);
  const changed=await post(route,{...body,display_name:'Changed'});assert.equal(changed.status,409);
  const duplicate=await post(route,body,strong,crypto.randomUUID());assert.equal(duplicate.status,409);
  const caseVariant=await post(route,{...body,username:' CEDAR.Admin '},strong,crypto.randomUUID());assert.equal(caseVariant.status,409);
  const privateRows=await f.admin(async db=>({
   account:(await db.query('SELECT u.display_name,c.username,c.must_change,c.salt,c.verifier FROM app.users u JOIN app.local_credentials c ON c.user_id=u.id WHERE u.id=$1',[created.user_id])).rows[0],
   issues:(await db.query('SELECT count(*)::integer AS n FROM app.platform_local_account_issues WHERE user_id=$1',[created.user_id])).rows[0].n,
   memberships:(await db.query('SELECT count(*)::integer AS n FROM app.tenant_memberships WHERE user_id=$1',[created.user_id])).rows[0].n,
   roles:(await db.query('SELECT count(*)::integer AS n FROM app.platform_operator_bindings WHERE user_id=$1',[created.user_id])).rows[0].n
  }));
  assert.equal(privateRows.account.username,'cedar.admin');assert.equal(privateRows.account.must_change,true);assert.equal(privateRows.account.salt.length,32);assert.equal(privateRows.account.verifier.length,64);assert.equal(privateRows.issues,1);assert.equal(privateRows.memberships,0);assert.equal(privateRows.roles,0);
  const review='cedar-reviewed';const request={name:'Cedar School Group',region:'US',timezone:'UTC',data_residency_region:'US',currency:'USD',owner_user_id:created.user_id,ownership_review_reference:review};
  const local=localAuthStore(f.pool,f.settings),challenge=await local.login({identifier:body.username,secret:body.temporary_password,requester:'test-operator-preview',correlationId:crypto.randomUUID()});assert.equal(challenge.changeRequired,true);
  const replacement=await local.change({challenge:challenge.token,newPassword:'New-'+crypto.randomBytes(24).toString('base64url'),requester:'test-operator-preview',correlationId:crypto.randomUUID()});assert.ok(replacement.token);
  const onboard=await post('/api/v1/platform/organisations/onboard',request,strong,crypto.randomUUID());assert.equal(onboard.status,200);const organisation=await onboard.json();
  const assigned=await f.admin(db=>db.query('SELECT user_id FROM app.tenant_memberships WHERE tenant_id=$1',[organisation.tenant_id]));assert.deepEqual(assigned.rows,[{user_id:created.user_id}]);
  const basic=(await f.login()).session;assert.equal((await post(route,{...body,username:'other.admin'},basic,crypto.randomUUID())).status,403);
  const stats=await f.admin(db=>db.query("SELECT has_table_privilege('identity_runtime','app.platform_local_account_issues','SELECT') AS issue_read,has_table_privilege('identity_runtime','app.local_credentials','INSERT') AS credential_insert"));assert.deepEqual(stats.rows,[{issue_read:false,credential_insert:false}]);
  await f.admin(db=>db.query('REVOKE INSERT ON app.platform_audit_records FROM identity_runtime'));
  const failed=await post(route,{...body,username:'rollback.admin'},strong,crypto.randomUUID());assert.equal(failed.status,503);
  const rolledBack=await f.admin(db=>db.query("SELECT count(*)::integer AS n FROM app.local_credentials WHERE username='rollback.admin'"));assert.equal(rolledBack.rows[0].n,0);
 }finally{await f.close();}
});
