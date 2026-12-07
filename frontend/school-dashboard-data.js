import {schoolDashboardPermissions} from './school-dashboard-permissions.js';

const collectionLimit=1000;

/** Read list rows from the response shapes used by setup and phase one owners. */
export function responseItems(value){
 if(Array.isArray(value?.items))return value.items;
 if(Array.isArray(value?.data))return value.data;
 if(Array.isArray(value?.data?.items))return value.data.items;
 return [];
}

/** Read every page of a date-scoped Phase 1 collection while retaining its summary metadata. */
export async function readPagedSchoolRows(client,tenantId,resource,query,signal){
 const rows=[];let first;
 while(!signal?.aborted){
  const page=await client.phase1List(tenantId,resource,{...query,limit:'200',...(rows.length?{offset:String(rows.length)}:{})},{signal});
  first??=page;
  rows.push(...page.data);
  if(!page.data.length||rows.length>=page.total||page.data.length<200)return{...first,data:rows};
 }
 signal.throwIfAborted();
}

/** Read a complete bounded setup list and signal when its cap limits an aggregate. */
async function readSetupCollection(client,tenantId,resource,schoolId,signal){
 const items=[];let cursor=null;
 do{
  const page=await client.setupList(tenantId,resource,{limit:'100',school_id:schoolId,...(cursor?{cursor}:{})},{signal});
  items.push(...page.items);cursor=page.next_cursor;
  if(cursor&&items.length>=collectionLimit)return{items,truncated:true};
 }while(cursor);
 return{items,truncated:false};
}

/** Keep permission denial, session expiry, cancellation, and owner failures distinct. */
async function readDashboardSource(allowed,read,onSessionEnded){
 if(!allowed)return{state:'denied'};
 try{return{state:'ready',value:await read()};}
 catch(error){
  if(error.name==='AbortError')return{state:'aborted'};
  if(error.status===401){onSessionEnded?.();return{state:'expired'};}
  if(error.status===403)return{state:'denied'};
  return{state:'error',status:error.status||null};
 }
}

/** Fetch authorized school records using the existing tenant and school owners. */
export async function loadSchoolDashboardData({client,tenantId,context,school,signal,onSessionEnded}){
 const permissions=schoolDashboardPermissions(context,school.id),read=(allowed,fetch)=>readDashboardSource(allowed,fetch,onSessionEnded);
 const assignmentRead=read(permissions.assignments,()=>client.phase1List(tenantId,'teaching_assignments',{schoolId:school.id,limit:'200'},{signal}));
 const [students,grades,sections,enrolments,assignments,teachers,attendance,timetable,assessments]=await Promise.all([
  read(permissions.students,()=>readSetupCollection(client,tenantId,'students',school.id,signal)),
  read(permissions.grades,()=>readSetupCollection(client,tenantId,'grades',school.id,signal)),
  read(permissions.sections,()=>readSetupCollection(client,tenantId,'sections',school.id,signal)),
  read(permissions.enrolments,()=>readSetupCollection(client,tenantId,'enrolments',school.id,signal)),
  assignmentRead,
  assignmentRead.then(result=>read(result.state==='ready'&&result.value.assignment_scope==='school',()=>client.phase1List(tenantId,'teacher_candidates',{schoolId:school.id},{signal}))),
  read(permissions.attendance,()=>readPagedSchoolRows(client,tenantId,'attendance_sessions',{schoolId:school.id,today:'true'},signal)),
  read(permissions.timetable,()=>client.phase1List(tenantId,'timetable_slots',{schoolId:school.id,today:'true',limit:'200'},{signal})),
  read(permissions.assessments,()=>client.phase1List(tenantId,'assessments',{schoolId:school.id,limit:'200'},{signal}))
 ]);
 return{school,students,grades,sections,enrolments,assignments,teachers,attendance,timetable,assessments};
}

/** Calculate today from expected active students, not only the classes that already have registers. */
export function attendanceRate(value){
 const sessions=responseItems(value).filter(session=>session.kind==='daily'&&session.status!=='cancelled'),classes=Array.isArray(value?.classes)?value.classes:[];
 const expected=classes.reduce((total,row)=>total+(row.student_count||0),0),registered=sessions.length;
 const submittedSessions=sessions.filter(session=>['submitted','locked'].includes(session.status));
 const roster=sessions.reduce((total,session)=>total+Math.max(0,session.roster_count||0),0),present=submittedSessions.reduce((total,session)=>total+Math.max(0,session.present_count||0),0);
 const denominator=Math.max(expected,roster);
 if(!denominator)return null;
 const submitted=submittedSessions.length;
 return{present,roster:denominator,expected,registered,submitted,classes:classes.length,percent:Math.round(present/denominator*100)};
}
