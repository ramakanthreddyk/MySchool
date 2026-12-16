import pg from 'pg';
import {config,postgresConnectionOptions} from '../backend/config.mjs';
import {requireRestrictedRole} from '../database/role-safety.mjs';
import {requireMatchingTarget,migrationHistory,requireMatchingHistory} from '../database/connection-target.mjs';

let runtime,owner;
let stage='configuration';

/** Keep the smoke check on the same configured backend as the normal local runner. */
function configuredBackend(settings){
 const backend=new URL(process.env.BACKEND_URL||process.env.BACKEND_PUBLIC_URL||'http://localhost:'+settings.port);
 if(!['localhost','127.0.0.1','[::1]'].includes(backend.hostname)||
   Number(backend.port||(backend.protocol==='https:'?443:80))!==settings.port||
   !['http:','https:'].includes(backend.protocol)||backend.username||backend.password)
  throw Error('Invalid local backend');
 return backend.origin;
}

/** Check live HTTP behavior without following redirects to another service. */
function probe(backend,path,origin){
 return fetch(new URL(path,backend),{headers:{Origin:origin},redirect:'error',signal:AbortSignal.timeout(10000)});
}

try{
 const settings=config(),backend=configuredBackend(settings);
 stage='configured backend readiness';
 const health=await probe(backend,'/health/ready',settings.webOrigin);
 if(!health.ok||(await health.json()).status!=='ready')throw Error('Backend not ready');

 stage='database target and runtime privileges';
 const databaseIdentity='SELECT current_user AS role,current_database() AS database,inet_server_addr()::text AS address,inet_server_port() AS port';
 const connectionOptions={connectionTimeoutMillis:10000,statement_timeout:10000};
 runtime=new pg.Pool({...postgresConnectionOptions(settings.databaseUrl),...connectionOptions,max:1});
 owner=new pg.Client({...postgresConnectionOptions(process.env.MIGRATION_DATABASE_URL||settings.databaseUrl),...connectionOptions});
 await owner.connect();
 const [runtimeIdentity,ownerIdentity]=await Promise.all([runtime.query(databaseIdentity),owner.query(databaseIdentity)]);
 const [safety]=runtimeIdentity.rows;
 requireMatchingTarget(safety,ownerIdentity.rows[0]);
 await requireRestrictedRole(runtime,safety.role);

 stage='migration history';
 const [expected,actual]=await Promise.all([migrationHistory(owner),migrationHistory(runtime)]);
 requireMatchingHistory(expected,actual);
 if(!actual.length)throw Error('Empty migration history');

 stage='protected API and browser origin';
 const response=await probe(backend,'/api/v1/me',settings.webOrigin);
 if(response.status!==401||(await response.json()).code!=='UNAUTHENTICATED'||
  response.headers.get('Access-Control-Allow-Origin')!==settings.webOrigin||
  response.headers.get('Access-Control-Allow-Credentials')!=='true')throw Error('Unexpected protected API response');

 stage='authentication configuration';
 const auth=await probe(backend,'/auth/status',settings.webOrigin);
 if(!auth.ok)throw Error('Authentication status unavailable');
 const status=await auth.json();
 if(typeof status.oidc_enabled!=='boolean'||typeof status.local_enabled!=='boolean')throw Error('Unexpected authentication status');

 console.log(JSON.stringify({infrastructure_smoke_passed:true,verified_scope:'configured_backend',deployment_ready:'not_assessed',
  migration_history_matches:true,migrations:actual.length,runtime_role:'restricted',anonymous_api_status:response.status,
  browser_origin_matches:true,local_sign_in_enabled:status.local_enabled,provider_sign_in_enabled:status.oidc_enabled}));
}catch{
 const message=stage==='configured backend readiness'
  ?'Start the configured backend with npm run dev, or npm start for the backend-only check.'
  :'The '+stage+' check did not pass. Review the configured test environment.';
 console.error(JSON.stringify({infrastructure_smoke_passed:false,deployment_ready:'not_assessed',stage,message}));
 process.exitCode=1;
}finally{
 await Promise.all([runtime?.end(),owner?.end()]);
}
