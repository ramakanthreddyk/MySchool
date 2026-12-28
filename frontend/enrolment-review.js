import {readSession} from './api/session-client.js';
import {searchableTable,dom,formField,pageHeader,dataTable,actionButton,pagination,tableRange,TABLE_PAGE_SIZES,offerRetry} from './ui.js';

/** Keep the selected placement versions in memory and submit only explicitly reviewed placements. */
export function mountEnrolmentReview({root,client,tenantId,schoolId,ids,pageOnly=false,recovery=null,activate=false,today,onActivate,onActiveList,current,readLabels,onBack,onSessionEnded}){
 const stage=activate?'approved':'draft',operation=activate?'activation':'approval',outcome=activate?'activated':'approved';
 const title=pageOnly?'Review '+stage+' placements on this page':recovery?'Review unfinished '+operation:activate?'Activate approved enrolments':ids?'Review this import':'Review draft placements';
 const caption=activate?'Approved placements':'Draft placements';
 const scope=ids?new Set(ids):null,selected=new Set(),controller=new AbortController();
 let reviewReason='';
 let disposed=false,busy=false,records=[],page=1,size=25,attempt=null;
 const live=()=>!disposed&&current();
 const back=actionButton({label:'Back to enrolments',onClick:onBack});
 const status=dom('p','Loading '+stage+' placements…',{role:'status'}),main=dom('div');
 const description=activate
  ?'Activate selected students in their approved classes. Only placements covering the school date '+today+' are eligible.'
  :'Check each placement before approving. Approval reserves seats. Activation is a separate confirmation.';
 root.replaceChildren(pageHeader({title,level:3,description}),back,status,main);
 /** Discard names and stop the queue immediately on navigation or access loss. */
 function dispose(){
  disposed=true;reviewReason='';controller.abort();records=[];beforeBulk=null;selected.clear();attempt=null;root.replaceChildren();
 }
 /** Do not retain private tables when a previously accessible source disappears. */
 function denied(error){
  if(![401,403,404].includes(error.status))return false;
  dispose();
  if(error.status===401)onSessionEnded();
  else{back.disabled=false;root.append(dom('p','Access or placement details changed. Reopen Enrolments to review current placements.',{role:'alert'}),back);}
  return true;
 }
 let cursor,loading=false,examined=0;
 const classes=new Map();
 const more=actionButton({label:'Load next 100',onClick:()=>start()});
 const remaining=actionButton({label:'Load remaining placements',onClick:()=>start(true)});
 const loaders=dom('div',null,{class:'setup-form-actions'});
 loaders.append(more,remaining);
 /** Replay only a single GET with the same scope and cursor. Never replay a decision. */
 function readPage(query){
  return readSession(signal=>client.setupList(tenantId,'enrolments',query,{signal}),{
   signal:controller.signal,current:live,
   onRetry:()=>{status.textContent='Connection interrupted. Retrying '+stage+' placements…';}
  });
 }
 /** Bound school-wide reads. Imported and recovered batches retain their exact scope. */
 async function placements(){
  const items=[];
  if(scope){
   const requested=[...scope];
   for(let i=0;i<requested.length;i+=50){
    const data=await readPage({school_id:schoolId,limit:'50',ids:requested.slice(i,i+50).join(',')});
    if(!live())return [];
    for(const row of data.items)if(row.school_id===schoolId&&row.status===stage&&scope.has(row.id))items.push(row);
   }
   return {items};
  }
  {
   const data=await readPage({school_id:schoolId,status:stage,limit:'100',...(cursor?{cursor}:{})});
   if(!live())return [];
   for(const row of data.items)if(row.school_id===schoolId&&row.status===stage)items.push(row);
   return {items,cursor:data.next_cursor};
  }
 }
 const search=dom('input',null,{type:'search','aria-label':'Find '+stage+' student'});
 const group=dom('select',null,{'aria-label':'Filter '+stage+' class'}),sizes=dom('select',null,{'aria-label':caption+' rows per page'});
 const readiness=dom('select',null,{'aria-label':'Activation readiness'});
 if(activate)for(const [value,label] of [['all','All approved'],['ready','Ready today'],['blocked','Unavailable today']])readiness.append(dom('option',label,{value}));
 const list=dom('div'),controls=dom('div',null,{class:'setup-form-actions'});
 const next=actionButton({label:activate?'Review for activation':'Review selected drafts',onClick:confirmSelection,variant:'primary'});
 const count=dom('p',null,{role:'status'});
 // Keep a single snapshot in this review only. A later manual choice supersedes it.
 let beforeBulk=null;
 function rememberSelection(){beforeBulk=new Set(selected);}
 const undo=actionButton({label:'Undo selection change',variant:'quiet',onClick:()=>{
  if(!beforeBulk)return;
  selected.clear();
  for(const row of beforeBulk)selected.add(row);
  beforeBulk=null;render();count.tabIndex=-1;count.focus();
 }});
 const clear=actionButton({label:'Clear selection',onClick:()=>{rememberSelection();selected.clear();render();}});
 const select=actionButton({label:'Select this page',onClick:()=>{rememberSelection();for(const r of visible())if(!r.blocked)selected.add(r);render();}});
 const actions=dom('div',null,{class:'setup-form-actions'});const matching=actionButton({label:'Select matching',onClick:()=>{
  const rows=matches().filter(r=>!r.blocked&&!selected.has(r));
  if(rows.length+selected.size>1000)return;
  rememberSelection();
  for(const row of rows)selected.add(row);
  render();
 }});
 // Remove only the matching subset. Preserve other classes and the existing undo step.
 const remove=actionButton({label:'Deselect matches',onClick:()=>{
  rememberSelection();
  for(const row of matches())selected.delete(row);
  render();count.focus();
 }});
 count.tabIndex=-1;
 actions.append(select,matching,remove,clear,undo,next);
 main.classList.add('placement-review');
 const returnToActions=actionButton({label:'Back to selection tools',variant:'quiet',onClick:()=>{
  count.focus({preventScroll:true});count.scrollIntoView({block:'center'});
 }});
 for(const n of TABLE_PAGE_SIZES)sizes.append(dom('option',String(n),{value:String(n)}));
 sizes.value=String(size);
 controls.append(formField('Find '+stage+' student',search),formField('Filter '+stage+' class',group),...(activate?[formField('Activation readiness',readiness)]:[]),formField('Rows per page',sizes));
 for(const el of [search,group,sizes,readiness])el.addEventListener(el===search?'input':'change',()=>{size=Number(sizes.value);page=1;render();});
 /** Keep selection explicit across filters, including the count of hidden records. */
 function matches(){
  const term=search.value.trim().toLowerCase();
  return records.filter(r=>(!activate||readiness.value==='all'||(readiness.value==='ready')===!r.blocked)&&(!group.value||r.section_id===group.value)&&r.student.toLowerCase().includes(term));
 }
 /** A page action never includes a placement hidden by search or pagination. */
 function visible(rows=matches()){return rows.slice((page-1)*size,page*size);}
 /** Show dates and billing in both the selection and final review. */
 function values(r){return [r.student,r.label,r.effective_from+' – '+(r.effective_to||'Open'),r.billable?'Yes':'No'];}
 const headers=['Student','Class and year','Dates','Billable'];
 /** Require at least one selection before entering the read-only check. */
 function totals(filtered=matches()){
  const slice=visible(filtered),shown=slice.filter(r=>selected.has(r)).length;
  count.textContent=selected.size+' selected · '+(selected.size-shown)+' outside this page';
  const included=filtered.filter(row=>selected.has(row)).length;
  remove.hidden=!included||included===selected.size;
  remove.disabled=loading;
  remove.textContent='Deselect '+included+' matching';
  const available=filtered.filter(r=>!r.blocked&&!selected.has(r)).length;
  matching.textContent='Select '+available+' more matching'+(cursor?' from loaded rows':'');
  matching.disabled=loading||!available||available+selected.size>1000;
  if(available+selected.size>1000)count.textContent+=' · Narrow the filter or select a page. Maximum 1,000 per batch.';
  const tooMany=selected.size>1000;
  if(tooMany)count.textContent+=' · Select up to 1,000 placements per batch.';
  undo.hidden=!beforeBulk;
  clear.disabled=!selected.size;next.disabled=loading||!selected.size||tooMany;select.disabled=loading||slice.filter(r=>!r.blocked&&!selected.has(r)).length+selected.size>1000||slice.every(r=>r.blocked||selected.has(r));
 }
 /** Rebuild only the current page. */
 function render(){
  const rows=matches(),pages=Math.max(1,Math.ceil(rows.length/size));
  page=Math.min(page,pages);
  const slice=visible(rows);
  list.replaceChildren(dom('p',rows.length?tableRange(page,size,slice.length,rows.length):'No matching '+stage+' placements.'));
  if(slice.length)list.append(dataTable(caption,['Select',...headers],slice.map(r=>{
   if(r.blocked)return [r.blocked,...values(r)];
   const field=dom('input',null,{type:'checkbox','aria-label':'Select '+r.student,checked:selected.has(r)});
   field.addEventListener('change',()=>{if(field.checked&&selected.size>=1000){field.checked=false;count.textContent='Maximum 1,000 selected. Clear a selection first.';return;}beforeBulk=null;if(field.checked)selected.add(r);else selected.delete(r);totals();});
   return [field,...values(r)];
  })));
  /** Update the page without losing selections made in other classes. */
  const go=n=>{
   page=n;render();
   const range=list.firstElementChild;
   range.tabIndex=-1;range.focus({preventScroll:true});range.scrollIntoView({block:'center'});
  };
  if(pages>1)list.append(pagination({label:caption,page,pages,onPage:go,hasPrevious:page>1,hasNext:page<pages,onPrevious:()=>go(page-1),onNext:()=>go(page+1)}));
  if(slice.length>5)list.append(returnToActions);
  totals(rows);
 }
 /** Restore the selection without silently adding drafts. */
 function choose(){main.replaceChildren(loaders,controls,count,actions,list);render();}
 /** Freeze the exact reviewed set, reason and optimistic versions for uncertain retries. */
 function confirmSelection(){
  if(!selected.size||selected.size>1000||busy||loading)return;
  const rows=[...selected],reason=dom('input',null,{maxlength:1000,required:true});
  reason.value=reviewReason;
  const confirm=dom('input',null,{type:'checkbox'});
  const send=actionButton({label:(activate?'Activate ':'Approve ')+rows.length+' selected',variant:'primary',onClick:()=>{
   if(send.disabled||busy)return;
   attempt={rows,reason:reason.value.trim(),index:0,failed:[],saved:[],registered:!!recovery,
    plan:recovery?.plan||{id:crypto.randomUUID(),kind:activate?'apply':'approve',items:rows.map(({id,version})=>({id,version}))}};
   run();
  }});
  send.disabled=true;
  /** Require an explicit confirmation and a shared reason for audit history. */
  const validate=()=>{send.disabled=!confirm.checked||!reason.value.trim();};
  reason.addEventListener('input',validate);confirm.addEventListener('change',validate);
  const confirmation=activate
   ?'I confirm activation of '+rows.length+' reviewed placement'+(rows.length===1?'':'s')
   :rows.length===1?'I reviewed the placement, dates and billing choice':'I reviewed all '+rows.length+' placements, dates and billing choices';
  main.replaceChildren(actionButton({label:'Change selection',onClick:()=>{reviewReason=reason.value;choose();}}),
   searchableTable('Selected placements',headers,rows.map(values),{simpleOnSinglePage:true}),formField(activate?'Activation reason':'Approval reason',reason),
   formField(confirmation,confirm),send);
 }
 /** Stop on uncertain results and reuse the frozen plan on retry. */
 function interrupted(batch){
  status.textContent=batch.saved.length+' confirmed '+outcome+'. Some results are unconfirmed. Retry here or reopen My batch history.';
  main.append(actionButton({label:'Retry and continue '+operation,onClick:run}));
 }
 function problem(row,error){
  return [row.student,row.label,error.status===412?'Changed since review':error.code==='DEPENDENT_CHANGE_REQUIRED'?'Check the placement dates':'Check capacity, dates or placement status'];
 }
 /** Keep successful changes, report stale rows and retry unknown outcomes with the same key. */
 async function run(){
  if(!live()||busy||!attempt)return;
  busy=back.disabled=true;main.replaceChildren();
  const batch=attempt;
  try{
   if(!batch.registered){
    status.textContent='Saving the batch before processing…';
    try{await client.saveBatch(tenantId,schoolId,batch.plan);}
    catch(error){
     if(!live()||denied(error))return;
     status.textContent='Could not confirm batch history. No placements were changed.';
     main.append(actionButton({label:'Retry saving batch',onClick:run}));return;
    }
    batch.registered=true;
   }
   while(live()&&batch.index<batch.rows.length){
    if(!activate&&batch.rows.length>2){
     const start=batch.index,rows=batch.rows.slice(start,start+10);
     const items=rows.map(({id,version,originalIndex},i)=>({id,version,index:originalIndex??start+i}));
     status.textContent='Checking approvals '+(start+1)+'–'+(start+rows.length)+' of '+batch.rows.length+' · '+batch.saved.length+' approved · '+batch.failed.length+' need review';
     try{
      const {results}=await client.submitApprovals(tenantId,schoolId,{id:batch.plan.id,reason:batch.reason,items},controller.signal);
      if(!live())return;
      if(!Array.isArray(results)||results.length!==items.length||results.some((r,i)=>r.index!==items[i].index||![200,400,409,412,422].includes(r.status)))return interrupted(batch);
      results.forEach((result,i)=>{
       if(result.status===200)batch.saved.push(rows[i].id);
       else batch.failed.push(problem(rows[i],result));
      });
      batch.index+=rows.length;
      continue;
     }catch(error){
      if(!live()||denied(error))return;
      return interrupted(batch);
     }
    }
    const row=batch.rows[batch.index];
    status.textContent='Checking '+operation+' '+(batch.index+1)+' of '+batch.rows.length+'…';
    row.key??=batch.plan.id+':placement:'+((row.originalIndex??batch.index)+1);
    try{
     await client.enrolmentCommand(tenantId,row.id,activate?'apply':'approve',{reason:batch.reason},{etag:'"'+row.version+'"',key:row.key,signal:controller.signal});
     batch.saved.push(row.id);
    }catch(error){
     if(!live()||denied(error))return;
     if(![400,409,412,422].includes(error.status)||error.code==='RETRY_REQUIRED'){
      status.textContent=batch.saved.length+' '+outcome+'. The response for '+row.student+' is unconfirmed. To resume after leaving, open My batch history.';
      main.append(actionButton({label:'Retry and continue '+operation,onClick:run}));return;
     }
     batch.failed.push(problem(row,error));
    }
    batch.index++;
   }
   if(!live())return;
   status.textContent=batch.saved.length+' '+outcome+'. '+batch.failed.length+(batch.failed.length===1?' needs':' need')+' review.';
   if(activate&&batch.saved.length&&onActiveList)main.append(actionButton({label:'View active enrolments',onClick:onActiveList}));
   if(!activate&&batch.saved.length){
    main.append(dom('p','Approved students still need activation on or after their start date.'));
    if(onActivate)main.append(actionButton({label:'Review these approvals for activation',variant:'primary',onClick:()=>onActivate(batch.saved)}));
   }
   if(batch.failed.length)main.append(searchableTable('Placements needing review',['Student','Class','Next step'],batch.failed,{simpleOnSinglePage:true}));
   attempt=null;
  }finally{busy=back.disabled=false;}
 }
 /** Only offer identifiable placements with current school-scoped directory access. */
 async function start(all=false){
  if(loading||busy)return;
  main.querySelector('[data-placement-retry]')?.remove();
  loading=more.disabled=remaining.disabled=true;
  totals();
  try{
   do{
   status.textContent='Loading '+stage+' placements… '+examined+' checked.';
   const result=await placements();
   const items=result.items;
   if(!live())return;
   const labels=items.length?await readLabels(items,controller.signal):{};
   if(!live())return;
   const original=new Map(recovery?.plan.items.map((r,i)=>[r.id,{version:r.version,index:i}]));
   for(const row of items){
    if(recovery){
     const saved=original.get(row.id);
     if(!saved||row.version!==saved.version)continue;
     row.originalIndex=saved.index;
    }
    const student=labels.students?.get(row.student_id),section=labels.sections?.get(row.section_id);
    const grade=labels.grades?.get(section?.grade_id),year=labels.years?.get(row.academic_year_id);
    if(!student?.local_reference||!student.legal_name||!section||!grade||!year||section.academic_year_id!==year.id)continue;
    // Historical approvals end immediately and have no activation step.
    if(!activate&&year.ends_on<today)row.blocked='Open this past enrolment for individual review';
    if(activate){
     if(!row.effective_from||row.effective_to&&row.effective_to<today)row.blocked='Check expired or missing dates';
     else if(row.effective_from>today)row.blocked='Starts '+row.effective_from;
     else if(section.status!=='active'||year.status!=='active')row.blocked='Check year and section';
    }
    row.student=student.legal_name+' · '+student.local_reference;
    row.label=grade.name+' / '+section.name+' · '+year.label;
    classes.set(section.id,row.label);records.push(row);
   }
   examined+=items.length;
   cursor=result.cursor;
   }while(all&&cursor&&live());
   loaders.hidden=!cursor;
   const missing=(scope?.size??examined)-records.length;
   const ready=records.filter(row=>!row.blocked).length;
   const summary=activate?ready+' ready to activate. '+(records.length-ready)+' unavailable today.':ready+(ready===1?' draft available.':' drafts available.')+(records.length>ready?' Review past enrolments individually.':'');
   status.textContent=summary+(cursor?' More available. Filters and selection cover loaded rows only.':'')+(missing?' '+missing+' unavailable or changed. Check individual placements.':'');
   const previous=group.value;
   group.replaceChildren(dom('option','All classes',{value:''}));
   for(const [id,label] of [...classes].sort((a,b)=>a[1].localeCompare(b[1])))group.append(dom('option',label,{value:id}));
   group.value=previous;
   if(records.length||cursor)choose();
   else if(activate&&!missing)main.append(dom('p','No approved placements are waiting for activation.'));
  }catch(error){
   if(live()&&!denied(error)){
    status.textContent='Could not load '+stage+' placements.'+(examined?' Retry to continue from the last loaded page.':'');
    const retry=actionButton({label:'Retry loading placements',onClick:()=>start(all)});
    retry.dataset.placementRetry='';
    main.replaceChildren(retry);offerRetry(retry,status);
   }
  }finally{
   loading=more.disabled=remaining.disabled=false;
   if(live())totals();
  }
 }
 start();return dispose;
}
