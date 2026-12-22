import pg from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {url,postgresConnectionOptions} from '../backend/config.mjs';
import {migrate} from './migrate.mjs';
import {grantReadiness} from './access.mjs';
const owner=url(process.env.MIGRATION_DATABASE_URL||process.env.DATABASE_URL,'DATABASE_URL',['postgres:','postgresql:']);
const client=new pg.Client({...postgresConnectionOptions(owner),connectionTimeoutMillis:10000});
const role='myschool_runtime';
let wroteCredentials=false,committed=false;
try{
 await client.connect();
 const exists=await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role]);
 if(exists.rows.length)throw Error('Existing runtime role: configure its credentials; do not overwrite');
 const password=crypto.randomBytes(32).toString('hex');
 const runtime=new URL(owner);runtime.username=role;runtime.password=password;
 // A dedicated database owner with CREATEROLE can bootstrap least-privilege login.
 // Keep generated credentials local; never print them or expose them to the web.
 await client.query('BEGIN');
 try{
  await client.query('CREATE ROLE '+pg.escapeIdentifier(role)+' LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '+pg.escapeLiteral(password));
  // Published migrations grant privileges to this role. A failed bootstrap
  // must roll back both the role and the schema so the next run can retry.
  await migrate(client,{bootstrap:true});
  await grantReadiness(client,role);
  const target='.env.runtime',existing=await fs.readFile(target,'utf8').catch(error=>error.code==='ENOENT'?'':Promise.reject(error));
  if(existing&&!process.env.ALLOW_EXISTING_RUNTIME_ENV)throw Error('Existing runtime environment file');
  const retained=existing.split(/\r?\n/).filter(line=>line&&!/^(DATABASE_URL|MIGRATION_DATABASE_URL|DATABASE_TLS_REJECT_UNAUTHORIZED)=/.test(line));
  const tls=process.env.DATABASE_TLS_REJECT_UNAUTHORIZED==='false'?'DATABASE_TLS_REJECT_UNAUTHORIZED=false\n':'';
  await fs.writeFile(target,'DATABASE_URL='+runtime.href+'\nMIGRATION_DATABASE_URL='+owner+'\n'+tls+retained.join('\n')+(retained.length?'\n':''),{flag:existing?'w':'wx',mode:0o600});
  wroteCredentials=true;
  await client.query('COMMIT');
  committed=true;
 }catch(e){await client.query('ROLLBACK');throw e;}
 console.log('Database foundation and runtime login provisioned. Backend reads private .env.runtime; add BACKEND_URL and WEB_ORIGIN to .env.');
}catch{if(wroteCredentials&&!committed)await fs.unlink('.env.runtime');console.error('Setup failed. Requires a dedicated existing database, schema-owner/CREATEROLE rights, no existing myschool_runtime role and no existing .env.runtime. For managed roles, supply separate pre-provisioned migration/runtime URLs. Credentials are not logged.');process.exitCode=1;}finally{await client.end();}
