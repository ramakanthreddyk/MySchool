import pg from 'pg';
import {setTimeout as delay} from 'node:timers/promises';
import {workerSettings} from './config.mjs';
import {claimJob,executeJob} from './engine.mjs';
import {activationOwners} from '../setup/activation.mjs';
import {requireRestrictedRole} from '../../database/role-safety.mjs';
let pool,stopping=false;
process.once('SIGINT',()=>{stopping=true;});process.once('SIGTERM',()=>{stopping=true;});
try{
 const settings=workerSettings(process.env),registry=activationOwners(settings);
 pool=new pg.Pool({connectionString:process.env.WORKER_DATABASE_URL,max:2,connectionTimeoutMillis:10000,idleTimeoutMillis:30000});pool.on('error',()=>{console.error('Worker database connection unavailable.');stopping=true;});
 const role=(await pool.query('SELECT current_user AS role')).rows[0];
 if(role?.role!==settings.workerRole)throw Error('Unexpected worker role');
 await requireRestrictedRole(pool,role.role);
 console.log('Activation worker running.');let cursor=null;
 do{
  const principals=(await pool.query("SELECT id FROM app.service_principals WHERE kind='worker' AND status='active' AND credential_secret_ref=$1 AND ($2::uuid IS NULL OR id>$2) ORDER BY id LIMIT 100",['postgres-role:'+settings.workerRole,cursor])).rows;
  for(const p of principals){if(stopping)break;try{const claim=await claimJob(pool,p.id,registry);if(claim)await executeJob(pool,p.id,claim,registry);}catch{console.error('A background operation could not complete; its durable state is retained.');}}
  cursor=principals.length===100?principals.at(-1).id:null;
  if(!cursor&&process.argv.includes('--once'))break;
  if(!stopping)await delay(cursor?10:1000);
 }while(!stopping);
}catch{console.error('Worker startup failed. Verify its dedicated database role, grants and audit configuration.');process.exitCode=1;}finally{if(pool)await pool.end();}
