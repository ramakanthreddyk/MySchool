import fs from 'node:fs';
import {compile} from './generate.mjs';
export const localCredentialTables=['local_credentials','local_auth_buckets','local_password_changes','local_auth_bootstrap'];
export function localCredentialsSql(){return compile(localCredentialTables,{existing:['users']})+fs.readFileSync(new URL('./local-credentials.sql',import.meta.url),'utf8');}
if(process.argv[1]?.endsWith('generate-local-credentials.mjs')){
 fs.writeFileSync(new URL('./migrations/0052_local_credentials.sql',import.meta.url),localCredentialsSql(),{flag:'wx'});
 console.log('Created forward local-credentials migration.');
}
