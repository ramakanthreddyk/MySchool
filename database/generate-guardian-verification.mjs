import fs from 'node:fs';
fs.writeFileSync(new URL('./migrations/0017_guardian_link_verification.sql',import.meta.url),fs.readFileSync(new URL('./guardian-verification-constraints.sql',import.meta.url)),{flag:'wx'});
console.log('Created forward guardian verification safeguards; no migration executed.');
