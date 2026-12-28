import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {localFixture,responseCookie} from './helpers/local-auth-fixture.mjs';
import {authConfig} from '../backend/auth/config.mjs';
import {passwordHash,passwordMatches,username} from '../backend/auth/passwords.mjs';
import {localAuthStore} from '../backend/auth/local-store.mjs';
import {provisionLocalCredential} from '../backend/auth/local-provision.mjs';
import {localCredentialsSql} from '../database/generate-local-credentials.mjs';
import {migrate} from '../database/migrate.mjs';
const secret=()=>crypto.randomBytes(24).toString('base64url');
async function replaceTemporary(f,next=secret()){
 const login=await f.post('/auth/password/login',{username:f.login,password:f.temporary});assert.equal(login.status,200);
 const challenge=responseCookie(login,'password_change');
 const change=await f.post('/auth/password/change',{new_password:next},{cookie:challenge});assert.equal(change.status,200,await change.clone().text());
 return{next,challenge,session:responseCookie(change)};
}
test('Local config is explicit, independent of OIDC, and retains strong key/origin checks',()=>{
 const env={LOCAL_AUTH_ENABLED:'true',BACKEND_PUBLIC_URL:'http://localhost:3000',AUTH_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64'),AUDIT_HMAC_KEY:crypto.randomBytes(32).toString('base64')};
 const config=authConfig(env,'http://localhost:5173');assert.equal(config.localEnabled,true);assert.equal(config.oidcEnabled,false);
 assert.throws(()=>authConfig({...env,OIDC_CLIENT_ID:'incomplete'},config.webOrigin),/Complete/);
 assert.equal(authConfig({...env,OIDC_ENABLED:'false',OIDC_CLIENT_ID:'incomplete'},config.webOrigin).oidcEnabled,false);
 assert.throws(()=>authConfig({...env,OIDC_ENABLED:'true'},config.webOrigin),/Complete/);
 assert.throws(()=>authConfig({...env,OIDC_ENABLED:'yes'},config.webOrigin),/OIDC_ENABLED/);
 assert.throws(()=>authConfig({...env,LOCAL_AUTH_ENABLED:'yes'},config.webOrigin));
 assert.throws(()=>authConfig({...env,AUDIT_HMAC_KEY:env.AUTH_ENCRYPTION_KEY},config.webOrigin),/distinct/);
 assert.equal(username('  Staff.One  '),'staff.one');assert.equal(username('919876543210'),'919876543210');
 for(const value of ['ab','a b','administrator@example.test','x\0y'])assert.throws(()=>username(value));
});
test('New local SQL is canonical; verifier derivation uses random salts and normalized password input',async()=>{
 assert.equal(fs.readFileSync('database/migrations/0052_local_credentials.sql','utf8'),localCredentialsSql());
 const text=secret(),a=await passwordHash(text),b=await passwordHash(text);
 assert.equal(a.salt.length,32);assert.equal(a.verifier.length,64);assert.notDeepEqual(a.verifier,b.verifier);
 assert.equal(await passwordMatches(text,{salt:a.salt.toString('hex'),verifier:a.verifier.toString('hex')}),true);
 assert.equal(await passwordMatches(secret(),{salt:a.salt.toString('hex'),verifier:a.verifier.toString('hex')}),false);
});
test('Temporary password requires one-use replacement before a basic session can read current memberships',async()=>{
 const f=await localFixture();try{
  assert.deepEqual(await(await fetch(f.base+'/auth/status')).json(),{enabled:true,local_enabled:true,oidc_enabled:false});
  const login=await f.post('/auth/password/login',{username:f.login.toUpperCase(),password:f.temporary});assert.equal(login.status,200);
  assert.deepEqual(await login.json(),{status:'password_change_required'});assert.equal(responseCookie(login),undefined);
  assert.match(login.headers.get('Set-Cookie'),/HttpOnly/);const challenge=responseCookie(login,'password_change');
  assert.equal((await fetch(f.base+'/api/v1/me',{headers:{Cookie:challenge}})).status,401);
  assert.equal((await f.post('/auth/password/change',{new_password:'short'},{cookie:challenge})).status,422);
  assert.equal((await f.post('/auth/password/change',{new_password:f.temporary},{cookie:challenge})).status,422);
  const next=secret(),change=await f.post('/auth/password/change',{new_password:next},{cookie:challenge});assert.equal(change.status,200);
  const session=responseCookie(change);assert.ok(session);const me=await fetch(f.base+'/api/v1/me',{headers:{Cookie:session}});assert.equal(me.status,200);assert.equal((await me.json()).user_id,f.user);
  assert.equal((await f.post('/auth/password/change',{new_password:secret()},{cookie:challenge})).status,401);
  assert.equal((await f.post('/auth/password/login',{username:f.login,password:f.temporary})).status,401);
  const again=await f.post('/auth/password/login',{username:f.login,password:next});assert.equal(again.status,200);assert.deepEqual(await again.json(),{status:'signed_in'});
  await f.admin(async db=>{
   const cred=(await db.query('SELECT * FROM app.local_credentials')).rows[0];assert.equal(cred.must_change,false);assert.equal(cred.expires_at,null);assert.equal(Buffer.from(cred.verifier).includes(Buffer.from(next)),false);
   assert.ok((await db.query("SELECT auth_level FROM app.sessions WHERE revoked_at IS NULL")).rows.every(r=>r.auth_level==='basic'));
   assert.equal((await db.query('SELECT count(*)::int n FROM app.role_bindings')).rows[0].n,0);
   assert.equal((await db.query('SELECT count(*)::int n FROM app.tenant_memberships')).rows[0].n,1);
  });
 }finally{await f.close();}
});
test('Own-password change verifies the old password, revokes old sessions and preserves OIDC identity',async()=>{
 const f=await localFixture({oidc:true});try{
  const current=await replaceTemporary(f),second=await f.post('/auth/password/login',{username:f.login,password:current.next}),oldSession=responseCookie(second);
  const next=secret();assert.equal((await f.post('/api/v1/me/password',{current_password:'wrong',new_password:next},{cookie:current.session})).status,401);
  const changed=await f.post('/api/v1/me/password',{current_password:current.next,new_password:next},{cookie:current.session});assert.equal(changed.status,200);
  for(const cookie of [current.session,oldSession])assert.equal((await fetch(f.base+'/api/v1/me',{headers:{Cookie:cookie}})).status,401);
  assert.equal((await fetch(f.base+'/api/v1/me',{headers:{Cookie:responseCookie(changed)}})).status,200);
  const oidc=await f.oidcLogin();assert.equal(oidc.response.status,302);assert.equal((await(await fetch(f.base+'/api/v1/me',{headers:{Cookie:oidc.session}})).json()).user_id,f.user);
 }finally{await f.close();}
});
test('Credential failures are generic, origin/body gates are closed and throttles survive failed attempts',async()=>{
 const f=await localFixture();try{
  assert.equal((await f.post('/auth/password/login',{username:f.login,password:f.temporary},{headers:{Origin:'https://evil.test'}})).status,403);
  assert.equal((await f.post('/auth/password/login',{username:f.login,password:f.temporary,role:'owner'})).status,422);
  assert.equal((await fetch(f.base+'/auth/password/login')).status,405);
  const known=await f.post('/auth/password/login',{username:f.login,password:'wrong'}),unknown=await f.post('/auth/password/login',{username:'missing.user',password:'wrong'});
  assert.equal(known.status,401);assert.equal(unknown.status,401);assert.equal((await known.json()).message,(await unknown.json()).message);
  for(let i=0;i<9;i++)assert.equal((await f.post('/auth/password/login',{username:f.login,password:'wrong'})).status,401);
  const blocked=await f.post('/auth/password/login',{username:f.login,password:f.temporary});assert.equal(blocked.status,429);assert.equal(blocked.headers.get('Retry-After'),'900');
  await f.admin(db=>db.query("UPDATE app.local_auth_buckets SET window_started=clock_timestamp()-interval '16 minutes',expires_at=clock_timestamp()-interval '1 minute'"));
  assert.equal((await f.post('/auth/password/login',{username:f.login,password:f.temporary})).status,200);
 }finally{await f.close();}
});
test('Expiry, disabled accounts and current authority changes block password use',async()=>{
 const f=await localFixture();try{
  const login=await f.post('/auth/password/login',{username:f.login,password:f.temporary}),challenge=responseCookie(login,'password_change');
  await f.admin(db=>db.query("UPDATE app.local_password_changes SET created_at=clock_timestamp()-interval '20 minutes',expires_at=clock_timestamp()-interval '1 minute'"));
  assert.equal((await f.post('/auth/password/change',{new_password:secret()},{cookie:challenge})).status,401);
  await f.admin(db=>db.query("UPDATE app.local_credentials SET expires_at=clock_timestamp()-interval '1 minute'"));
  assert.equal((await f.post('/auth/password/login',{username:f.login,password:f.temporary})).status,401);
  await f.admin(db=>db.query("UPDATE app.local_credentials SET expires_at=clock_timestamp()+interval '1 day',disabled_at=clock_timestamp()"));
  assert.equal((await f.post('/auth/password/login',{username:f.login,password:f.temporary})).status,401);
 }finally{await f.close();}
});
test('Password completion rolls back with failed audit and runtime cannot read or edit private credentials',async()=>{
 const f=await localFixture();try{
  for(const table of ['local_credentials','local_auth_buckets','local_password_changes','local_auth_bootstrap'])await assert.rejects(f.db.query('SELECT * FROM app.'+table),e=>e.code==='42501');
  await assert.rejects(f.db.query('SELECT app.local_password_replace(NULL,1,NULL,NULL,NULL)'),e=>e.code==='42501');
  const times=[0,1,21,100,101,111,200,30000,30001,30031,30100,30300,30465],events=[];
  const timed=localAuthStore(f.pool,f.settings,{now:()=>times.shift(),report:event=>events.push(event)});
  const source=await timed.login({identifier:f.login,secret:f.temporary,requester:'isolated-test',correlationId:crypto.randomUUID()});
  assert.equal(events.length,1);
  const {uptimeSeconds,processCpuDuringVerificationMs,...durations}=events[0];
  assert.ok(Number.isInteger(uptimeSeconds)&&uptimeSeconds>=0);
  assert.ok(Number.isInteger(processCpuDuringVerificationMs)&&processCpuDuringVerificationMs>=0);
  assert.deepEqual([durations],[{event:'slow_password_login',attemptGapMs:null,totalMs:30465,throttleMs:100,lookupMs:100,verificationMs:29800,sessionAndAuditMs:465,includedPoolAcquireMs:60,includedAuditMs:200}]);
  const badPool={connect:async()=>{const c=await f.pool.connect();return{query(sql,args){if(sql.startsWith('INSERT INTO app.platform_audit_records'))throw Error('Synthetic audit failure');return c.query(sql,args);},release:()=>c.release()};}};
  const bad=localAuthStore(badPool,f.settings);
  await assert.rejects(bad.change({challenge:source.token,newPassword:secret(),requester:'isolated-test',correlationId:crypto.randomUUID()}),/Synthetic audit failure/);
  await f.admin(async db=>{assert.equal((await db.query('SELECT must_change FROM app.local_credentials')).rows[0].must_change,true);assert.equal((await db.query('SELECT count(*)::int n FROM app.sessions')).rows[0].n,0);assert.equal((await db.query('SELECT count(*)::int n FROM app.local_password_changes')).rows[0].n,1);});
 }finally{await f.close();}
});
test('Trusted initial-account setup is once-only and grants no tenant, school or operator role',async()=>{
 const db=new PGlite();try{
  await migrate(db);const settings={auditKey:crypto.randomBytes(32),auditKeyId:'test',auditRegion:'test'};
  await provisionLocalCredential(db,settings,{login:'first.admin',temporaryPassword:secret(),displayName:'Synthetic initial account'});
  await assert.rejects(provisionLocalCredential(db,settings,{login:'second.admin',temporaryPassword:secret()}),/already closed/);
  assert.equal((await db.query('SELECT count(*)::int n FROM app.users')).rows[0].n,1);
  for(const table of ['tenant_memberships','role_bindings','platform_operator_bindings'])assert.equal((await db.query('SELECT count(*)::int n FROM app.'+table)).rows[0].n,0);
  for(const row of (await db.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE relname IN ('local_credentials','local_password_changes','local_auth_buckets','local_auth_bootstrap')")).rows){assert.equal(row.relrowsecurity,true);assert.equal(row.relforcerowsecurity,true);}
 }finally{await db.close();}
});
test('Trusted local operator candidate requires a completed sponsor and has no authority',async()=>{
 const db=new PGlite();try{
  await migrate(db);const settings={auditKey:crypto.randomBytes(32),auditKeyId:'test',auditRegion:'test'};
  const sponsor=await provisionLocalCredential(db,settings,{login:'sponsor.local',temporaryPassword:secret(),displayName:'Synthetic sponsor'});
  const candidate={login:'candidate.local',temporaryPassword:secret(),displayName:'Synthetic operator',platformCandidate:true};
  await assert.rejects(provisionLocalCredential(db,settings,candidate),/completed initial local account/);
  await db.query('UPDATE app.local_credentials SET must_change=false,expires_at=NULL WHERE user_id=$1',[sponsor.userId]);
  const result=await provisionLocalCredential(db,settings,candidate);
  assert.notEqual(result.userId,sponsor.userId);
  assert.equal((await db.query('SELECT must_change FROM app.local_credentials WHERE user_id=$1',[result.userId])).rows[0].must_change,true);
  for(const table of ['tenant_memberships','role_bindings','platform_operator_bindings'])assert.equal((await db.query('SELECT count(*)::int n FROM app.'+table)).rows[0].n,0);
  assert.equal((await db.query("SELECT count(*)::int n FROM app.platform_audit_records WHERE action='identity.platform_candidate_issue'")).rows[0].n,1);
  await db.query("UPDATE app.service_principals SET status='revoked' WHERE kind='operator'");
  await assert.rejects(provisionLocalCredential(db,settings,{...candidate,login:'another.local'}),/principal is revoked/);
  await db.query("UPDATE app.service_principals SET status='active' WHERE kind='operator'");
  await db.query("INSERT INTO app.platform_operator_bindings(user_id,role,effective_from,granted_by_user_id) VALUES($1,'operations',now(),$2)",[result.userId,sponsor.userId]);
  await assert.rejects(provisionLocalCredential(db,settings,{...candidate,login:'another.local'}),/already closed/);
 }finally{await db.close();}
});
test('Trusted credential reset revokes old sessions, attributes the operator principal and retains membership',async()=>{
 const f=await localFixture();try{
  const current=await replaceTemporary(f),replacement=secret();
  const uncredentialed=await f.admin(async c=>(await c.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('No local credential','active','en',1) RETURNING id")).rows[0].id);
  await assert.rejects(f.admin(c=>provisionLocalCredential(c,f.settings,{userId:uncredentialed,temporaryPassword:secret(),preserveExistingLogin:true})),/existing local credential is required/);
  await f.admin(c=>provisionLocalCredential(c,f.settings,{userId:f.user,temporaryPassword:replacement,preserveExistingLogin:true}));
  assert.equal((await fetch(f.base+'/api/v1/me',{headers:{Cookie:current.session}})).status,401);
  assert.equal((await f.post('/auth/password/login',{username:f.login,password:current.next})).status,401);
  const login=await f.post('/auth/password/login',{username:f.login,password:replacement});assert.equal(login.status,200);assert.deepEqual(await login.json(),{status:'password_change_required'});
  await f.admin(async db=>{
   assert.equal((await db.query('SELECT username FROM app.local_credentials WHERE user_id=$1',[f.user])).rows[0].username,f.login);
   const rows=(await db.query("SELECT actor_user_id,actor_principal_id,safe_changes FROM app.platform_audit_records WHERE action='identity.local_credential_issue'")).rows;
   assert.equal(rows.length,2);assert.ok(rows.every(r=>r.actor_user_id===null&&r.actor_principal_id&&r.safe_changes.authority==='trusted_database_owner'));
   assert.equal((await db.query('SELECT count(*)::int n FROM app.tenant_memberships')).rows[0].n,1);
   assert.equal((await db.query('SELECT count(*)::int n FROM app.role_bindings')).rows[0].n,0);
  });
 }finally{await f.close();}
});

test('Sign-in after one-hour session and throttle expiry creates a fresh session without reviving the old one',async t=>{
 const f=await localFixture();
 try{
  const first=await f.post('/auth/password/login',{username:f.login,password:f.temporary});
  const next=secret();
  const changed=await f.post('/auth/password/change',{new_password:next},{cookie:responseCookie(first,'password_change')});
  assert.equal(changed.status,200);
  const old=responseCookie(changed);
  assert.ok(old);
  await f.admin(async db=>{
   await db.query("UPDATE app.sessions SET issued_at=issued_at-interval '2 hours',expires_at=expires_at-interval '2 hours'");
   await db.query("UPDATE app.local_auth_buckets SET window_started=window_started-interval '2 hours',expires_at=expires_at-interval '2 hours'");
  });
  const check=async cookie=>(await fetch(f.base+'/api/v1/me',{headers:{Cookie:cookie}})).status;
  assert.equal(await check(old),401);
  for(const phase of ['expired','recent']){
   const start=performance.now();
   const login=await f.post('/auth/password/login',{username:f.login,password:next});
   t.diagnostic(phase+' fixture login ms '+Math.round(performance.now()-start));
   assert.equal(login.status,200);
   assert.equal(await check(responseCookie(login)),200);
   assert.equal(await check(old),401);
  }
 }finally{await f.close();}
});
