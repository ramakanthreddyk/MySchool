import fs from 'node:fs';
import {compile} from './generate.mjs';
const stage=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
const tables=['programmes','grades','sections','students','student_aliases','families','family_students','guardians','guardian_contacts','guardian_links','student_contact_authorities'];
fs.writeFileSync(new URL('./migrations/0010_registry_foundation.sql',import.meta.url),compile(tables,{existing:stage.installed_tables.filter(t=>!tables.includes(t)),deferredTargets:['media_assets','integration_connections']})+fs.readFileSync(new URL('./registry-constraints.sql',import.meta.url),'utf8'),{flag:'wx'});
console.log('Generated registry/placement prerequisite closure; no user access or enrolment activation granted.');
