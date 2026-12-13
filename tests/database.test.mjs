import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {compile,foundation} from '../database/generate.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
const A='10000000-0000-0000-0000-000000000001',B='10000000-0000-0000-0000-000000000002';
const migrationCount=fs.readdirSync('database/migrations').filter(n=>/^\d{4}_.*\.sql$/.test(n)).length;
const runtime=JSON.parse(fs.readFileSync('planning/contracts/access-runtime.json','utf8'));
const runtimeTableCount=runtime.installed_tables.length+runtime.additional_runtime_tables.length;

test('Later migrations upgrade the seven-migration database without changing existing records',async()=>{
 const db=new PGlite();try{
  await db.exec('CREATE SCHEMA app_meta;CREATE TABLE app_meta.migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  const directory=new URL('../database/migrations/',import.meta.url),files=fs.readdirSync(directory).filter(n=>/^000[1-7]_.*\.sql$/.test(n)).sort();assert.equal(files.length,7);
  for(const file of files){const sql=fs.readFileSync(new URL(file,directory),'utf8');await db.exec(sql);await db.query('INSERT INTO app_meta.migrations(name,checksum) VALUES ($1,$2)',[file,crypto.createHash('sha256').update(sql).digest('hex')]);}
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");
  await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Preserved school group','US','UTC','active','US','USD')",[A]);
  assert.equal(await migrate(db),migrationCount);assert.equal(await migrate(db),migrationCount);
  assert.equal((await db.query('SELECT name FROM app.organisations WHERE id=$1',[A])).rows[0].name,'Preserved school group');
  assert.equal((await db.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='app'")).rows[0].n,runtimeTableCount);
 }finally{await db.close();}
});
test('Migration replay, integrity, forced RLS and context reset on PostgreSQL engine',async()=>{
 const db=new PGlite();try{
  assert.equal(await migrate(db,{lock:false}),migrationCount);assert.equal(await migrate(db,{lock:false}),migrationCount);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app_meta.migrations')).rows[0].n,migrationCount);
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");
  for(const id of [A,B])await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Fixture','US','UTC','onboarding','US','USD')",[id]);
  const insert="INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'School',$2,$3,'en','UTC')";
  await db.query(insert,[A,'A','draft']);await db.query(insert,[B,'B','draft']);
  await assert.rejects(db.query(insert,[A,'A','draft']),e=>e.code==='23505');
  await assert.rejects(db.query(insert,[A,'BAD','invalid']),e=>e.code==='23514');
  await assert.rejects(db.query(insert,['10000000-0000-0000-0000-000000000099','BAD','draft']),e=>e.code==='23503');
  await assert.rejects(db.query('UPDATE app.schools SET version=0'),e=>e.code==='23514');
  await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Fixture','active','en',1)");
  const uid=(await db.query('SELECT id FROM app.users')).rows[0].id;
  await assert.rejects(db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,effective_to,access_version) VALUES ($1,$2,'active','2026-01-02','2026-01-01',1)",[A,uid]),e=>e.code==='23514');
  await db.exec('CREATE ROLE fixture_runtime NOSUPERUSER NOBYPASSRLS; GRANT USAGE ON SCHEMA app TO fixture_runtime; GRANT SELECT,INSERT,UPDATE ON app.schools TO fixture_runtime; SET ROLE fixture_runtime;');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.schools')).rows[0].n,0);
  await db.query('BEGIN');await db.query("SELECT set_config('app.tenant_id',$1,true)",[B]);
  assert.deepEqual((await db.query('SELECT code FROM app.schools')).rows,[{code:'B'}]);
  await db.query('COMMIT');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.schools')).rows[0].n,0);
  await db.query('BEGIN');await db.query("SELECT set_config('app.tenant_id',$1,true)",[A]);
  assert.deepEqual((await db.query('SELECT code FROM app.schools')).rows,[{code:'A'}]);
  await assert.rejects(db.query(insert,[B,'FORGED','draft']),e=>e.code==='42501');await db.query('ROLLBACK');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.schools')).rows[0].n,0);
  await db.exec('RESET ROLE');
  await db.query("UPDATE app_meta.migrations SET checksum='changed'");
  await assert.rejects(migrate(db,{lock:false}),/checksum changed/);
 }finally{await db.close();}
});
test('Full target DDL compiles and executes without silently omitting FK or checks',async()=>{
 const s=JSON.parse(fs.readFileSync(new URL('../planning/contracts/implementation-schema.json',import.meta.url)));
 const db=new PGlite();try{await db.exec(compile(s.tables.map(t=>t.name)));assert.equal((await db.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='app'")).rows[0].n,s.tables.length);assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_constraint c JOIN pg_namespace n ON c.connamespace=n.oid WHERE n.nspname='app' AND c.contype='f'")).rows[0].n,s.tables.reduce((sum,t)=>sum+t.foreign_keys.length,0));}finally{await db.close();}
 assert.throws(()=>compile([...foundation,'unknown']),/Unknown/);
 assert.throws(()=>compile(['schools']),/Missing dependency/);
});
