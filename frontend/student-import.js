import {dataTable,dom,formField,pageHeader,actionButton,tableRange,pagination,TABLE_PAGE_SIZES,calendarToday} from './ui.js';
import {setupFields} from './setup-fields.js';

const headers=['local_reference','legal_name','preferred_name','birth_date','gender_code','class'];
const fields=setupFields.students.filter(f=>headers.includes(f.name));

/** Read one CSV record, including comma-containing names and doubled quotes. Embedded line breaks are invalid student fields. */
function cells(line){
 const values=[];
 let value='',quoted=false,closed=false;
 for(let i=0;i<line.length;i++){
  const ch=line[i];
  if(quoted){
   if(ch!=='"')value+=ch;
   else if(line[i+1]==='"'){value+='"';i++;}
   else{quoted=false;closed=true;}
  }else if(ch===','){values.push(value.trim());value='';closed=false;}
  else if(ch==='"'&&!value&&!closed)quoted=true;
  else if(closed||ch==='"')return null;
  else value+=ch;
 }
 return quoted?null:[...values,value.trim()];
}

/** Keep both occurrences of a repeated student number out of the import. */
export function previewStudents(text,today,existing){
 const lines=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
 const columns=cells(lines.shift())?.map(name=>name.toLowerCase());
 if(!columns||columns.some(name=>!headers.includes(name))||columns.length!==new Set(columns).size||
    !columns.includes('local_reference')||!columns.includes('legal_name'))throw Error('Use the template headings. Student number and full name are required.');
 const rows=[],counts=new Map();
 for(const [index,line] of lines.entries()){
  if(!line.trim())continue;
  if(rows.length>=1000)throw Error('Choose a file with at most 1,000 students.');
  const values=cells(line),body={},issues=[];
  if(!values||values.length!==columns.length)issues.push('Check quotes and column count');
  else{
   columns.forEach((column,i)=>{if(values[i])body[column]=values[i];});
   for(const field of fields){
    const value=body[field.name];
    if(!value&&field.required)issues.push('Missing '+(field.name==='local_reference'?'student number':'full name'));
    if(value&&([...value].length>field.maxLength||/[\u0000-\u001f\u007f]/u.test(value)))issues.push('Check '+field.name);
   }
   const date=body.birth_date;
   if(date&&(!/^\d{4}-\d\d-\d\d$/.test(date)||date.startsWith('0000')||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>today))issues.push('Check birth date');
   if(body.gender_code&&!['female','male','other','not_stated'].includes(body.gender_code))issues.push('Check gender code');
   const ref=body.local_reference;
   if(ref)counts.set(ref,(counts.get(ref)||0)+1);
  }
  const group=body.class||'';
  delete body.class;
  rows.push({line:index+2,body,group,issues});
 }
 if(!rows.length)throw Error('Add at least one student below the headings.');
 const grouped=rows.some(row=>row.group);
 for(const row of rows){
  if(grouped&&!row.group)row.issues.push('Missing class');
  if(row.group.length>160||/[\u0000-\u001f\u007f]/u.test(row.group))row.issues.push('Check class name');
  const ref=row.body.local_reference;
  if(counts.get(ref)>1)row.issues.push('Repeated number in file');
  if(existing.has(ref))row.issues.push('Already in this school');
 }
 return rows;
}

