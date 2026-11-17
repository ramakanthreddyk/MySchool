import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {localFixture,responseCookie} from './helpers/local-auth-fixture.mjs';
import {localMfaSql} from '../database/generate-local-mfa.mjs';
import {localSessionProofSql} from '../database/generate-local-session-proof.mjs';
import {platformLocalAssuranceSql} from '../database/generate-platform-local-assurance.mjs';
import fs from 'node:fs';
import {hash} from '../backend/auth/crypto.mjs';

function decodeBase32(value){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,acc=0,out=[];for(const char of value){acc=(acc<<5)|alphabet.indexOf(char);bits+=5;if(bits>=8){out.push((acc>>>(bits-=8))&255);}}return Buffer.from(out);}
function otp(secret,step=0){const counter=Math.floor(Date.now()/30000)+step,input=Buffer.alloc(8);input.writeBigUInt64BE(BigInt(counter));const digest=crypto.createHmac('sha1',decodeBase32(secret)).update(input).digest(),offset=digest.at(-1)&15;return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');}

test('local MFA enrollment requires password, verifies own code and rejects counter replay',async()=>{
 assert.equal(fs.readFileSync(new URL('../database/migrations/0054_local_mfa.sql',import.meta.url),'utf8'),localMfaSql());
 assert.equal(fs.readFileSync(new URL('../database/migrations/0059_local_session_proof.sql',import.meta.url),'utf8'),localSessionProofSql());
 assert.equal(fs.readFileSync(new URL('../database/migrations/0060_platform_local_assurance.sql',import.meta.url),'utf8'),platformLocalAssuranceSql());
 const f=await localFixture();try{
  const login=await f.post('/auth/password/login',{username:f.login,password:f.temporary});assert.equal(login.status,200);
  const changed=await f.post('/auth/password/change',{new_password:'A-new-private-password-2026!'},{cookie:responseCookie(login,'password_change')});assert.equal(changed.status,200);
  const session=responseCookie(changed);assert.ok(session);
  const before=await f.post('/auth/mfa/status',{}, {cookie:session});assert.deepEqual(await before.json(),{status:'not_enrolled'});
  const denied=await f.post('/auth/mfa/enroll',{current_password:'incorrect'},{cookie:session});assert.equal(denied.status,401);
  const start=await f.post('/auth/mfa/enroll',{current_password:'A-new-private-password-2026!'},{cookie:session});assert.equal(start.status,200);const details=await start.json();assert.equal(details.status,'pending');assert.match(details.secret,/^[A-Z2-7]{32}$/);
  const token=session.split('=')[1],oldFactor=await f.pool.query('SELECT app.local_totp_source($1::bytea) AS source',[hash(token)]);
  const restarted=await f.post('/auth/mfa/enroll',{current_password:'A-new-private-password-2026!'},{cookie:session});assert.equal(restarted.status,200);const currentDetails=await restarted.json();
  const stale=await f.pool.query('SELECT app.local_totp_complete($1::bytea,$2::bigint,$3::integer) AS okay',[hash(token),Math.floor(Date.now()/30000),oldFactor.rows[0].source.version]);assert.equal(stale.rows[0].okay,false);
  assert.equal((await f.post('/auth/mfa/confirm',{code:'000000'},{cookie:session})).status,401);
  const confirmed=await f.post('/auth/mfa/confirm',{code:otp(currentDetails.secret)},{cookie:session});assert.equal(confirmed.status,200);
  const me=await fetch(f.base+'/api/v1/me',{headers:{Cookie:session}});assert.equal((await me.json()).auth_level,'mfa');
  await f.admin(async db=>{
   const proof=(await db.query('SELECT s.local_password_version,s.local_factor_version,s.local_mfa_verified_at,c.version AS credential_version,f.version AS factor_version FROM app.sessions s JOIN app.local_credentials c ON c.user_id=s.user_id JOIN app.local_totp_factors f ON f.user_id=s.user_id WHERE s.token_hash=$1',[hash(token)])).rows[0];
   assert.equal(proof.local_password_version,proof.credential_version);assert.equal(proof.local_factor_version,proof.factor_version);assert.ok(proof.local_mfa_verified_at);
   const grants=(await db.query("SELECT bool_or(has_column_privilege('identity_runtime','app.sessions',name,'INSERT')) AS can_insert,bool_or(has_column_privilege('identity_runtime','app.sessions',name,'UPDATE')) AS can_update FROM unnest(ARRAY['local_password_version','local_factor_version','local_mfa_verified_at']) AS name")).rows[0];
   assert.equal(grants.can_insert,false);assert.equal(grants.can_update,false);
   assert.equal((await db.query("SELECT has_function_privilege('identity_runtime','app.platform_recent_auth(text)','EXECUTE') AS allowed")).rows[0].allowed,false);
   assert.equal((await db.query('SELECT actor_id FROM app.platform_recent_auth($1)',[token])).rows[0].actor_id,f.user);
   await db.query("UPDATE app.sessions SET local_mfa_verified_at=clock_timestamp()-interval '11 minutes' WHERE token_hash=$1",[hash(token)]);
   await assert.rejects(db.query('SELECT * FROM app.platform_recent_auth($1)',[token]),error=>error.code==='42501');
   await db.query('UPDATE app.sessions SET local_mfa_verified_at=$2 WHERE token_hash=$1',[hash(token),proof.local_mfa_verified_at]);
   await db.query('UPDATE app.local_credentials SET disabled_at=clock_timestamp() WHERE user_id=$1',[f.user]);
   await assert.rejects(db.query('SELECT * FROM app.platform_recent_auth($1)',[token]),error=>error.code==='42501');
   await db.query('UPDATE app.local_credentials SET disabled_at=NULL WHERE user_id=$1',[f.user]);
   await db.query('UPDATE app.local_totp_factors SET version=version+1 WHERE user_id=$1',[f.user]);
   await assert.rejects(db.query('SELECT * FROM app.platform_recent_auth($1)',[token]),error=>error.code==='42501');
   await db.query('UPDATE app.local_totp_factors SET version=$2 WHERE user_id=$1',[f.user,proof.factor_version]);
   await db.query('UPDATE app.sessions SET revoked_at=clock_timestamp() WHERE token_hash=$1',[hash(token)]);
   await assert.rejects(db.query('SELECT * FROM app.platform_recent_auth($1)',[token]),error=>error.code==='42501');
   await db.query('UPDATE app.sessions SET revoked_at=NULL WHERE token_hash=$1',[hash(token)]);
  });
  const replay=await f.post('/auth/mfa/verify',{code:otp(currentDetails.secret)},{cookie:session});assert.equal(replay.status,401);
  const second=await f.post('/auth/password/login',{username:f.login,password:'A-new-private-password-2026!'});assert.equal(second.status,200);const basic=responseCookie(second);
  const basicMe=await fetch(f.base+'/api/v1/me',{headers:{Cookie:basic}});assert.equal((await basicMe.json()).auth_level,'basic');
  await f.admin(async db=>assert.equal((await db.query('SELECT actor_id FROM app.platform_recent_auth($1)',[basic.split('=')[1]])).rows[0].actor_id,f.user));
  const factor=await f.post('/auth/mfa/status',{}, {cookie:basic});assert.deepEqual(await factor.json(),{status:'active'});
  const verify=await f.post('/auth/mfa/verify',{code:otp(currentDetails.secret,1)},{cookie:basic});assert.equal(verify.status,200);
  const mfaMe=await fetch(f.base+'/api/v1/me',{headers:{Cookie:basic}});assert.equal((await mfaMe.json()).auth_level,'mfa');
  await f.admin(async db=>{
   assert.equal((await db.query('SELECT actor_id FROM app.platform_recent_auth($1)',[basic.split('=')[1]])).rows[0].actor_id,f.user);
   await assert.rejects(db.query('SELECT * FROM app.platform_recent_auth($1)',[token]),error=>error.code==='42501');
  });
  await f.admin(async db=>{const row=(await db.query('SELECT status,last_counter,secret_ciphertext FROM app.local_totp_factors WHERE user_id=$1',[f.user])).rows[0];assert.equal(row.status,'active');assert.ok(row.last_counter);assert.equal(Buffer.from(row.secret_ciphertext).includes(decodeBase32(currentDetails.secret)),false);});
 }finally{await f.close();}
});

test('provider sessions with local authenticator verification do not acquire local password proof',async()=>{
 const f=await localFixture({oidc:true});try{
  const login=await f.post('/auth/password/login',{username:f.login,password:f.temporary});
  const changed=await f.post('/auth/password/change',{new_password:'A-new-private-password-2026!'},{cookie:responseCookie(login,'password_change')});
  assert.equal(changed.status,200);
  const provider=await f.oidcLogin();assert.ok(provider.session);
  const started=await f.post('/auth/mfa/enroll',{current_password:'A-new-private-password-2026!'},{cookie:provider.session});
  assert.equal(started.status,200);const factor=await started.json();
  const confirmed=await f.post('/auth/mfa/confirm',{code:otp(factor.secret)},{cookie:provider.session});assert.equal(confirmed.status,200);
  const providerToken=provider.session.split('=')[1];
  await f.admin(async db=>{
   const row=(await db.query('SELECT auth_level,local_password_version,local_factor_version,local_mfa_verified_at FROM app.sessions WHERE token_hash=$1',[hash(providerToken)])).rows[0];
   assert.deepEqual(row,{auth_level:'mfa',local_password_version:null,local_factor_version:null,local_mfa_verified_at:null});
   await assert.rejects(db.query('SELECT * FROM app.platform_recent_auth($1)',[providerToken]),error=>error.code==='42501');
  });
 }finally{await f.close();}
});
