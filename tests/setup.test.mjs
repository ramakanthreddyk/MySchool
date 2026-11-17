import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {setupInput,expectedVersion} from '../backend/setup/input.mjs';
test('Setup DTOs reject authority fields, invalid locales/timezones and stale-version syntax',()=>{
 const school={name:'School',code:'A',primary_language:'en-GB',calendar_timezone:'Europe/Berlin'};
 assert.deepEqual(setupInput('schools','create',school),school);
 for(const body of [{...school,status:'active'},{...school,tenant_id:'forged'},{...school,version:8},{...school,name:' '},{...school,name:'bad\u0000'},{...school,calendar_timezone:'invalid'},{...school,primary_language:'en_bad'},[],null])assert.throws(()=>setupInput('schools','create',body),e=>e.code==='VALIDATION_FAILED');
 assert.deepEqual(setupInput('schools','edit',{board_code:null}),{board_code:null});
 assert.throws(()=>setupInput('schools','edit',{}));
 assert.throws(()=>setupInput('schools','create',{...school,name:'😀'.repeat(201)}));
 assert.equal(setupInput('schools','create',{...school,name:'😀'.repeat(200)}).name.length,400);
 assert.throws(()=>setupInput('campuses','create',{school_id:'invalid',name:'Campus',code:'A',address:'Address',timezone:'UTC'}));
 assert.throws(()=>setupInput('accounting_entities','create',{name:'Entity',currency:'usd',country_code:'US'}));
 assert.equal(expectedVersion('"1"'),1);
 for(const value of ['1','"0"','W/"1"','"2147483648"','"01"',undefined])assert.throws(()=>expectedVersion(value));
});
test('Command foundation enforces actor/hash/sequence/completion integrity and tenant isolation',async()=>{
 const db=new PGlite(),tenant='10000000-0000-0000-0000-000000000001',other='10000000-0000-0000-0000-000000000002';
 try{
  await migrate(db,{lock:false});
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");
  for(const id of [tenant,other])await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Fixture','US','UTC','onboarding','US','USD')",[id]);
  const user=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Fixture','active','en',1) RETURNING id")).rows[0].id;
  const insert="INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES ($1,$2,'schools.create','fixture-key-0001',$3,'claimed',now()) RETURNING id";
  await assert.rejects(db.query(insert,[tenant,user,Buffer.alloc(31)]),e=>e.code==='23514');
  const command=(await db.query(insert,[tenant,user,Buffer.alloc(32)])).rows[0].id;
  await assert.rejects(db.query(insert,[tenant,user,Buffer.alloc(32)]),e=>e.code==='23505');
  await assert.rejects(db.query("UPDATE app.command_requests SET status='completed' WHERE id=$1",[command]),e=>e.code==='23514');
  await db.query("UPDATE app.command_requests SET status='completed',completed_at=now(),safe_result=$2 WHERE id=$1",[command,{id:command}]);
  const audit="INSERT INTO app.audit_records(tenant_id,actor_user_id,action,owner_module,resource_type,resource_id,correlation_id,safe_changes,occurred_at,integrity_hash,audit_key_id,audit_sequence) VALUES ($1,$2,'schools.create','tenancy','schools',$3,$3,'{}',now(),$4,'test-key',1) RETURNING id";
  await assert.rejects(db.query(audit,[tenant,null,command,Buffer.alloc(32)]),e=>e.code==='23514');
  const auditId=(await db.query(audit,[tenant,user,command,Buffer.alloc(32)])).rows[0].id;
  await assert.rejects(db.query('DELETE FROM app.audit_records WHERE id=$1',[auditId]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.audit_records SET reason=$2 WHERE id=$1',[auditId,'rewrite']),e=>e.code==='23514');
  await db.exec('CREATE ROLE command_fixture NOSUPERUSER NOBYPASSRLS; GRANT USAGE ON SCHEMA app TO command_fixture; GRANT SELECT ON app.command_requests,app.audit_records,app.outbox_events TO command_fixture; SET ROLE command_fixture;');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,0);
  await db.query('BEGIN');await db.query("SELECT set_config('app.tenant_id',$1,true)",[other]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.audit_records')).rows[0].n,0);await db.query('ROLLBACK');
  await db.query('BEGIN');await db.query("SELECT set_config('app.tenant_id',$1,true)",[tenant]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,1);await db.query('COMMIT');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,0);
  await assert.rejects(db.query(insert,[tenant,user,Buffer.alloc(32)]),e=>e.code==='42501');
 }finally{await db.close();}
});
