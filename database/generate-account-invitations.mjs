import fs from 'node:fs';
import {compile} from './generate.mjs';
const runtime=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
const sql=compile(['guardian_account_invitations'],{existing:runtime.installed_tables.filter(n=>n!=='guardian_account_invitations')})+fs.readFileSync(new URL('./account-invitation-constraints.sql',import.meta.url),'utf8');
fs.writeFileSync(new URL('./migrations/0020_account_invitations.sql',import.meta.url),sql,{flag:'wx'});
console.log('Prepared forward account invitation safeguards; no database execution.');
