import {hasScopedPermission,schoolDashboardPermissions} from './school-dashboard-permissions.js';

const collectionLimit=1000;

/** Read list rows from the response shapes used by setup and phase one owners. */
export function responseItems(value){
 if(Array.isArray(value?.items))return value.items;
 if(Array.isArray(value?.data))return value.data;
 if(Array.isArray(value?.data?.items))return value.data.items;
 return [];
}

/** Follow the schedule owners' ID cursors without combining different assignment scopes. */
export async function readScheduleRows(client,tenantId,resource,query,signal,{teacherOnly=false}={}){
 const key=resource==='teaching_assignments'?'items':'data';
 const rows=[];
 let first,afterId='start';
 while(true){
  signal?.throwIfAborted();
  const page=await client.phase1List(tenantId,resource,{...query,limit:'200',afterId},{signal});
  signal?.throwIfAborted();
  first??=page;
  if(first.assignment_scope!==page.assignment_scope)throw Error('Assignment scope changed during loading.');
  // Teacher-specific controls need only the scope when the caller manages the school.
  if(teacherOnly&&page.assignment_scope==='school')return{...page,items:[]};
  const batch=page[key];
  for(const row of batch){
   if(!row.id||(afterId!=='start'&&row.id<=afterId))throw Error('The timetable page did not advance.');
   afterId=row.id;
   rows.push(row);
  }
  if(batch.length<200)break;
 }
 if(teacherOnly){
  rows.sort((a,b)=>a.section_name.localeCompare(b.section_name,undefined,{numeric:true})||a.subject_name.localeCompare(b.subject_name));
 }
 return{...first,[key]:rows};
}

/** Keep today's preview chronological even though the cursor is ordered by slot ID. */
async function timetableOverview(client,tenantId,schoolId,signal,teacher){
 const query={schoolId,today:'true'};
 if(!teacher)return client.phase1List(tenantId,'timetable_slots',{...query,limit:'5'},{signal});
 const result=await readScheduleRows(client,tenantId,'timetable_slots',query,signal);
 result.data.sort((a,b)=>a.start_minute-b.start_minute||a.end_minute-b.end_minute);
 return result;
}

/** Keep dashboard counts independent of the number of published assessments in the school. */
async function assessmentSummary(client,tenantId,schoolId,context,signal){
 /** The dashboard needs three examples and the server's full count for each status. */
 async function summary(status){
  const {data,total}=await client.phase1List(tenantId,'assessments',{schoolId,status,limit:'3'},{signal});
  return{data,total};
 }
 const [draft,reviewed]=await Promise.all([
  summary('draft'),
  hasScopedPermission(context,'assessments.publish',schoolId)?summary('reviewed'):null
 ]);
 return{draft,reviewed};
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
 const assignmentRead=read(permissions.assignments,()=>readScheduleRows(client,tenantId,'teaching_assignments',{schoolId:school.id},signal,{teacherOnly:true}));
 const [students,grades,sections,enrolments,assignments,teachers,attendance,timetable,assessments]=await Promise.all([
  read(permissions.students,()=>readSetupCollection(client,tenantId,'students',school.id,signal)),
  read(permissions.grades,()=>readSetupCollection(client,tenantId,'grades',school.id,signal)),
  read(permissions.sections,()=>readSetupCollection(client,tenantId,'sections',school.id,signal)),
  read(permissions.enrolments,()=>readSetupCollection(client,tenantId,'enrolments',school.id,signal)),
  assignmentRead,
  assignmentRead.then(result=>read(result.state==='ready'&&result.value.assignment_scope==='school',()=>client.phase1List(tenantId,'teacher_candidates',{schoolId:school.id},{signal}))),
  read(permissions.attendance,()=>readPagedSchoolRows(client,tenantId,'attendance_sessions',{schoolId:school.id,today:'true'},signal)),
  assignmentRead.then(result=>read(permissions.timetable,()=>timetableOverview(client,tenantId,school.id,signal,result.value?.assignment_scope==='teacher'))),
  read(permissions.assessments,()=>assessmentSummary(client,tenantId,school.id,context,signal))
 ]);
 return{school,students,grades,sections,enrolments,assignments,teachers,attendance,timetable,assessments};
}

/** Count submitted marks like student reports. Unsubmitted classes affect coverage only. */
export function attendanceRate(value){
 const sessions=responseItems(value).filter(session=>session.kind==='daily'&&session.status!=='cancelled');
 const classes=new Set((value?.classes||[]).filter(row=>row.student_count>0).map(row=>row.id));
 let present=0,absent=0,submitted=0;
 for(const session of sessions){
  classes.add(session.section_id);
  if(!['submitted','locked'].includes(session.status))continue;
  submitted++;
  present+=(session.present_count||0)+(session.late_count||0);
  absent+=session.absent_count||0;
 }
 if(!classes.size)return null;
 const roster=present+absent;
 return{present,roster,registered:sessions.length,submitted,classes:classes.size,truncated:!!value.classes_truncated,
  percent:roster?Math.round(present/roster*100):null};
}

/** Distinguish a genuine zero from an open register or a day of authorised leave. */
export function attendanceLabel(rate){
 if(!rate?.registered)return 'Not taken';
 if(!rate.submitted)return 'In progress';
 return rate.roster?Math.round(rate.present/rate.roster*100)+'%':'No eligible marks';
}
