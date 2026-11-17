import fs from 'node:fs';
import {compile} from './generate.mjs';
const runtime=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
const sql=compile(['guardian_binding_proofs'],{existing:runtime.installed_tables.filter(n=>n!=='guardian_binding_proofs')})+fs.readFileSync(new URL('./account-binding-constraints.sql',import.meta.url),'utf8');
fs.writeFileSync(new URL('./migrations/0021_account_binding.sql',import.meta.url),sql,{flag:'wx'});
console.log('Prepared forward account binding safeguards; no database execution.');
