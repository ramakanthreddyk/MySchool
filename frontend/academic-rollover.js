import {notify} from './ui-feedback.js';
import {pagination,tableRange,TABLE_PAGE_SIZES,calendarToday,dom,formField,pageHeader,dataTable,actionButton} from './ui.js';

/** Render the existing school's bulk year transition inside Academic years. */
export function mountAcademicRollover({root,client,tenantId,schoolId,sourceYearId=null,batchId=null,calendarTimezone='UTC',onSessionEnded,onBack}){
 let disposed=false,working=false,preview=null,loaded=null,years=[],sections=[],page=0,attempt=null;
 let studentQuery='',classId='',filter='all',size=25;
 const mappings=new Map(),exceptions=new Map(),status=dom('p',null,{role:'status','aria-live':'polite'}),main=dom('div',null,{class:'setup-rollover'});
 const workflow=dom('div');
 workflow.append(pageHeader({title:'Promote students to the next year',description:'MySchool creates active placements for the target year after you review class mappings, repeaters, transfers and capacity. Existing placements stay in the old year.',level:3}),actionButton({label:'Back to academic years',onClick:onBack}),dom('p','Automatic mapping matches the same section letter/name to the next grade, for example 6 A to 7 A. Review every suggestion before confirming.',{class:'note'}),status,main);
 root.replaceChildren(workflow);
 /** Fetch every authorised setup page for the selected school. */
 async function all(table){const items=[];let cursor=null;do{const result=await client.setupList(tenantId,table,{school_id:schoolId,limit:'100',...(cursor?{cursor}:{})});items.push(...result.items);cursor=result.next_cursor;}while(cursor&&!disposed);return items;}
 /** Build one labelled option picker without exposing IDs as labels. */
 function picker(label,options,value,onChange){const select=dom('select',null,{'aria-label':label});for(const option of options)select.append(dom('option',option.label,{value:option.value}));select.value=value||'';select.addEventListener('change',()=>onChange(select.value));return select;}
 /** Drop an accepted preview when any mapping or exception changes. */
 function changed(){preview=null;attempt=null;status.textContent=missingOverride()?'Choose a target class for every student marked Repeat or Transfer.':'Choices changed. Preview again before applying.';render();}
 /** Compose the exact bounded API input from current selection. */
 function input(){return{source_year_id:source.value,target_year_id:target.value,mappings:[...mappings].filter(([,value])=>value).map(([source_section_id,target_section_id])=>({source_section_id,target_section_id})),exceptions:[...exceptions].map(([student_id,value])=>({student_id,...value}))};}
 /** Release student decisions and prevent reapplying a confirmed or inaccessible plan. */
 function clearPlan(){
  preview=loaded=attempt=null;sections=[];years=[];studentQuery=classId='';filter='all';page=0;
  mappings.clear();exceptions.clear();confirm.checked=false;
  source.replaceChildren();target.replaceChildren();
  main.replaceChildren();
 }
 /** Remove the roster on denied reads as well as denied writes. */
 function accessLost(error){
  if(![401,403,404].includes(error.status))return false;
  clearPlan();
  status.textContent=error.status===401?'Your session ended. Sign in again.':'This school or rollover is no longer available. Reopen Academic years to check your access.';
  if(error.status===401)onSessionEnded?.();
  return true;
 }
 /** Show actionable errors without leaking backend or database diagnostics. */
 function showError(error){
  if(accessLost(error))return;
  status.textContent=error.status===412?'The roster or school setup changed. Preview again.':error.status===409?'Resolve the class mapping, capacity or overlap issues and preview again.':'The rollover could not be completed. Try again.';
 }
 const source=dom('select',null,{'aria-label':'Source academic year'}),target=dom('select',null,{'aria-label':'Target academic year'}),load=actionButton({label:'Load classes',onClick:loadClasses}),previewButton=actionButton({label:'Preview placements',variant:'primary',onClick:runPreview}),confirm=dom('input',null,{type:'checkbox'}),apply=actionButton({label:'Confirm and apply rollover',variant:'primary',onClick:runApply});
 /** Offer only years that follow the source, including draft years that still need activation. */
 function followingYears(){
  const from=years.find(year=>year.id===source.value);
  return years.filter(year=>['draft','active'].includes(year.status)&&from?.ends_on&&year.starts_on>from.ends_on&&year.ends_on>=year.starts_on)
   .sort((a,b)=>a.starts_on.localeCompare(b.starts_on));
 }
 /** Rebuild the dependent picker so overlapping years cannot be submitted. */
 function refreshTargets(){
  const choices=followingYears();
  target.replaceChildren(dom('option','Choose target year',{value:''}));
  for(const year of choices)target.append(dom('option',year.label+(year.status==='draft'?' · Activate first':''),{value:year.id}));
  target.value=choices.find(y=>y.status==='active')?.id||choices[0]?.id||'';
 }
 /** Keep incomplete decisions local because the API requires a target section for each override. */
 function missingOverride(){
  return [...exceptions.values()].some(choice=>['repeat','transfer'].includes(choice.decision)&&!choice.target_section_id);
 }
 /** Freeze inputs through a request and keep an uncertain apply available for an identical retry. */
 function syncControls(){
  const locked=working||Boolean(attempt),targetReady=followingYears().some(year=>year.id===target.value&&year.status==='active');
  for(const control of main.querySelectorAll('select,input'))control.disabled=locked||control.dataset.unavailable==='true';
  load.disabled=previewButton.disabled=locked||!targetReady||missingOverride();
  confirm.disabled=locked||!preview?.ready;
  apply.disabled=working||!targetReady||!preview?.ready||!confirm.checked||missingOverride();
 }
 confirm.addEventListener('change',syncControls);
 /** Restore control availability after either outcome, including when a request rebuilt the view. */
 function setWorking(value){
  working=value;
  if(!disposed)syncControls();
 }
 /** Read a fresh roster, including students with no current class mapping. */
 async function loadClasses(){
  if(load.disabled)return;
  setWorking(true);preview=null;confirm.checked=false;status.textContent='Loading class roster…';
  try{
   const data=await client.rolloverPreview(tenantId,schoolId,input());if(disposed)return;
   loaded=preview=data;sections=data.target_sections;page=0;
   const suggested=data.classes.filter(item=>item.suggested_target_section_id&&!mappings.has(item.source_section_id));
   for(const item of suggested)mappings.set(item.source_section_id,item.suggested_target_section_id);
   if(suggested.length){
    preview=null;
    status.textContent='Checking capacity for the suggested class mappings…';
    const checked=await client.rolloverPreview(tenantId,schoolId,input());if(disposed)return;
    loaded=preview=checked;sections=checked.target_sections;
   }
   status.textContent=preview?.ready?`${loaded.total} students checked. Suggested mappings are ready for review and confirmation.`:`${loaded.total} students found. Review the class mappings and any student exceptions.`;
   render();
  }catch(error){if(!disposed){render();showError(error);}}
  finally{setWorking(false);}
 }
 /** Recompute validation and digest after the Admin finishes adjustments. */
 async function runPreview(){
  if(previewButton.disabled)return;
  setWorking(true);preview=null;confirm.checked=false;status.textContent='Checking placements and capacity…';
  try{
   const checked=await client.rolloverPreview(tenantId,schoolId,input());if(disposed)return;
   loaded=preview=checked;sections=checked.target_sections;
   status.textContent=checked.ready?`${checked.total} students checked. Ready to apply after confirmation.`:`${checked.rows.filter(row=>row.errors.length).length} students need attention.`;
   render();
  }catch(error){if(!disposed){render();showError(error);}}
  finally{setWorking(false);}
 }
 /** Use one idempotency key for uncertainty retries and reopen the saved receipt. */
 async function runApply(){
  if(working||!preview?.ready||!confirm.checked)return;
  setWorking(true);status.textContent='Applying rollover…';
  try{
   attempt??={body:{...input(),digest:preview.digest,confirm:true},key:crypto.randomUUID()};
   const result=await client.rolloverApply(tenantId,schoolId,attempt.body,{key:attempt.key});if(disposed)return;
   if(!result?.id)throw Error('Missing rollover receipt');
   clearPlan();notify('Year rollover applied.');
   const url=new URL(location.href);
   url.searchParams.set('rolloverSchool',schoolId);url.searchParams.set('rollover',result.id);
   url.searchParams.delete('sourceYear');
   try{history.replaceState({},'',url);}catch{/* The saved receipt can still be read in this view. */}
   await showResult(result.id);
  }catch(error){
   if(!disposed){
    if(accessLost(error))return;
    if([400,409,412,422].includes(error.status)&&error.code!=='RETRY_REQUIRED'){
     attempt=null;preview=null;render();showError(error);
    }else{
     status.textContent='The rollover outcome is unconfirmed. Use Confirm and apply rollover again to check the same request.';
    }
   }
  }finally{setWorking(false);}
 }
 /** Reload the persisted batch and its per-student decisions after commit or refresh. */
 async function showResult(id){
  main.replaceChildren();status.textContent='Loading saved rollover…';
  try{
   const result=await client.rolloverView(tenantId,schoolId,id);if(disposed)return;
   main.replaceChildren(pageHeader({title:'Rollover results',description:'Saved placements and decisions for this school.',level:4}),dataTable('Rollover summary',['Result','Count'],[['Students reviewed',result.summary.total],['New placements',result.summary.placed],['Repeaters',result.summary.repeated],['Section transfers',result.summary.transferred],['Leaving',result.summary.left],['Graduating',result.summary.graduated],['Held for review',result.summary.held]]),dom('p',`Applied ${new Date(result.created_at).toLocaleString()}.`));status.textContent='Saved rollover reloaded.';
  }catch(error){
   if(disposed||accessLost(error))return;
   status.textContent='The saved rollover could not be displayed. Reload the results to try again.';
   main.replaceChildren(actionButton({label:'Reload rollover results',onClick:()=>showResult(id)}));
  }
 }
 /** Render class mappings and the current page of student exceptions. */
 function render(){if(disposed)return;const setup=dom('div',null,{class:'setup-form-actions'}),targetYear=years.find(year=>year.id===target.value),targetReady=targetYear?.status==='active';setup.append(formField('Source academic year',source),formField('Target academic year',target),load,previewButton);main.replaceChildren(setup);syncControls();
  if(source.value&&!followingYears().length)main.append(dom('p','Set up an academic year that starts after the source year ends.',{class:'note'}));
  if(targetYear&&!targetReady){main.append(pageHeader({title:'Prepare the next academic year',description:targetYear.label+' is Draft. Activate it and create at least one active section in each target class before promoting Students.',level:4}),actionButton({label:'Open '+targetYear.label+' setup',onClick:onBack}));return;}
  const data=preview||loaded;if(!data)return;
  if(!data.total){status.textContent='No active placements cover the last day of the source year. Check enrolment dates.';return;}
  if(!sections.length)main.append(dom('p','Activate target sections, grades and programmes before mapping classes.',{class:'note'}));
  const targetOptions=[{value:'',label:'Choose target class'},...sections.filter(s=>s.status==='active').map(s=>({value:s.id,label:`${s.label} (${s.occupied+(preview?s.proposed:0)}/${s.capacity})`}))];
  const mappingRows=data.classes.map(c=>[c.label,String(c.students),picker('New year class for '+c.label,targetOptions,mappings.get(c.source_section_id),value=>{mappings.set(c.source_section_id,value);changed();}),c.suggested_target_section_id===mappings.get(c.source_section_id)?'Suggested next class':'Review']);
  main.append(pageHeader({title:'Map classes',description:'Suggested mappings use the same section name and the next Grade. Change any mapping that does not match your school.',level:4}),dataTable('Class mappings',['Current class','Students','New year class','Suggestion'],mappingRows));
  const search=dom('input',null,{type:'search',placeholder:'Find a student','aria-label':'Find a student'}),students=dom('div');
  /** Keep decisions when changing the visible subset. */
  function refresh(){page=0;renderStudents(search.value,students);}
  search.addEventListener('input',refresh);
  const classes=picker('Filter by current class',[{value:'',label:'All classes'},...data.classes.map(c=>({value:c.source_section_id,label:c.label}))],classId,v=>{classId=v;refresh();});
  const checks=picker('Review status',[{value:'all',label:'All students'},{value:'issues',label:'Issues at last preview'},{value:'exceptions',label:'Exceptions'},{value:'unfinished',label:'Missing override class'}],filter,v=>{filter=v;refresh();});
  const sizes=picker('Rows per page for rollover',TABLE_PAGE_SIZES.map(n=>({value:String(n),label:String(n)})),String(size),v=>{size=Number(v);refresh();});
  const controls=dom('div',null,{class:'setup-form-actions'});
  controls.append(formField('Find a student',search),formField('Filter by current class',classes),formField('Review status',checks),formField('Rows per page',sizes),actionButton({label:'Clear filters',onClick:()=>{classId=classes.value=search.value='';checks.value=filter='all';refresh();}}));
  main.append(pageHeader({title:'Review exceptions',description:'Repeaters and transfers need a target class. Leave, graduate and hold create no new placement. Confirmation applies to every class, including hidden rows.',level:4}),controls,students);
  const grades=new Map(data.classes.map(c=>[c.source_section_id,c.grade_id]));
  const sectionGrades=new Map(sections.map(s=>[s.id,s.grade_id]));
  /** Rebuild only the visible student page while retaining every choice. */
  function renderStudents(query,host){
   const term=query.trim().toLowerCase();
   const list=data.rows.filter(r=>{
    if((classId&&r.source_section_id!==classId)||!r.student_name.toLowerCase().includes(term))return false;
    const choice=exceptions.get(r.student_id);
    if(filter==='issues')return r.errors.length;
    if(filter==='exceptions')return Boolean(choice);
    if(filter==='unfinished')return ['repeat','transfer'].includes(choice?.decision)&&!choice.target_section_id;
    return true;
   });
   studentQuery=query;
   const pages=Math.max(1,Math.ceil(list.length/size));
   page=Math.min(page,pages-1);
   const slice=list.slice(page*size,(page+1)*size);
   const rows=slice.map(r=>{
    const studentLabel=`${r.student_name} (${r.source_label})`;
    const choice=exceptions.get(r.student_id)||{decision:'promote'};
    const decisions=['promote','repeat','transfer','leave','graduate','hold'].map(value=>({value,label:value[0].toUpperCase()+value.slice(1)}));
    const decision=picker('Decision for '+studentLabel,decisions,choice.decision,value=>{
     if(value==='promote')exceptions.delete(r.student_id);
     else exceptions.set(r.student_id,{decision:value});
     changed();
    });
    const options=choice.decision==='transfer'?targetOptions:choice.decision==='repeat'
     ?targetOptions.filter(o=>!o.value||sectionGrades.get(o.value)===grades.get(r.source_section_id))
     :[{value:'',label:choice.decision==='promote'?'Uses class mapping':'No placement'}];
    const section=picker('Override class for '+studentLabel,options,choice.target_section_id||'',value=>{
     exceptions.set(r.student_id,{decision:choice.decision,target_section_id:value});changed();
    });
    section.dataset.unavailable=String(!['repeat','transfer'].includes(choice.decision));
    return[r.student_name,r.source_label,decision,section,preview?r.errors.join('; ')||'Ready':section.dataset.unavailable==='false'&&!choice.target_section_id?'Choose a target class':'Preview again'];
   });
   host.replaceChildren(dataTable('Student rollover decisions',['Student','Current class','Decision','Override class','Preview check'],rows));
   const go=n=>{page=n-1;renderStudents(query,host);};
   host.prepend(dom('p',list.length?tableRange(page+1,size,slice.length,list.length):'No students match these filters.',{role:'status'}));
   if(pages>1)host.append(pagination({label:'Rollover students',page:page+1,pages,onPage:go,hasPrevious:page>0,hasNext:page+1<pages,onPrevious:()=>go(page),onNext:()=>go(page+2)}));
   syncControls();
  }
  search.value=studentQuery;
  renderStudents(studentQuery,students);
  main.append(pageHeader({title:'Preview',description:preview?`${preview.total} students · ${preview.rows.filter(r=>r.errors.length).length} needing attention`:'Choices changed. Preview again.',level:4}),dataTable('Target class capacity',['Target class','Existing','Proposed','Capacity','Space after rollover'],sections.map(s=>{
   const free=s.capacity-s.occupied-s.proposed;
   return[s.label,s.occupied,preview?s.proposed:'—',s.capacity,preview?(free<0?(-free)+' over capacity':free+' available'):'Preview again'];
  })));
  const confirmation=formField('I have reviewed the proposed placements and exceptions',confirm);confirm.checked=false;main.append(confirmation,apply);syncControls();
 }
 /** Initialise year choices or restore an applied result from the URL. */
 async function start(){
  try{
   if(batchId){await showResult(batchId);return;}
   years=await all('academic_years');if(disposed)return;
   const today=calendarToday(calendarTimezone);
   const activeYears=years.filter(year=>year.status==='active'&&year.starts_on&&year.ends_on>=year.starts_on);
   const currentYear=activeYears.find(year=>year.starts_on<=today&&year.ends_on>=today);
   source.append(dom('option','Choose source year',{value:''}));
   for(const year of activeYears)source.append(dom('option',year.label,{value:year.id}));
   source.value=activeYears.find(year=>year.id===sourceYearId)?.id||currentYear?.id||'';
   refreshTargets();
   for(const control of [source,target])control.addEventListener('change',()=>{
    preview=null;loaded=null;sections=[];page=0;studentQuery=classId='';filter='all';mappings.clear();exceptions.clear();status.textContent='';
    if(control===source)refreshTargets();
    render();
   });
   render();
  }catch(error){if(!disposed)showError(error);}
 }
 start();return()=>{disposed=true;clearPlan();};
}
