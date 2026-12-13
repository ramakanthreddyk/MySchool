import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {featureAudit} from '../scripts/audit-feature-gaps.mjs';
test('Feature audit partitions every planned operation and module without claiming acceptance',()=>{
 const report=featureAudit(),operations=JSON.parse(fs.readFileSync('planning/contracts/operations.json')).operations;
 assert.equal(report.modules.length,24);
 const found=[...report.modules.flatMap(m=>[...m.implemented_operations,...m.missing_operations]),...report.shared_operations.implemented,...report.shared_operations.missing];
 assert.equal(new Set(found).size,found.length);
 assert.deepEqual(found.sort(),operations.map(o=>o.id).sort());
 assert.equal(report.totals.implemented_operations+report.totals.missing_operations,report.totals.target_operations);
 assert.equal(report.modules.find(m=>m.id==='F03').implemented_operations.length,27);
 for(const id of ['enrolments_approve','enrolments_apply','enrolments_end'])assert.ok(report.modules.find(m=>m.id==='F03').implemented_operations.includes(id));
 assert.equal(report.enrolment_lifecycle_evidence.status,'partial_phase_1_workflow');
 assert.ok(report.shared_operations.implemented.includes('guardian_account_renew'));
 for(const id of ['employee_access_context','employee_role_grant','employee_role_revoke'])assert.ok(report.shared_operations.implemented.includes(id));
 for(const id of ['employee_invitation_list','employee_invitation_issue','employee_invitation_revoke','employee_invitation_accept','employee_invitation_own'])assert.ok(report.shared_operations.implemented.includes(id));
 assert.equal(report.development_evidence.employee_invitations.status,'partial_phase_1_workflow');
 for(const table of ['staff_profiles','staff_user_bindings','employee_access_invitations'])assert.ok(report.modules.flatMap(m=>m.installed_tables).includes(table));
 const runtime=JSON.parse(fs.readFileSync('planning/contracts/access-runtime.json'));
 assert.equal(report.totals.installed_tables,runtime.installed_tables.length);
 assert.equal(report.delivery_scope.active.id,'all_24_groups');
 assert.match(report.scope,/24 groups.*Phase 1/);
 assert.equal(report.development_evidence.admin_onboarding.status,'partial_phase_1_workflow');
 assert.match(report.delivery_scope.active.scope,/all 24 target groups.*Phase 1/i);
 assert.equal(report.totals.missing_tables,report.totals.target_tables-report.totals.installed_tables);
 assert.equal(report.totals.missing_operations,report.totals.target_operations-report.totals.implemented_operations);
 assert.equal(report.shared_operations.implemented.includes('portal_children'),true);
 for(const id of ['portal_attendance','portal_results','portal_child_overview'])assert.ok(report.shared_operations.implemented.includes(id));
 for(const table of ['students','guardians','guardian_links','family_students'])assert.ok(report.modules.find(m=>m.id==='F03').installed_tables.includes(table));
 assert.ok(report.modules.find(m=>m.id==='F01').implemented_operations.includes('schools_activate'));
 assert.ok(report.modules.find(m=>m.id==='F04').implemented_operations.includes('academic_years_activate'));
 assert.ok(report.outstanding_tasks.some(t=>t.id==='API.schools_activate'));
 const events=JSON.parse(fs.readFileSync('planning/contracts/events.json')).events;
 // Subject writes use the audit-only owner in academic setup.
 const auditOnly=new Set(['subjects_create','subjects_edit']);
 for(const m of report.modules)for(const id of m.implemented_operations.filter(id=>/_(create|edit)$/.test(id)&&!auditOnly.has(id))){const op=operations.find(o=>o.id===id),action=id.endsWith('_create')?'create':'edit';assert.ok(events.some(e=>e.type===op.module+'.'+op.table+'.'+action+'.v1'),'Missing owner event '+id);}
});
test('Activation backlog pins real owner prerequisites and scheduled execution acceptance',()=>{
 const tasks=JSON.parse(fs.readFileSync('planning/contracts/implementation-tasks.json')).tasks;
 for(const id of ['schools_activate','academic_years_activate']){
  const task=tasks.find(t=>t.id==='API.'+id);
  for(const dependency of ['BASE.objects','DB.terms','DB.policy_versions','DB.workflow_instances','DB.job_runs'])assert.ok(task.depends_on.includes(dependency),id+' missing '+dependency);
  assert.ok(task.acceptance.some(a=>/future effective_on/.test(a)));
  assert.ok(task.acceptance.some(a=>/evidence/i.test(a)));
 }
 assert.ok(tasks.find(t=>t.id==='API.academic_years_activate').depends_on.includes('API.schools_activate'));
 assert.equal(tasks.find(t=>t.id==='API.schools_activate').depends_on.includes('API.academic_years_activate'),false);
});
