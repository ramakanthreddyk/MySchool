import {setupAllowed} from './setup.js';

/** Check a school or organisation binding and apply explicit scope denials. */
export function hasScopedPermission(context,permission,schoolId){
 const matches=binding=>binding.scope_kind==='organisation'||['school','campus'].includes(binding.scope_kind)&&binding.school_id===schoolId;
 const denied=(context.scope_denials||[]).some(binding=>matches(binding)&&binding.permission_keys.includes(permission));
 return !denied&&(context.bindings||[]).some(binding=>matches(binding)&&binding.permission_keys.includes(permission));
}

/** Resolve the exact read capabilities used to fetch one school's dashboard data. */
export function schoolDashboardPermissions(context,schoolId){
 const resource={school_id:schoolId};
 return{
  students:setupAllowed(context,'students','list',resource,true),
  grades:setupAllowed(context,'grades','list',resource),
  sections:setupAllowed(context,'sections','list',resource),
  enrolments:setupAllowed(context,'enrolments','list',resource),
  assignments:hasScopedPermission(context,'teaching_assignments.list',schoolId),
  attendance:hasScopedPermission(context,'attendance_sessions.list',schoolId),
  timetable:hasScopedPermission(context,'timetable_slots.list',schoolId),
  assessments:hasScopedPermission(context,'assessments.list',schoolId)
 };
}
