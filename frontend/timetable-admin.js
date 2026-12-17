import {dom as make,formField as field,searchableTable as table,dataTable,pageHeader,emptyState,schoolClassLabel,tidyClassLabel} from './ui.js';

const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const PLAN_REASONS={
 TEACHER_UNAVAILABLE:'The teacher’s availability does not cover these periods.',
 TEACHER_BUSY:'The teacher already has lessons during the available periods.',
 SECTION_BUSY:'The class already has lessons during the available periods.',
 NO_PERIOD_GRID:'No teaching period fits the length of this lesson.',
 SECTION_NOT_CONFIGURED:'Set the working days and periods for this class.',
 SEARCH_LIMIT:'The preview stopped before finding a time for this lesson.'
};
const PLAN_ERRORS={
 INVALID_WEEKDAYS:'Choose at least one working day.',
 INVALID_DAY_START:'Enter a start time.',
 INVALID_PERIOD_MINUTES:'Set the period length to 5–240 minutes.',
 INVALID_PERIOD_COUNT:'Set 1–20 periods per day.',
 INVALID_BREAK:'Use break numbers within the day’s periods.',
 DAY_PAST_MIDNIGHT:'Adjust the start time or periods so the day ends by midnight.',
 SECTION_CONFLICT:'The saved timetable has overlapping lessons for a class.',
 TEACHER_CONFLICT:'The saved timetable has overlapping lessons for a teacher.'
};

