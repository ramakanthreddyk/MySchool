import fs from 'node:fs';
import {compile} from './generate.mjs';

const runtime=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
const table='admissions_consent_evidence';
const sql='-- Private India admissions consent-evidence foundation. No runtime grant or route.\n'
 +compile([table],{existing:runtime.installed_tables.filter(name=>name!==table)})
 +fs.readFileSync(new URL('./admissions-consent-evidence-constraints.sql',import.meta.url),'utf8');

if(process.argv[1]?.endsWith('generate-admissions-consent-evidence.mjs')){
 fs.writeFileSync(new URL('./migrations/0049_admissions_consent_evidence.sql',import.meta.url),sql,{flag:'wx'});
 console.log('Prepared forward-only private admissions consent-evidence foundation; no database execution.');
}
