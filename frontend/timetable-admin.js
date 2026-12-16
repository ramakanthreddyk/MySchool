import {dom as make,formField as field,searchableTable as table,dataTable,pageHeader,emptyState,schoolClassLabel,tidyClassLabel} from './ui.js';

const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

/** Format a minute of the school day for timetable cells and controls. */
function clock(minute){return String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');}

/** Parse a time input without relying on the browser's local time zone. */
function minute(value){const [hour,part]=value.split(':').map(Number);return hour*60+part;}

/** Enumerate the actual teaching periods of a saved section grid. */
function periods(section){
 const grid=section?.settings;if(!grid)return[];
 return grid.weekdays.flatMap(weekday=>Array.from({length:grid.period_count},(_,index)=>({weekday,index:index+1,start_minute:grid.day_start+index*grid.period_minutes,end_minute:grid.day_start+(index+1)*grid.period_minutes,break:grid.break_periods.includes(index)})));
}

/** Add one labelled select using stable ids as option values. */
function select(label,options){const control=make('select',null,{'aria-label':label});for(const option of options)control.append(make('option',option.label,{value:option.value}));return control;}

/** Render the existing slots and a proposed plan against saved class grids and teacher availability. */
export async function renderTimetableAdmin({root,client,tenantId,school,assignments,slots,sectionLabels,admin,read,write,onReload,isCurrent}){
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
  dayField.hidden=mode.value!=='class';
  dayTarget.disabled=dayField.hidden;
 }

 /** Label a lesson from authorised assignment and section records. */
 function lessonText(slot,isClass){
  const assignment=byAssignment.get(slot.assignment_id);
  const subject=assignment?.subject_name||slot.subject_name||'Subject';
  return subject+' — '+(isClass?assignment?.legal_name||slot.legal_name||'Teacher':bySection.get(slot.section_id)?.label||sectionLabels.get(slot.section_id)||'Class');
 }

 /** Resolve a selected time range to occupied, break, unavailable, free or outside hours. */
 function cell(day,start,end,isClass,identity){
  const owned=activeSlots.filter(slot=>slot.weekday===day&&slot.start_minute<end&&slot.end_minute>start&&(isClass?slot.section_id===identity:slot.staff_binding_id===identity));
  const proposed=(preview?.placed||[]).filter(slot=>slot.weekday===day&&slot.start_minute<end&&slot.end_minute>start&&(isClass?slot.section_id===identity:slot.staff_binding_id===identity));
  const hits=[...owned.map(slot=>({slot,prefix:''})),...proposed.map(slot=>({slot,prefix:'Proposed: '}))];
  if(hits.length>1)return 'Conflict: '+hits.map(hit=>hit.prefix+lessonText(hit.slot,isClass)).join(' / ');
  if(hits.length===1)return hits[0].prefix+lessonText(hits[0].slot,isClass);
  const grids=isClass?[bySection.get(identity)].filter(Boolean):sections.filter(section=>activeAssignments.some(a=>a.staff_binding_id===identity&&a.section_id===section.section_id));
  const periodRows=grids.flatMap(periods).filter(p=>p.weekday===day&&p.start_minute<end&&p.end_minute>start);
  if(!periodRows.length)return config?'Outside working hours':'Free';
  if(periodRows.every(p=>p.break))return'Break';
  if(!isClass){
   const windows=(config?.availability||[]).filter(w=>w.staff_binding_id===identity);
   if(windows.length&&!windows.some(w=>w.weekday===day&&w.start_minute<=start&&w.end_minute>=end))return'Unavailable';
  }
  return'Free';
 }

 /** Render every configured period for one class and day, including breaks and unassigned periods. */
 function drawDailyClass(identity,day){
  const section=bySection.get(identity),periodRows=periods(section).filter(period=>period.weekday===day);
  if(!section?.settings){
   const lessons=activeSlots.filter(slot=>slot.section_id===identity&&slot.weekday===day)
    .sort((a,b)=>a.start_minute-b.start_minute||a.end_minute-b.end_minute);
   if(!lessons.length){matrix.replaceChildren(emptyState({title:'No assigned lessons for this day',description:'Choose another day or class to view scheduled lessons.',level:5}));return;}
   matrix.replaceChildren(dataTable('Daily timetable · '+section.label+' · '+DAYS[day-1],['Time','Subject','Teacher'],
    lessons.map(slot=>[clock(slot.start_minute)+'–'+clock(slot.end_minute),slot.subject_name,slot.legal_name]),{rowHeader:true}));
   return;
  }
  const rows=periodRows.map((period,index)=>{
   if(period.break)return[String(index+1),clock(period.start_minute)+'–'+clock(period.end_minute),'Break','—','Break'];
   const slot=activeSlots.find(item=>item.section_id===identity&&item.weekday===day&&item.start_minute<period.end_minute&&item.end_minute>period.start_minute),assignment=slot&&byAssignment.get(slot.assignment_id);
   return[String(index+1),clock(period.start_minute)+'–'+clock(period.end_minute),assignment?.subject_name||slot?.subject_name||'Unassigned',assignment?.legal_name||slot?.legal_name||'—',slot?'Assigned':'Unassigned'];
  });
  matrix.replaceChildren(rows.length?dataTable('Daily timetable · '+section.label+' · '+DAYS[day-1],['Period','Time','Subject','Teacher','Status'],rows,{rowHeader:true}):emptyState({title:'No periods configured for this day',description:'Choose another day or add this day to the class timetable settings.',level:5}));
 }

 /** Draw exact period boundaries, including slots that overlap only part of a period. */
 function drawMatrix(){
  const isClass=mode.value==='class',identity=target.value;
  if(isClass&&identity&&dayTarget.value!=='all'){drawDailyClass(identity,Number(dayTarget.value));return;}
  const grids=isClass?[bySection.get(identity)].filter(Boolean):sections.filter(section=>activeAssignments.some(a=>a.staff_binding_id===identity&&a.section_id===section.section_id));
  const related=[...activeSlots,...(preview?.placed||[])].filter(slot=>isClass?slot.section_id===identity:slot.staff_binding_id===identity);
  const ranges=[...grids.flatMap(periods).map(p=>[p.start_minute,p.end_minute]),...related.map(slot=>[slot.start_minute,slot.end_minute])];
  const edges=[...new Set(ranges.flat())].sort((a,b)=>a-b),times=edges.slice(0,-1).map((start,index)=>[start,edges[index+1]]);
  const days=[...new Set([...grids.flatMap(section=>section.settings?.weekdays||[]),...related.map(slot=>slot.weekday),1,2,3,4,5,6])].sort((a,b)=>a-b);
  const rows=times.map(([start,end])=>[clock(start)+'–'+clock(end),...days.map(day=>cell(day,start,end,isClass,identity))]);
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
 root.append(cancellation);
 if(!config){root.append(make('p','Saved timetable settings are unavailable for this school.',{role:'status'}));return;}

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
 requirementForm.append(pageHeader({title:'Weekly subject requirements',level:5}),requirementRows.length?table('Weekly subject requirements',['Class','Subject','Teacher','Lessons / week','Periods / lesson'],requirementRows):make('p','Assign a Teacher before adding weekly lessons.'),make('p','A blank lessons field leaves an unsaved requirement unchanged. Double periods use 2 periods per lesson.',{class:'note'}),make('button','Save weekly requirements',{type:'submit'}));
 requirementForm.addEventListener('submit',event=>{
  event.preventDefault();if(!requirementForm.reportValidity())return;
  requirementStatus.textContent='';
  const invalid=[...requirementInputs.values()].find(({lessons,block})=>lessons.value!==''&&(!lessons.validity.valid||!block.value||!block.validity.valid));
  if(invalid){requirementStatus.textContent='Enter 1–20 lessons per week and 1–3 periods per lesson for '+invalid.row.subject_name+' ('+invalid.row.teacher_name+').';return;}
  const requirements=[...requirementInputs.values()].filter(({lessons})=>lessons.value!=='').map(({row,lessons,block})=>({assignment_id:row.assignment_id,version:row.version,lessons_per_week:Number(lessons.value),block_periods:Number(block.value)}));
  write({resource:'timetable_configuration',action:'save',body:{school_id:school.id,sections:[],requirements},done:'Weekly requirements saved.',reload:onReload},onReload);
 });requirementForm.append(requirementStatus);settings.append(requirementForm);

 const availabilityForm=make('form',null,{'aria-label':'Save teacher availability'}),teacher=select('Teacher availability',teachers),day=select('Availability day',DAYS.map((name,index)=>({value:String(index+1),label:name}))),from=make('input',null,{type:'time'}),until=make('input',null,{type:'time'}),windowList=make('div');
 let windows=config.availability.map(w=>({...w}));
 /** Show the editable availability windows without changing saved data until Save is pressed. */
 function showWindows(){
  windowList.replaceChildren();
  for(const [index,w] of windows.entries()){
   const row=make('div',null,{class:'inline'}),remove=make('button','Remove',{type:'button'});
   row.append(make('span',(teachers.find(t=>t.value===w.staff_binding_id)?.label||'Teacher')+' · '+DAYS[w.weekday-1]+' '+clock(w.start_minute)+'–'+clock(w.end_minute)),remove);
   remove.addEventListener('click',()=>{windows.splice(index,1);showWindows();});windowList.append(row);
  }
  if(!windows.length)windowList.append(make('p','No availability limits saved; Teachers can be scheduled within section working hours.'));
 }
 const addWindow=make('button','Add window',{type:'button'});
 addWindow.addEventListener('click',()=>{
  if(!teacher.value||!from.value||!until.value||minute(until.value)<=minute(from.value))return;
  const w={staff_binding_id:teacher.value,weekday:Number(day.value),start_minute:minute(from.value),end_minute:minute(until.value)};
  if(!windows.some(item=>item.staff_binding_id===w.staff_binding_id&&item.weekday===w.weekday&&item.start_minute===w.start_minute&&item.end_minute===w.end_minute))windows.push(w);
  showWindows();
 });
 availabilityForm.append(pageHeader({title:'Teacher availability',level:5}),make('p','When a Teacher has windows, lessons are placed only inside those windows.',{class:'note'}),field('Teacher',teacher),field('Day',day),field('From',from),field('To',until),addWindow,windowList,make('button','Save availability',{type:'submit'}));
 availabilityForm.addEventListener('submit',event=>{
  event.preventDefault();
  write({resource:'timetable_configuration',action:'save',body:{school_id:school.id,sections:[],requirements:[],availability:windows.map(({staff_binding_id,weekday,start_minute,end_minute})=>({staff_binding_id,weekday,start_minute,end_minute})),availability_digest:config.availability_digest},done:'Teacher availability saved.',reload:onReload},onReload);
 });showWindows();settings.append(availabilityForm);configureBody.append(settings);root.append(configure);

 const generate=make('button','Generate preview',{type:'button'});
 /** Show unallocated reasons and an explicit Save action for a valid proposal. */
 function showProposal(){
  proposal.replaceChildren();drawMatrix();if(!preview)return;
  const summary=make('p',`${preview.placed.length} proposed lesson${preview.placed.length===1?'':'s'}; ${preview.unallocated.length} unallocated. ${preview.status}.`,{role:'status'});
  const proposedRows=preview.placed.map(slot=>[bySection.get(slot.section_id)?.label||sectionLabels.get(slot.section_id)||'Class',DAYS[slot.weekday-1],clock(slot.start_minute)+'–'+clock(slot.end_minute),lessonText(slot,true)]);
  proposal.append(pageHeader({title:'Generated timetable preview',level:5}),summary,proposedRows.length?table('Proposed lessons',['Class','Day','Time','Subject and Teacher'],proposedRows):make('p','No new lessons can be allocated from the saved requirements.'));
  if(preview.unallocated.length)proposal.append(table('Unallocated lessons',['Class','Subject','Teacher','Missing','Reason'],preview.unallocated.map(item=>[bySection.get(item.section_id)?.label||'Class',byAssignment.get(item.assignment_id)?.subject_name||'Subject',byAssignment.get(item.assignment_id)?.legal_name||'Teacher',String(item.missing),item.reason])));
  if(preview.errors?.length)proposal.append(make('p','Configuration errors: '+preview.errors.map(item=>item.code).join(', '),{role:'alert'}));
  if(preview.valid&&preview.placed.length){
   const save=make('button','Save generated timetable',{type:'button'});
   save.addEventListener('click',()=>write({resource:'timetable_generation',action:'commit',body:{school_id:school.id,plan_digest:preview.digest},done:'Generated timetable saved.',reload:onReload},onReload));
   proposal.append(make('p','Review the proposed lessons before saving. Preview has not changed the timetable.'),save);
  }
 }
 generate.addEventListener('click',async()=>{
  generate.disabled=true;preview=null;proposal.replaceChildren(make('p','Generating preview…',{role:'status'}));
  const result=await read(signal=>client.phase1Command(tenantId,'timetable_generation','preview',{school_id:school.id},{key:crypto.randomUUID(),signal}));
  if(!isCurrent())return;preview=result?.record||null;generate.disabled=false;showProposal();
 });configureBody.append(pageHeader({title:'Generate a timetable',level:5}),make('p','Preview the timetable using saved periods, subject requirements and teacher availability.',{class:'note'}),generate,proposal);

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
 moveSection.append(pageHeader({title:'Move a lesson',level:5}),make('p','Choose a saved working period. The server checks Teacher and class conflicts, then cancels and replaces the lesson in one transaction.',{class:'note'}),movable.length?moveForm:make('p','Save a section grid and timetable lesson before moving it.'));
 configureBody.append(moveSection);
}
