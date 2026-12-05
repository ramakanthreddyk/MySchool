import {dom as make,pageHeader,actionButton} from './ui.js';
import {setupPath} from './setup-routing.js';
import {workspacePath} from './workspace-routing.js';
import {setupAllowed} from './setup.js';

/** Show the school records and authority gates needed before Teacher and Student work can begin. */
export function mountSchoolReadiness({root,client,tenantId,school,context,isCurrent,onSessionEnded}){
 let disposed=false,revision=0,controller=null;
 const heading=pageHeader({title:'School readiness',description:'Complete these steps in order to prepare this school for Teachers and Students.',level:4});
 const summary=make('div',null,{class:'school-readiness-summary'});
 const summaryCount=make('strong','Checking readiness…',{class:'school-readiness-count'});
 const summaryHint=make('span','8 setup checks',{class:'school-readiness-hint'});
 const progress=make('div',null,{class:'school-readiness-progress',role:'progressbar','aria-label':'School readiness progress','aria-valuemin':'0','aria-valuemax':'8','aria-valuenow':'0'});
 const progressFill=make('span',null,{class:'school-readiness-progress-fill'});
 progress.append(progressFill);summary.append(summaryCount,summaryHint,progress);
 const list=make('ol',null,{class:'school-readiness-list','aria-label':'School readiness checklist'});
 const status=make('p',null,{role:'status','aria-live':'polite'});
 const refresh=actionButton({label:'Refresh readiness',variant:'quiet',onClick:load});
 root.append(heading,summary,list,refresh,status);
 /** Route setup actions through the existing guarded setup parser. */
 const setup=table=>table==='schools'?setupPath(table,tenantId,{recordId:school.id}):setupPath(table,tenantId,{schoolId:school.id});
 const staff=workspacePath(tenantId,{view:'users',schoolId:school.id});
 const schedule=workspacePath(tenantId,{view:'staff',schoolId:school.id,panel:'schedule'});
 const ownerNote='Ask an authorised Platform Admin or setup owner to review this school’s permissions, entitlements and required policy. The checklist does not grant access.';
 let readyCount=0;
 /** Present one bounded status without displaying transport or database diagnostics. */
 function step(label,ready,description,href=null,action='Open setup'){
  const item=make('li',null,{class:'school-readiness-step '+(ready?'is-ready':'needs-action')});
  const marker=make('span',ready?'✓':'!',{class:'school-readiness-marker','aria-hidden':'true'});
  const copy=make('div',null,{class:'school-readiness-copy'}),title=make('strong',label),badge=make('span',ready?'Ready':'Needs action',{class:'school-readiness-state'});
  if(ready)readyCount++;
  copy.append(title,badge);
  if(!ready){copy.append(make('p',description));if(href)copy.append(make('a',action,{href,class:'ui-action ui-action--quiet'}));}
  item.append(marker,copy);
  list.append(item);
 }
 /** Treat an access refusal as an authority prerequisite, never as an empty school record. */
 function result(settled){return settled.status==='fulfilled'?settled.value:null;}
 /** Read only through the generated client and discard responses after access or context changes. */
 async function load(){
  if(disposed||!isCurrent())return;
  controller?.abort();controller=new AbortController();const stamp=++revision,signal=controller.signal;
  refresh.disabled=true;status.textContent='Checking school readiness…';summaryCount.textContent='Checking readiness…';summaryHint.textContent='8 setup checks';progress.setAttribute('aria-valuenow','0');progressFill.style.width='0%';list.replaceChildren();readyCount=0;
  /** Avoid requesting data that the current school scope cannot list. */
  const canList=table=>setupAllowed(context,table,'list',{school_id:school.id});
  /** Only request operational lists when the same scoped binding permits them. */
  const canOperate=key=>!(context.scope_denials||[]).some(b=>(b.scope_kind==='organisation'||b.scope_kind==='school'&&b.school_id===school.id)&&b.permission_keys.includes(key))&&(context.bindings||[]).some(b=>(b.scope_kind==='organisation'||b.scope_kind==='school'&&b.school_id===school.id)&&b.permission_keys.includes(key));
  // Teaching reads use the existing assessment and attendance authority, not separate teaching permission keys.
  const canReadTeaching=['assessments.list','assessments.view','attendance_sessions.list','attendance_sessions.view'].every(canOperate);
  const tasks=[
   ()=>setupAllowed(context,'schools','view',{school_id:school.id})?client.setupView(tenantId,'schools',school.id):Promise.resolve(null),
   ()=>canList('academic_years')?client.setupList(tenantId,'academic_years',{school_id:school.id,limit:'25'},{signal}):Promise.resolve(null),
   ()=>canList('grades')?client.setupList(tenantId,'grades',{school_id:school.id,limit:'25'},{signal}):Promise.resolve(null),
   ()=>canList('sections')?client.setupList(tenantId,'sections',{school_id:school.id,limit:'25'},{signal}):Promise.resolve(null),
   ()=>canList('enrolments')?client.setupList(tenantId,'enrolments',{school_id:school.id,limit:'25'},{signal}):Promise.resolve(null),
   ()=>canOperate('role_bindings.view')?client.employeeManagement(tenantId,school.id,{signal}):Promise.resolve(null),
   ()=>canReadTeaching?client.phase1List(tenantId,'teacher_subjects',{schoolId:school.id},{signal}):Promise.resolve(null),
   ()=>canReadTeaching?client.phase1List(tenantId,'teaching_assignments',{schoolId:school.id,limit:'25'},{signal}):Promise.resolve(null),
   ()=>canReadTeaching?client.phase1List(tenantId,'timetable_slots',{schoolId:school.id,limit:'25'},{signal}):Promise.resolve(null)
  ];
  const checks=[];
  for(let i=0;i<tasks.length;i+=3){if(disposed||!isCurrent()||stamp!==revision)return;checks.push(...await Promise.allSettled(tasks.slice(i,i+3).map(task=>task())));}
  if(disposed||!isCurrent()||stamp!==revision)return;
  if(checks.some(check=>check.status==='rejected'&&check.reason?.status===401)){onSessionEnded();return;}
  const [schoolView,years,grades,sections,enrolments,management,subjects,assignments,slots]=checks.map(result);
  /** Read bounded collection responses from the generated client. */
  const items=value=>Array.isArray(value?.items)?value.items:Array.isArray(value?.data)?value.data:[];
  /** Count only operational records rather than Draft historical rows. */
  const active=value=>items(value).filter(item=>item.status==='active');
  const yearReady=active(years).length>0,sectionReady=active(sections).length>0;
  const canActivateYear=context.bindings?.some(binding=>(binding.scope_kind==='organisation'||binding.scope_kind==='school'&&binding.school_id===school.id)&&binding.permission_keys?.includes('academic_years.activate'))&&!context.scope_denials?.some(binding=>(binding.scope_kind==='organisation'||binding.scope_kind==='school'&&binding.school_id===school.id)&&binding.permission_keys?.includes('academic_years.activate'));
  const roleReady=management?.roles?.some(role=>management.selected_role_ids?.includes(role.id)&&role.template_key==='teacher')??false;
  const assignedRole=management?.bindings?.some(binding=>management.roles?.some(role=>role.id===binding.role_id&&role.template_key==='teacher'))??false;
  const assignmentsReady=assignments?.assignment_scope==='school'&&active(assignments).length>0;
  const schoolStatus=schoolView?.record?.status||school.status;
  step('School activation',schoolStatus==='active',schoolStatus==='draft'||schoolStatus==='closing'?'Open the school record to activate it after its campus and Draft year are configured.':ownerNote,setup('schools'),'Open school record','The school is active.');
  step('Academic year',yearReady,years?canActivateYear?'Open the Draft year and activate it after checking its term dates. If this organisation has bound an independent calendar policy, its approval must still be current.':`The year is Draft. An authorised Platform Admin or setup owner must assign academic-year activation authority to the permitted Organisation Admin role. ${ownerNote}`:ownerNote,setup('academic_years'),'Open academic years','An academic year is active.');
  step('Grades and sections',active(grades).length>0&&sectionReady,grades&&sections?yearReady?'Open the Draft section and change its status to Active after checking its grade, campus and capacity.':'Activate the academic year before activating the Draft section.':'A setup owner must make academic structure available before classes can open.',setup('sections'),'Open sections','A grade and section are active.');
  step('Teacher role',roleReady,management?'Select an eligible Teacher role for this school in Manage staff. If none exists, ask a setup owner to provision one.':ownerNote,staff,'Manage staff','An eligible Teacher role is selected for this school.');
  step('Staff access',assignedRole,management?'Issue a staff login, complete its first password change, then assign the selected Teacher role.':ownerNote,staff,'Manage staff','A staff account has the Teacher role.');
  step('Teaching subject and assignment',items(subjects).length>0&&assignmentsReady,subjects&&assignments?items(subjects).length===0?'No active subject exists. Ask a setup owner to provision school subjects and the required teaching setup authority.':'Assign the Teacher to a subject and active section. If this action is unavailable, ask a setup owner to review teaching setup authority.':ownerNote,schedule,'Open teaching assignments','An active subject and teaching assignment exist.');
  step('Enrolled students',active(enrolments).length>0,enrolments?'Register a Student and apply an approved enrolment to an active section.':ownerNote,setup('enrolments'),'Open enrolments','An active enrolment exists.');
  step('Weekly timetable',assignments?.assignment_scope==='school'&&active(slots).length>0,slots?'Add a timetable slot for an active teaching assignment.':ownerNote,schedule,'Open timetable','An active timetable slot exists.');
  summaryCount.textContent=readyCount+' of 8 checks complete';
  summaryHint.textContent=readyCount===8?'Ready for operations':8-readyCount+' need'+(8-readyCount===1?'s':'')+' attention';
  progress.setAttribute('aria-valuenow',String(readyCount));
  progressFill.style.width=(readyCount/8*100)+'%';
  status.textContent=readyCount===8?'School is ready for Teacher and Student operations.':8-readyCount+' setup check'+(8-readyCount===1?' still needs':'s still need')+' attention before Teacher and Student operations.';
  refresh.disabled=false;
 }
 load();
 return()=>{disposed=true;++revision;controller?.abort();root.replaceChildren();};
}
