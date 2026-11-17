import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspaceSetupAvailable} from '../frontend/workspace.js';
import {setupPath} from '../frontend/setup-routing.js';
import {workspacePath,workspaceRoute} from '../frontend/workspace-routing.js';

test('Dashboard routes preserve existing paths and reject untrusted identifiers',()=>{
 const tenant='11111111-1111-4111-8111-111111111111',school='22222222-2222-4222-8222-222222222222';
 assert.equal(workspacePath(tenant),'/tenants/'+tenant+'/workspace');
 assert.equal(workspacePath(tenant,{schoolId:school}),'/tenants/'+tenant+'/workspace?school='+school);
 assert.equal(workspacePath(tenant,{view:'staff',schoolId:school}),'/tenants/'+tenant+'/workspace/staff/'+school);
 assert.equal(workspacePath(tenant,{view:'staff',schoolId:school,panel:'attendance'}),'/tenants/'+tenant+'/workspace/staff/'+school+'?panel=attendance');
 assert.equal(workspaceRoute(workspacePath(tenant,{view:'staff',schoolId:school})).schoolId,school);
 assert.equal(setupPath('students',tenant,{schoolId:school}),'/tenants/'+tenant+'/schools/'+school+'/students');
 assert.equal(setupPath('schools',tenant,{recordId:school}),'/tenants/'+tenant+'/admin/schools/'+school);
 assert.equal(workspacePath('invalid'),null);
 assert.equal(workspacePath(tenant,{view:'staff',schoolId:'invalid'}),null);
 assert.equal(workspacePath(tenant,{view:'staff',schoolId:school,panel:'unknown'}),null);
 assert.equal(setupPath('students',tenant,{schoolId:'invalid'}),null);
});

test('Workspace setup navigation follows enrolment access',()=>{
 const school={id:'11111111-1111-4111-8111-111111111111'};
 const context={
  bindings:[{scope_kind:'school',school_id:school.id,campus_id:null,entity_id:null,max_amount:null,currency:null,permission_keys:['enrolments.list','enrolments.view']}],
  capability_grants:['students.enrolments.list','students.enrolments.view'].map(key=>({key,school_id:school.id,state:'active'})),
  scope_denials:[]
 };
 assert.equal(workspaceSetupAvailable(context,[school]),true);
 assert.equal(workspaceSetupAvailable(context,[school],school.id),true);
 assert.equal(workspaceSetupAvailable({...context,bindings:[]},[school]),false);
});

test('Workspace setup navigation exposes organisation accounting access',()=>{
 const context={
  bindings:[{scope_kind:'organisation',school_id:null,campus_id:null,entity_id:null,max_amount:null,currency:null,permission_keys:['accounting_entities.list','accounting_entities.view']}],
  capability_grants:['tenancy.accounting_entities.list','tenancy.accounting_entities.view'].map(key=>({key,school_id:null,state:'active'})),
  scope_denials:[]
 };
 assert.equal(workspaceSetupAvailable(context,[]),true);
});

test('Workspace setup navigation exposes organization-scoped campus accounting assignments',()=>{
 const school={id:'22222222-2222-4222-8222-222222222222'};
 const context={
  bindings:[{scope_kind:'organisation',school_id:null,campus_id:null,entity_id:null,max_amount:null,currency:null,permission_keys:['campus_accounting_assignments.list','campus_accounting_assignments.view']}],
  capability_grants:['tenancy.campus_accounting_assignments.list','tenancy.campus_accounting_assignments.view'].map(key=>({key,school_id:school.id,state:'active'})),
  scope_denials:[]
 };
 assert.equal(workspaceSetupAvailable(context,[school],school.id),true);
 assert.equal(workspaceSetupAvailable({...context,bindings:[]},[school],school.id),false);
});
