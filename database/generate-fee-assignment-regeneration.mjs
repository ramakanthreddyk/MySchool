import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
/** Generate only the new forward owner-guard migration; never rewrite published files. */
export function feeAssignmentRegenerationDDL(){return fs.readFileSync(new URL('./fee-assignment-regeneration.sql',import.meta.url),'utf8');}
if(process.argv[1]===fileURLToPath(import.meta.url))fs.writeFileSync(new URL('./migrations/0044_fee_assignment_regeneration.sql',import.meta.url),feeAssignmentRegenerationDDL(),{flag:'wx'});
