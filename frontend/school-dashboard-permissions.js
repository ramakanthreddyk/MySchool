import {setupAllowed} from './setup.js';

/** Check a school or organisation binding and apply explicit scope denials. */
export function hasScopedPermission(context,permission,schoolId){
 const matches=binding=>binding.scope_kind==='organisation'||['school','campus'].includes(binding.scope_kind)&&binding.school_id===schoolId;
 const denied=(context.scope_denials||[]).some(binding=>matches(binding)&&binding.permission_keys.includes(permission));
 return !denied&&(context.bindings||[]).some(binding=>matches(binding)&&binding.permission_keys.includes(permission));
}

// The teaching API also authorises academic administrators through both lists.
/** Mirror the school-wide read conditions without treating teacher bindings as admin grants. */
function academicScheduleRead(context,schoolId){
 const admin={...context,bindings:context.bindings.filter(b=>b.role_key!=='teacher'&&
  (b.scope_kind==='organisation'||b.scope_kind==='school'&&b.school_id===schoolId))};
 return ['assessment.assessments','attendance.attendance_sessions'].every(resource=>
  ['list','view'].every(action=>hasScopedPermission(admin,resource.split('.')[1]+'.'+action,schoolId)&&
   context.capability_grants.some(g=>g.key===resource+'.'+action&&(g.school_id===null||g.school_id===schoolId)&&['active','trial','grace'].includes(g.state))));
}

/** Resolve the exact read capabilities used to fetch one school's dashboard data. */
export function schoolDashboardPermissions(context,schoolId){
 const resource={school_id:schoolId};
 const academic=academicScheduleRead(context,schoolId);
 // Existing explicit schedule denials must win over the academic fallback.
 const schedule=key=>hasScopedPermission(context,key,schoolId)||(academic&&!context.scope_denials.some(b=>
  (b.scope_kind==='organisation'||b.school_id===schoolId)&&b.permission_keys.includes(key)));
 return{
  students:setupAllowed(context,'students','list',resource,true),
  grades:setupAllowed(context,'grades','list',resource),
  sections:setupAllowed(context,'sections','list',resource),
  enrolments:setupAllowed(context,'enrolments','list',resource),
  assignments:schedule('teaching_assignments.list'),
  attendance:hasScopedPermission(context,'attendance_sessions.list',schoolId),
  timetable:schedule('timetable_slots.list'),
  assessments:hasScopedPermission(context,'assessments.list',schoolId)
 };
}
