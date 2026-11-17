import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {bootstrapPlatformOperator} from '../backend/auth/platform-bootstrap.mjs';
import {migrate} from '../database/migrate.mjs';

test('Trusted platform bootstrap is distinct, one-time, temporary and audited',async()=>{
 const db=new PGlite();
 try{
  await migrate(db);
  const settings={auditKey:crypto.randomBytes(32),auditKeyId:'bootstrap-test',auditRegion:'test'};
  const sponsor=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Bootstrap sponsor','active','en',1) RETURNING id")).rows[0].id;
  const operator=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Synthetic operator','active','en',1) RETURNING id")).rows[0].id;
    const unverified=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Unverified operator','active','en',1) RETURNING id")).rows[0].id;
  await db.query('INSERT INTO app.local_credentials(user_id,username,salt,verifier,must_change) VALUES($1,$2,$3,$4,false)',[sponsor,'bootstrap.sponsor',crypto.randomBytes(32),crypto.randomBytes(64)]);
  await db.query('INSERT INTO app.local_auth_bootstrap(user_id) VALUES($1)',[sponsor]);
    await assert.rejects(bootstrapPlatformOperator(db,settings,{operatorUserId:unverified}),/verified external identity/);
  await db.query("INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,'https://provider.example.test','synthetic-operator',now())",[operator]);
  const result=await bootstrapPlatformOperator(db,settings,{operatorUserId:operator});
  assert.equal(result.userId,operator);
  assert.ok(result.bindingId);
  assert.ok((await db.query('SELECT effective_to>now()+interval \'23 hours\' AND effective_to<now()+interval \'25 hours\' AS bounded FROM app.platform_operator_bindings WHERE id=$1',[result.bindingId])).rows[0].bounded);
  const binding=(await db.query('SELECT user_id,role,granted_by_user_id FROM app.platform_operator_bindings WHERE id=$1',[result.bindingId])).rows[0];
  assert.deepEqual(binding,{user_id:operator,role:'operations',granted_by_user_id:sponsor});
  const audit=(await db.query("SELECT actor_user_id,actor_principal_id,action,operator_binding_id,safe_changes FROM app.platform_audit_records WHERE action='identity.platform_operator_bootstrap'")).rows[0];
  assert.equal(audit.actor_user_id,null);
  assert.ok(audit.actor_principal_id);
    assert.equal(audit.operator_binding_id,null);
  assert.equal(audit.safe_changes.strong_provider_assurance_still_required,true);
  await assert.rejects(bootstrapPlatformOperator(db,settings,{operatorUserId:operator}),/already closed/);
 }finally{await db.close();}
});

test('Trusted local bootstrap requires an independent sponsor and completed local MFA',async()=>{
 const db=new PGlite();try{
  await migrate(db);const settings={auditKey:crypto.randomBytes(32),auditKeyId:'bootstrap-test',auditRegion:'test',localEnabled:true};
  const sponsor=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Synthetic sponsor','active','en',1) RETURNING id")).rows[0].id;
  const operator=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Synthetic operator','active','en',1) RETURNING id")).rows[0].id;
  for(const [id,name] of [[sponsor,'sponsor.local'],[operator,'operator.local']])await db.query('INSERT INTO app.local_credentials(user_id,username,salt,verifier,must_change) VALUES($1,$2,$3,$4,false)',[id,name,crypto.randomBytes(32),crypto.randomBytes(64)]);
  await db.query('INSERT INTO app.local_auth_bootstrap(user_id) VALUES($1)',[sponsor]);
  await assert.rejects(bootstrapPlatformOperator(db,settings,{operatorUserId:sponsor,identityKind:'local'}),/distinct/);
  await db.query("UPDATE app_meta.migrations SET name='0061_hidden.sql' WHERE name='0061_platform_local_owners.sql'");
  await assert.rejects(bootstrapPlatformOperator(db,settings,{operatorUserId:operator,identityKind:'local'}),/must be installed/);
  await db.query("UPDATE app_meta.migrations SET name='0061_platform_local_owners.sql' WHERE name='0061_hidden.sql'");
  await db.query("UPDATE app.local_credentials SET must_change=true,expires_at=now()+interval '1 hour' WHERE user_id=$1",[operator]);
  await assert.rejects(bootstrapPlatformOperator(db,settings,{operatorUserId:operator,identityKind:'local'}),/completed local credential/);
  await db.query('UPDATE app.local_credentials SET must_change=false,expires_at=NULL WHERE user_id=$1',[operator]);
  await assert.rejects(bootstrapPlatformOperator(db,settings,{operatorUserId:operator,identityKind:'local'}),/active authenticator/);
  await db.query("INSERT INTO app.local_totp_factors(user_id,secret_ciphertext,status,last_counter) VALUES($1,$2,'active',1)",[operator,crypto.randomBytes(60)]);
  await assert.rejects(bootstrapPlatformOperator(db,{...settings,localEnabled:false},{operatorUserId:operator,identityKind:'local'}),/must be enabled/);
  await assert.rejects(bootstrapPlatformOperator(db,{...settings,auditKey:null},{operatorUserId:operator,identityKind:'local'}));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.platform_operator_bindings')).rows[0].n,0,'Audit failure must roll back the binding');
  const result=await bootstrapPlatformOperator(db,settings,{operatorUserId:operator,identityKind:'local'});
  const binding=(await db.query('SELECT user_id,role,granted_by_user_id,effective_to FROM app.platform_operator_bindings WHERE id=$1',[result.bindingId])).rows[0];
  assert.equal(binding.user_id,operator);assert.equal(binding.granted_by_user_id,sponsor);assert.equal(binding.role,'operations');assert.ok(binding.effective_to);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.tenant_memberships')).rows[0].n,0);
  const audit=(await db.query("SELECT safe_changes FROM app.platform_audit_records WHERE action='identity.platform_operator_bootstrap'")).rows[0].safe_changes;
  assert.equal(audit.identity_kind,'local');assert.equal(audit.strong_provider_assurance_still_required,false);
  await assert.rejects(bootstrapPlatformOperator(db,settings,{operatorUserId:operator,identityKind:'local'}),/already closed/);
 }finally{await db.close();}
});