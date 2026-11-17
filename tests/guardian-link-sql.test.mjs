import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {grantWorker} from '../database/access.mjs';
const A='10000000-0000-0000-0000-000000000001',B='10000000-0000-0000-0000-000000000002';
const migrationCount=fs.readdirSync('database/migrations').filter(n=>/^\d{4}_.*\.sql$/.test(n)).length;
test('Thirteen-to-fourteen link upgrade preserves legacy rows, freezes identity and defers pair validation under the original tenant',async()=>{
 const db=new PGlite();try{
  await db.exec('CREATE SCHEMA app_meta;CREATE TABLE app_meta.migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  for(const name of fs.readdirSync('database/migrations').filter(n=>/^\d{4}_.*\.sql$/.test(n)&&Number(n.slice(0,4))<=13).sort()){const sql=fs.readFileSync('database/migrations/'+name,'utf8');await db.exec(sql);await db.query('INSERT INTO app_meta.migrations(name,checksum) VALUES ($1,$2)',[name,crypto.createHash('sha256').update(sql).digest('hex')]);}
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");
  const parents={};for(const t of [A,B]){
   await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Upgrade fixture','US','UTC','active','US','USD')",[t]);
   const school=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'School','S','active','en','UTC') RETURNING id",[t])).rows[0].id;
   const student=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES ($1,$2,'S','Student') RETURNING id",[t,school])).rows[0].id;
   const guardian=(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility) VALUES ($1,'Guardian','en','normal') RETURNING id",[t])).rows[0].id;parents[t]={school,student,guardian};
  }
  const insert=(from,to)=>db.query("INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,status,effective_from,effective_to) VALUES ($1,$2,$3,'parent','pending',$4,$5) RETURNING id",[A,parents[A].student,parents[A].guardian,from,to]);
  const first=(await insert('2020-01-01','2025-01-01')).rows[0].id,second=(await insert('2024-01-01','2026-01-01')).rows[0].id;
  const before=(await db.query('SELECT to_jsonb(l) AS record FROM app.guardian_links l ORDER BY id')).rows;
  assert.equal(await migrate(db),migrationCount);assert.equal(await migrate(db),migrationCount);assert.deepEqual((await db.query('SELECT to_jsonb(l) AS record FROM app.guardian_links l ORDER BY id')).rows,before);
  await db.query('BEGIN');await db.query("UPDATE app.guardian_links SET effective_to='2023-12-31' WHERE id=$1",[first]);await db.query("UPDATE app.guardian_links SET effective_from='2024-01-01' WHERE id=$1",[second]);await db.query('COMMIT');
  for(const [field,value] of [['id',crypto.randomUUID()],['student_id',parents[B].student],['guardian_id',parents[B].guardian],['tenant_id',B]])await assert.rejects(db.query('UPDATE app.guardian_links SET '+field+'=$2 WHERE id=$1',[first,value]),e=>e.code==='23514');
  await db.query('BEGIN');await insert('2026-01-01',null);await db.query("SELECT set_config('app.tenant_id',$1,true)",[B]);await assert.rejects(db.query('COMMIT'),e=>e.code==='23514');await db.query('ROLLBACK');assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_links')).rows[0].n,2);
  await insert('2026-01-02',null);
  await db.exec('CREATE ROLE link_worker NOSUPERUSER NOBYPASSRLS;');await grantWorker(db,'link_worker');await db.exec('SET ROLE link_worker');await assert.rejects(db.query('SELECT app.guardian_link_proof_retained($1,$2)',[A,first]),e=>e.code==='42501');await assert.rejects(db.query('SELECT * FROM app.guardian_links'),e=>e.code==='42501');
 }finally{await db.close();}
});
