import {dom as make,emptyState,infoCard,icon,sectionLabel,schoolClassLabel,tidyClassLabel} from './ui.js';
import {setupAllowed} from './setup.js';
import {setupPath} from './setup-routing.js';
import {workspacePath} from './workspace-routing.js';
import {attendanceRate,attendanceLabel,loadSchoolDashboardData,responseItems} from './school-dashboard-data.js';
import {hasScopedPermission} from './school-dashboard-permissions.js';
import {createDashboardRequestState} from './school-dashboard-state.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Format a count with the singular or plural noun so "1 student" and "2 students" both read correctly. */
function countLabel(count,singular,plural){return count.toLocaleString()+' '+(count===1?singular:plural);}

/** Add a semantic colored glyph to a metric without changing its real value or description. */
function metricCard({title,value,description,iconName,tone='blue'}){
 const card=infoCard({title,value,description,className:'dashboard-metric'});
 const glyph=make('span',null,{class:'dashboard-metric-icon dashboard-metric-icon--'+tone,'aria-hidden':'true'});glyph.append(icon(iconName));card.prepend(glyph);return card;
}

/** Mount the selected-school dashboard with records returned by existing scoped owners. */
export function mountSchoolDashboard({root,client,tenantId,initialSchoolId=null,schools=[],context,isCurrent,onSessionEnded}){
 let disposed=false;
 const safeSchools=(Array.isArray(schools)?schools:[]).filter(school=>school&&uuid.test(school.id||'')&&typeof school.name==='string'&&school.name.trim());
 const requests=createDashboardRequestState(isCurrent);
 const querySchool=new URLSearchParams(location.search).get('school')||initialSchoolId||'';
 const selectedSchoolId=safeSchools.some(school=>school.id===querySchool)?querySchool:safeSchools.length===1?safeSchools[0].id:'';
 const status=make('p',null,{class:'dashboard-load-status',role:'status','aria-live':'polite'});
 const retry=make('button','Retry',{type:'button',class:'dashboard-retry',hidden:true});
 const metrics=make('div',null,{class:'dashboard-metrics','aria-label':'Operational summary'});
 const quickActions=make('section',null,{class:'dashboard-quick-actions','aria-labelledby':'dashboard-quick-title'});
 const classSection=make('section',null,{class:'dashboard-class-section','aria-labelledby':'dashboard-class-title'});
 const schoolSection=make('section',null,{class:'dashboard-schools-section','aria-labelledby':'dashboard-schools-title'});
 const detailPanels=make('div',null,{class:'dashboard-detail-panels'});
 const overviewEmpty=make('div',null,{class:'dashboard-overview-empty'});
 root.replaceChildren(metrics,status,retry,quickActions,classSection,schoolSection,detailPanels,overviewEmpty);

 /** Group authorised active sections by class with current enrolments and today's registers. */
 function renderClassOverview(rows){
  classSection.hidden=false;classSection.className='dashboard-class-section dashboard-section';
  classSection.replaceChildren();
  if(rows.length!==1){classSection.hidden=true;return;}
  const row=rows[0];
  if(row.sections.state==='denied'){classSection.hidden=true;return;}
  const header=make('div',null,{class:'dashboard-class-header'}),heading=make('div');
  heading.append(make('h2','Class overview',{id:'dashboard-class-title'}),make('p','Active sections, students and today\'s attendance'));
  header.append(icon('Classes'),heading);classSection.append(header);
  if(row.sections.state==='error'){
    classSection.append(emptyState({title:'Classes could not be loaded',description:'Retry to reload the class overview.'}));
    return;
  }
  const currentClassIds=Array.isArray(row.attendance?.value?.classes)?new Set(row.attendance.value.classes.map(item=>item.id)):null;
  const sections=responseItems(row.sections.value).filter(section=>section.status==='active'&&(!currentClassIds||currentClassIds.has(section.id)));
  if(!sections.length){
    classSection.append(emptyState({title:'No active classes',description:'Active classes will appear here when configured for this school.'}));
    return;
  }
  const enrolments=row.enrolments.state==='ready'?responseItems(row.enrolments.value):null;
  const grades=row.grades.state==='ready'?new Map(responseItems(row.grades.value).map(grade=>[grade.id,grade.name])):new Map();
  const sessions=row.attendance.state==='ready'?responseItems(row.attendance.value):null;
  const studentsPath=setupAllowed(context,'students','list',{school_id:row.school.id},true)?setupPath('students',tenantId,{schoolId:row.school.id}):null;
  const groups=new Map();
  for(const section of sections){
   const gradeName=grades.get(section.grade_id)||'Class name unavailable';
   if(!groups.has(gradeName))groups.set(gradeName,[]);
   groups.get(gradeName).push(section);
  }
  const grid=make('div',null,{class:'dashboard-grade-grid'});
  const entries=[];
  for(const [gradeName,gradeSections] of [...groups].sort(([a],[b])=>a.localeCompare(b,undefined,{numeric:true}))){
   const card=make('section',null,{class:'dashboard-grade-card','aria-label':gradeName});
   const cardHead=make('div',null,{class:'dashboard-grade-card-header'});
   cardHead.append(make('h3',gradeName),make('span',countLabel(gradeSections.length,'section','sections')));
   card.append(cardHead);
   const list=make('ul',null,{class:'dashboard-grade-sections'}),names=new Map();
   for(const section of gradeSections.sort((a,b)=>(a.name||'').localeCompare(b.name||'',undefined,{numeric:true}))){
    const sectionName=section.name||section.label||'Unnamed',sameName=(names.get(sectionName)||0)+1;
    names.set(sectionName,sameName);
    const item=make('li'),copy=make('div',null,{class:'dashboard-grade-section-name'});
    const rosterPath=studentsPath&&uuid.test(section.id||'')?studentsPath+'?section_id='+encodeURIComponent(section.id):null;
    copy.append(rosterPath?make('a',sectionLabel(sectionName),{href:rosterPath,'aria-label':'View students in '+schoolClassLabel(gradeName,sectionName)}):make('strong',sectionLabel(sectionName)));
    if(sameName>1)copy.append(make('small','Another active section has this name.'));
    item.append(copy);
    if(enrolments){const count=new Set(enrolments.filter(enrolment=>enrolment.status==='active'&&enrolment.section_id===section.id).map(enrolment=>enrolment.student_id)).size;item.append(make('span',countLabel(count,'student','students'),{class:'dashboard-grade-students'}));}
    if(sessions){const sectionSessions=sessions.filter(session=>session.section_id===section.id),rate=attendanceRate({data:sectionSessions});item.append(make('span',rate?.roster?attendanceLabel(rate)+' attended ('+rate.present+'/'+rate.roster+')':attendanceLabel(rate),{class:'dashboard-grade-attendance'}));}
    entries.push({item,card,label:(gradeName+' '+sectionLabel(sectionName)).toLowerCase()});
    list.append(item);
   }
   card.append(list);grid.append(card);
  }
  if(entries.length>4){
   const search=make('input',null,{type:'search',placeholder:'Find a class or section','aria-label':'Find a class or section'});
   const count=make('span','',{role:'status'});
   const filters=make('div',null,{class:'dashboard-class-search'});
   filters.append(search,count);
   search.addEventListener('input',()=>{
    const words=search.value.trim().toLowerCase().split(/\s+/);
    const visible=new Set();
    let matches=0;
    for(const {item,card,label} of entries){
     item.hidden=!words.every(word=>label.includes(word));
     if(!item.hidden){visible.add(card);matches++;}
    }
    for(const card of grid.children)card.hidden=!visible.has(card);
    count.textContent=!search.value.trim()?'':matches?countLabel(matches,'section','sections'):'No matching sections';
   });
   classSection.append(filters);
  }
  classSection.append(grid);
  const missing=[];
  if(row.grades.state==='denied')missing.push('Class names are unavailable with your current access');else if(row.grades.state==='error')missing.push('Class names could not be loaded; retry to see class numbers');else if(groups.has('Class name unavailable'))missing.push('Some sections have no available class name');
  if(row.enrolments.state==='denied')missing.push('student enrolments are not included in your access');else if(row.enrolments.state==='error')missing.push('student enrolments could not be loaded');
  if(row.attendance.state==='denied')missing.push('attendance records are not included in your access');else if(row.attendance.state==='error')missing.push('attendance records could not be loaded');
  if(missing.length){
    const warningMsg=make('p',missing.join('; ')+'.',{class:'dashboard-section-note'});
    classSection.append(warningMsg);
  }
 }

 /** Render school-level actions through route builders only when the access context allows them. */
 function renderQuickActions(row){
  quickActions.hidden=false;quickActions.className='dashboard-quick-actions dashboard-section';
  quickActions.replaceChildren();
  if(!row){quickActions.hidden=true;return;}
  
  const header=make('div',null,{class:'dashboard-section-header'});
  const headerTitle=make('h2','Quick actions',{id:'dashboard-quick-title',class:'dashboard-section-title'});
  header.append(headerTitle);
  quickActions.append(header);
  
  const links=make('div',null,{class:'dashboard-action-list ui-task-grid','aria-label':'Available school actions'}),schoolId=row.school.id;
  /** Add one icon-led quick action without changing its permission or destination. */
  const addAction=(label,href,iconName,primary=false)=>{
   const action=make('a',null,{href,class:primary?'btn--primary':'btn--secondary'});
   action.append(icon(iconName),make('span',label));
   if(primary)links.insertBefore(action,links.querySelector('.btn--secondary'));
   else links.append(action);
  };
  const studentPath=setupPath('students',tenantId,{schoolId});
  if(studentPath&&setupAllowed(context,'students','create',{school_id:schoolId},true)){
    addAction('Add student',studentPath+'/new','Students',true);
    if(setupAllowed(context,'students','list',{school_id:schoolId},true)){
     addAction('Import students',studentPath+'?task=import','Students');
     addAction('My batch history',studentPath+'?task=history','Check');
    }
  }
  const schoolOperations=workspacePath(tenantId,{view:'staff',schoolId});
  if(schoolOperations){
   if(hasScopedPermission(context,'attendance_sessions.generate',schoolId)||hasScopedPermission(context,'attendance_sessions.list',schoolId)){
     addAction('Take attendance',workspacePath(tenantId,{view:'staff',schoolId,panel:'attendance'}),'Attendance',true);
   }
   if(hasScopedPermission(context,'assessments.enter-results',schoolId)||hasScopedPermission(context,'assessments.create',schoolId)){
     addAction('Enter marks',workspacePath(tenantId,{view:'staff',schoolId,panel:'assessments'}),'Exams',true);
   }
   if(hasScopedPermission(context,'assessments.review',schoolId)||hasScopedPermission(context,'assessments.publish',schoolId)){
     addAction('Review results',workspacePath(tenantId,{view:'staff',schoolId,panel:'assessments'}),'Check');
   }
   if(hasScopedPermission(context,'teaching_assignments.list',schoolId)||hasScopedPermission(context,'timetable_slots.list',schoolId)){
     addAction('View timetable',workspacePath(tenantId,{view:'staff',schoolId,panel:'schedule'}),'Timetable');
   }
  }
  const classesPath=setupPath('grades',tenantId,{schoolId});
  if(classesPath&&setupAllowed(context,'grades','list',{school_id:schoolId}))addAction('Manage classes',classesPath,'Classes');
  if(hasScopedPermission(context,'fee_items.list',schoolId)||hasScopedPermission(context,'student_charges.list',schoolId))addAction('Review fees',workspacePath(tenantId,{view:'staff',schoolId,panel:'fees'}),'Fees');
  if(['list','view'].every(action=>hasScopedPermission(context,'student_charges.'+action,schoolId)))addAction('Outstanding fees',workspacePath(tenantId,{view:'staff',schoolId,panel:'fees'})+'#balances','Fees');
  if(hasScopedPermission(context,'fee_payments.list',schoolId)||hasScopedPermission(context,'fee_payments.record',schoolId))addAction('Record payment',workspacePath(tenantId,{view:'staff',schoolId,panel:'payments'}),'Payments',true);
  const staffPath=workspacePath(tenantId,{view:'users',schoolId});
  if(staffPath&&(context.bindings||[]).some(b=>(b.scope_kind==='organisation'||b.scope_kind==='school'&&b.school_id===schoolId)&&['role_bindings.view','tenant_memberships.create'].some(key=>b.permission_keys.includes(key)))){
    addAction('Manage staff',staffPath,'Staff');
  }
  if(!links.childElementCount){quickActions.hidden=true;return;}
  quickActions.append(links);
  if(links.childElementCount>4){
   links.id='dashboard-task-links';
   const more=make('button',null,{type:'button',class:'ui-action dashboard-more','aria-controls':links.id});
   const expand=open=>{
    more.setAttribute('aria-expanded',String(open));
    more.textContent=open?'Show fewer actions':'Show '+(links.childElementCount-4)+' more actions';
    links.classList.toggle('is-compact',!open);
   };
   expand(false);
   more.addEventListener('click',()=>{
    const open=more.getAttribute('aria-expanded')==='false';
    expand(open);
    if(open)links.children[4].focus();
   });
   quickActions.append(more);
  }
 }

 /** Render operational lists that the selected role can already read. */
 function renderRolePanels(row){
  detailPanels.replaceChildren();if(!row)return;
  const section=make('section',null,{class:'dashboard-work-section','aria-labelledby':'dashboard-work-title'}),list=make('div',null,{class:'dashboard-work-list'});
  section.append(make('h2','Today',{id:'dashboard-work-title'}));
  /** Add a concise work row without wrapping each item in another card. */
  const addWork=(title,description,href,label)=>{const item=make('div',null,{class:'dashboard-work-row'}),copy=make('div',null,{class:'dashboard-work-copy'});copy.append(make('strong',title),make('span',description));item.append(copy);if(href)item.append(make('a',label,{href}));list.append(item);};
  const assigned=row.assignments.state==='ready'&&row.assignments.value.assignment_scope==='teacher';
  if(assigned){
   const items=responseItems(row.assignments.value).filter(item=>item.status==='active');
   if(items.length)addWork('Assigned classes',items.slice(0,4).map(item=>(item.section_name||'Class')+' · '+(item.subject_name||'Subject')).join('  /  '),workspacePath(tenantId,{view:'staff',schoolId:row.school.id,panel:'schedule'}),'Open timetable');
   else addWork('Assigned classes','No active class assignments',null,'');
  }
  if(row.attendance.state==='ready'){
   const sessions=responseItems(row.attendance.value),open=sessions.filter(item=>item.status==='open');
   // Classes with enrolled students but no daily register yet are not "submitted"; say so explicitly.
   const daily=new Set(sessions.filter(item=>item.kind==='daily'&&item.status!=='cancelled').map(item=>item.section_id));
   const notTaken=(Array.isArray(row.attendance.value?.classes)?row.attendance.value.classes:[]).filter(item=>item.student_count>0&&!daily.has(item.id));
   const parts=[];
   if(open.length)parts.push(countLabel(open.length,'register','registers')+' still open');
   if(notTaken.length)parts.push(countLabel(notTaken.length,'class has','classes have')+' no register yet ('+notTaken.slice(0,3).map(item=>tidyClassLabel(item.class_label||item.name)).join(', ')+(notTaken.length>3?', …':'')+')');
   const attention=parts.length>0;
   addWork(attention?'Attendance needs attention':'Attendance',attention?parts.join(' · ')+'.':sessions.length?'Every class register is submitted.':'No registers taken today.',workspacePath(tenantId,{view:'staff',schoolId:row.school.id,panel:'attendance'}),attention?'Take attendance':'Open attendance');
  }
  if(row.timetable.state==='ready'){
   const items=responseItems(row.timetable.value).slice(0,5),time=n=>Math.floor(n/60).toString().padStart(2,'0')+':'+(n%60).toString().padStart(2,'0');
   addWork('Today’s timetable',items.length?items.map(item=>time(item.start_minute)+' '+(item.section_name||'Class')+' · '+(item.subject_name||'Subject')).join('  /  '):'No active timetable slots',workspacePath(tenantId,{view:'staff',schoolId:row.school.id,panel:'schedule'}),'Open timetable');
  }
  if(row.assessments.state==='ready'){
   const {draft,reviewed}=row.assessments.value,label=item=>(item.title||'Assessment')+' · '+tidyClassLabel(item.class_label||item.section_name||'Class');
   const assessmentsPath=workspacePath(tenantId,{view:'staff',schoolId:row.school.id,panel:'assessments'});
   if(reviewed?.total)addWork('Ready to publish',countLabel(reviewed.total,'assessment is','assessments are')+' reviewed and waiting to be published: '+reviewed.data.map(label).join('; '),assessmentsPath,'Review results');
   const summary=draft.total?countLabel(draft.total,'draft assessment','draft assessments')+': '+draft.data.map(label).join('; '):'No draft assessments';
   addWork(draft.total?'Marks entry':'Assessments',summary,hasScopedPermission(context,'assessments.enter-results',row.school.id)||hasScopedPermission(context,'assessments.review',row.school.id)?assessmentsPath:null,'Enter marks');
  }
  if(list.childElementCount){section.append(list);detailPanels.append(section);}
 }

 /** Keep school navigation visible while its authorised activity counts load. */
 function renderSchools(rows){
  schoolSection.replaceChildren();schoolSection.hidden=!!selectedSchoolId;
  if(selectedSchoolId)return;
  const header=make('div',null,{class:'dashboard-schools-header'}),title=make('div');
  title.append(make('h2','Your schools',{id:'dashboard-schools-title'}),make('p','Open a school to review activity or continue an everyday task.'));
  header.append(title,make('span',countLabel(rows.length,'school','schools'),{class:'dashboard-schools-count'}));
  schoolSection.append(header);
  const list=make('div',null,{class:'dashboard-school-list','aria-label':'Schools in this organisation'});
  for(const row of rows){
   const school=row.school,card=make('article',null,{class:'dashboard-school-row school-flow-card'}),identity=make('div',null,{class:'dashboard-school-identity'}),copy=make('div',null,{class:'dashboard-school-copy'}),title=make('h3',school.name),summaryItems=[];
   if(row.students?.state==='ready')summaryItems.push(countLabel(responseItems(row.students.value).filter(item=>item.status!=='merged').length,'student','students'));
   if(row.sections?.state==='ready'){
    const attendanceClasses=Array.isArray(row.attendance?.value?.classes)?row.attendance.value.classes:null;
    const activeSections=attendanceClasses||responseItems(row.sections.value).filter(item=>item.status==='active');
    const grades=row.grades?.state==='ready'?new Map(responseItems(row.grades.value).map(grade=>[grade.id,grade.name])):new Map();
    const classNames=[...new Set(activeSections.map(section=>grades.get(section.grade_id)||String(section.class_label||'').replace(/ \/ Section .*$/,'' )).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
    summaryItems.push(countLabel(activeSections.length,'active class','active classes')+(classNames.length?' ('+classNames.join(', ')+')':''));
   }
   if(row.teachers?.state==='ready'){const teacherCount=new Set(responseItems(row.teachers.value).map(item=>item.staff_binding_id).filter(Boolean)).size;summaryItems.push(countLabel(teacherCount,'teacher','teachers'));}
   if(row.attendance?.state==='ready'){const rate=attendanceRate(row.attendance.value);if(rate)summaryItems.push(rate.roster?attendanceLabel(rate)+' attended today':'Attendance: '+attendanceLabel(rate));if(rate?.classes)summaryItems.push(rate.submitted+' of '+rate.classes+(rate.truncated?'+':'')+' classes submitted');}
   const summary=make('p',summaryItems.length?summaryItems.join(' · '):row.students?'Operational figures unavailable with current access.':'Loading school activity…',{class:'dashboard-school-summary'});
   const actions=make('div',null,{class:'dashboard-school-actions'}),open=make('a','Open school',{href:workspacePath(tenantId,{view:'dashboard',schoolId:school.id}),class:'dashboard-school-open'});open.append(icon('ArrowRight'));actions.append(open);
   const setupModule=['students','academic_years','sections','programmes','campuses','enrolments'].find(table=>setupAllowed(context,table,'list',{school_id:school.id},table==='students'));
   const setupLink=setupModule&&setupPath(setupModule,tenantId,{schoolId:school.id});if(setupLink){const setup=make('a',setupModule==='students'?'Manage students':'School setup',{href:setupLink});setup.prepend(icon('Settings'));actions.append(setup);}
   const studentCreate=setupPath('students',tenantId,{schoolId:school.id});if(studentCreate&&setupAllowed(context,'students','create',{school_id:school.id},true)){const add=make('a','Add student',{href:studentCreate+'/new'});add.prepend(icon('Students'));actions.append(add);}
   copy.append(title,summary);identity.append(icon('Schools'),copy);card.append(identity,actions);list.append(card);
  }
  schoolSection.append(list);
 }

 /** Cancel previous school requests and ignore any response from an older selection. */
 async function load(){
  const {stamp,signal}=requests.begin();
  status.textContent='Loading school activity…';status.className='dashboard-load-status';retry.hidden=true;metrics.replaceChildren();quickActions.replaceChildren();classSection.replaceChildren();schoolSection.replaceChildren();detailPanels.replaceChildren();overviewEmpty.replaceChildren();quickActions.hidden=!selectedSchoolId;classSection.hidden=true;detailPanels.hidden=!selectedSchoolId;root.setAttribute('aria-busy','true');
  const selected=safeSchools.filter(school=>!selectedSchoolId||school.id===selectedSchoolId);
  if(!selected.length){
   schoolSection.hidden=true;classSection.hidden=false;status.textContent='';
   const canCreate=setupAllowed(context,'schools','create');
   classSection.append(emptyState({
    title:'No schools available',
    description:canCreate?'Open school setup to add a school to this organisation.':'Ask an organisation administrator to review school access.',
    action:canCreate?{label:'Open school setup',variant:'primary',onClick:()=>location.assign(setupPath('schools',tenantId))}:undefined
   }));
   root.removeAttribute('aria-busy');return;
  }
  if(selectedSchoolId){
   metrics.append(metricCard({title:'Students',value:'—',description:'Loading school records',iconName:'Students',tone:'blue'}),metricCard({title:'Classes',value:'—',description:'Loading school records',iconName:'Classes',tone:'violet'}));
   renderQuickActions({school:selected[0]});
  }else metrics.append(metricCard({title:'Schools',value:selected.length.toLocaleString(),description:'Visible in this organisation',iconName:'Schools',tone:'violet'}));
  const loadingRows=selected.map(school=>({school}));
  renderSchools(loadingRows);
  try{
   const rows=await Promise.all(selected.map(async(school,index)=>{
    const row=await loadSchoolDashboardData({client,tenantId,context,school,signal,onSessionEnded:()=>{if(requests.isCurrent(stamp))onSessionEnded?.();}});
    if(requests.isCurrent(stamp)){loadingRows[index]=row;renderSchools(loadingRows);}
    return row;
   }));if(!requests.isCurrent(stamp))return;
   metrics.replaceChildren();
   if(!selectedSchoolId)metrics.append(metricCard({title:'Schools',value:rows.length.toLocaleString(),description:'Visible in this organisation',iconName:'Schools',tone:'violet'}));
   const teacherRows=rows.filter(row=>row.assignments.state==='ready'&&row.assignments.value.assignment_scope==='teacher');
   const metricDefinitions=[
    ['Students','students',value=>({count:responseItems(value).filter(item=>item.status!=='merged').length,truncated:Boolean(value.truncated)}),'Students','blue'],
    ['Teachers','teachers',value=>({count:responseItems(value).length,ids:responseItems(value).map(item=>item.staff_binding_id),truncated:false}),'Staff','green'],
    ['Classes','attendance',value=>({count:Array.isArray(value?.classes)?value.classes.length:new Set(responseItems(value).map(item=>item.section_id)).size,truncated:false}),'Classes','violet'],
    ['Attendance today','attendance',value=>{const rate=attendanceRate(value);return{count:rate?.percent||0,present:rate?.present||0,roster:rate?.roster||0,submitted:rate?.submitted||0,registered:rate?.registered||0,classes:rate?.classes||0,truncated:!!rate?.truncated};},'Attendance','orange'],
    ['Open registers','attendance',value=>({count:responseItems(value).filter(item=>item.status==='open').length,truncated:false}),'Clock','orange'],
    ['Draft assessments','assessments',value=>({count:value.draft.total,truncated:false}),'Exams','red']
   ];
   const teacherView=teacherRows.length>0;
   const teacherDefinitions=[
    ['Assigned classes','assignments',value=>({count:new Set(responseItems(value).filter(item=>item.status==='active').map(item=>item.section_id)).size,truncated:false}),'Classes','violet'],
    ['Timetable slots','timetable',value=>({count:responseItems(value).filter(item=>item.status==='active').length,truncated:false}),'Timetable','blue'],
    ['Open registers','attendance',value=>({count:responseItems(value).filter(item=>item.status==='open').length,truncated:false}),'Clock','orange'],
    ['Draft assessments','assessments',value=>({count:value.draft.total,truncated:false}),'Exams','red']
   ];
   let denied=false,errors=rows.some(row=>row.assignments.state==='error'||row.timetable.state==='error');
   const schoolDefinitions=metricDefinitions.filter(([title])=>!selectedSchoolId||!['Open registers','Draft assessments'].includes(title));
   for(const [title,key,project,iconName,tone]of teacherView?teacherDefinitions:schoolDefinitions){
    const personal=key==='assignments'||key==='timetable';
    const all=(personal?teacherRows:rows).map(row=>row[key]),ready=all.filter(item=>item.state==='ready');
    if(ready.length<all.length)denied||=all.some(item=>item.state==='denied');
    errors||=all.some(item=>item.state==='error');if(!ready.length)continue;
    const projected=ready.map(item=>project(item.value));
    const attendanceMetric=title==='Attendance today';
    const numerator=attendanceMetric?projected.reduce((sum,item)=>sum+item.present,0):0,denominator=attendanceMetric?projected.reduce((sum,item)=>sum+item.roster,0):0,submitted=attendanceMetric?projected.reduce((sum,item)=>sum+item.submitted,0):0,registered=attendanceMetric?projected.reduce((sum,item)=>sum+item.registered,0):0,classes=attendanceMetric?projected.reduce((sum,item)=>sum+item.classes,0):0;
    if(attendanceMetric&&!classes)continue;
    const total=title==='Teachers'?new Set(projected.flatMap(item=>item.ids||[])).size:projected.reduce((sum,item)=>sum+item.count,0);
    const limited=ready.length!==all.length;
    const schoolCount=countLabel(all.length,'school','schools');
    const scope=selectedSchoolId?selected[0].name:personal?schoolCount+' where you teach':all.length+' visible school'+(all.length===1?'':'s');
    const coverage=submitted+' of '+classes+(projected.some(item=>item.truncated)?'+':'')+(classes===1&&!projected.some(item=>item.truncated)?' class':' classes')+' submitted';
    const description=attendanceMetric?(denominator?numerator+' of '+denominator+' attended · ':'')+coverage+(limited?' · Partial school data':''):limited?'Partial data: counts '+ready.length+' of '+all.length+' schools; others are restricted or unavailable':selectedSchoolId?'':scope;
    metrics.append(metricCard({title,value:attendanceMetric?attendanceLabel({present:numerator,roster:denominator,registered,submitted}):total.toLocaleString()+(projected.some(item=>item.truncated)?'+':''),description,iconName,tone}));
   }
   renderSchools(rows);
   renderQuickActions(selectedSchoolId?rows[0]:null);
   renderClassOverview(rows);renderRolePanels(selectedSchoolId?rows[0]:null);
   overviewEmpty.replaceChildren();
   if(selectedSchoolId&&!metrics.childElementCount&&quickActions.hidden&&classSection.hidden&&!detailPanels.childElementCount){
    const school=rows.find(item=>item.school.id===selectedSchoolId)?.school,setupModule=school&&['students','academic_years','sections','programmes','campuses','enrolments'].find(table=>setupAllowed(context,table,'list',{school_id:school.id},table==='students')),setupRoutePath=setupModule&&setupPath(setupModule,tenantId,{schoolId:school.id});
    overviewEmpty.append(emptyState({title:'No dashboard activity to show',description:'Operational records are not available with your current access. Use a permitted setup section or choose another school.',level:3,action:setupRoutePath?{label:'Open school setup',onClick:()=>{history.pushState({},'',setupRoutePath);window.dispatchEvent(new PopStateEvent('popstate'));}}:undefined}));
   }
   errors||=rows.some(row=>row.sections.state==='ready'&&row.grades.state==='error');
   denied||=rows.some(row=>row.sections.state==='ready'&&row.grades.state==='denied');
   if(errors){status.textContent=denied?'Some data could not be loaded; other sections are hidden by your current access.':'Some data could not be loaded. Available results are shown.';status.classList.add('is-error');retry.hidden=false;}
   else if(denied){status.textContent=selectedSchoolId?'':'Some figures include only schools you can access.';status.classList.add('is-partial');}
   else status.textContent='';
  }catch(error){
   if(!requests.isCurrent(stamp)||error.name==='AbortError')return;
   status.textContent=error.status===401?'Your session ended. Sign in again.':'The dashboard could not load school data.';
   metrics.replaceChildren(emptyState({title:error.status===401?'Session ended':'Dashboard data unavailable',description:error.status===401?'Sign in again to continue.':'Check your connection and retry. The school records remain protected by their own access checks.'}));
   status.classList.add(error.status===401?'is-session-ended':'is-error');retry.hidden=error.status===401;
  }finally{if(requests.isCurrent(stamp))root.removeAttribute('aria-busy');}
 }

 retry.addEventListener('click',load);
 if(!uuid.test(tenantId||'')){status.textContent='The organisation context is invalid. Choose an organisation again.';status.classList.add('is-error');}
 else load();
 return()=>{disposed=true;requests.dispose();retry.removeEventListener('click',load);root.replaceChildren();root.removeAttribute('aria-busy');};
}
