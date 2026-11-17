import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
/** Generate only a new forward helper migration; existing published migrations are never overwritten. */
export function enrolmentLifecycleDDL(){return fs.readFileSync(new URL('./enrolment-lifecycle.sql',import.meta.url),'utf8');}
if(process.argv[1]===fileURLToPath(import.meta.url))fs.writeFileSync(new URL('./migrations/0042_enrolment_lifecycle.sql',import.meta.url),enrolmentLifecycleDDL(),{flag:'wx'});
