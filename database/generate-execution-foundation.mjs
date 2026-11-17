import fs from 'node:fs';
import {compile} from './generate.mjs';
const stage=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
const tables=['job_runs','objects','object_scan_results','object_access_links'];
const constraints=fs.readFileSync(new URL('./execution-constraints.sql',import.meta.url),'utf8');
fs.writeFileSync(new URL('./migrations/0008_execution_foundation.sql',import.meta.url),compile(tables,{existing:stage.installed_tables.filter(t=>!tables.includes(t))})+constraints,{flag:'wx'});
console.log('Generated evidence/job foundation; published migrations remain immutable.');
