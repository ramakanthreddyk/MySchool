import {dom as make,pageHeader,actionButton} from './ui.js';
import {readScheduleRows,responseItems} from './school-dashboard-data.js';
import {setupPath} from './setup-routing.js';
import {workspacePath} from './workspace-routing.js';
import {setupAllowed} from './setup.js';

/** Show the school records and authority gates needed before Teacher and Student work can begin. */
export function mountSchoolReadiness({root,client,tenantId,school,context,isCurrent,onSessionEnded}){
 let disposed=false,revision=0,controller=null;
 const heading=pageHeader({title:'School readiness',description:'Check what is ready and see which steps still need attention.',level:4});
 const summary=make('div',null,{class:'school-readiness-summary'});
 const summaryCount=make('strong','Checking readiness…',{class:'school-readiness-count'});
 const summaryHint=make('span','8 setup checks',{class:'school-readiness-hint'});
 const progress=make('div',null,{class:'school-readiness-progress',role:'progressbar','aria-label':'School readiness progress','aria-valuemin':'0','aria-valuemax':'8','aria-valuenow':'0'});
 const progressFill=make('span',null,{class:'school-readiness-progress-fill'});
 progress.append(progressFill);summary.append(summaryCount,summaryHint,progress);
 const list=make('ol',null,{class:'school-readiness-list','aria-label':'School readiness checklist'});
 const status=make('p',null,{role:'status','aria-live':'polite'});
 const refresh=actionButton({label:'Refresh readiness',iconName:'Refresh',variant:'quiet',onClick:load});
 const filter=actionButton({label:'Hide completed checks',variant:'quiet',onClick:()=>{
  const compact=list.classList.toggle('pending-only');
  filter.querySelector('span').textContent=compact?'Show all checks':'Hide completed checks';
 }});
 filter.hidden=true;
 root.append(heading,summary,filter,list,refresh,status);
 /** Route setup actions through the existing guarded setup parser. */
 const setup=table=>table==='schools'?setupPath(table,tenantId,{recordId:school.id}):setupPath(table,tenantId,{schoolId:school.id});
 const staff=workspacePath(tenantId,{view:'users',schoolId:school.id});
 const schedule=workspacePath(tenantId,{view:'staff',schoolId:school.id,panel:'schedule'});
 let readyCount=0,restricted=0,failed=0;
 /** An unavailable check is not evidence of missing setup. */
 function step(label,ready,description,href,action,dependencies,accessHint,limited=false){
  const unavailable=dependencies.filter(check=>check.status==='rejected'||check.value==null);
  const error=unavailable.some(check=>check.status==='rejected'&&![403,404].includes(check.reason?.status));
  const unknown=error||limited||unavailable.length>0;
  const state=error?'Check failed':unknown?'Access needed':ready?'Ready':'Needs action';
  const item=make('li',null,{class:'school-readiness-step '+(unknown?'unverified':ready?'is-ready':'needs-action')});
  const marker=make('span',unknown?'?':ready?'✓':'!',{class:'school-readiness-marker','aria-hidden':'true'});
  const copy=make('div',null,{class:'school-readiness-copy'});
  copy.append(make('strong',label),make('span',state,{class:'school-readiness-state'}));
  if(unknown){
   if(error)failed++;else restricted++;
   copy.append(make('p',error?'Could not load this check. Select Refresh readiness to try again.':accessHint));
  }else if(ready)readyCount++;
  else{
   copy.append(make('p',description));
   if(href)copy.append(make('a',action,{href,class:'ui-action ui-action--quiet'}));
  }
  item.append(marker,copy);list.append(item);
 }
 /** Treat an access refusal as an authority prerequisite, never as an empty school record. */
 function result(settled){return settled.status==='fulfilled'?settled.value:null;}
 /** Read only through the generated client and discard responses after access or context changes. */
 async function load(){
  if(disposed||!isCurrent())return;
  controller?.abort();controller=new AbortController();const stamp=++revision,signal=controller.signal;
  filter.disabled=true;refresh.disabled=true;status.textContent='Checking school readiness…';summaryCount.textContent='Checking readiness…';summaryHint.textContent='8 setup checks';progress.setAttribute('aria-valuenow','0');progressFill.style.width='0%';list.replaceChildren();readyCount=restricted=failed=0;
  /** Avoid requesting data that the current school scope cannot list. */
  const canList=table=>setupAllowed(context,table,'list',{school_id:school.id});
  /** Only request operational lists when the same scoped binding permits them. */
  const canOperate=key=>!(context.scope_denials||[]).some(b=>(b.scope_kind==='organisation'||b.scope_kind==='school'&&b.school_id===school.id)&&b.permission_keys.includes(key))&&(context.bindings||[]).some(b=>(b.scope_kind==='organisation'||b.scope_kind==='school'&&b.school_id===school.id)&&b.permission_keys.includes(key));
  // Teaching reads use the existing assessment and attendance authority, not separate teaching permission keys.
  const canReadTeaching=['assessments.list','assessments.view','attendance_sessions.list','attendance_sessions.view'].every(canOperate);
  const tasks=[
   ()=>setupAllowed(context,'schools','view',{school_id:school.id})?client.setupView(tenantId,'schools',school.id):Promise.resolve(null),
   ()=>canList('academic_years')?client.setupList(tenantId,'academic_years',{school_id:school.id,status:'active',limit:'1'},{signal}):Promise.resolve(null),
   ()=>canList('grades')?client.setupList(tenantId,'grades',{school_id:school.id,status:'active',limit:'1'},{signal}):Promise.resolve(null),
   ()=>canList('sections')?client.setupList(tenantId,'sections',{school_id:school.id,status:'active',limit:'1'},{signal}):Promise.resolve(null),
   ()=>canList('enrolments')?client.setupList(tenantId,'enrolments',{school_id:school.id,status:'active',limit:'1'},{signal}):Promise.resolve(null),
   ()=>canOperate('role_bindings.view')?client.employeeManagement(tenantId,school.id,{signal}):Promise.resolve(null),
   ()=>canReadTeaching?client.phase1List(tenantId,'teacher_subjects',{schoolId:school.id},{signal}):Promise.resolve(null),
   ()=>canReadTeaching?readScheduleRows(client,tenantId,'teaching_assignments',{schoolId:school.id},signal):Promise.resolve(null),
   ()=>canReadTeaching?readScheduleRows(client,tenantId,'timetable_slots',{schoolId:school.id},signal):Promise.resolve(null)
  ];
  const checks=[];
  for(let i=0;i<tasks.length;i+=3){if(disposed||!isCurrent()||stamp!==revision)return;checks.push(...await Promise.allSettled(tasks.slice(i,i+3).map(task=>task())));}
  if(disposed||!isCurrent()||stamp!==revision)return;
  if(checks.some(check=>check.status==='rejected'&&check.reason?.status===401)){onSessionEnded();return;}
  const [schoolView,years,grades,sections,enrolments,management,subjects,assignments,slots]=checks.map(result);
  /** Read bounded collection responses from the generated client. */
  const items=responseItems;
  /** Count only operational records rather than Draft historical rows. */
  const active=value=>items(value).filter(item=>item.status==='active');
  const yearReady=active(years).length>0,sectionReady=active(sections).length>0;
  const canActivateYear=context.bindings?.some(binding=>(binding.scope_kind==='organisation'||binding.scope_kind==='school'&&binding.school_id===school.id)&&binding.permission_keys?.includes('academic_years.activate'))&&!context.scope_denials?.some(binding=>(binding.scope_kind==='organisation'||binding.scope_kind==='school'&&binding.school_id===school.id)&&binding.permission_keys?.includes('academic_years.activate'));
  const roleReady=management?.roles?.some(role=>management.selected_role_ids?.includes(role.id)&&role.template_key==='teacher')??false;
  const assignedRole=management?.bindings?.some(binding=>management.roles?.some(role=>role.id===binding.role_id&&role.template_key==='teacher'))??false;
  const assignmentsReady=assignments?.assignment_scope==='school'&&active(assignments).length>0;
  const schoolStatus=schoolView?.record?.status||school.status;
  const limited=assignments!=null&&assignments.assignment_scope!=='school';
  step('School activation',schoolStatus==='active','Check the campus and academic year before activating the school.',setup('schools'),'Open school record',
   schoolStatus==='active'?[]:[checks[0]],'Ask the organisation owner to confirm the school is active.');
  step('Academic year',yearReady,canActivateYear?'Create or open a year, check its term dates and activate it.':'Ask an authorised administrator to activate the year.',
   setup('academic_years'),'Open academic years',[checks[1]],'Ask the calendar administrator to confirm the active year.');
  const gradeReady=active(grades).length>0;
  step('Grades and sections',gradeReady&&sectionReady,!gradeReady?'Add or activate a grade before creating a section.':yearReady?'Check the grade, campus and capacity, then activate the section.':'Check the academic year before activating the section.',
   gradeReady?setup('sections'):setup('grades'),gradeReady?'Open sections':'Open grades',[checks[2],checks[3]],'Ask the academic administrator to check grades and sections.');
  step('Teacher role',roleReady,'Select a teacher role for this school.',staff,'Manage staff',[checks[5]],'Ask the staff administrator to confirm which teacher role this school uses.');
  step('Staff access',assignedRole,'Assign the teacher role to a staff account.',staff,'Manage staff',[checks[5]],'Ask the staff administrator to check whether a teacher has access.');
  step('Teaching subject and assignment',items(subjects).length>0&&assignmentsReady,items(subjects).length?'Assign a teacher to a subject and an active section.':'Set up a subject before assigning a teacher.',
   schedule,'Open teaching assignments',[checks[6],checks[7]],'Ask the timetable administrator to confirm teaching assignments for the whole school.',limited);
  step('Enrolled students',active(enrolments).length>0,'Apply an approved enrolment to an active section.',setup('enrolments'),'Open enrolments',
   [checks[4]],'Ask the registrar to check for active enrolments.');
  step('Weekly timetable',assignmentsReady&&active(slots).length>0,assignmentsReady?'Add a lesson for an active teaching assignment.':'Assign a teacher before adding weekly lessons.',
   schedule,'Open timetable',[checks[7],checks[8]],'Ask the timetable administrator to check weekly lessons for the whole school.',limited);
  const outstanding=8-readyCount-restricted-failed;
  summaryCount.textContent=readyCount+' of 8 checks confirmed';
  summaryHint.textContent=[outstanding&&outstanding+(outstanding===1?' needs action':' need action'),restricted&&restricted+(restricted===1?' requires access':' require access'),failed&&failed+' failed'].filter(Boolean).join(' · ')||'Ready for classes';
  progress.setAttribute('aria-valuenow',String(readyCount));
  progress.setAttribute('aria-valuetext',summaryCount.textContent);
  progressFill.style.width=(readyCount/8*100)+'%';
  status.textContent=failed?'Refresh readiness to retry failed checks.':restricted?'Checks you cannot view may already be complete.':readyCount===8?'School setup is complete.':'';
  filter.disabled=false;
  filter.hidden=readyCount===0||readyCount===8;
  if(filter.hidden){list.classList.remove('pending-only');filter.querySelector('span').textContent='Hide completed checks';}
  refresh.disabled=false;
 }
 load();
 return()=>{disposed=true;++revision;controller?.abort();root.replaceChildren();};
}
