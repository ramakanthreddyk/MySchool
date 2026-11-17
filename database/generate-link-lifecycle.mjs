import fs from 'node:fs';
fs.writeFileSync(new URL('./migrations/0019_guardian_link_lifecycle.sql',import.meta.url),fs.readFileSync(new URL('./link-lifecycle-constraints.sql',import.meta.url)),{flag:'wx'});
console.log('Prepared forward link lifecycle safeguards; no database execution.');