/** Format a minute of the school day for timetable cells and controls. */
function clock(minute){return String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');}

/** Parse a time input without relying on the browser's local time zone. */
function minute(value){const [hour,part]=value.split(':').map(Number);return hour*60+part;}

/** Enumerate the actual teaching periods of a saved section grid. */
function periods(section){
 const grid=section?.settings;if(!grid)return[];
 return grid.weekdays.flatMap(weekday=>Array.from({length:grid.period_count},(_,index)=>({weekday,index:index+1,start_minute:grid.day_start+index*grid.period_minutes,end_minute:grid.day_start+(index+1)*grid.period_minutes,break:grid.break_periods.includes(index)})));
}

/** Split at every displayed boundary so a partial booking never fills an entire period. */
function timeIntervals(rows,windows=[]){
 const edges=new Set();
 for(const row of rows){
  edges.add(row.start_minute);
  edges.add(row.end_minute);
 }
 // Availability can divide a working period but should not extend the school day.
 for(const window of windows){
  for(const minute of [window.start_minute,window.end_minute]){
   if(rows.some(row=>row.weekday===window.weekday&&row.start_minute<minute&&minute<row.end_minute))edges.add(minute);
  }
 }
 const sorted=[...edges].sort((a,b)=>a-b);
 return sorted.slice(1).map((end,index)=>[sorted[index],end]);
}

/** Add one labelled select using stable ids as option values. */
function select(label,options){const control=make('select',null,{'aria-label':label});for(const option of options)control.append(make('option',option.label,{value:option.value}));return control;}

/** Render the existing slots and a proposed plan against saved class grids and teacher availability. */
export async function renderTimetableAdmin({root,client,tenantId,school,assignments,slots,sectionLabels,admin,ownSchedule=false,read,write,onReload,isCurrent}){
 const activeAssignments=assignments.filter(item=>item.status==='active');
 const activeIds=new Set(activeAssignments.map(item=>item.id));
 const activeSlots=slots.filter(item=>item.status==='active'&&item.assignment_status==='active'&&activeIds.has(item.assignment_id));
 const byAssignment=new Map(activeAssignments.map(item=>[item.id,item]));
 const teachers=[...new Map(activeAssignments.map(item=>[item.staff_binding_id,{value:item.staff_binding_id,label:item.legal_name}])).values()].sort((a,b)=>a.label.localeCompare(b.label));
 const config=admin?await read(signal=>client.phase1List(tenantId,'timetable_configuration',{schoolId:school.id},{signal})):null;
 if(!isCurrent())return;
 const sections=(config?.sections||[...new Map([...sectionLabels].map(([section_id,label])=>[section_id,{section_id,label,settings:null}]).concat(activeAssignments.map(item=>[item.section_id,{section_id:item.section_id,label:sectionLabels.get(item.section_id)||schoolClassLabel(item.grade_name,item.section_name),settings:null}]))).values()]).map(item=>({...item,label:tidyClassLabel(item.label)}));
 const bySection=new Map(sections.map(item=>[item.section_id,item]));
 const mode=select('Timetable view',[{value:'class',label:'Class view'},{value:'teacher',label:'Teacher view'}]);
 if(ownSchedule&&teachers.length)mode.value='teacher';
 const target=select('Class or Teacher',[]),dayTarget=select('Day',[{value:'all',label:'All days'},...DAYS.map((label,index)=>({value:String(index+1),label}))]),matrix=make('div',null,{'aria-live':'polite'}),proposal=make('section',null,{'aria-label':'Generated timetable preview'});
 const matrixToolbar=make('div',null,{class:'timetable-toolbar'});
 const targetField=field('Class',target),dayField=field('Day',dayTarget);
 const selectedTargets=new Map();
 let preview=null;

 /** Keep the selected identity when switching between class and Teacher views. */
 function fillTargets(){
  const old=selectedTargets.get(mode.value),items=mode.value==='class'?sections.map(item=>({value:item.section_id,label:item.label})):teachers;
  target.replaceChildren(...items.map(item=>make('option',item.label,{value:item.value})));
  if(items.some(item=>item.value===old))target.value=old;
  targetField.firstChild.nodeValue=mode.value==='class'?'Class':'Teacher';
 }

 /** Label a lesson from authorised assignment and section records. */
 function lessonText(slot,isClass){
  const assignment=byAssignment.get(slot.assignment_id);
  const subject=assignment?.subject_name||slot.subject_name||'Subject';
  return subject+' — '+(isClass?assignment?.legal_name||slot.legal_name||'Teacher':bySection.get(slot.section_id)?.label||sectionLabels.get(slot.section_id)||'Class');
 }

 /** Share exact overlap boundaries between the weekly and daily views. */
 function overlapping(rows,day,start,end){return rows.filter(row=>row.weekday===day&&row.start_minute<end&&row.end_minute>start);}

 /** List exact lesson times when the selected classes do not share a period grid. */
 function drawDailyLessons(identity,day,lessons,isClass){
  const name=isClass?bySection.get(identity)?.label:teachers.find(teacher=>teacher.value===identity)?.label;
  const daily=lessons.filter(slot=>slot.weekday===day).sort((a,b)=>a.start_minute-b.start_minute||a.end_minute-b.end_minute);
  const rows=daily.map(slot=>{
   const assignment=byAssignment.get(slot.assignment_id);
   const context=isClass?assignment?.legal_name||slot.legal_name||'Teacher':bySection.get(slot.section_id)?.label||'Class';
   return[clock(slot.start_minute)+'–'+clock(slot.end_minute),assignment?.subject_name||slot.subject_name||'Subject',context,slot.proposed?'Proposed':'Assigned'];
  });
  matrix.replaceChildren(rows.length?dataTable('Daily timetable · '+name+' · '+DAYS[day-1],['Time','Subject',isClass?'Teacher':'Class','Status'],rows,{rowHeader:true}):emptyState({title:'No assigned lessons for this day',description:'Choose another day to see the schedule.',level:5}));
 }

 /** Render every configured period for one class and day, including breaks and unassigned periods. */
 function drawDailyClass(identity,day,lessons){
  const section=bySection.get(identity),periodRows=periods(section).filter(period=>period.weekday===day);
  if(!section?.settings){drawDailyLessons(identity,day,lessons,true);return;}
  const daily=lessons.filter(slot=>slot.weekday===day);
  const rows=timeIntervals([...periodRows,...daily]).flatMap(([start,end])=>{
   const [period]=overlapping(periodRows,day,start,end);
   const matches=overlapping(daily,day,start,end);
   if(!period&&!matches.length)return[];
   const periodLabel=period?'Period '+period.index:'Outside working hours',time=clock(start)+'–'+clock(end);
   if(!matches.length)return[[periodLabel,time,'—','—',period.break?'Break':'Unassigned']];
   return matches.map(slot=>{
    const assignment=byAssignment.get(slot.assignment_id);
    const status=slot.proposed?'Proposed':'Assigned';
    return[periodLabel,time,assignment?.subject_name||slot.subject_name||'Subject',assignment?.legal_name||slot.legal_name||'Teacher',matches.length>1?'Conflict: '+status:status];
   });
  });
  matrix.replaceChildren(rows.length?dataTable('Daily timetable · '+section.label+' · '+DAYS[day-1],['Period','Time','Subject','Teacher','Status'],rows,{rowHeader:true}):emptyState({title:'No periods configured for this day',description:'Choose another day or add this day to the class timetable settings.',level:5}));
 }

 /** Draw exact period boundaries, including slots that overlap only part of a period. */
 function drawMatrix(){
  const isClass=mode.value==='class',identity=target.value;
  const related=[...activeSlots,...(preview?.placed||[]).map(slot=>({...slot,proposed:true}))].filter(slot=>isClass?slot.section_id===identity:slot.staff_binding_id===identity);
  if(identity&&dayTarget.value!=='all'){
   if(isClass)drawDailyClass(identity,Number(dayTarget.value),related);
   else drawDailyLessons(identity,Number(dayTarget.value),related,false);
   return;
  }
  const grids=isClass?[bySection.get(identity)].filter(Boolean):sections.filter(section=>activeAssignments.some(a=>a.staff_binding_id===identity&&a.section_id===section.section_id));
  const schoolPeriods=grids.flatMap(periods),windows=isClass?[]:(config?.availability||[]).filter(w=>w.staff_binding_id===identity);
  const times=timeIntervals([...schoolPeriods,...related],windows);
  const days=[...new Set([...grids.flatMap(section=>section.settings?.weekdays||[]),...related.map(slot=>slot.weekday),1,2,3,4,5,6])].sort((a,b)=>a-b);
  /** Resolve one time interval without rebuilding the selected class or teacher's periods. */
  function cell(day,start,end){
   const hits=overlapping(related,day,start,end);
   if(hits.length)return (hits.length>1?'Conflict: ':'')+hits.map(slot=>(slot.proposed?'Proposed: ':'')+lessonText(slot,isClass)).join(' / ');
   const periodRows=overlapping(schoolPeriods,day,start,end);
   if(!periodRows.length)return config?'Outside working hours':'Free';
   if(periodRows.every(p=>p.break))return 'Break';
   if(!isClass&&windows.length&&!windows.some(w=>w.weekday===day&&w.start_minute<=start&&w.end_minute>=end))return 'Unavailable';
   return 'Free';
  }
  const rows=times.map(([start,end])=>[clock(start)+'–'+clock(end),...days.map(day=>cell(day,start,end))]);
  const scroll=make('div',null,{class:'table-scroll timetable-matrix'});
  scroll.append(dataTable(isClass?'Class timetable matrix':'Teacher timetable matrix',['Time',...days.map(day=>DAYS[day-1])],rows,{mobileCards:false,rowHeader:true}));
  matrix.replaceChildren(rows.length?scroll:emptyState({title:'No timetable periods to show',description:admin?'Save working days and periods for a class.':'No assigned lessons are available.',level:5}));
 }

 mode.addEventListener('change',()=>{fillTargets();drawMatrix();});
 target.addEventListener('change',()=>{selectedTargets.set(mode.value,target.value);drawMatrix();});
 dayTarget.addEventListener('change',drawMatrix);
 fillTargets();drawMatrix();
 matrixToolbar.append(field('View',mode),targetField,dayField);
 root.append(matrixToolbar,matrix);
 if(!admin)return;
 const cancellation=make('details',null,{class:'timetable-configure'});
 cancellation.append(make('summary','Cancel a lesson'));
 const cancellable=slots.filter(slot=>slot.status==='active').sort((a,b)=>a.weekday-b.weekday||a.start_minute-b.start_minute);
 if(cancellable.length){
  const options=cancellable.map(slot=>({value:slot.id,label:DAYS[slot.weekday-1]+' '+clock(slot.start_minute)+'–'+clock(slot.end_minute)+' · '+(bySection.get(slot.section_id)?.label||schoolClassLabel(slot.grade_name,slot.section_name))+' · '+lessonText(slot,true)}));
  const cancelLesson=select('Lesson to cancel',[{value:'',label:'Choose a scheduled lesson'},...options]);
  const cancelForm=make('form',null,{class:'inline','aria-label':'Cancel a scheduled lesson'});
  cancelLesson.required=true;
  cancelForm.append(field('Scheduled lesson',cancelLesson),make('button','Cancel scheduled lesson',{type:'submit'}));
  cancelForm.addEventListener('submit',event=>{
   event.preventDefault();
   const selected=cancellable.find(slot=>slot.id===cancelLesson.value);
   if(!selected||!window.confirm('Cancel this recurring lesson? '+options.find(option=>option.value===selected.id).label))return;
   write({resource:'timetable_slots',action:'cancel',id:selected.id,etag:'"'+selected.version+'"',body:{},done:'Timetable lesson cancelled.',reload:onReload},onReload);
  });
  cancellation.append(cancelForm);
 }else cancellation.append(make('p','No scheduled lessons to cancel.'));
 if(!config){root.append(make('p','Saved timetable settings are unavailable for this school.',{role:'status'}),cancellation);return;}

 const settings=make('section',null,{'aria-label':'Saved timetable settings'}),sectionPicker=select('Section settings',sections.map(s=>({value:s.section_id,label:s.label}))),sectionForm=make('form',null,{'aria-label':'Save section timetable settings'});
 const configure=make('details',null,{class:'timetable-configure'}),configureBody=make('div',null,{class:'timetable-configure-body'});
 configure.append(make('summary','Configure timetable'),configureBody);
 const weekdays=make('fieldset',null,{class:'timetable-weekdays'}),start=make('input',null,{type:'time',required:true}),duration=make('input',null,{type:'number',min:'5',max:'240',required:true}),count=make('input',null,{type:'number',min:'1',max:'20',required:true}),breaks=make('input',null,{type:'text',placeholder:'e.g. 3, 5'});
 weekdays.append(make('legend','Working days'));
 const weekdayChecks=DAYS.map((name,index)=>{const check=make('input',null,{type:'checkbox',value:String(index+1)}),label=make('label',name);label.prepend(check);weekdays.append(label);return check;});
 const gridStatus=make('p',null,{role:'alert'});
 sectionForm.classList.add('timetable-section-form');
 sectionForm.append(weekdays,field('Starts',start),field('Minutes per period',duration),field('Periods per day',count),field('Break period numbers',breaks),make('button','Save section settings',{type:'submit'}),gridStatus);
 /** Reload the selected section's stored settings into the form. */
 function showSection(){
  const grid=bySection.get(sectionPicker.value)?.settings||{weekdays:[1,2,3,4,5],day_start:540,period_minutes:45,period_count:6,break_periods:[]};
  weekdayChecks.forEach((check,index)=>{check.checked=grid.weekdays.includes(index+1);});
  start.value=clock(grid.day_start);duration.value=grid.period_minutes;count.value=grid.period_count;breaks.value=grid.break_periods.map(index=>index+1).join(', ');
 }
 sectionPicker.addEventListener('change',showSection);showSection();
 sectionForm.addEventListener('submit',event=>{
  event.preventDefault();if(!sectionForm.reportValidity())return;
  const section=bySection.get(sectionPicker.value),breakPeriods=breaks.value.trim()?breaks.value.split(',').map(value=>Number(value.trim())):[];
  gridStatus.textContent='';
  if(!section||!weekdayChecks.some(check=>check.checked)||breakPeriods.some(value=>!Number.isInteger(value)||value<1||value>Number(count.value))){gridStatus.textContent='Choose a class and working day, and enter valid break period numbers.';return;}
  if(minute(start.value)+Number(duration.value)*Number(count.value)>1440){gridStatus.textContent='The last period must end by midnight. Adjust the start, period length or number of periods.';return;}
  const body={school_id:school.id,sections:[{section_id:section.section_id,version:section.version,settings:{weekdays:weekdayChecks.flatMap((check,index)=>check.checked?[index+1]:[]),day_start:minute(start.value),period_minutes:Number(duration.value),period_count:Number(count.value),break_periods:breakPeriods.map(value=>value-1)}}],requirements:[]};
  write({resource:'timetable_configuration',action:'save',body,done:'Section timetable settings saved.',reload:onReload},onReload);
 });
 settings.append(pageHeader({title:'Working days and periods',level:5}),field('Class / section',sectionPicker),sectionForm);

 const requirementForm=make('form',null,{'aria-label':'Save weekly subject requirements'}),requirementInputs=new Map(),requirementStatus=make('p',null,{role:'alert'});
 const requirementRows=config.requirements.map(row=>{
  const lessons=make('input',null,{type:'number',min:'1',max:'20','aria-label':'Lessons per week for '+row.subject_name+' '+row.teacher_name});
  lessons.value=row.lessons_per_week??'';
  const block=make('input',null,{type:'number',min:'1',max:'3','aria-label':'Periods per lesson for '+row.subject_name+' '+row.teacher_name});
  block.value=row.block_periods??1;requirementInputs.set(row.assignment_id,{row,lessons,block});
  return[bySection.get(row.section_id)?.label||sectionLabels.get(row.section_id)||'Class',row.subject_name,row.teacher_name,lessons,block];
 });
 // Native validation cannot focus a field hidden by the table's search or pagination.
 requirementForm.noValidate=true;
 const requirementTable=requirementRows.length?table('Weekly subject requirements',['Class','Subject','Teacher','Lessons / week','Periods / lesson'],requirementRows):null;
 requirementForm.append(pageHeader({title:'Weekly subject requirements',level:5}),requirementTable??make('p','Assign a Teacher before adding weekly lessons.'),make('p','Leave new rows blank to skip them. Saved requirements need a weekly lesson count. Double periods use 2 periods per lesson.',{class:'note'}),make('button','Save weekly requirements',{type:'submit'}));
 requirementForm.addEventListener('submit',event=>{
  event.preventDefault();
  requirementStatus.textContent='';
  const requirements=[];
  for(const {row,lessons,block} of requirementInputs.values()){
   const validCount=lessons.validity.valid&&lessons.value!=='';
   const validBlock=block.validity.valid&&block.value!=='';
   const blankCount=lessons.validity.valid&&!lessons.value;
   const defaultBlock=block.validity.valid&&(!block.value||block.valueAsNumber===1);
   if(row.lessons_per_week==null&&blankCount&&defaultBlock)continue;
   if(!validCount||!validBlock){
    const className=bySection.get(row.section_id)?.label||sectionLabels.get(row.section_id)||'Class';
    requirementStatus.textContent='Enter 1–20 lessons per week and 1–3 periods per lesson for '+className+' · '+row.subject_name+' · '+row.teacher_name+'.';
    const invalidControl=validCount?block:lessons;
    requirementTable.revealRow(invalidControl);
    invalidControl.focus();
    return;
   }
   // An untouched row should not cause a version conflict with another administrator's edit.
   if(lessons.valueAsNumber===row.lessons_per_week&&block.valueAsNumber===row.block_periods)continue;
   requirements.push({assignment_id:row.assignment_id,version:row.version,lessons_per_week:lessons.valueAsNumber,block_periods:block.valueAsNumber});
  }
  if(!requirements.length){requirementStatus.textContent='No weekly requirements have changed.';return;}
  if(requirements.length>500){requirementStatus.textContent='Save up to 500 changed requirements at a time.';return;}
  write({resource:'timetable_configuration',action:'save',body:{school_id:school.id,sections:[],requirements},done:'Weekly requirements saved.',reload:onReload},onReload);
 });requirementForm.append(requirementStatus);settings.append(requirementForm);

 const availabilityForm=make('form',null,{'aria-label':'Save teacher availability'}),teacher=select('Teacher availability',teachers),day=select('Availability day',DAYS.map((name,index)=>({value:String(index+1),label:name}))),from=make('input',null,{type:'time'}),until=make('input',null,{type:'time'}),windowList=make('div');
 const windows=config.availability.map(w=>({...w}));
 const windowStatus=make('p',null,{role:'status'});
 /** Show the editable availability windows without changing saved data until Save is pressed. */
 function showWindows(){
  windowList.replaceChildren();
  for(const [index,w] of windows.entries()){
   const row=make('div',null,{class:'inline'}),remove=make('button','Remove',{type:'button'});
   row.append(make('span',(teachers.find(t=>t.value===w.staff_binding_id)?.label||'Teacher')+' · '+DAYS[w.weekday-1]+' '+clock(w.start_minute)+'–'+clock(w.end_minute)),remove);
   remove.addEventListener('click',()=>{windows.splice(index,1);showWindows();windowStatus.textContent='Window removed. Save availability to apply the change.';});windowList.append(row);
  }
  if(!windows.length)windowList.append(make('p','With no windows, teachers can be scheduled within section working hours.'));
 }
 const addWindow=make('button','Add window',{type:'button'});
 addWindow.addEventListener('click',()=>{
  if(!teacher.value){windowStatus.textContent='Assign a teacher before adding availability.';return;}
  if(!from.value||!until.value||!availabilityForm.reportValidity()){windowStatus.textContent='Enter both a start time and an end time.';return;}
  if(minute(until.value)<=minute(from.value)){windowStatus.textContent='The end time must be later than the start time.';until.focus();return;}
  const w={staff_binding_id:teacher.value,weekday:Number(day.value),start_minute:minute(from.value),end_minute:minute(until.value)};
  if(windows.some(item=>item.staff_binding_id===w.staff_binding_id&&item.weekday===w.weekday&&item.start_minute===w.start_minute&&item.end_minute===w.end_minute)){
   windowStatus.textContent='This window is already listed.';
   return;
  }
  if(windows.length>=1000){windowStatus.textContent='The school can have up to 1,000 availability windows.';return;}
  windows.push(w);
  from.value=until.value='';
  windowStatus.textContent='Window added. Save availability to apply the change.';
  showWindows();
 });
 availabilityForm.append(pageHeader({title:'Teacher availability',level:5}),make('p','When a Teacher has windows, lessons are placed only inside those windows.',{class:'note'}),field('Teacher',teacher),field('Day',day),field('From',from),field('To',until),addWindow,windowList,make('button','Save availability',{type:'submit'}));
 addWindow.after(windowStatus);
 availabilityForm.addEventListener('submit',event=>{
  event.preventDefault();
  if(from.value||until.value){
   windowStatus.textContent='Select Add window or clear both times before saving availability.';
   addWindow.focus();
   return;
  }
  write({resource:'timetable_configuration',action:'save',body:{school_id:school.id,sections:[],requirements:[],availability:windows.map(({staff_binding_id,weekday,start_minute,end_minute})=>({staff_binding_id,weekday,start_minute,end_minute})),availability_digest:config.availability_digest},done:'Teacher availability saved.',reload:onReload},onReload);
 });showWindows();settings.append(availabilityForm);configureBody.append(settings);

 const generate=make('button','Generate preview',{type:'button'});
 const generation=make('section',null,{class:'timetable-generation','aria-label':'Plan timetable lessons'});
 const generationHeader=pageHeader({title:'Plan lessons',description:'Uses saved class periods, subject requirements and teacher availability.',level:5});
 generationHeader.append(generate);generation.append(generationHeader,proposal);
 /** Show unallocated reasons and an explicit Save action for a valid proposal. */
 function showProposal(){
  proposal.replaceChildren();drawMatrix();if(!preview)return;
  const missing=preview.unallocated.reduce((total,item)=>total+item.missing,0);
  const placed=preview.placed.length;
  const summary=make('p',placed+' proposed '+(placed===1?'lesson':'lessons')+' · '+missing+' '+(missing===1?'lesson':'lessons')+' still to schedule',{role:'status'});
  const proposedRows=preview.placed.map(slot=>[bySection.get(slot.section_id)?.label||sectionLabels.get(slot.section_id)||'Class',DAYS[slot.weekday-1],clock(slot.start_minute)+'–'+clock(slot.end_minute),lessonText(slot,true)]);
  proposal.append(pageHeader({title:'Generated timetable preview',level:5}),summary);
  if(preview.status==='SEARCH_LIMIT')proposal.append(make('p','The preview stopped before checking every possible schedule. Review the lessons still to schedule and try again.',{class:'note'}));
  const issues=[...(preview.errors||[]),...(preview.conflicts||[])];
  for(const issue of issues){
   const className=bySection.get(issue.section_id)?.label;
   const message=PLAN_ERRORS[issue.code]||'Review the saved timetable settings before trying again.';
   proposal.append(make('p',className?className+' — '+message:message,{role:'alert'}));
  }
  const previewTableOptions={simpleOnSinglePage:true,rowHeader:true};
  if(proposedRows.length)proposal.append(table('Proposed lessons',['Class','Day','Time','Subject and teacher'],proposedRows,previewTableOptions));
  if(missing)proposal.append(table('Lessons still to schedule',['Class','Subject','Teacher','Lessons left','Reason'],preview.unallocated.map(item=>[bySection.get(item.section_id)?.label||sectionLabels.get(item.section_id)||'Class',byAssignment.get(item.assignment_id)?.subject_name||'Subject',byAssignment.get(item.assignment_id)?.legal_name||'Teacher',String(item.missing),PLAN_REASONS[item.reason]||'Review the class timetable and teacher availability.']),previewTableOptions));
  if(!missing&&!issues.length&&!placed)proposal.append(make('p','There are no new lessons to schedule from the saved requirements.'));
  if(preview.valid&&preview.placed.length){
   const save=make('button','Save generated timetable',{type:'button',class:'ui-action--primary'});
   save.addEventListener('click',()=>write({resource:'timetable_generation',action:'commit',body:{school_id:school.id,plan_digest:preview.digest},done:'Generated timetable saved.',reload:onReload},onReload));
   proposal.append(make('p','Review the proposed lessons before saving. Preview has not changed the timetable.'),save);
  }
 }
 generate.addEventListener('click',async()=>{
  generate.disabled=true;preview=null;drawMatrix();proposal.replaceChildren(make('p','Generating preview…',{role:'status'}));
  const result=await read(signal=>client.phase1Command(tenantId,'timetable_generation','preview',{school_id:school.id},{key:crypto.randomUUID(),signal}));
  if(!isCurrent())return;
  preview=result?.record||null;generate.disabled=false;
  if(preview)showProposal();
  else proposal.replaceChildren(make('p','The timetable preview could not be generated. Try again.',{role:'status'}));
 });

 const movable=activeSlots.filter(slot=>bySection.get(slot.section_id)?.settings),moveSection=make('section',null,{'aria-label':'Move a timetable lesson'});
 const lesson=select('Lesson to move',movable.map(slot=>({value:slot.id,label:DAYS[slot.weekday-1]+' '+clock(slot.start_minute)+'–'+clock(slot.end_minute)+' '+(bySection.get(slot.section_id)?.label||'Class')+' · '+lessonText(slot,true)}))),destination=select('New period',[]);
 const moveButton=make('button','Move lesson',{type:'submit'}),moveStatus=make('p',null,{role:'status'});
 /** Offer consecutive teaching periods that preserve the selected lesson's full duration. */
 function fillDestinations(){
  const selected=movable.find(slot=>slot.id===lesson.value),section=bySection.get(selected?.section_id);
  const grid=section?.settings,periodRows=periods(section);
  const span=grid?(selected.end_minute-selected.start_minute)/grid.period_minutes:0;
  const options=Number.isInteger(span)&&span>0?periodRows.flatMap((period,index)=>{
   if(period.weekday===selected.weekday&&period.start_minute===selected.start_minute)return[];
   const block=periodRows.slice(index,index+span);
   if(block.length!==span||block.some(item=>item.break||item.weekday!==period.weekday))return[];
   const end=block.at(-1).end_minute;
   return[{value:period.weekday+':'+period.start_minute+':'+end,label:DAYS[period.weekday-1]+' '+clock(period.start_minute)+'–'+clock(end)}];
  }):[];
  destination.replaceChildren(...options.map(option=>make('option',option.label,{value:option.value})));
  destination.disabled=moveButton.disabled=!options.length;
  moveStatus.textContent=options.length?'':'No working period fits this lesson’s full duration.';
 }
 lesson.addEventListener('change',fillDestinations);fillDestinations();
 const moveForm=make('form',null,{'aria-label':'Move a timetable lesson'});
 moveForm.append(field('Lesson',lesson),field('New period',destination),moveButton,moveStatus);
 moveForm.addEventListener('submit',event=>{
  event.preventDefault();const selected=movable.find(slot=>slot.id===lesson.value);if(!selected||!destination.value)return;
  const [weekday,start_minute,end_minute]=destination.value.split(':').map(Number);
  write({resource:'timetable_slots',action:'move',id:selected.id,etag:'"'+selected.version+'"',body:{weekday,start_minute,end_minute},done:'Lesson moved; the original remains in history.',reload:onReload},onReload);
 });
 moveSection.append(pageHeader({title:'Move a lesson',level:5}),make('p','Choose a new teaching period for the entire lesson. You’ll be told if the teacher or class is already booked.',{class:'note'}),movable.length?moveForm:make('p','Save the class periods and add a lesson before moving it.'));
 configureBody.append(moveSection);
 root.append(generation,configure,cancellation);
}
