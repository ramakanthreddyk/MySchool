import test from 'node:test';
import assert from 'node:assert/strict';
import {schoolDashboardPermissions} from '../frontend/school-dashboard-permissions.js';

/** Model the two scoped list/view pairs used by the teaching owner. */
function schoolContext(){
 const keys=['assessment.assessments.list','assessment.assessments.view','attendance.attendance_sessions.list','attendance.attendance_sessions.view'];
 return {scope_denials:[],auth_level:'basic',bindings:[{scope_kind:'school',school_id:'north',role_key:'owner',permission_keys:keys.map(k=>k.slice(k.indexOf('.')+1))}],
  capability_grants:keys.map(key=>({key,school_id:null,state:'active'}))};
}

test('Academic owners see assignments and timetable only at their school',()=>{
 const ctx=schoolContext();
 for(const key of ['assignments','timetable']){
  assert.equal(schoolDashboardPermissions(ctx,'north')[key],true);
  assert.equal(schoolDashboardPermissions(ctx,'south')[key],false);
 }
 ctx.bindings[0].role_key='teacher';
 assert.equal(schoolDashboardPermissions(ctx,'north').assignments,false);
});
test('Missing grants, explicit denials and out-of-scope grants prevent schedule fallback',()=>{
 const ctx=schoolContext();
 ctx.scope_denials.push({scope_kind:'school',school_id:'north',permission_keys:['timetable_slots.list']});
 assert.equal(schoolDashboardPermissions(ctx,'north').timetable,false);
 ctx.scope_denials[0].permission_keys=['assessments.view'];
 assert.equal(schoolDashboardPermissions(ctx,'north').assignments,false);
 ctx.scope_denials=[];
 ctx.capability_grants[0].school_id='south';
 assert.equal(schoolDashboardPermissions(ctx,'north').assignments,false);
 ctx.capability_grants.shift();
 assert.equal(schoolDashboardPermissions(ctx,'north').timetable,false);
});
