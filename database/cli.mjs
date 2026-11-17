import pg from 'pg';
import {url,postgresConnectionOptions} from '../backend/config.mjs';
import {migrate} from './migrate.mjs';
const client=new pg.Client({...postgresConnectionOptions(url(process.env.MIGRATION_DATABASE_URL||process.env.DATABASE_URL,'MIGRATION_DATABASE_URL',['postgres:','postgresql:'])),connectionTimeoutMillis:10000});
try{await client.connect();console.log('Migration versions ready:',await migrate(client));}catch{console.error('Migration failed. Check database connectivity, PostgreSQL version, owner permissions and immutable migration history. Credentials are not logged.');process.exitCode=1;}finally{await client.end();}