/** Preview locally and reuse individual audited creates. No uploaded file or student data is stored in browser storage. */
export function mountStudentImport({root,client,tenantId,school,recovery=null,canEnrol=false,onBulk,onEnrolments,current,onBack,onSessionEnded}){
 let remaining=0,fileHash='',batch=recovery?.plan,registered=!!recovery;
 let disposed=false,running=false,paused=false,queue=[],position=0,rows=[];
 const live=()=>!disposed&&current();
 const file=dom('input',null,{type:'file',accept:'.csv,text/csv'});
 const status=dom('p',null,{role:'status','aria-live':'polite'}),preview=dom('div');
 const progress=dom('progress',null,{'aria-label':'Students imported',hidden:true});
 const actions=dom('div',null,{class:'setup-form-actions'});
 const back=actionButton({label:'Back to students',onClick:onBack});
 const start=actionButton({label:'Import ready students',variant:'primary',onClick:run});
 const pause=actionButton({label:'Pause import',onClick:()=>{paused=true;pause.disabled=true;}});
 const template=dom('a','Download CSV template',{download:'students.csv',href:'data:text/csv;charset=utf-8,'+encodeURIComponent((canEnrol?headers:headers.slice(0,-1)).join(',')+'\r\n')});
 start.hidden=pause.hidden=true;
 actions.append(back,start,pause);
 root.replaceChildren(pageHeader({title:(recovery?'Resume import — ':'Import students — ')+school.name,level:3,description:'Existing records stay unchanged. New students remain prospects until an enrolment is approved and applied.'}),
  template,dom('p','Use UTF-8 CSV with student numbers and full names. Optional fields include preferred name, birth date (YYYY-MM-DD) and gender code (female, male, other or not_stated).'),
  dom('p',canEnrol?'For multiple classes, use the class column. Enter a section name or Grade / Section. Review each group before importing. Leave the entire column blank for a single class or profiles only.':'Only profile import is available with your permissions.'),
  formField('Student CSV file',file),status,progress,actions,preview);
 const today=calendarToday(school.calendar_timezone||school.timezone||'UTC');
 const assign=dom('input',null,{type:'checkbox'}),billable=dom('input',null,{type:'checkbox'});
 const year=dom('select',null,{'aria-label':'Academic year'}),section=dom('select',null,{'aria-label':'Class and section'}),date=dom('input',null,{type:'date',required:true});
 const panel=dom('div'),hint=dom('p',null,{role:'status'}),settings=dom('fieldset');
 const manage=onEnrolments?actionButton({label:'Review draft enrolments',onClick:onEnrolments}):null;
 let options=null,loading=false,locked=false,plan=null,request=0,checkedDay=null;
 const groups=new Map(),targets=new Map(),mapping=dom('div'),summary=dom('p');
 const single=formField('Class and section',section);
 const bulk=onBulk?actionButton({label:'Review this import for approval',onClick:()=>onBulk(rows.filter(r=>r.draftId).map(r=>r.draftId))}):null;
 if(bulk){bulk.hidden=true;actions.append(bulk);}
 /** Match only unique names. Every ambiguous or unrecognised CSV group requires an explicit choice. */
 function mapClasses(){
  mapping.replaceChildren();single.hidden=groups.size>0;
  if(!groups.size)return;
  const names=new Map();
  for(const [id,x] of targets){
   for(const label of new Set([x.name,x.label])){
    const key=label.trim().toLowerCase();
    names.set(key,names.has(key)?'':id);
   }
  }
  const lines=[];
  for(const [label,group] of groups){
   const choice=dom('select',null,{'aria-label':'Class for '+label});
   const chosen=group.year===year.value?group.id:names.get(label.toLowerCase());
   choice.append(dom('option','Choose class',{value:''}));
   /** Build large option lists only when a picker is used. */
   function expand(){
    if(choice.dataset.loaded)return;
    const saved=choice.value;
    choice.replaceChildren(...Array.from(section.options,o=>o.cloneNode(true)));
    choice.value=saved;choice.dataset.loaded='yes';
   }
   if(targets.has(chosen)){
    choice.append(dom('option',targets.get(chosen).display,{value:chosen}));
    choice.value=chosen;
   }
   if(groups.size*targets.size<5000)expand();
   else for(const event of ['focus','pointerdown','keydown'])choice.addEventListener(event,expand);
   group.id=choice.value;group.year=year.value;
   choice.addEventListener('change',()=>{group.id=choice.value;check();});
   lines.push([label,group.count,choice]);
  }
  mapping.append(dataTable('Class assignments',['CSV class','Students','Destination'],lines),summary);
 }
 /** Count all aliases together so two CSV groups cannot claim the same seats. */
 function checkGroups(){
  const demand=new Map();
  for(const group of groups.values()){
   if(!targets.has(group.id)){summary.textContent='';return 'Choose a destination for every CSV class.';}
   demand.set(group.id,(demand.get(group.id)||0)+group.count);
  }
  const issues=[];
  for(const [id,count] of demand){
   const x=targets.get(id);
   if(count>x.available)issues.push(x.label+' needs '+count+' seats and has '+x.available+' available.');
  }
  summary.textContent=demand.size+(demand.size===1?' destination class':' destination classes')+' · '+queue.length+' students';
  return issues.join(' ');
 }
 /** Lock all assignments once the first write starts. */
 function check(){
  if(locked)return;
  start.disabled=queue.length>remaining;
  start.textContent='Import '+queue.length+' ready student'+(queue.length===1?'':'s');
  if(start.disabled){status.textContent=queue.length+' ready. '+(rows.length-queue.length)+' skipped. '+capacityMessage(queue.length,remaining);return;}
  if(!assign.checked){
   if(groups.size){start.disabled=true;status.textContent='This file includes classes. Enable class assignment or remove the class column for a profile-only import.';}
   return;
  }
  start.disabled=true;
  if(!options)return;
  const selected=options.sections.find(x=>x.id===section.value&&x.academic_year_id===year.value);
  const issue=groups.size?checkGroups():'';
  if(!year.value)hint.textContent='Activate a current or upcoming academic year first.';
  else if(!groups.size&&!selected)hint.textContent=section.disabled?'No active classes for this year. Activate a programme, grade and section first.':'Choose a class for all ready students.';
  else if(!date.value||!date.checkValidity())hint.textContent='Choose a start date between '+date.min+' and '+date.max+'.';
  else if(checkedDay!==date.value)hint.textContent='Checking seats for this start date…';
  else if(issue)hint.textContent=issue;
  else if(!groups.size&&queue.length>selected.available)hint.textContent=selected.available+(selected.available===1?' seat':' seats')+' available. This file needs '+queue.length+'. Split the file or choose another class.';
  else{
   hint.textContent=(groups.size?'Class sizes checked through ':selected.available+' of '+selected.capacity+' seats available through ')+date.max+'. Drafts do not reserve seats. An authorised reviewer must approve before placements can be applied.';
   start.disabled=false;
   start.textContent='Import and create '+queue.length+' enrolment draft'+(queue.length===1?'':'s');
  }
 }
 /** Derive the programme from the section and avoid carrying dates across years. */
 function changeYear(){
  const currentYear=options.years.find(y=>y.id===year.value);
  date.min=currentYear?.starts_on||'';date.max=currentYear?.ends_on||'';
  date.value=currentYear?(today<date.min?date.min:today):'';
  renderSections();
  if(date.value&&date.value!==checkedDay)refreshSeats();
 }
 /** Preserve a valid choice when a new start date changes seat counts. */
 function renderSections(){
  const previous=section.value;targets.clear();
  const grades=new Map(options.grades.filter(g=>g.status==='active').map(g=>[g.id,g]));
  const programmes=new Map(options.programmes.filter(p=>p.status==='active').map(p=>[p.id,p.name]));
  section.replaceChildren(dom('option','Choose class',{value:''}));
  for(const x of options.sections){
   const g=grades.get(x.grade_id);
   if(x.status!=='active'||x.academic_year_id!==year.value||!g||g.programme_id!==x.programme_id||!programmes.has(x.programme_id))continue;
   const label=g.name+' / '+x.name,display=label+' · '+programmes.get(x.programme_id)+' · '+x.available+(x.available===1?' seat free':' seats free');
   targets.set(x.id,{...x,label,display});
   section.append(dom('option',display,{value:x.id}));
  }
  section.disabled=section.options.length===1;
  if([...section.options].some(o=>o.value===previous))section.value=previous;
  if(section.options.length===2)section.selectedIndex=1;
  mapClasses();
  check();
 }
 /** Ignore late lookups after a date change or navigation. */
 async function refreshSeats(){
  const id=++request,day=date.value;
  check();
  if(!day||!date.checkValidity()||day===checkedDay||!options)return;
  try{
   const data=await client.enrolmentPlacementOptions(tenantId,school.id,day);
   if(!live()||locked||request!==id||day!==date.value)return;
   options=data;checkedDay=day;renderSections();
  }catch(error){
   if(live()&&request===id&&!denied(error))hint.textContent='Could not check seats. Choose the start date again.';
  }
 }
 year.addEventListener('change',changeYear);
 section.addEventListener('change',check);date.addEventListener('input',refreshSeats);
 assign.addEventListener('change',async()=>{
  request++;panel.hidden=!assign.checked;
  if(groups.size&&assign.checked)status.textContent=queue.length+' ready. '+(rows.length-queue.length)+' skipped. Review the rows before importing.';
  if(!assign.checked||loading){check();return;}
  loading=true;options=null;check();hint.textContent='Checking classes and available seats…';
  year.replaceChildren();section.replaceChildren();date.value='';
  try{
   const data=await client.enrolmentPlacementOptions(tenantId,school.id,today);
   if(!live()||locked)return;
   options=data;checkedDay=today;
   for(const y of data.years.filter(y=>y.status==='active'&&y.ends_on>=today&&y.starts_on<=y.ends_on).sort((a,b)=>a.starts_on.localeCompare(b.starts_on))){
    year.append(dom('option',y.label,{value:y.id}));
   }
   changeYear();
  }catch(error){
   if(live()&&!denied(error))hint.textContent='Could not check classes. Clear the class option and select it again to retry.';
  }finally{loading=false;}
 });
 panel.hidden=true;
 const fields=dom('div',null,{class:'setup-form-actions'});
 fields.append(formField('Academic year',year),single,formField('Starts on',date));
 panel.append(fields,mapping,formField('Include these students in billing after placement',billable),hint);
 const assignment=formField('Assign all ready students to one class',assign);
 settings.append(dom('legend','Class placement'),assignment,panel);
 if(canEnrol&&!recovery)actions.before(settings);
 if(recovery)status.textContent='Choose the original CSV. Saved changes will be skipped.';
 if(manage){manage.hidden=true;actions.append(manage);}
 /** Stop queued writes on navigation or lost access, even if one request is still completing. */
 function dispose(){disposed=true;groups.clear();targets.clear();options=null;rows=[];queue=[];file.value='';root.replaceChildren();}
 /** Clear private records on authority failures. */
 function denied(error){
  if(![401,403,404].includes(error.status))return false;
  dispose();back.disabled=false;
  if(error.status===401)onSessionEnded();
  else root.append(dom('p','Student access changed. Reopen Students to check access.',{role:'alert'}),back);
  return true;
 }
 /** Filter the entire preview but mount only a single page, including on a paused import. */
 function review(){
  const classColumn=recovery&&plan?'Saved class':groups.size?'CSV class':'';
  const headers=['Line','Student number','Full name',...(classColumn?[classColumn]:[]),'Result'];
  const records=rows.map(row=>{
   const state=row.issues.length?'skipped':row.drafted||row.saved&&!plan?'saved':'pending';
   const label=row.issues.join(' · ')||(row.drafted?'Draft created':row.saved&&plan?'Profile saved · draft pending':row.saved?'Imported':'Ready');
   const values=[String(row.line),row.body.local_reference||'—',row.body.legal_name||'—',...(classColumn?[row.destination||row.group]:[]),label];
   return {state,values,text:values.join(' ').toLowerCase()};
  });
  const search=dom('input',null,{type:'search','aria-label':'Search import preview'});
  const filter=dom('select',null,{'aria-label':'Import result'}),size=dom('select',null,{'aria-label':'Rows per page for Import preview'});
  for(const [value,label] of [['all','All rows'],['pending','Remaining'],['skipped','Skipped'],['saved','Saved']]){
   const count=value==='all'?records.length:records.filter(r=>r.state===value).length;
   filter.append(dom('option',label+' ('+count+')',{value}));
  }
  if(records.some(r=>r.state==='saved')&&records.some(r=>r.state==='pending'))filter.value='pending';
  for(const n of TABLE_PAGE_SIZES)size.append(dom('option',String(n),{value:String(n)}));
  let page=1;
  const controls=dom('div',null,{class:'setup-form-actions'}),list=dom('div');
  /** Search and filters only change what is visible, never the import queue. */
  function render(){
   const term=search.value.trim().toLowerCase(),limit=Number(size.value);
   const matches=records.filter(r=>(filter.value==='all'||filter.value===r.state)&&r.text.includes(term));
   const pages=Math.max(1,Math.ceil(matches.length/limit));
   const slice=matches.slice((page-1)*limit,page*limit);
   list.replaceChildren(dom('p',tableRange(page,limit,slice.length,matches.length),{role:'status'}));
   if(slice.length)list.append(dataTable('Import preview',headers,slice.map(row=>row.values)));
   if(pages>1)list.append(pagination({label:'Import preview',page,pages,onPage:go,hasPrevious:page>1,hasNext:page<pages,onPrevious:()=>go(page-1),onNext:()=>go(page+1)}));
  }
  /** Reset to page one after a change in search or page size. */
  function go(n){page=n;render();}
  search.addEventListener('input',()=>go(1));
  for(const field of [filter,size])field.addEventListener('change',()=>go(1));
  controls.append(formField('Search import preview',search),formField('Import result',filter),formField('Rows per page',size),
   actionButton({label:'Clear preview filters',onClick:()=>{search.value='';filter.value='all';go(1);}}));
  preview.replaceChildren(controls,dom('p','Filters only change the preview. Import includes all ready rows.',{class:'note'}),list);
  render();
 }
 /** Check only numbers from valid rows. Never download an entire directory for a file. */
 async function availability(items){
  const references=items.filter(row=>!row.issues.length&&!row.saved).map(row=>row.body.local_reference);
  return client.checkImport(tenantId,school.id,{references});
 }
 /** Avoid starting a partial import when the student limit is already known. */
 function capacityMessage(count,remaining){
  return 'Space for '+remaining+' more students. This file needs '+count+'. Reduce the file by '+(count-remaining)+' or check your student limit.';
 }
 /** Match the exact original file before binding saved row numbers to student profiles. */
 async function restore(text){
  const {plan:saved,receipts}=recovery;
  if(fileHash!==saved.file_hash){status.textContent='This file differs from the original CSV. Choose the unchanged file.';return;}
  const parsed=previewStudents(text,today,new Set()),byLine=new Map(parsed.map(row=>[row.line,row]));
  const placement=saved.kind==='place';
  if(placement&&!canEnrol){status.textContent='Class assignment access is required.';return;}
  const choices=placement?await client.enrolmentPlacementOptions(tenantId,school.id,saved.start):null;
  if(!live())return;
  const sections=new Map(choices?.sections.map(s=>[s.id,s])),grades=new Map(choices?.grades.map(g=>[g.id,g.name]));
  const restored=[];
  for(const [i,item] of saved.items.entries()){
   const row=byLine.get(item.line),receipt=receipts[i],x=sections.get(item.section);
   if(!row||row.issues.length||placement&&(!x||x.programme_id!==item.programme||x.academic_year_id!==saved.year)){
    status.textContent='The saved rows or classes changed. Check the school records before continuing.';return;
   }
   row.saved=receipt.student;row.drafted=!!receipt.enrolment;row.draftId=receipt.enrolment;
   if(placement){row.target=x;row.destination=grades.get(x.grade_id)+' / '+x.name;}
   restored.push(row);
  }
  const pending=restored.filter(row=>placement?!row.drafted:!row.saved);
  const check=await availability(pending);
  if(!live())return;
  const existing=new Set(check.existing);
  const conflict=pending.find(row=>!row.saved&&existing.has(row.body.local_reference));
  if(conflict){status.textContent='Line '+conflict.line+' now matches an existing student. Check Students before resuming.';return;}
  const needed=pending.filter(row=>!row.saved).length;
  if(needed>check.remaining){status.textContent='Cannot resume yet. '+capacityMessage(needed,check.remaining);return;}
  if(placement){
   const waiting=new Map();
   for(const r of pending)waiting.set(r.target.id,(waiting.get(r.target.id)||0)+1);
   const year=choices.years.find(y=>y.id===saved.year);
   if(!year||year.status!=='active'||year.ends_on!==saved.end||year.starts_on>saved.start||saved.end<today){
    status.textContent='The saved school year or dates are no longer available. Check academic years before resuming.';return;
   }
   const activeGrades=new Set(choices.grades.filter(g=>g.status==='active').map(g=>g.id));
   const activeProgrammes=new Set(choices.programmes.filter(p=>p.status==='active').map(p=>p.id));
   for(const r of pending){
    const x=r.target,count=waiting.get(x.id);
    if(x.status!=='active'||!activeGrades.has(x.grade_id)||!activeProgrammes.has(x.programme_id)){
     status.textContent=r.destination+' is no longer active. Check class setup before resuming.';return;
    }
    if(count>x.available){status.textContent=r.destination+' needs '+count+' seats and has '+x.available+' available. Check class capacity before resuming.';return;}
   }
  }
  rows=restored;
  queue=pending;
  for(const [i,row] of restored.entries()){
   row.key=saved.id+':student:'+(i+1);row.draftKey=saved.id+':placement:'+(i+1);
  }
  position=0;
  plan=placement?{school_id:school.id,academic_year_id:saved.year,effective_from:saved.start,effective_to:saved.end,billable:saved.billable}:null;
  locked=settings.disabled=true;settings.hidden=true;
  status.textContent=(rows.length-queue.length)+' of '+rows.length+' saved. Review the remaining rows.'+(placement?' '+saved.start+' – '+saved.end+' · '+(saved.billable?'Billable':'Not billable'):'');
  review();start.textContent='Resume import';start.hidden=false;start.disabled=false;
 }
 /** Persist the exact queue before sending any individual write. No student CSV fields are uploaded here. */
 function manifest(){
  return {id:crypto.randomUUID(),kind:plan?'place':'import',file_hash:fileHash,
   ...(plan?{year:plan.academic_year_id,start:plan.effective_from,end:plan.effective_to,billable:plan.billable}:{}),
   items:queue.map(r=>({line:r.line,...(plan?{section:r.target.id,programme:r.target.programme_id}:{})}))};
 }
 file.addEventListener('change',async()=>{
  if(running||!live())return;
  if(!recovery){batch=null;registered=false;}
  if(locked){locked=settings.disabled=false;plan=null;assign.checked=billable.checked=false;panel.hidden=true;options=null;}
  if(manage)manage.hidden=true;
  if(bulk)bulk.hidden=true;
  groups.clear();mapping.replaceChildren();single.hidden=false;
  assignment.firstChild.textContent='Assign all ready students to one class';
  const selected=file.files[0];rows=[];queue=[];position=0;preview.replaceChildren();start.hidden=progress.hidden=true;status.textContent='';
  if(!selected)return;
  if(selected.size>2097152){status.textContent='Choose a CSV smaller than 2 MB.';return;}
  file.disabled=true;status.textContent='Checking student numbers…';
  try{
   const bytes=await selected.arrayBuffer();
   const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
   fileHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   if(!live())return;
   if(recovery){
    if(fileHash!==recovery.plan.file_hash){status.textContent='This file differs from the original CSV. Choose the unchanged file.';return;}
    const latest=await client.batchHistory(tenantId,school.id,0,recovery.id);
    if(!live())return;
    recovery=latest.items[0];
    if(recovery.completed===recovery.total){status.textContent='This import is already complete. No changes needed.';return;}
    await restore(text);return;
   }
   try{rows=previewStudents(text,today,new Set());}
   catch(error){status.textContent=error.message;return;}
   const result=await availability(rows);
   if(!live())return;
   remaining=result.remaining;
   const existing=new Set(result.existing);
   for(const row of rows)if(existing.has(row.body.local_reference))row.issues.push('Already in this school');
   queue=rows.filter(row=>!row.issues.length);
   for(const row of queue)if(row.group){
    if(!groups.has(row.group))groups.set(row.group,{count:0});
    groups.get(row.group).count++;
   }
   review();start.hidden=!queue.length;
   status.textContent=queue.length+' ready. '+(rows.length-queue.length)+' skipped. Review the rows before importing.';
   if(groups.size){
    assignment.firstChild.textContent='Assign students using CSV classes';
    if(!canEnrol){start.disabled=true;status.textContent='Class assignment requires enrolment access. Remove the class column to import profiles only.';return;}
    if(!assign.checked){assign.checked=true;assign.dispatchEvent(new Event('change'));}
    else if(options)mapClasses();
   }
   check();
  }catch(error){
   if(live()&&!denied(error))status.textContent='Could not check the file or directory. Choose a UTF-8 CSV and try again.';
  }finally{if(live()){file.disabled=false;file.value='';}}
 });
 /** Keep each key until its receipt arrives so lost responses can be retried safely. */
 async function run(){
  if(!live()||running||position>=queue.length)return;
  if(!locked){
   check();if(start.disabled)return;
   if(assign.checked){
    for(const row of queue)row.target=targets.get(row.group?groups.get(row.group).id:section.value);
    plan={school_id:school.id,academic_year_id:year.value,effective_from:date.value,effective_to:date.max,billable:billable.checked};
   }
   locked=settings.disabled=true;
  }
  running=true;preview.hidden=true;paused=false;start.hidden=true;pause.hidden=false;pause.disabled=false;
  back.disabled=file.disabled=true;progress.hidden=false;progress.max=queue.length;progress.value=position;
  try{
   if(!registered){
    batch??=manifest();
    status.textContent='Saving import progress…';
    await client.saveBatch(tenantId,school.id,batch);
    if(!live())return;
    registered=true;
   }
   while(live()&&!paused&&position<queue.length){
    const row=queue[position];
    row.key??=batch.id+':student:'+(position+1);
    status.textContent=position+' of '+queue.length+' imported. Processing line '+row.line+'.';
    if(!row.saved){
     const saved=await client.setupWrite(tenantId,'students','create',{...row.body,school_id:school.id},{key:row.key});
     if(!live())return;
     row.saved=saved.record.id;
    }
    if(plan){
     row.draftKey??=batch.id+':placement:'+(position+1);
     const draft=await client.setupWrite(tenantId,'enrolments','create',{...plan,programme_id:row.target.programme_id,section_id:row.target.id,student_id:row.saved},{key:row.draftKey});
     if(!live())return;
     row.draftId=draft.record.id;row.drafted=true;
    }
    progress.value=++position;
   }
   if(live())status.textContent=recovery&&position===queue.length?'Import complete. '+rows.length+' saved.':position===queue.length?position+' imported. '+(rows.length-position)+' skipped. '+(plan?position+' enrolment drafts need approval and application.':'Return to Students to enrol them.'):'Paused after '+position+' of '+queue.length+'.';
  }catch(error){
   if(!live()||denied(error))return;
   if(!registered){status.textContent=error.code==='CAPACITY_EXCEEDED'?'Capacity changed. Choose the CSV again to check the latest student limit.':'Could not confirm batch history. No students were imported. Retry to continue.';return;}
   const detail=error.code==='CAPACITY_EXCEEDED'?'Student capacity reached.':error.status===422?'Check the values in the file.':error.code==='CONFLICT'?'Check for an existing student number.':'Retry to confirm the last student.';
   if(plan&&queue[position].saved){
    status.textContent='Profile saved for line '+queue[position].line+'. '+([409,422].includes(error.status)
     ?'Check the student in Enrolments for a conflicting placement. The profile has been saved.'
     :'Resume to confirm its enrolment draft before leaving this page.');
    return;
   }
   status.textContent=position+' imported. Stopped at line '+queue[position].line+'. '+detail+' Saved students are retained.';
  }finally{
   if(live()){
    running=false;preview.hidden=false;back.disabled=file.disabled=false;pause.hidden=true;
    // Keep the original retry key while a profile has an unconfirmed placement.
    const pending=Boolean(plan&&queue[position]?.saved);
    if(registered&&position<queue.length)status.textContent+=' After leaving, use My batch history and the original CSV to resume.';
    file.disabled=pending;
    if(bulk)bulk.hidden=!plan||position!==queue.length;
    if(manage)manage.hidden=pending||!plan||!position;
    start.hidden=position===queue.length;start.textContent='Resume import';review();
   }
  }
 }
 return dispose;
}
