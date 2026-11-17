import fs from 'node:fs';
import {compile} from './generate.mjs';
const stage=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
const tables=['academic_years','terms','campus_accounting_assignments'];
// Use the reviewed installed-table manifest rather than another dependency list.
const source=fs.readFileSync(new URL('./calendar-constraints.sql',import.meta.url),'utf8');
fs.writeFileSync(new URL('./migrations/0007_calendar_foundation.sql',import.meta.url),compile(tables,{existing:stage.installed_tables.filter(t=>!tables.includes(t))})+source,{flag:'wx'});
console.log('Generated calendar/assignment dependency closure; application writes and activation remain gated.');
