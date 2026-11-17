import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {grantWorker,grantAccess} from '../database/access.mjs';
import {enqueueJob,claimJob,executeJob,jobRegistry,renewClaim} from '../backend/jobs/engine.mjs';
const A='10000000-0000-0000-0000-000000000001',B='10000000-0000-0000-0000-000000000002';
async function fixture(){
 const db=new PGlite();await migrate(db);
 await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");
 for(const t of [A,B])await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Fixture','US','UTC','active','US','USD')",[t]);
 const user=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Fixture','active','en',1) RETURNING id")).rows[0].id;
 const actor=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now()-interval '1 day',1) RETURNING id",[A,user])).rows[0].id;
 const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind) VALUES ($1,'organisation') RETURNING id",[A])).rows[0].id;
 const manifest={schema_version:1,kind:'manifest',entries:[{key:'scope_id',value_type:'uuid',uuid:scope},{key:'permission',value_type:'text',text:'fixture.execute'},{key:'capability',value_type:'text',text:'fixture.jobs.execute'}]};
 const worker=(await db.query("INSERT INTO app.service_principals(tenant_id,name,kind,credential_secret_ref,status,scope_manifest) VALUES ($1,'Fixture worker','worker','postgres-role:worker_runtime','active',$2) RETURNING id",[A,manifest])).rows[0].id;
 await db.exec('CREATE ROLE worker_runtime NOSUPERUSER NOBYPASSRLS;CREATE ROLE web_runtime NOSUPERUSER NOBYPASSRLS');await grantWorker(db,'worker_runtime');await grantAccess(db,'web_runtime');
 await db.exec('CREATE TABLE app.fixture_effects(tenant_id uuid NOT NULL,job_id uuid PRIMARY KEY);ALTER TABLE app.fixture_effects ENABLE ROW LEVEL SECURITY;ALTER TABLE app.fixture_effects FORCE ROW LEVEL SECURITY;CREATE POLICY tenant_boundary ON app.fixture_effects USING(tenant_id=NULLIF(current_setting(\'app.tenant_id\',true),\'\')::uuid);GRANT INSERT,SELECT ON app.fixture_effects TO worker_runtime');
 await db.exec('SET ROLE worker_runtime');
 const errors=[];const pool={connect:async()=>({query:async(...args)=>{try{return await db.query(...args);}catch(error){errors.push({code:error.code,message:error.message});throw error;}},release(){}})};
 async function admin(fn){await db.exec('RESET ROLE');try{return await fn(db);}finally{await db.exec('SET ROLE worker_runtime');}}
 async function queue(overrides={}){await db.exec('BEGIN');try{await db.query("SELECT set_config('app.tenant_id',$1,true)",[A]);const job=await enqueueJob(db,{tenant:A,kind:'fixture.execute',sourceKey:crypto.randomUUID(),principalId:worker,actorMembershipId:actor,scheduledAt:new Date(Date.now()-10000).toISOString(),...overrides});await db.exec('COMMIT');return job;}catch(error){await db.exec('ROLLBACK');throw error;}}
 const registry=(authorize=async()=>true,run=async(c,j)=>c.query('INSERT INTO app.fixture_effects VALUES ($1,$2)',[j.tenant_id,j.id]))=>jobRegistry([{kind:'fixture.execute',permission:'fixture.execute',capability:'fixture.jobs.execute',mode:'local_transaction',authorize,run}]);
 return{db,pool,actor,worker,scope,admin,queue,registry,errors};
}
test('Worker executes due work once with an atomic fenced owner effect and immutable retry identity',async()=>{
 const f=await fixture();try{
  const scheduledAt=new Date(Date.now()-10000).toISOString(),sourceKey=crypto.randomUUID();
  const job=await f.queue({sourceKey,scheduledAt});assert.equal((await f.queue({sourceKey,scheduledAt})).id,job.id);
  await assert.rejects(f.queue({sourceKey,scheduledAt:new Date(Date.now()-20000).toISOString()}),e=>e.code==='CONFLICT');
  const claim=await claimJob(f.pool,f.worker,f.registry());assert.equal(claim.id,job.id);assert.equal(claim.attempt_count,1);
  const heartbeat=await renewClaim(f.pool,f.worker,claim,f.registry());assert.equal(heartbeat.claim_token,claim.claim_token);assert.ok(heartbeat.version>claim.version);
  assert.equal(await claimJob(f.pool,f.worker,f.registry()),null);
  assert.deepEqual(await executeJob(f.pool,f.worker,claim,f.registry()),{status:'completed'},JSON.stringify(f.errors));
  await assert.rejects(executeJob(f.pool,f.worker,claim,f.registry()),e=>e.code==='STALE_CLAIM');
  assert.equal(await claimJob(f.pool,f.worker,f.registry()),null);
  assert.equal((await f.admin(db=>db.query('SELECT count(*)::int AS n FROM app.fixture_effects'))).rows[0].n,1);
  const row=(await f.admin(db=>db.query('SELECT * FROM app.job_runs WHERE id=$1',[job.id]))).rows[0];assert.equal(row.claim_token,null);assert.equal(row.status,'completed');assert.ok(row.completed_at);
 }finally{await f.db.close();}
});
test('Expired claim is reclaimed with a new fence; future/expired/unknown work is not executed',async()=>{
 const f=await fixture();try{
  const job=await f.queue(),old=await claimJob(f.pool,f.worker,f.registry());
  await f.admin(db=>db.query("UPDATE app.job_runs SET lease_expires_at=clock_timestamp()-interval '1 second',heartbeat_at=clock_timestamp()-interval '2 seconds' WHERE id=$1",[job.id]));
  const next=await claimJob(f.pool,f.worker,f.registry());assert.notEqual(next.claim_token,old.claim_token);assert.equal(next.attempt_count,2);
  await assert.rejects(executeJob(f.pool,f.worker,old,f.registry()),e=>e.code==='STALE_CLAIM');
  await assert.rejects(renewClaim(f.pool,f.worker,old,f.registry()),e=>e.code==='STALE_CLAIM');
  assert.equal((await executeJob(f.pool,f.worker,next,f.registry())).status,'completed');
  await f.queue({scheduledAt:new Date(Date.now()+3600000).toISOString()});
  await f.queue({kind:'fixture.unknown'});
  const expired=await f.queue({scheduledAt:new Date(Date.now()-120000).toISOString(),expiresAt:new Date(Date.now()-60000).toISOString()});
  assert.equal(await claimJob(f.pool,f.worker,f.registry()),null);
  assert.equal((await f.admin(db=>db.query('SELECT status FROM app.job_runs WHERE id=$1',[expired.id]))).rows[0].status,'failed');
  assert.equal(await claimJob(f.pool,f.worker,jobRegistry([])),null);
 }finally{await f.db.close();}
});
test('Current authority and rollback prevent partial or unauthorized worker effects',async()=>{
 const f=await fixture();try{
  let job=await f.queue(),claim=await claimJob(f.pool,f.worker,f.registry());
  await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='suspended' WHERE id=$1",[f.actor]));
  assert.deepEqual(await executeJob(f.pool,f.worker,claim,f.registry()),{status:'failed',code:'AUTHORITY_UNAVAILABLE'});
  await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='active' WHERE id=$1",[f.actor]));
  job=await f.queue();claim=await claimJob(f.pool,f.worker,f.registry());
  const failing=f.registry(async()=>true,async(c,j)=>{await c.query('INSERT INTO app.fixture_effects VALUES ($1,$2)',[j.tenant_id,j.id]);throw Error('private provider detail must not be persisted');});
  assert.deepEqual(await executeJob(f.pool,f.worker,claim,failing),{status:'failed',code:'OWNER_FAILED'});
  assert.equal((await f.admin(db=>db.query('SELECT count(*)::int AS n FROM app.fixture_effects'))).rows[0].n,0);
  assert.equal(JSON.stringify((await f.admin(db=>db.query('SELECT checkpoint FROM app.job_runs WHERE id=$1',[job.id]))).rows).includes('private provider'),false);
  await f.queue();await f.admin(db=>db.query("UPDATE app.service_principals SET status='revoked' WHERE id=$1",[f.worker]));
  await assert.rejects(claimJob(f.pool,f.worker,f.registry()),e=>e.code==='FORBIDDEN');
 }finally{await f.db.close();}
});
test('Worker credential/tenant/scope boundaries and SQL invariants cannot be bypassed',async()=>{
 const f=await fixture();try{
  const job=await f.queue();await f.db.exec('RESET ROLE;SET ROLE web_runtime');
  await assert.rejects(claimJob(f.pool,f.worker,f.registry()),e=>e.code==='42501');
  await f.db.exec('RESET ROLE;SET ROLE worker_runtime');
  await f.admin(db=>db.query("UPDATE app.service_principals SET credential_secret_ref='postgres-role:other_worker' WHERE id=$1",[f.worker]));
  await assert.rejects(claimJob(f.pool,f.worker,f.registry()),e=>e.code==='FORBIDDEN');
  await f.admin(db=>db.query("UPDATE app.service_principals SET credential_secret_ref='postgres-role:worker_runtime' WHERE id=$1",[f.worker]));
  await f.db.query("SELECT set_config('app.tenant_id',$1,false)",[B]);assert.equal((await f.db.query('SELECT id FROM app.job_runs')).rows.length,0);
  await assert.rejects(f.admin(db=>db.query('UPDATE app.job_runs SET attempt_count=-1 WHERE id=$1',[job.id])),e=>e.code==='23514');
  await assert.rejects(f.admin(db=>db.query("UPDATE app.job_runs SET status='running' WHERE id=$1",[job.id])),e=>e.code==='23514');
  await assert.rejects(f.admin(db=>db.query('UPDATE app.job_runs SET tenant_id=$2 WHERE id=$1',[job.id,B])),e=>e.code==='23514');
  await assert.rejects(f.admin(db=>db.query("UPDATE app.job_runs SET scheduled_at='infinity' WHERE id=$1",[job.id])),e=>e.code==='23514');
 }finally{await f.db.close();}
});
