import fs from 'node:fs';
import {compile} from './generate.mjs';
const runtime=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
const table='guardian_binding_proof_generations';
const sql=compile([table],{existing:runtime.installed_tables.filter(name=>name!==table)})
 +fs.readFileSync(new URL('./account-renewal-constraints.sql',import.meta.url),'utf8');
fs.writeFileSync(new URL('./migrations/0039_guardian_account_renewal.sql',import.meta.url),sql,{flag:'wx'});
console.log('Prepared forward-only active account renewal safeguards; no database execution.');
