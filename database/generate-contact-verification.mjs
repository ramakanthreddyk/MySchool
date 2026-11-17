import fs from 'node:fs';
import {compile} from './generate.mjs';
const runtime=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
const sql=compile(['guardian_contact_proofs'],{existing:runtime.installed_tables.filter(n=>n!=='guardian_contact_proofs')})+fs.readFileSync(new URL('./contact-verification-constraints.sql',import.meta.url),'utf8');
fs.writeFileSync(new URL('./migrations/0018_contact_verification.sql',import.meta.url),sql,{flag:'wx'});
console.log('Prepared forward contact proof migration; no database execution.');
