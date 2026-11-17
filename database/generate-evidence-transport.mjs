import fs from 'node:fs';
import {compile} from './generate.mjs';
const runtime=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
const sql=compile(['object_uploads'],{existing:runtime.installed_tables.filter(n=>n!=='object_uploads')})+fs.readFileSync(new URL('./evidence-transport-constraints.sql',import.meta.url),'utf8');
fs.writeFileSync(new URL('./migrations/0016_evidence_transport.sql',import.meta.url),sql,{flag:'wx'});
console.log('Created forward evidence transport migration; published SQL is not regenerated.');
