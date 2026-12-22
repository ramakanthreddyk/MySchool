import fs from 'node:fs/promises';
import crypto from 'node:crypto';
// Only database/setup.mjs owns a transaction around the entire bootstrap.
// Normal deploys still commit each migration and retain the session lock.
export async function migrate(client,{lock=true,bootstrap=false,report=false}={}){
 let locked=false;
 try{
  const version=await client.query('SHOW server_version_num');
  if(Number(version.rows[0].server_version_num)<160000)throw Error('PostgreSQL 16+ required');
  if(bootstrap){
   const acquired=await client.query('SELECT pg_try_advisory_xact_lock(187442,1) AS acquired');
   if(!acquired.rows[0].acquired)throw Error('Another migration is running');
  }else if(lock){const acquired=await client.query('SELECT pg_try_advisory_lock(187442,1) AS acquired');if(!acquired.rows[0].acquired)throw Error('Another migration is running; retry after it finishes');locked=true;}
  await client.query('CREATE SCHEMA IF NOT EXISTS app_meta');
  await client.query('CREATE TABLE IF NOT EXISTS app_meta.migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
  // PGlite fixtures need the deployment-owned runtime role before migration 0106 grants it table access.
  if(client.exec&&!(await client.query("SELECT 1 FROM pg_roles WHERE rolname='myschool_runtime'")).rows.length)await client.query('CREATE ROLE myschool_runtime NOSUPERUSER NOBYPASSRLS');
  const dir=new URL('./migrations/',import.meta.url);const files=(await fs.readdir(dir)).filter(n=>/^\d{4}_[a-z0-9_]+\.sql$/.test(n)).sort();
  const applied=(await client.query('SELECT name,checksum FROM app_meta.migrations ORDER BY name')).rows;
  if(applied.some(r=>!files.includes(r.name)))throw Error('Database migration history is ahead of this build');
  for(const name of files){
   const sql=await fs.readFile(new URL(name,dir),'utf8');const checksum=crypto.createHash('sha256').update(sql).digest('hex');
   const old=applied.find(r=>r.name===name);if(old){if(old.checksum!==checksum)throw Error('Published migration checksum changed: '+name);continue;}
   if(!bootstrap)await client.query('BEGIN');
   try{await client.query("SET LOCAL lock_timeout = '10s'");if(client.exec)await client.exec(sql);else await client.query(sql);await client.query('INSERT INTO app_meta.migrations(name,checksum) VALUES ($1,$2)',[name,checksum]);if(!bootstrap)await client.query('COMMIT');}
   catch(error){if(!bootstrap)await client.query('ROLLBACK');throw error;}
  }
  return report?{total:files.length,applied:files.length-applied.length}:files.length;
 }finally{if(locked)await client.query('SELECT pg_advisory_unlock(187442,1)');}
}
