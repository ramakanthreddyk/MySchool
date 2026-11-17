import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {sourceManifest,assertUnchanged} from '../scripts/source-manifest.mjs';
test('Checkpoint rejects untested source/contract changes and validates task IDs before running tests',()=>{
 const snapshot=sourceManifest();assert.ok(snapshot['database/migrations/0011_student_owner.sql']);assert.ok(snapshot['planning/contracts/openapi.json']);assert.ok(snapshot['planning/contracts/Validate-Delivery-Plan.cjs']);assert.ok(snapshot['package.json']);
 assert.doesNotThrow(()=>assertUnchanged(snapshot,{...snapshot}));
 assert.throws(()=>assertUnchanged(snapshot,{...snapshot,'backend/setup/activation.mjs':'changed'}),/Source changed.*activation/);
 assert.throws(()=>assertUnchanged(snapshot,{...snapshot,'backend/untested.mjs':'new'}),/Source changed.*untested/);
 const child=spawnSync(process.execPath,['scripts/record-checkpoint.mjs','invalid-task-fixture','Fixture reviewer','UI.F01_schools'],{encoding:'utf8'});assert.notEqual(child.status,0);assert.match(child.stderr,/Unknown task UI.F01_schools/);
});
