import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import pg from 'pg';
import {url,postgresConnectionOptions} from '../backend/config.mjs';
import {migrate} from '../database/migrate.mjs';
import {requireRestrictedRole} from '../database/role-safety.mjs';
import {requireMatchingTarget,migrationHistory,requireMatchingHistory} from '../database/connection-target.mjs';

const fail=message=>{throw Error(message);};
const migrationUrl=url(process.env.MIGRATION_DATABASE_URL,'MIGRATION_DATABASE_URL',['postgres:','postgresql:']);
const runtimeUrl=url(process.env.DATABASE_URL,'DATABASE_URL',['postgres:','postgresql:']);
const client=new pg.Client({...postgresConnectionOptions(migrationUrl),connectionTimeoutMillis:10000});
let runtime;
let child;

async function stop(){
 if(!child||child.exitCode!==null)return;
 child.kill('SIGTERM');
 await Promise.race([new Promise(resolve=>child.once('exit',resolve)),new Promise(resolve=>setTimeout(resolve,5000))]);
 if(child.exitCode===null)child.kill('SIGKILL');
}

try{
 runtime=new pg.Pool({...postgresConnectionOptions(runtimeUrl),connectionTimeoutMillis:10000,max:1});
 const safety=(await runtime.query('SELECT current_user AS role,current_database() AS database,inet_server_addr()::text AS address,inet_server_port() AS port')).rows[0];
 if(!safety)fail('Runtime database role is unsafe');
 await requireRestrictedRole(runtime,safety.role);
 await client.connect();
 const target=(await client.query('SELECT current_database() AS database,inet_server_addr()::text AS address,inet_server_port() AS port')).rows[0];
 requireMatchingTarget(safety,target);
 const migrationCount=await migrate(client);
 const expected=await migrationHistory(client),actual=await migrationHistory(runtime);
 if(actual.length!==migrationCount)fail('Runtime migration history is incomplete');
 requireMatchingHistory(expected,actual);

 const port=Number(process.env.DEPLOY_CHECK_PORT||20000+crypto.randomInt(20000));
 const env={...process.env,HOST:'127.0.0.1',PORT:String(port)};
 child=spawn(process.execPath,['backend/start.mjs'],{cwd:process.cwd(),env,stdio:['ignore','pipe','pipe']});
 let output='';
 child.stdout.on('data',chunk=>{output+=chunk;});child.stderr.on('data',chunk=>{output+=chunk;});
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Backend readiness timeout')),15000);
  child.once('error',reject);child.once('exit',code=>reject(Error('Backend exited before readiness: '+code)));
  const ready=()=>{if(output.includes('Backend foundation listening on configured host/port.')){clearTimeout(timer);resolve();}};
  child.stdout.on('data',ready);child.stderr.on('data',ready);ready();
 });
 const response=await fetch('http://127.0.0.1:'+port+'/api/v1/me',{signal:AbortSignal.timeout(10000)});
 if(response.status!==401)fail('Protected API smoke check did not return 401');
 console.log(JSON.stringify({infrastructure_smoke_passed:true,deployment_ready:'not_assessed',migration_history_matches:true,migrations:actual.length,runtime_role:'restricted',anonymous_api_status:response.status,limits:'Matching migration histories do not prove both connections target the same database. Authenticated workflows, UI, reviewer provisioning and deployment acceptance were not assessed.'}));
}catch(error){
 console.error(JSON.stringify({infrastructure_smoke_passed:false,deployment_ready:'not_assessed',message:error instanceof Error?error.message:'Deployment readiness failed'}));process.exitCode=1;
}finally{
 await stop();await runtime?.end();await client.end();
}
