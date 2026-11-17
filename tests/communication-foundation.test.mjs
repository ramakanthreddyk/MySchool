import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {communicationDDL,communicationTables} from '../database/generate-communication-foundation.mjs';
const migrationCount=fs.readdirSync('database/migrations').filter(n=>/^\d{4}_.*\.sql$/.test(n)).length;
const A='10000000-0000-0000-0000-000000000001',B='10000000-0000-0000-0000-000000000002';
test('Communications forward migration matches the canonical compiler',()=>{
 assert.equal(fs.readFileSync(new URL('../database/migrations/0036_communication_foundation.sql',import.meta.url),'utf8'),communicationDDL());
});
test('Communications storage replays, enforces tenant parents and stays private under forced RLS',async()=>{
 const db=new PGlite();try{
  assert.equal(await migrate(db,{lock:false}),migrationCount);assert.equal(await migrate(db,{lock:false}),migrationCount);
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES('USD','Dollar',2,true)");
  const notices=[];
  for(const tenant of [A,B]){
   await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES($1,'Synthetic group','US','UTC','active','US','USD')",[tenant]);
   const school=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES($1,'Synthetic school','S','draft','en','UTC') RETURNING id",[tenant])).rows[0].id;
   const notice=(await db.query("INSERT INTO app.notices(tenant_id,school_id,purpose,title,body,locale,audience_definition,status,acknowledgement_required) VALUES($1,$2,'academic','Synthetic notice','Synthetic body','en','{}','draft',false) RETURNING id",[tenant,school])).rows[0].id;notices.push(notice);
  }
  await assert.rejects(db.query("INSERT INTO app.audience_snapshots(tenant_id,notice_id,sequence,selection_version,selected_at,eligible_count,excluded_count) VALUES($1,$2,1,1,now(),0,0)",[A,notices[1]]),e=>e.code==='23503');
  await assert.rejects(db.query("UPDATE app.notices SET status='sent' WHERE id=$1",[notices[0]]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.notices SET version=0 WHERE id=$1',[notices[0]]),e=>e.code==='23514');
  const flags=(await db.query('SELECT relname,relrowsecurity,relforcerowsecurity FROM pg_class JOIN pg_namespace n ON n.oid=relnamespace WHERE n.nspname=\'app\' AND relname=ANY($1)',[communicationTables])).rows;
  assert.equal(flags.length,5);assert.ok(flags.every(r=>r.relrowsecurity&&r.relforcerowsecurity));
  await db.exec('CREATE ROLE communication_reader NOSUPERUSER NOBYPASSRLS;GRANT USAGE ON SCHEMA app TO communication_reader;SET ROLE communication_reader');
  for(const table of communicationTables)await assert.rejects(db.query('SELECT * FROM app.'+table),e=>e.code==='42501');
  await db.exec('RESET ROLE;GRANT SELECT ON app.notices TO communication_reader;SET ROLE communication_reader');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.notices')).rows[0].n,0);
  await db.exec('BEGIN');await db.query("SELECT set_config('app.tenant_id',$1,true)",[A]);
  assert.deepEqual((await db.query('SELECT id FROM app.notices')).rows,[{id:notices[0]}]);
  await db.exec('COMMIT');assert.equal((await db.query('SELECT count(*)::int AS n FROM app.notices')).rows[0].n,0);
 }finally{await db.close();}
});
