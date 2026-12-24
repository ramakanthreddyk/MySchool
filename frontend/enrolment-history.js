import {dom,actionButton,pageHeader,dataTable,pagination,tableRange,TABLE_PAGE_SIZES,formField} from './ui.js';

const names={import:'Student profiles',place:'Class import',approve:'Approval',apply:'Activation'};
/** Read progress from committed commands each time the admin reopens a batch. */
export function mountBatchHistory({root,client,tenantId,school,current,saved,onFilter,onBack,onSessionEnded,onImport,onReview,onActive,canReview,canActivate}){
 let disposed=false,revision=0,offset=0;
 const controls=dom('div',null,{class:'setup-form-actions'});
 const task=dom('select',null,{'aria-label':'Batch task'}),limit=dom('select',null,{'aria-label':'Batch rows per page'});
 task.append(dom('option','All tasks',{value:''}));
 for(const [kind,label] of Object.entries(names))task.append(dom('option',label,{value:kind}));
 for(const n of TABLE_PAGE_SIZES)limit.append(dom('option',String(n),{value:String(n)}));
 if(saved){
  if(Object.hasOwn(names,saved.task))task.value=saved.task;
  limit.value=String(saved.pageSize);
  offset=(saved.page-1)*saved.pageSize;
 }
 const clear=actionButton({label:'Clear filters',onClick:()=>{task.value='';offset=0;load();}});
 for(const control of [task,limit])control.addEventListener('change',()=>{offset=0;load();});
 controls.append(formField('Task',task),formField('Rows per page',limit),clear,actionButton({label:'Refresh batches',onClick:()=>load()}));
 const back=actionButton({label:'Back to records',onClick:onBack});
 const status=dom('p',null,{role:'status'}),main=dom('div');
 root.replaceChildren(pageHeader({title:'My batch history',level:3,description:school.name+' · Reopen interrupted work or review completed placements. Use the original CSV to resume an import. Approval and activation require a fresh review.'}),back,status,main);
 /** Ignore older page responses and disposed views. */
 const live=n=>!disposed&&current()&&revision===n;
 /** Drop old buttons and batch details when authority changes. */
 function dispose(){disposed=true;root.replaceChildren();}
 /** Use a fresh server snapshot before offering a continuation. */
 async function load(id=null){
  const n=++revision;
  clear.hidden=!task.value;
  if(!id)onFilter?.({task:task.value,pageSize:Number(limit.value),page:1+offset/Number(limit.value)});
  main.replaceChildren(...(id?[]:[controls]));status.textContent='Checking saved progress…';
  try{
   const size=Number(limit.value),result=await client.batchHistory(tenantId,school.id,id?0:offset,id,size,task.value);
   if(!live(n))return;
   if(id){detail(result.items[0]);return;}
   const page=1+offset/size,pages=Math.ceil(result.total/size);
   if(offset&&!result.items.length){offset=0;return load();}
   status.textContent=result.items.length?tableRange(page,size,result.items.length,result.total)+' · Newest first.':'No batches to show.';
   if(result.items.length)main.append(dataTable('Batch history',['Started','Task','Saved','Status','Action'],result.items.map(b=>[
    new Date(b.created_at).toLocaleString(undefined,{timeZone:school.timezone||'UTC'}),names[b.kind],b.completed+' of '+b.total,
    b.completed===b.total?'Complete':b.changed?b.changed+' changed · '+(b.total-b.completed-b.changed)+' remaining':'In progress',
    actionButton({label:b.completed===b.total?'View result':'Review progress',onClick:()=>load(b.id)})
   ])));
   /** Keep the task filter and page size when returning from a batch. */
   const go=value=>{offset=(value-1)*size;load();};
   if(pages>1)main.append(pagination({label:'Batch history',page,pages,hasPrevious:offset>0,hasNext:result.more,onPrevious:()=>go(page-1),onNext:()=>go(page+1),onPage:go}));
  }catch(error){
   if(!live(n))return;
   if(error.status===401){dispose();onSessionEnded();return;}
   status.textContent=[403,404].includes(error.status)?'This history is no longer available.':'Could not check progress. Try again.';
   main.replaceChildren(actionButton({label:'Refresh history',onClick:()=>load()}));
  }
 }
 /** Never run a placement command directly from history. Restore the review first. */
 function detail(batch){
  const {kind,completed,total,plan,receipts}=batch;
  status.textContent=names[kind]+' · '+completed+' of '+total+' saved.';
  main.append(actionButton({label:'All batches',onClick:()=>load()}));
  if(batch.changed)main.append(dom('p',batch.changed+' changed since review. These placements cannot be retried from this batch. Check their current status in Enrolments.'));
  if(completed+batch.changed<total){
   if(kind==='place'||kind==='import'){
    const partial=receipts.filter(r=>r.student&&!r.enrolment).length;
    if(kind==='place'&&partial)main.append(dom('p',partial+(partial===1?' profile':' profiles')+' saved without a confirmed draft. Resume to check the placement.'));
    main.append(dom('p','Choose the original CSV to resume with the saved rows and class choices. Already saved steps are skipped.'),
     actionButton({label:'Resume CSV import',variant:'primary',onClick:()=>onImport(batch)}));
   }else{
    const pending=plan.items.filter((r,i)=>!receipts[i].enrolment);
    main.append(dom('p','Only unchanged placements still awaiting this action can be selected. Check the remaining rows and confirm again.'),
     actionButton({label:'Review unfinished placements',variant:'primary',onClick:()=>onReview(pending.map(r=>r.id),kind==='apply',batch)}));
   }
  }
  const saved=receipts.map(r=>r.enrolment).filter(Boolean);
  if(saved.length&&((kind==='place'&&canReview)||(kind==='approve'&&canActivate))){
   main.append(actionButton({label:kind==='place'?'Review saved drafts':'Review saved approvals',onClick:()=>onReview(saved,kind==='approve')}));
  }
  if(kind==='apply'&&completed)main.append(actionButton({label:'View active enrolments',onClick:onActive}));
 }
 load();return dispose;
}
