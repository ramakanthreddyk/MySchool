import fs from 'node:fs';
const sql=fs.readFileSync(new URL('./account-revocation-constraints.sql',import.meta.url),'utf8');
fs.writeFileSync(new URL('./migrations/0022_account_revocation.sql',import.meta.url),sql,{flag:'wx'});
console.log('Prepared forward account revocation safeguards; no database execution.');
