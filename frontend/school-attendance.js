import {dom as make,formField as field,searchableTable as table,serverTable,emptyState,editChoice,classNavigation,rosterActions,actionButton,statusBadge,icon,tidyClassLabel,dateRangeFeedback,offerRetry} from './ui.js';
import {setupPath} from './setup-routing.js';
import {readPagedSchoolRows} from './school-dashboard-data.js';

/** Keep school calendar days readable without shifting them through the browser's time zone. */
function readableDay(value){return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(String(value).slice(0,10)+'T12:00:00Z'));}

/** Keep each roster command within the API's row and UTF-8 request limits. */
export function rosterBatches(field,entries){
 const batches=[],encoder=new TextEncoder();
 const envelopeBytes=encoder.encode(JSON.stringify({[field]:[]})).length;
 let rows=[],bytes=envelopeBytes;
 for(const entry of entries){
  const entryBytes=encoder.encode(JSON.stringify(entry)).length;
  if(rows.length===200||bytes+entryBytes+(rows.length?1:0)>65536){
   batches.push({[field]:rows});rows=[];bytes=envelopeBytes;
  }
  bytes+=entryBytes+(rows.length?1:0);rows.push(entry);
 }
 if(rows.length)batches.push({[field]:rows});
 return batches;
}

/** Render the daily class overview and its register using the workspace's guarded request lifecycle. */
export async function renderSchoolAttendance({root,client,tenantId,school,permissions,read,write,choose,canLeave,isCurrent,today,memory}){
 let revision=0,loadController,registers=[],classes=[],canGenerate=false;
 // Keep roster searches in this school view only, never in browser history or storage.
 const rosterViews=new Map();
 const dailyKey='daily-attendance';
 const overviewState=memory.read(dailyKey,{page:1,pageSize:10,query:'',sortIndex:-1,sortDirection:'none',date:'',today:''});
 if(overviewState.sortIndex>=8)overviewState.sortIndex=-1;
 let queue=[],returnSection=null;
 const historyState=memory.read('register-history',{query:'',page:1,pageSize:10,sort:'date',order:'desc',from:'',to:'',section:'',status:''});
 let historyMode=false;
 const day=make('input',null,{type:'date',required:true,max:today()});day.value=overviewState.today===today()&&overviewState.date?overviewState.date:today();
 if(!day.validity.valid)day.value=today();
 const filter=make('form',null,{class:'inline attendance-date','aria-label':'Choose attendance date'});
 filter.append(field('Date',day));
 const help=make('div',null,{class:'attendance-help'}),links=make('div',null,{class:'row-actions'});
 const prerequisite=make('p','Complete prerequisite: Add students and enrol them in a class. Once set up, their names will appear when you take attendance.',{class:'note note--info'});
 help.append(prerequisite,links);
 /** Build an attendance shortcut with the same icon language as shared actions. */
 function attendanceLink(label,href,iconName,variant){
  const link=make('a',null,{href,class:'ui-action ui-action--'+variant});
  link.append(icon(iconName),make('span',label));return link;
 }
 if(permissions.has('students.create'))links.append(attendanceLink('Add students',setupPath('students',tenantId,{schoolId:school.id})+'/new','Students','primary'));
 if(permissions.has('enrolments.list'))links.append(attendanceLink('Manage enrolments',setupPath('enrolments',tenantId,{schoolId:school.id}),'Enrolments','secondary'));
 const list=make('div',null,{class:'attendance-content'});
 const heading=make('div',null,{class:'attendance-toolbar'});
 const historyButton=actionButton({label:'View register history',iconName:'Clock',variant:'quiet',onClick:()=>{historyMode=true;loadHistory();}});
 const actions=make('div',null,{class:'attendance-toolbar-actions'});actions.append(historyButton);
 heading.append(filter,actions);
 root.append(heading,list,help);

 /** Show saved registers across dates without changing the daily register-generation workflow. */
 async function loadHistory(){
  memory.save('register-history',historyState);
  heading.querySelector('.attendance-form-wrapper')?.remove();heading.hidden=true;
  const current=++revision;loadController?.abort();loadController=new AbortController();const signal=loadController.signal;
  list.replaceChildren(make('p','Loading registers…',{role:'status'}));help.hidden=true;
  const data=await read(parent=>client.phase1List(tenantId,'attendance_sessions',{schoolId:school.id,from:historyState.from,to:historyState.to,sectionId:historyState.section,status:historyState.status,q:historyState.query,sort:historyState.sort,order:historyState.order,limit:String(historyState.pageSize),offset:String((historyState.page-1)*historyState.pageSize)},{signal:AbortSignal.any([parent,signal])}));
  if(current!==revision||!isCurrent())return;
  if(!data){if(list.isConnected){list.replaceChildren(emptyState({title:'Registers could not be loaded',description:'Try again to load the current list.',action:{label:'Retry',onClick:loadHistory}}));offerRetry(list.querySelector('button'),list.querySelector('p'));}return;}
  if(historyState.page>1&&(historyState.page-1)*historyState.pageSize>=data.total){historyState.page=Math.max(1,Math.ceil(data.total/historyState.pageSize));return loadHistory();}
  list.replaceChildren();
  const historyClasses=(data.history_classes||[]).map(item=>({value:item.id,label:tidyClassLabel(item.label)}));
  const from=make('input',null,{type:'date','aria-label':'From date'}),to=make('input',null,{type:'date','aria-label':'To date'}),section=choose('Class / section',historyClasses,{required:false,value:historyState.section}),status=choose('Register status',[{value:'open',label:'Open'},{value:'submitted',label:'Submitted'},{value:'locked',label:'Locked'},{value:'draft',label:'Draft'},{value:'cancelled',label:'Cancelled'}],{required:false,value:historyState.status});
  section.options[0].textContent='All classes';status.options[0].textContent='All statuses';
  from.value=historyState.from;to.value=historyState.to;
  const filters=[{key:'section',label:'Class / section',control:section},{key:'status',label:'Status',control:status},
   {key:'from',label:'From',control:from},{key:'to',label:'To',control:to}];
  const dateFeedback=dateRangeFeedback(from,to,'attendance');
  /** Keep the current register list intact until the date range is valid. */
  function validate(){
   if(dateFeedback.check())return true;
   to.focus();return false;
  }
  list.append(actionButton({label:'Back to daily attendance',onClick:()=>{historyMode=false;load();}}));
  if(data.history_classes_truncated)list.append(make('p','Some classes are not listed in the filter. Search by class name to find their registers.',{class:'note note--warning'}));
  list.append(serverTable('Attendance registers',['Class','Date','Status','Students','Action'],data.data.map(row=>[tidyClassLabel(row.class_label),row.local_date,statusBadge(row.status),row.roster_count,actionButton({label:'View register',ariaLabel:'View '+tidyClassLabel(row.class_label)+' on '+row.local_date,onClick:()=>session(row.id)})]),{rowHeader:true,state:historyState,total:data.total,onChange:loadHistory,filters,validate,dateFeedback,defaultOrder:'desc',sortOptions:[{value:'date',label:'Date'},{value:'class',label:'Class'},{value:'status',label:'Status'},{value:'students',label:'Students'}]}));
 }

 /** Clear stale content and ignore superseded date requests before they can replace the selected day's totals. */
 async function load(){
  heading.querySelector('.attendance-form-wrapper')?.remove();heading.hidden=false;
  if(!filter.reportValidity())return;
  const current=++revision;loadController?.abort();loadController=new AbortController();const localSignal=loadController.signal,selectedDay=day.value;
  list.replaceChildren(make('p','Loading daily attendance…',{role:'status'}));help.hidden=true;
  const result=await read(async parentSignal=>{
   const signal=AbortSignal.any([parentSignal,localSignal]);
   try{return await readPagedSchoolRows(client,tenantId,'attendance_sessions',{schoolId:school.id,from:selectedDay,to:selectedDay},signal);}
   catch(error){if(signal.aborted)return null;throw error;}
  });
  if(current!==revision||!isCurrent())return;
  if(!result||result.data.length!==result.total||new Set(result.data.map(row=>row.id)).size!==result.data.length){
   list.replaceChildren(emptyState({title:'Daily attendance could not be loaded',description:'Reload the full list before opening a register.',action:{label:'Retry',onClick:load}}));
   offerRetry(list.querySelector('button'),list.querySelector('p'));
   return;
  }
  list.replaceChildren();
  const data=result;registers=data.data.filter(item=>item.status!=='cancelled').map(item=>({...item,class_label:tidyClassLabel(item.class_label||item.section_name)}));classes=(data.classes||[]).map(item=>({value:item.id,label:tidyClassLabel(item.class_label),studentCount:item.student_count,year:item.academic_year_label}));canGenerate=data.allowed_actions.generate;
  prerequisite.hidden=!canGenerate||!links.childElementCount||classes.length>0||registers.length>0;
  links.hidden=prerequisite.hidden;
  help.hidden=prerequisite.hidden;
  if(!canGenerate)list.append(make('p','View only. Your role can see attendance for this school but cannot start or mark registers. Ask a class teacher or attendance administrator to take attendance.',{class:'note note--warning'}));
  const eligibleClasses=classes.filter(item=>item.studentCount>0);
  if(canGenerate&&eligibleClasses.length){
   const section=choose('Class / section',eligibleClasses);
   const form=make('form',null,{class:'inline attendance-form-primary','aria-label':'Open a daily attendance register'});
   if(eligibleClasses.length===1)section.value=eligibleClasses[0].value;
   const openRegister=actionButton({label:'Open daily register',iconName:'Attendance'});
   openRegister.type='submit';
   form.append(field('Class / section',section),openRegister);
   const wrapper=make('div',null,{class:'attendance-form-wrapper'});wrapper.append(form);heading.insertBefore(wrapper,actions);
   form.addEventListener('submit',event=>{event.preventDefault();if(form.reportValidity())openClass(section.value);});
  }
  queue=[];
  const classByAction=new Map();
  const daily=registers.filter(item=>item.kind==='daily'),classRows=daily.map(item=>({classId:item.section_id,name:item.class_label||item.section_name,record:item}));
  const taken=new Set(daily.map(register=>register.section_id));
  for(const item of classes)if(!taken.has(item.value))classRows.push({classId:item.value,name:item.label,record:null,studentCount:item.studentCount});
  classRows.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
  if(classRows.length){const overview=table('Daily attendance by class · '+readableDay(selectedDay),['Class','Status','Present','Absent','Late','Leave','Students','Action'],classRows.map(row=>{
   const record=row.record,open=record?.status==='open',action=record?actionButton({label:open?'Continue':'View register',iconName:open?'Attendance':'View',ariaLabel:(open?'Continue attendance for ':'View attendance for ')+row.name,variant:open?'primary':'secondary',onClick:()=>session(record.id)}):canGenerate&&row.studentCount>0?actionButton({label:'Take attendance',iconName:'Attendance',ariaLabel:'Take attendance for '+row.name,onClick:()=>openClass(row.classId)}):make('span',canGenerate?'No enrolled students':'—',{class:'attendance-no-action'});
   classByAction.set(action,row);
   const state=make('span');state.append(statusBadge(record?.status||'not_taken'));if(open)state.append(make('small',Math.max(0,record.roster_count-record.marked_count)+' unmarked',{class:'attendance-unmarked'}));
   return[make('strong',row.name),state,record?.present_count??'—',record?.absent_count??'—',record?.late_count??'—',record?.authorised_leave_count??'—',record?.roster_count??row.studentCount??'—',action];
  }),{rowHeader:true,state:overviewState,onListChange:(state,matches)=>{
    queue=matches.map(index=>classRows[index]);
    memory.save(dailyKey,{...state,date:selectedDay,today:today()});
   }});overview.querySelector('table').classList.add('attendance-class-table');list.append(overview);
   if(returnSection){
    const target=[...classByAction].find(([,row])=>row.classId===returnSection)?.[0];
    if(target&&!target.closest('tr').hidden)target.focus();
    else overview.querySelector('input[type=search]').focus();
    returnSection=null;
   }
  }
  else if(canGenerate)list.append(emptyState({title:'No active classes for this date',description:'Choose a date within the current school year when your class assignment and student enrolments are active.',level:5}));
  else list.append(emptyState({title:'No attendance registers',description:'Choose another date or set up class enrolments.',level:5}));
  const lessons=registers.filter(item=>item.kind!=='daily');
  if(lessons.length)list.append(table('Lesson registers',['Class','Students','Status','Action'],lessons.map(item=>[item.class_label||item.section_name,item.roster_count,statusBadge(item.status),actionButton({label:'Open register',iconName:'View',ariaLabel:'Open register for '+(item.class_label||item.section_name),onClick:()=>session(item.id)})]),{rowHeader:true}));
  if(data.classes_truncated)list.append(make('p','Some classes may be missing from the class picker.',{class:'note note--warning'}));
 }

 /** Reuse an existing register so returning to a class does not create another daily record. */
 function openClass(sectionId,kind='daily'){
  if(!filter.reportValidity()||!isCurrent())return;
  const existing=registers.find(item=>item.section_id===sectionId&&item.kind===kind);
  if(existing)return session(existing.id);
  return write({resource:'attendance_sessions',action:'generate',body:{section_id:sectionId,local_date:day.value,kind},done:'Register started.',reload:load,prerequisiteMessage:'This class needs an active academic year and students enrolled for the selected day. Check Class enrolments, then try again.'},record=>session(record.id));
 }

 /** Show meaningful counts while staff mark the roster, rather than a generic records-loaded message. */
 function totals(entries){
  const values={present:0,absent:0,late:0,authorised_leave:0,unmarked:0};for(const code of entries)values[Object.hasOwn(values,code)?code:'unmarked']++;
  const bar=make('dl',null,{class:'attendance-totals','aria-label':'Class attendance totals'});
  for(const [key,title]of [['present','Present'],['absent','Absent'],['late','Late'],['authorised_leave','Leave'],['unmarked','Unmarked']]){const item=make('div');item.append(make('dt',title),make('dd',values[key]));bar.append(item);}return bar;
 }

 /** Keep marking, saving and submitting in one roster with the next required action made explicit. */
 async function session(id,focusSubmit=false,draft=null){
  heading.querySelector('.attendance-form-wrapper')?.remove();heading.hidden=true;help.hidden=true;
  const current=++revision;loadController?.abort();
  const back=actionButton({label:historyMode?'Back to register history':'Back to classes',iconName:'ArrowLeft',onClick:()=>{
   if(!canLeave())return;
   if(historyMode)loadHistory();else load();
  }});
  list.replaceChildren(make('p',draft?'Checking saved attendance…':'Loading register…',{role:'status',...(draft?{'data-unsaved-attendance':''}:{})}));
  const got=await read(signal=>client.phase1View(tenantId,'attendance_sessions',id,{signal}));
  if(current!==revision||!isCurrent())return;
  if(!got){
   list.replaceChildren(back,emptyState({title:'Register could not be loaded',description:draft?'Your changes are still in this tab. Retry to compare them with the saved register.':'',action:{label:'Retry',onClick:()=>session(id,focusSubmit,draft)}}));
   if(draft)list.querySelector('.ui-empty-state').setAttribute('data-unsaved-attendance','');
   offerRetry(list.querySelector('.ui-empty-state button'),list.querySelector('.ui-empty-state h4'));
   return;
  }
  const s=got.record,etag=got.etag||'"'+s.version+'"',codes=[{value:'present',label:'Present'},{value:'absent',label:'Absent'},{value:'late',label:'Late'},{value:'authorised_leave',label:'Leave'}];
  if(!rosterViews.has(id))rosterViews.set(id,{});
  const rosterState=rosterViews.get(id);
  const registerHead=make('div',null,{class:'attendance-register-head'});registerHead.append(make('h5',tidyClassLabel(s.class_label||s.section_name)+' · '+readableDay(s.local_date)),statusBadge(s.status));
  // Only suggest another daily register from the same filtered date and school.
  const daily=!historyMode&&s.kind==='daily'&&s.local_date===day.value;
  if(daily){
   // A class opened from the picker may have just been generated.
   const entry=queue.find(row=>row.classId===s.section_id);
   const record={id:s.id,section_id:s.section_id,kind:s.kind,status:s.status};
   if(entry)entry.record=record;
   if(!registers.some(row=>row.id===s.id))registers.push(record);
   returnSection=s.section_id;
  }
  const index=queue.findIndex(row=>row.classId===s.section_id);
  const finished=['submitted','locked'].includes(s.status);
  const next=daily&&index>=0&&(s.allowed_actions.mark||finished)&&
   [...queue.slice(index+1),...queue.slice(0,index)].find(row=>
    (row.record?row.record.status==='open':canGenerate&&row.studentCount>0));
  const navigation=classNavigation(back,next?(next.record?'Continue next class · ':'Start next class · ')+next.name:'',async()=>{
   if(current!==revision||!isCurrent())return;
   if(list.querySelector('[data-unsaved-attendance]')){
    notice.textContent='Save your changes before switching classes.';return;
   }
   if(!canLeave())return;
   const oldForm=list.querySelector('form');
   if(oldForm)oldForm.inert=true;
   try{await openClass(next.classId);}
   finally{if(oldForm)oldForm.inert=false;}
  });
  const notice=make('p',null,{role:'status',class:'dashboard-load-status'});
  list.replaceChildren(navigation,notice,registerHead);
  if(daily&&index>=0)overviewState.page=Math.floor(index/overviewState.pageSize)+1;
  if(daily&&finished)navigation.lastElementChild.focus();
  else{registerHead.tabIndex=-1;registerHead.focus();}
  const summary=make('div');summary.append(totals(s.roster.map(row=>row.entry?.code)));list.append(summary);
  if(!s.roster.length){list.append(emptyState({title:'No students in this register',description:'Students must have an active enrolment in this class for the selected date.',level:5}));return;}
  const saved=s.roster.every(row=>row.entry&&row.entry.code!=='unknown');
  let statusMsg='';if(s.status==='submitted'){statusMsg='Submitted. This register is read-only.';}else if(!s.allowed_actions.mark){statusMsg='View only. You cannot mark this register.';}else if(saved){statusMsg='Saved. Submit the register to finish attendance for this class.';}else{statusMsg='Mark students below. You can save a partial register, then submit after everyone has a status.';}
  const hint=make('p',statusMsg,{class:'note note--status'});list.append(hint);
  if(draft&&!s.allowed_actions.mark){
   notice.textContent='This register is no longer editable. Your pending changes were not applied.';
   notice.tabIndex=-1;notice.focus();
  }
  let submit;
  if(s.allowed_actions.mark){
   // Only revert blanks filled by the most recent bulk action. Individual corrections win.
   const filled=new Set();
   const undo=actionButton({label:'Undo bulk present',variant:'quiet',onClick:()=>{
    for(const code of filled)if(code.value==='present')code.value='';
    filled.clear();changed();all.focus();
   }});
   const form=make('form',null,{'aria-label':'Mark attendance',class:'attendance-mark-form'}),inputs=[],all=actionButton({label:'Mark all present',iconName:'Check',variant:'secondary',onClick:()=>{filled.clear();for(const {code} of inputs)if(!code.value){filled.add(code);code.value='present';}changed();undo.focus();}});
   // A late-minutes error can be on a different page or hidden by the roster search.
   form.noValidate=true;
   form.append(all,undo);
   const rosterTable=table('Mark attendance',['Student','Status','Minutes late'],s.roster.map(row=>{
    const code=choose('Attendance for '+row.display_name,codes,{required:false,value:row.entry?.code==='unknown'?'':row.entry?.code||''}),late=make('input',null,{type:'number',min:1,max:600,inputmode:'numeric',enterkeyhint:'next','aria-label':'Minutes late for '+row.display_name});late.value=row.entry?.minutes_late??'';late.disabled=code.value!=='late';inputs.push({row,code,late});code.addEventListener('change',()=>{filled.delete(code);late.disabled=code.value!=='late';if(late.disabled)late.value='';changed();});late.addEventListener('input',changed);return[row.display_name,code,late];
   }),{rowHeader:true,entrySelector:'select',state:rosterState});rosterTable.querySelector('table').classList.add('attendance-mark-table');form.append(rosterTable);
   const save=actionButton({label:'Save attendance',iconName:'Check',variant:saved?'secondary':'primary'});save.type='submit';form.append(save);list.append(form);
   /** A saved mark cannot be erased by omitting the student from a partial save. */
   for(const {row,code} of inputs){
    if(row.entry&&row.entry.code!=='unknown')code.options[0].disabled=true;
   }
   /** Optional minutes can stay blank, but invalid entries must be reachable across pages. */
   const invalidMinutes=item=>item.code.value==='late'&&!item.late.validity.valid;
   const nextBlank=actionButton({label:'Next unmarked student',iconName:'ArrowRight',onClick:()=>{
    const invalid=inputs.find(invalidMinutes);
    if(invalid){rosterTable.revealRow(invalid.late);invalid.late.focus();return;}
    const item=inputs.find(item=>!item.code.value);
    if(item){rosterTable.revealRow(item.code);item.code.focus();}
   }});
   const resume=actionButton({label:'Continue attendance',iconName:'ArrowRight',onClick:()=>nextBlank.click()});
   const progress=make('p',null,{'aria-live':'polite'});
   // Point to the actual form field so a review never overwrites unsaved marks.
   const exceptions=make('select',null,{'aria-label':'Review attendance exceptions'});
   const review=field('Review absences, late arrivals and leave',exceptions);
   exceptions.addEventListener('change',()=>{
    if(!exceptions.value)return;
    const item=inputs[Number(exceptions.value)];
    exceptions.value='';
    rosterTable.revealRow(item.code);
    item.code.focus({preventScroll:true});item.code.scrollIntoView({block:'center'});
   });
   all.after(nextBlank,review);
   if(inputs.length>10)form.append(rosterActions('Attendance shortcuts',progress,resume,save));
   else nextBlank.after(progress);
   const prompt=make('option','Choose a student',{value:''});
   exceptions.append(prompt);
   const nameCounts=new Map();
   for(const {row} of inputs)nameCounts.set(row.display_name,(nameCounts.get(row.display_name)||0)+1);
   function updatePrompt(){
    const count=exceptions.options.length-1;
    review.hidden=!count;
    prompt.textContent='Choose a student ('+count+')';
   }
   // Update only the edited student. The original roster index is independent of display sorting.
   inputs.forEach((item,index)=>{
    const {code,row}=item;
    const label=row.display_name+(nameCounts.get(row.display_name)>1?' (row '+(index+1)+')':'');
    let option;
    function syncException(){
     if(!code.value||code.value==='present'){option?.remove();option=null;return;}
     if(!option){
      option=make('option',null,{value:String(index)});
      const following=Number(exceptions.lastElementChild.value)>index&&Array.from(exceptions.options).find(o=>o.value&&Number(o.value)>index);
      exceptions.insertBefore(option,following||null);
     }
     option.textContent=code.selectedOptions[0].textContent+' · '+label;
    }
    item.syncException=syncException;syncException();
    code.addEventListener('change',()=>{syncException();updatePrompt();});
   });
   updatePrompt();
   // Enter on a status or minutes field must not submit a partially marked register.
   form.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing)return;
    const item=inputs.find(entry=>entry.code===event.target||entry.late===event.target);
    if(!item)return;
    event.preventDefault();
    if(invalidMinutes(item)){item.late.focus();item.late.reportValidity();return;}
    if(event.target===item.code&&item.code.value==='late'&&!item.late.value){item.late.focus();return;}
    if(!nextBlank.disabled)nextBlank.click();
    else save.focus();
   });
   /** Never overwrite individual marks, including those outside the current page. */
   function updateBulkAction(){
    const remaining=inputs.filter(item=>!item.code.value).length;
    const errors=inputs.filter(invalidMinutes).length;
    progress.textContent=(inputs.length-remaining-errors)+' of '+inputs.length+' students marked · '+(remaining+errors)+' remaining'+(errors?' · Check minutes late (1–600 or blank)':'');
    nextBlank.querySelector('span').textContent=errors?'Fix minutes late':'Next unmarked student';
    resume.hidden=nextBlank.hidden=nextBlank.disabled=remaining+errors===0;
    undo.hidden=!filled.size;
    all.disabled=remaining===0;
    all.querySelector('span').textContent=remaining===0?'Everyone marked':remaining===inputs.length?'Mark all present':'Mark remaining '+remaining+' present';
   }
   updateBulkAction();
   /** Compare the same fields used for a partial save so reverting an edit restores Submit. */
   function hasChange({row,code,late}){
    const original=row.entry?.code==='unknown'?'':row.entry?.code||'';
    const minutes=code.value==='late'&&late.value!==''?late.valueAsNumber:null;
    return original!==code.value||!late.validity.valid||(row.entry?.minutes_late??null)!==minutes;
   }
   /** Avoid refreshing a draft when a teacher returns to the tab. */
   function changed(){
    notice.textContent='';updateBulkAction();
    const dirty=inputs.some(hasChange);
    form.toggleAttribute('data-unsaved-attendance',dirty);
    summary.replaceChildren(totals(inputs.map(item=>item.code.value)));
    if(submit)submit.disabled=!saved||dirty;
    hint.textContent=dirty?'Unsaved changes. Save attendance before submitting.':statusMsg;
   }
   if(draft){
    const panel=make('section',null,{class:'marks-review','aria-label':'Review unsaved attendance',tabindex:'-1'});
    list.insertBefore(panel,form);
    const conflicts=[];
    let removed=draft.edits.size;
    form.addEventListener('input',event=>{if(event.target.closest('tbody'))panel.hidden=true;});
    form.addEventListener('click',event=>{if(all.contains(event.target))panel.hidden=true;});
    /** Treat status and minutes as one decision. Notes always come from the refreshed register. */
    function same(left,right){
     return (left?.code??'unknown')===(right?.code??'unknown')&&(left?.minutes_late??null)===(right?.minutes_late??null);
    }
    /** Restore by roster item identity, independent of display sorting and pagination. */
    function restore(item,value){
     item.code.value=value.code;
     item.late.disabled=value.code!=='late';
     item.late.value=value.minutes_late??'';
     item.syncException();
    }
    for(const [index,item] of inputs.entries()){
     const edit=draft.edits.get(item.row.roster_item_id);
     if(!edit||edit.student!==item.row.student_id)continue;
     removed--;
     const latest=item.row.entry;
     if(same(latest,edit.mine))continue;
     if(same(latest,edit.before))restore(item,edit.mine);
     else conflicts.push({item,index,mine:edit.mine});
    }
    /** Require one explicit choice per collision before enabling save or submission. */
    function compare(){
     panel.replaceChildren();
     if(draft.confirmed)panel.append(make('p',draft.confirmed+' entries already saved. Only the remaining edits need review.'));
     if(removed)panel.append(make('p','Edits excluded because the roster changed: '+removed));
     const conflict=conflicts[0];
     form.inert=!!conflict;
     if(conflict){
      form.setAttribute('data-unsaved-attendance','');
      const {item,index,mine}=conflict;
      const name=item.row.display_name;
      panel.append(make('strong','Review attendance · '+conflicts.length+' remaining'),
       make('h5',name+(nameCounts.get(name)>1?' (row '+(index+1)+')':'')),
       make('p','Another teacher saved a different entry. Choose which one to keep.'));
      for(const [label,value] of [['Keep my edit',mine],['Use saved edit',item.row.entry]]){
       const text=(codes.find(c=>c.value===value?.code)?.label||'Unmarked')+
        (value?.code==='late'?' · '+(value.minutes_late==null?'Minutes unspecified':value.minutes_late+' min'):'');
       panel.append(editChoice(label,text,()=>{
        if(value===mine)restore(item,mine);
        conflicts.shift();compare();
       }));
      }
     }else{
      updatePrompt();changed();
      const first=inputs.find(hasChange);
      panel.append(make('strong',first?'Check your restored attendance before saving.':'The saved register is up to date.'));
      if(first)panel.append(make('p',inputs.filter(hasChange).length+' unsaved across all pages.'),actionButton({label:'Review restored edits',iconName:'ArrowRight',onClick:()=>{
       rosterTable.reviewRow(first.code);first.code.focus();
      }}));
     }
     panel.focus();
    }
    compare();
   }
   /** Partial saves are allowed; only students with a chosen status are sent. Submit still requires every student. */
   form.addEventListener('submit',event=>{
    event.preventDefault();
    const invalid=inputs.find(invalidMinutes);
    if(invalid){
     hint.textContent='Enter 1 to 600 minutes late for '+invalid.row.display_name+', or leave minutes blank.';
     rosterTable.revealRow(invalid.late);invalid.late.focus();invalid.late.reportValidity();return;
    }
    const entries=inputs.filter(item=>item.code.value&&hasChange(item)).map(({row,code,late})=>{
     const minutes=code.value==='late'&&late.value!==''?Number(late.value):null;
     return{roster_item_id:row.roster_item_id,code:code.value,minutes_late:minutes,note:row.entry?.note??null};
    });
    if(!entries.length){hint.textContent='Choose or change a student status before saving.';return;}
    const [body,...remaining]=rosterBatches('entries',entries);
    const originals=new Map(s.roster.map(row=>[row.roster_item_id,row]));
    const edits=new Map(entries.map(mine=>{
     const row=originals.get(mine.roster_item_id);
     return [mine.roster_item_id,{student:row.student_id,before:row.entry,mine}];
    }));
    // Drop confirmed IDs before advancing. A colleague can legitimately change them again.
    const pending={edits,confirmed:0};
    write({resource:'attendance_sessions',action:'mark',id:s.id,etag,body,remaining,
     onBatchConfirmed:batch=>{
      for(const entry of batch.entries)if(edits.delete(entry.roster_item_id))pending.confirmed++;
     },
     recoverRoster:()=>session(id,false,pending),done:'Attendance saved successfully.',reload:()=>session(id)
    },()=>session(id,true));
   });
  }else list.append(table('Attendance',['Student','Status'],s.roster.map(row=>[row.display_name,row.entry?.code==='late'&&row.entry.minutes_late!=null?'Late · '+row.entry.minutes_late+' min':statusBadge(row.entry?.code||'unmarked')]),{state:rosterState}));
  if(s.allowed_actions.submit){submit=actionButton({label:'Submit register',iconName:'Check',variant:'primary',onClick:()=>write({resource:'attendance_sessions',action:'submit',id:s.id,etag,body:{},done:'Register submitted and locked.',reload:()=>session(id)},()=>session(id))});submit.disabled=!saved||!!list.querySelector('[data-unsaved-attendance]');navigation.insertBefore(submit,back.nextSibling);if(focusSubmit&&saved)submit.focus();}
  if(s.allowed_actions.correct){
   const marked=s.roster.filter(row=>row.entry&&row.entry.code!=='unknown'),entry=choose('Student',marked.map(row=>({value:row.entry.id,label:row.display_name}))),code=choose('Corrected status',codes),reason=make('input',null,{required:true,maxlength:1000}),details=make('details',null,{class:'op-disclosure'}),form=make('form',null,{class:'inline','aria-label':'Correct submitted attendance'});
   form.append(field('Student',entry),field('Corrected status',code),field('Reason',reason),make('button','📝 Record correction',{type:'submit'}));details.append(make('summary','✏️ Correct submitted attendance'),form);list.append(details);
   /** Offer only statuses that can change the selected student's saved attendance. */
   function updateCorrectionChoices(){
    const currentCode=marked.find(item=>item.entry.id===entry.value)?.entry.code;
    for(const option of code.options)option.disabled=option.value!==''&&option.value===currentCode;
    code.value='';code.disabled=!currentCode;
   }
   /** Keep a correction draft tied to one student and one saved register. */
   function trackCorrection(){
    form.toggleAttribute('data-unsaved-attendance',!!(code.value||reason.value.trim()));
   }
   entry.addEventListener('change',()=>{
    if(entry.dataset.chosen)reason.value='';
    entry.dataset.chosen=entry.value?'yes':'';
    updateCorrectionChoices();trackCorrection();
   });
   code.addEventListener('change',trackCorrection);
   reason.addEventListener('input',trackCorrection);
   updateCorrectionChoices();
   form.addEventListener('submit',event=>{
    event.preventDefault();if(!form.reportValidity())return;
    const row=marked.find(item=>item.entry.id===entry.value);
    if(!row||!code.value||code.value===row.entry.code)return;
    write({resource:'attendance_sessions',action:'correct',id:s.id,etag,body:{entry_id:entry.value,expected_code:row.entry.code,new_code:code.value,reason:reason.value},done:'✅ Correction recorded.',reload:()=>session(id)},()=>session(id));
   });
  }
  if(s.amendments.length)list.append(table('Correction history',['Changed','From','To','Reason'],s.amendments.map(row=>[new Date(row.created_at).toLocaleString(),row.previous_code.replaceAll('_',' '),row.new_code.replaceAll('_',' '),row.reason])));
 }
 day.addEventListener('change',()=>{
  historyMode=false;overviewState.page=1;
  if(filter.reportValidity()){load();return;}
  // A cleared or future date must not leave the previous day's register actions available.
  ++revision;loadController?.abort();list.replaceChildren();help.hidden=true;
 });
 filter.addEventListener('submit',event=>{event.preventDefault();historyMode=false;load();});
 await load();
}
