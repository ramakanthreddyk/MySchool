import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {grantReadiness} from '../database/access.mjs';
const migrationCount=fs.readdirSync('database/migrations').filter(n=>/^\d{4}_.*\.sql$/.test(n)).length;
test('Readiness grants reject superuser and give runtime no domain access',async()=>{
 const db=new PGlite();try{
  await migrate(db,{lock:false});
  const actor=(await db.query('SELECT current_user AS name')).rows[0].name;
  await assert.rejects(grantReadiness(db,actor),/unsafe/);
  await assert.rejects(grantReadiness(db,'missing_role'),/missing/);
  await db.exec('CREATE ROLE ready_runtime NOSUPERUSER NOBYPASSRLS');
  await grantReadiness(db,'ready_runtime');await db.exec('SET ROLE ready_runtime');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app_meta.migrations')).rows[0].n,migrationCount);
  await assert.rejects(db.query('SELECT * FROM app.users'),e=>e.code==='42501');
 }finally{await db.close();}
});
