import fs from 'node:fs';
import {compile} from './generate.mjs';

export const communicationTables=['notices','audience_snapshots','message_jobs','message_deliveries','acknowledgements'];
export function communicationDDL(){
 return '-- Phase 2 communications storage. Private until owner authority, publication and recipient checks are released.\n'+compile(communicationTables,{existing:['organisations','schools','workflow_instances','guardian_contacts','tenant_memberships']});
}
if(process.argv[1]?.endsWith('generate-communication-foundation.mjs')){
 fs.writeFileSync(new URL('./migrations/0036_communication_foundation.sql',import.meta.url),communicationDDL(),{flag:'wx'});
}
