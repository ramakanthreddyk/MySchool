import fs from 'node:fs';
import {compile} from './generate.mjs';
export function localMfaSql(){return compile(['local_totp_factors'],{existing:['users']})+fs.readFileSync(new URL('./local-mfa.sql',import.meta.url),'utf8');}
if(process.argv[1]?.endsWith('generate-local-mfa.mjs')){
 fs.writeFileSync(new URL('./migrations/0054_local_mfa.sql',import.meta.url),localMfaSql(),{flag:'wx'});
 console.log('Created forward local MFA migration.');
}
