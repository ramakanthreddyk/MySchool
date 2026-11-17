import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import {postgresConnectionOptions} from '../backend/config.mjs';
import {requireRestrictedRole} from '../database/role-safety.mjs';
import {requireMatchingTarget,migrationHistory,requireMatchingHistory} from '../database/connection-target.mjs';
import {grantAccess,grantLocalIdentity} from '../database/access.mjs';
import {stagePostgresMigrations} from './helpers/postgres-migration-stage.mjs';

// Explicitly opt into rollback-only schema/grant checks on the configured target.
// This test creates no users, schools, roles or policy approvals.
test('PostgreSQL pending migrations and runtime grants are transactional',{
 skip:process.env.MYSCHOOL_REAL_DATABASE_TEST!=='rollback-only',timeout:120000
},async()=>{
 assert.ok(process.env.DATABASE_URL&&process.env.MIGRATION_DATABASE_URL,'Both database connections are required');
 const runtime=new pg.Client({...postgresConnectionOptions(process.env.DATABASE_URL),connectionTimeoutMillis:10000,statement_timeout:15000});
 const owner=new pg.Client({...postgresConnectionOptions(process.env.MIGRATION_DATABASE_URL),connectionTimeoutMillis:10000,statement_timeout:15000});
 let transaction=false;
 try{
  await runtime.connect();
  const runtimeIdentity=(await runtime.query('SELECT current_user AS role,current_database() AS database,inet_server_addr()::text AS address,inet_server_port() AS port')).rows[0];
  await requireRestrictedRole(runtime,runtimeIdentity.role);
  const runtimeHistory=await migrationHistory(runtime);
  await owner.connect();
  const target=(await owner.query('SELECT current_database() AS database,inet_server_addr()::text AS address,inet_server_port() AS port')).rows[0];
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
