import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import {postgresConnectionOptions} from '../backend/config.mjs';
import {requireRestrictedRole} from '../database/role-safety.mjs';
import {requireMatchingTarget,migrationHistory,requireMatchingHistory} from '../database/connection-target.mjs';
import {grantAccess,grantLocalIdentity} from '../database/access.mjs';
import {stagePostgresMigrations} from './helpers/postgres-migration-stage.mjs';

const connectionIdentity='SELECT current_user AS role,current_database() AS database,inet_server_addr()::text AS address,inet_server_port() AS port';
const rollbackOnly=process.env.MYSCHOOL_REAL_DATABASE_TEST==='rollback-only';

// Explicitly opt into rollback-only schema/grant checks on the configured target.
// This test creates no users, schools, roles or policy approvals.
test('PostgreSQL pending migrations and runtime grants are transactional',{
 skip:!rollbackOnly,timeout:120000
},async()=>{
 assert.ok(process.env.DATABASE_URL&&process.env.MIGRATION_DATABASE_URL,'Both database connections are required');
 const runtime=new pg.Client({...postgresConnectionOptions(process.env.DATABASE_URL),connectionTimeoutMillis:10000,statement_timeout:15000});
 const owner=new pg.Client({...postgresConnectionOptions(process.env.MIGRATION_DATABASE_URL),connectionTimeoutMillis:10000,statement_timeout:15000});
 let transaction=false;
 try{
  await runtime.connect();
  const runtimeIdentity=(await runtime.query(connectionIdentity)).rows[0];
  await requireRestrictedRole(runtime,runtimeIdentity.role);
  const runtimeHistory=await migrationHistory(runtime);
  await owner.connect();
  const target=(await owner.query(connectionIdentity)).rows[0];
  requireMatchingTarget(runtimeIdentity,target);
  await owner.query('BEGIN ISOLATION LEVEL SERIALIZABLE');transaction=true;
  await owner.query("SET LOCAL lock_timeout='3s'");
  assert.equal((await owner.query('SELECT pg_try_advisory_xact_lock(187442,1) AS acquired')).rows[0].acquired,true);
  const {before,sourceCount}=await stagePostgresMigrations(owner);requireMatchingHistory(before,runtimeHistory);
  assert.equal((await migrationHistory(owner)).length,sourceCount);
  await grantAccess(owner,runtimeIdentity.role);await grantLocalIdentity(owner,runtimeIdentity.role);
  const quoted='"'+runtimeIdentity.role.replaceAll('"','""')+'"';
  await owner.query('SET LOCAL ROLE '+quoted);
  assert.equal((await migrationHistory(owner)).length,sourceCount);
  assert.equal((await owner.query("SELECT has_function_privilege(current_user,'app.local_password_login(text,integer,integer,bytea,bytea)','EXECUTE') AS allowed")).rows[0].allowed,true);
  assert.equal((await owner.query("SELECT has_function_privilege(current_user,'app.guardian_portal_child_overview(uuid,uuid,uuid)','EXECUTE') AS allowed")).rows[0].allowed,false);
  await owner.query('SAVEPOINT protected_owner');
  await assert.rejects(owner.query("SELECT * FROM app.platform_access_profile_list('invalid')"),error=>error.code==='42501');
  await owner.query('ROLLBACK TO SAVEPOINT protected_owner');
  await owner.query('SAVEPOINT private_helper');
  await assert.rejects(owner.query('SELECT app.employee_eligible_identity($1,$2,$3,$4)',Array.from({length:4},()=>crypto.randomUUID())),error=>error.code==='42501');
  await owner.query('ROLLBACK TO SAVEPOINT private_helper');
  await owner.query('ROLLBACK');transaction=false;
  requireMatchingHistory(before,await migrationHistory(owner));
  requireMatchingHistory(before,await migrationHistory(runtime));
 }finally{
  if(transaction)await owner.query('ROLLBACK').catch(()=>{});
  await runtime.end().catch(()=>{});await owner.end().catch(()=>{});
 }
});

/** Prove the configured database accepts real school and student rows and enforces its foreign keys and uniqueness. */
test('Configured PostgreSQL accepts synthetic school data and rolls it back',{skip:!rollbackOnly,timeout:60000},async()=>{
 assert.ok(process.env.DATABASE_URL&&process.env.MIGRATION_DATABASE_URL,'Both database connections are required');
 const options={connectionTimeoutMillis:10000,statement_timeout:15000};
 const runtime=new pg.Client({...postgresConnectionOptions(process.env.DATABASE_URL),...options});
 const owner=new pg.Client({...postgresConnectionOptions(process.env.MIGRATION_DATABASE_URL),...options});
 const tenant=crypto.randomUUID();
 const tenantContext="SELECT set_config('app.tenant_id',$1,true)";
 let transaction=false;
 try{
  await runtime.connect();
  await owner.connect();
  const [runtimeIdentity,ownerIdentity]=await Promise.all([runtime.query(connectionIdentity),owner.query(connectionIdentity)]);
  requireMatchingTarget(runtimeIdentity.rows[0],ownerIdentity.rows[0]);
  const currency=(await owner.query('SELECT code FROM app.currencies WHERE active ORDER BY code LIMIT 1')).rows[0]?.code;
  assert.ok(currency,'The configured test database requires an active currency');

  await owner.query('BEGIN');transaction=true;
  await owner.query(tenantContext,[tenant]);
  await owner.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Synthetic insertion check','IN','UTC','onboarding','IN',$2)",[tenant,currency]);
  const school=(await owner.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Synthetic school','WRITE-CHECK','draft','en','UTC') RETURNING id",[tenant])).rows[0].id;
  const insert="INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES ($1,$2,'WRITE-CHECK-1','Synthetic student','prospect') RETURNING id";
  const student=(await owner.query(insert,[tenant,school])).rows[0].id;
  await owner.query('SET CONSTRAINTS ALL IMMEDIATE');
  const record=(await owner.query(`SELECT s.status,s.version,s.local_reference,c.name AS school_name
   FROM app.students s JOIN app.schools c ON c.tenant_id=s.tenant_id AND c.id=s.school_id
   WHERE s.tenant_id=$1 AND s.id=$2`,[tenant,student])).rows[0];
  assert.deepEqual(record,{status:'prospect',version:1,local_reference:'WRITE-CHECK-1',school_name:'Synthetic school'});
  await owner.query('SAVEPOINT student_duplicate');
  await assert.rejects(owner.query(insert,[tenant,school]),error=>error.code==='23505');
  await owner.query('ROLLBACK TO SAVEPOINT student_duplicate');
  await owner.query('SAVEPOINT student_missing_school');
  await assert.rejects(owner.query(insert,[tenant,crypto.randomUUID()]),error=>error.code==='23503');
  await owner.query('ROLLBACK TO SAVEPOINT student_missing_school');
  await owner.query('ROLLBACK');transaction=false;

  await owner.query('BEGIN READ ONLY');transaction=true;
  await owner.query(tenantContext,[tenant]);
  const remaining=(await owner.query(`SELECT
   (SELECT count(*)::int FROM app.organisations WHERE id=$1) AS organisations,
   (SELECT count(*)::int FROM app.schools WHERE tenant_id=$1) AS schools,
   (SELECT count(*)::int FROM app.students WHERE tenant_id=$1) AS students`,[tenant])).rows[0];
  assert.deepEqual(remaining,{organisations:0,schools:0,students:0});
 }finally{
  if(transaction)await owner.query('ROLLBACK').catch(()=>{});
  await Promise.allSettled([runtime.end(),owner.end()]);
 }
});
