import pg from 'pg';
import {workerSettings} from '../backend/jobs/config.mjs';
import {migrate} from './migrate.mjs';
import {grantWorker,grantActivation} from './access.mjs';
const settings=workerSettings(process.env),client=new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL,connectionTimeoutMillis:10000});
try{
 if(!process.env.MIGRATION_DATABASE_URL)throw Error('Migration URL required');
 await client.connect();await migrate(client);await client.query('BEGIN');
 try{await grantWorker(client,settings.workerRole);await grantActivation(client,settings.workerRole,{worker:true});await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}
 console.log('Existing worker role granted activation access. A reviewed tenant-bound principal is still required.');
}catch{console.error('Worker provisioning failed. Supply a separate existing non-owner worker role and migration authority. Credentials are not logged.');process.exitCode=1;}finally{await client.end();}
