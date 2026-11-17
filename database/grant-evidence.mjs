import pg from 'pg';
import {evidenceRole} from '../backend/objects/config.mjs';
import {grantEvidence} from './evidence-access.mjs';
import {migrate} from './migrate.mjs';
let c;
try{
 const role=evidenceRole(process.env);if(!role||!process.env.MIGRATION_DATABASE_URL)throw Error('Explicit evidence and migration credentials required');
 c=new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL,connectionTimeoutMillis:10000});await c.connect();await migrate(c);await c.query('BEGIN');try{await grantEvidence(c,role);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}
 console.log('Existing dedicated evidence role provisioned. Current tenant principal, source permissions and approved policy are still required.');
}catch{console.error('Evidence provisioning failed. Supply distinct pre-provisioned NOINHERIT/non-owner credentials and migration authority. Credentials are not logged.');process.exitCode=1;}finally{if(c)await c.end();}
