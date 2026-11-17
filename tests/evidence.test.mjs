import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {grantAccess} from '../database/access.mjs';
const A='10000000-0000-0000-0000-000000000001',B='10000000-0000-0000-0000-000000000002';
async function fixture(){
 const db=new PGlite();await migrate(db);
 await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");
 for(const t of [A,B])await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Fixture','US','UTC','active','US','USD')",[t]);
 const object=async(tenant=A)=> (await db.query("INSERT INTO app.objects(tenant_id,storage_key,storage_version,content_type,byte_size,checksum,classification,status,retention_category) VALUES ($1,$2,'version-one','application/pdf',10,$3,'internal','quarantined','school_records') RETURNING id",[tenant,crypto.randomUUID(),crypto.randomBytes(32)])).rows[0].id;
 const scan=(id,result='clean',at=new Date().toISOString(),tenant=A)=>db.query('INSERT INTO app.object_scan_results(tenant_id,object_id,scanner,scanned_at,result) VALUES ($1,$2,\'fixture-scanner\',$3,$4)',[tenant,id,at,result]);
 return{db,object,scan};
}
test('Evidence requires finalized, immutable SHA-256-bound bytes and a clean latest scan',async()=>{
 const f=await fixture();try{
  const id=await f.object();
  await assert.rejects(f.db.query("UPDATE app.objects SET status='clean' WHERE id=$1",[id]),e=>e.code==='23514');
  await f.scan(id);await f.db.query("UPDATE app.objects SET status='clean' WHERE id=$1",[id]);
  for(const [field,value] of [['checksum',crypto.randomBytes(32)],['storage_version','other-version'],['storage_key','other-key'],['byte_size',11],['classification','public']])await assert.rejects(f.db.query('UPDATE app.objects SET '+field+'=$2 WHERE id=$1',[id,value]),e=>e.code==='23514');
  await assert.rejects(f.db.query("UPDATE app.objects SET status='upload_pending' WHERE id=$1",[id]),e=>e.code==='23514');
  await assert.rejects(f.scan(id,'malicious'),e=>e.code==='23514');
  await f.db.exec('BEGIN');await f.scan(id,'malicious');await f.db.query("UPDATE app.objects SET status='rejected' WHERE id=$1",[id]);await f.db.exec('COMMIT');
  await assert.rejects(f.db.query("UPDATE app.objects SET status='clean' WHERE id=$1",[id]),e=>e.code==='23514');
  await f.db.query("UPDATE app.objects SET status='deleted' WHERE id=$1",[id]);
  await assert.rejects(f.db.query("UPDATE app.objects SET status='clean' WHERE id=$1",[id]),e=>e.code==='23514');
  await assert.rejects(f.db.query("DELETE FROM app.object_scan_results WHERE object_id=$1",[id]),e=>e.code==='23514');
 }finally{await f.db.close();}
});
test('Scan history cannot be backdated, replaced, tied, applied to foreign or unfinished objects',async()=>{
 const f=await fixture();try{
  const id=await f.object(),time=new Date(Date.now()-10000).toISOString();await f.scan(id,'clean',time);
  await assert.rejects(f.scan(id,'malicious',time),e=>e.code==='23514');
  await assert.rejects(f.scan(id,'clean',new Date(Date.now()-20000).toISOString()),e=>e.code==='23514');
  await assert.rejects(f.scan(id,'clean',new Date(Date.now()+60000).toISOString()),e=>e.code==='23514');
  await assert.rejects(f.scan(id,'clean',new Date().toISOString(),B),e=>e.code==='23514');
  await assert.rejects(f.db.query("UPDATE app.object_scan_results SET result='clean' WHERE object_id=$1",[id]),e=>e.code==='23514');
  const pending=(await f.db.query("INSERT INTO app.objects(tenant_id,storage_key,content_type,byte_size,checksum,classification,status,retention_category) VALUES ($1,'pending','application/pdf',0,$2,'internal','upload_pending','school_records') RETURNING id",[A,crypto.randomBytes(32)])).rows[0].id;
  await assert.rejects(f.scan(pending),e=>e.code==='23514');
  await assert.rejects(f.db.query("UPDATE app.objects SET checksum=$2 WHERE id=$1",[pending,Buffer.alloc(4)]),e=>e.code==='23514');
 }finally{await f.db.close();}
});
test('Deferred evidence validation uses final tenant state and web credentials cannot access storage',async()=>{
 const f=await fixture();try{
  const id=await f.object();
  await f.db.exec('BEGIN');await f.db.query("UPDATE app.objects SET status='clean' WHERE id=$1",[id]);await f.scan(id);await f.db.query("SELECT set_config('app.tenant_id',$1,true)",[B]);await f.db.exec('COMMIT');
  await f.db.exec('CREATE ROLE web_runtime NOSUPERUSER NOBYPASSRLS');await grantAccess(f.db,'web_runtime');await f.db.exec('SET ROLE web_runtime');
  for(const table of ['objects','object_scan_results','object_access_links'])await assert.rejects(f.db.query('SELECT * FROM app.'+table),e=>e.code==='42501');
  await assert.rejects(f.db.query('SELECT app.lock_job_authority($1)',[crypto.randomUUID()]),e=>e.code==='42501');
  await f.db.exec('RESET ROLE;CREATE ROLE evidence_reader NOSUPERUSER NOBYPASSRLS;GRANT USAGE ON SCHEMA app TO evidence_reader;GRANT SELECT ON app.objects TO evidence_reader;SET ROLE evidence_reader');
  await f.db.query("SELECT set_config('app.tenant_id',$1,false)",[B]);assert.equal((await f.db.query('SELECT id FROM app.objects')).rows.length,0);
  await f.db.query("SELECT set_config('app.tenant_id',$1,false)",[A]);assert.equal((await f.db.query('SELECT id FROM app.objects')).rows[0].id,id);
 }finally{await f.db.close();}
});
