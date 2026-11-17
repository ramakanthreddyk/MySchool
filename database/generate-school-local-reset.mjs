import fs from 'node:fs';
import {compile} from './generate.mjs';
export function schoolLocalResetSql(){return compile(['school_local_password_resets'],{existing:['organisations','schools','tenant_memberships','local_credentials']})+fs.readFileSync(new URL('./school-local-reset.sql',import.meta.url),'utf8');}
if(process.argv[1]?.endsWith('generate-school-local-reset.mjs')){
 fs.writeFileSync(new URL('./migrations/0057_school_local_password_reset.sql',import.meta.url),schoolLocalResetSql(),{flag:'wx'});
 console.log('Created forward school local password reset migration.');
}
