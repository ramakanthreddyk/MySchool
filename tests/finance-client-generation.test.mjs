import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,copyFileSync,symlinkSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {identityRoutes} from '../frontend/api-routes.js';

// Run the real generator away from the checkout so a test cannot overwrite local work.
test('Regeneration preserves fee routes, private drafts, credit history and academic reports',t=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const work=mkdtempSync(join(tmpdir(),'myschool-client-'));
 t.after(()=>rmSync(work,{recursive:true,force:true}));
 for(const dir of ['backend','planning'])symlinkSync(join(root,dir),join(work,dir),'junction');
 for(const dir of ['scripts','frontend'])mkdirSync(join(work,dir));
 const script='scripts/generate-identity-client.mjs';
 copyFileSync(join(root,script),join(work,script));
 for(let run=0;run<2;run++){
  execFileSync(process.execPath,[join(work,script)],{cwd:work});
  for(const file of ['api-types.d.ts','api-routes.js','setup-fields.js','setup-meta.js']){
   const output=join('frontend',file);
   assert.ok(readFileSync(join(work,output)).equals(readFileSync(join(root,output))),output+' differs from generated output');
  }
 }
 const types=readFileSync(join(work,'frontend/api-types.d.ts'),'utf8');
 const names=Array.from(types.matchAll(/^export type (\w+)/gm),match=>match[1]);
 assert.equal(new Set(names).size,names.length);
 for(const name of ['PaymentDraft','PaymentDraftList','CreditTransfer','CreditReversal','CreditRefund'])assert.ok(names.includes(name));
 assert.match(types,/Phase1FeeStatement = .*"draft"\?: PaymentDraft/);
 assert.match(types,/Phase1Charge = .*"state": .*"credit".*"credit"\?: string/);
 assert.match(types,/Phase1PaymentInput = .*"draft_revision"\?: string/);
 assert.match(types,/portalResults.*historical\?:FamilyHistory/);
 assert.match(types,/schoolHistory\(/);
 for(const action of ['save-draft','discard-draft','apply-credit','reverse-credit','refund']){
  const draft=action.endsWith('draft');
  const key=(draft?'fee_payments_':'student_charges_')+action.replaceAll('-','_');
  assert.deepEqual(identityRoutes[key],{method:'POST',path:'/api/v1/tenants/{tenantId}/'+(draft?'fee-payments':'student-charges/{id}')+'/commands/'+action});
 }
});
