import {familyRoute,familyHomePath,familyAttendancePath,familyResultsPath} from './family-routing.js';
import {dom as make,dataTable as table,pageHeader,emptyState,recordCard,pagination,actionButton,printReport} from './ui.js';

/** Show only the children and published records shared with this authenticated family. */
export function mountFamilyPortal({root,client,tenantId,permissions=new Set(),initialAttendanceStudentId=null,initialResultsStudentId=null,isCurrent,onSessionEnded}){
 let alive=true,revision=0,controller;
 let initialHistory={attendance:initialAttendanceStudentId,results:initialResultsStudentId};
 const current=n=>alive&&isCurrent()&&n===revision;
 const requests=new WeakMap();
 /** A panel may close and reopen while the previous page or receipt is still loading. */
 function beginPanelRead(box,n){
  const token=Symbol();
  requests.set(box,token);
  return ()=>current(n)&&requests.get(box)===token&&root.contains(box);
 }
 /** Access loss applies to the whole portal even when a newer selection is loading. */
 function accessLost(error,n){
  if(!current(n))return true;
  if(![401,403,404].includes(error.status))return false;
  clearAccessViews();
  status.textContent=error.status===401?'Your session ended. Sign in again.':'Your family access changed. Contact the school if you need help.';
  if(error.status===401)onSessionEnded();
  return true;
 }
 const heading=pageHeader({title:'My children',level:3}),status=make('p',null,{role:'status','aria-live':'polite'}),list=make('div',null,{class:'ui-family-list'}),refresh=actionButton({label:'Refresh children',iconName:'Refresh'});
 const noticeBox=make('section',null,{'aria-label':'School notices',class:'ui-family-notices'});
 const toolbar=make('div',null,{class:'ui-family-toolbar'});
 refresh.type='button';toolbar.append(heading,refresh);root.append(toolbar,status,list,noticeBox);
 /** Cancel pending private reads before clearing a view whose family access was denied. */
 function clearAccessViews(){++revision;controller?.abort();list.replaceChildren();noticeBox.replaceChildren();status.classList.remove('ui-family-count');refresh.disabled=false;root.removeAttribute('aria-busy');}
 /** Keep each child's visible action in sync with its own accessible state. */
 function setExpanded(button,open){
  button.setAttribute('aria-expanded',String(open));
  const label=button.querySelector('span');
  label.textContent=label.textContent.replace(/^(View|Hide) /,open?'Hide ':'View ');
 }
 /** Closing a different child's panel must leave the active history link intact. */
 function bindHistory(button,path,toggle){
  let returnPath=familyRoute(location.pathname)?familyHomePath(tenantId):location.pathname;
  button.type='button';setExpanded(button,false);
  button.addEventListener('click',()=>{
   if(button.getAttribute('aria-expanded')==='true'){
    if(location.pathname===path)history.replaceState(null,'',returnPath);
   }else if(location.pathname!==path){
    if(!familyRoute(location.pathname))returnPath=location.pathname;
    history.pushState(null,'',path);
   }
   toggle();
  });
 }
 /** Refresh the shared children before reading notices so denied access cannot leave notices behind. */
 async function load(){
  const route=familyRoute(location.pathname),selected=route?.tenantId===tenantId?route:null;
  let pendingAttendance=selected?.view==='attendance'?selected.studentId:initialHistory?.attendance;
  let pendingResults=selected?.view==='results'?selected.studentId:initialHistory?.results;
  initialHistory=null;
  const n=++revision;controller?.abort();controller=new AbortController();
  list.replaceChildren();noticeBox.replaceChildren();status.textContent='';status.classList.remove('ui-family-count');refresh.disabled=true;root.setAttribute('aria-busy','true');
  try{
   let cursor=null,count=0;
   do{
    const result=await client.portalChildren(tenantId,{limit:100,...(cursor?{cursor}:{})},{signal:controller.signal});
    if(!current(n))return;
    for(const child of result.items){
     const childCard=recordCard({title:child.display_name||'Child'}),card=childCard.element;
     card.setAttribute('aria-label','My Child: '+(child.display_name||'Child'));
     const placement=make('dl',null,{class:'ui-family-placement'});
     for(const [label,value] of [['School',child.school_name||'Not available'],['Class',child.class_name||'Not assigned'],['Section',child.section_name||'Not assigned']]){
      const item=make('div');item.append(make('dt',label),make('dd',value));placement.append(item);
     }
     // Keep the actions above long histories so parents can always find the other view.
     const actions=card.querySelector('.ui-record-actions');card.insertBefore(placement,childCard.body);card.insertBefore(actions,childCard.body);
     const feesOpen=childCard.addAction({label:'View fees and payments'}),feesBox=make('div');
     feesOpen.type='button';feesOpen.setAttribute('aria-expanded','false');
     feesBox.id='family-fees-'+child.id;feesOpen.setAttribute('aria-controls',feesBox.id);
     feesOpen.addEventListener('click',()=>feeStatement(child,feesOpen,feesBox,n));childCard.body.append(feesBox);
     if(permissions.has('portal.attendance')){
    const attendanceOpen=childCard.addAction({label:'View attendance history'}),attendanceBox=make('div');
    attendanceBox.id='family-attendance-'+child.id;attendanceOpen.setAttribute('aria-controls',attendanceBox.id);
    bindHistory(attendanceOpen,familyAttendancePath(tenantId,child.id),()=>attendanceHistory(child,attendanceOpen,attendanceBox,n));
    childCard.body.append(attendanceBox);
      if(pendingAttendance===child.id){pendingAttendance=null;queueMicrotask(()=>{if(current(n))attendanceHistory(child,attendanceOpen,attendanceBox,n);});}
     }
     if(permissions.has('portal.results')){
    const resultsOpen=childCard.addAction({label:'View published results'}),resultsBox=make('div');
    resultsBox.id='family-results-'+child.id;resultsOpen.setAttribute('aria-controls',resultsBox.id);
    bindHistory(resultsOpen,familyResultsPath(tenantId,child.id),()=>resultsHistory(child,resultsOpen,resultsBox,n));
    childCard.body.append(resultsBox);
      if(pendingResults===child.id){pendingResults=null;queueMicrotask(()=>{if(current(n))resultsHistory(child,resultsOpen,resultsBox,n);});}
      const reportOpen=childCard.addAction({label:'View child report'}),reportBox=make('section',null,{'aria-label':'Child report'});
      reportOpen.type='button';reportOpen.setAttribute('aria-expanded','false');
      reportBox.id='family-report-'+child.id;reportOpen.setAttribute('aria-controls',reportBox.id);
      reportOpen.addEventListener('click',()=>childReport(child,reportOpen,reportBox,n));childCard.body.append(reportBox);
     }
     const noticesOpen=childCard.addAction({label:'View school notices'}),noticesBox=make('div');
     noticesOpen.type='button';noticesOpen.setAttribute('aria-expanded','false');
     noticesBox.id='family-notices-'+child.id;noticesOpen.setAttribute('aria-controls',noticesBox.id);
     noticesOpen.addEventListener('click',()=>childNotices(child,noticesOpen,noticesBox,n));childCard.body.append(noticesBox);
     list.append(card);count++;
    }
    cursor=result.next_cursor;if(count>1000)throw Error('Collection bound');
   }while(cursor);
   status.textContent=pendingAttendance||pendingResults?'That child is not available for your current family access.':count?count===1?'1 child shared with you.':count+' children shared with you.':'';
   status.classList.toggle('ui-family-count',!pendingAttendance&&!pendingResults);
   if(!count)list.append(emptyState({title:'No children available',description:'Children will appear here when the school shares access with your account.'}));
   noticeBox.hidden=false;
   loadNotices(n);
  }catch(error){
   if(accessLost(error,n))return;
   clearAccessViews();
   status.textContent='Your children could not be loaded. Please try again.';
  }finally{if(current(n)){refresh.disabled=false;root.removeAttribute('aria-busy');}}
 }
 /** Build a printable report from the current linked-child projection and published results only. */
 async function childReport(child,button,box,n){
  if(button.getAttribute('aria-expanded')==='true'){
   requests.delete(box);setExpanded(button,false);box.removeAttribute('aria-busy');box.replaceChildren();return;
  }
  const selected=beginPanelRead(box,n);
  setExpanded(button,true);
  const rows=[],seen=new Set(),progress=make('p',null,{role:'status'});
  let linked,cursor=null,paused=false,loading=false;
  const pause=actionButton({label:'Pause report',onClick:()=>{paused=true;pause.disabled=true;}});
  const resume=actionButton({label:'Resume report',onClick:loadReport});
  box.replaceChildren(progress,pause,resume);
  /** A partial download must never be offered as a complete printable record. */
  async function loadReport(){
   if(loading||!selected())return;
   loading=true;paused=false;pause.disabled=false;pause.hidden=false;resume.hidden=true;
   box.setAttribute('aria-busy','true');progress.textContent='Preparing report…';
   try{
    const overview=await client.portalChildOverview(tenantId,child.id,{signal:controller.signal});
    if(!selected())return;
    linked=overview.child;
    do{
     const result=await client.portalResults(tenantId,child.id,{limit:100,...(cursor?{cursor}:{})},{signal:controller.signal});
     if(!selected())return;
     if(result.next_cursor&&seen.has(result.next_cursor))throw Error('Repeated report cursor');
     if(result.next_cursor)seen.add(result.next_cursor);
     rows.push(...result.items);cursor=result.next_cursor;
     progress.textContent=rows.length+' results loaded…';
     if(paused&&cursor){progress.textContent='Paused after '+rows.length+' results.';return;}
    }while(cursor);
    renderReport();
   }catch(error){
    if(accessLost(error,n)||!selected())return;
    progress.textContent='Loading stopped after '+rows.length+' results. Resume to retry or close the report to start over.';
   }finally{
    loading=false;
    if(selected()){pause.hidden=true;resume.hidden=false;box.removeAttribute('aria-busy');}
   }
  }
  /** Use identical columns and values for the screen preview and complete printed document. */
  function resultTable(items,preview){
   return table('Published results for '+linked.display_name,['Date','Subject','Assessment','Mark','Grade'],
    items.map(row=>[row.assessed_on,row.subject,row.title,row.absent?'Absent':row.mark==null?'—':row.mark+' / '+row.max_mark,row.grade_label??'—']),{mobileCards:preview});
  }
  /** Only materialize the full table for the print dialog and discard it on cancellation too. */
  function printAll(){
   if(!selected())return;
   const sheet=make('section',null,{class:'family-print-sheet'});
   sheet.append(make('h2','Report for '+linked.display_name),make('p',identity()),make('p',rows.length+' published results'),resultTable(rows,false));
   box.append(sheet);
   /** Drop the temporary print tree when the browser returns to the preview. */
   function cleanup(){window.removeEventListener('afterprint',cleanup);sheet.remove();}
   window.addEventListener('afterprint',cleanup);
   try{printReport(sheet);}catch(error){cleanup();throw error;}
  }
  /** Use the current school and class returned by the linked-child endpoint. */
  function identity(){return [linked.school_name,linked.class_name,linked.section_name&&'Section '+linked.section_name].filter(Boolean).join(' · ');}
  /** Keep only one screen page in the DOM even for a multi-year report. */
  function renderReport(){
   box.replaceChildren(pageHeader({title:'Report for '+linked.display_name,description:identity(),level:5}));
   if(!rows.length){box.append(emptyState({title:'No published results',description:'A report will show results after the school publishes them.',level:5}));return;}
   const preview=make('div'),jump=make('select',null,{'aria-label':'Report page'});
   box.append(make('p',rows.length+' published results · Printing includes every page.'),actionButton({label:'Print or save as PDF',onClick:printAll}));
   if(rows.length>20){
    for(let i=0;i<rows.length;i+=20)jump.append(make('option','Page '+(i/20+1)+' · '+rows[i].assessed_on,{value:String(i)}));
    jump.addEventListener('change',()=>preview.replaceChildren(resultTable(rows.slice(Number(jump.value),Number(jump.value)+20),true)));
    box.append(jump);
   }
   preview.append(resultTable(rows.slice(0,20),true));box.append(preview);
  }
  await loadReport();
 }
 /** Read notices for this child through the same relationship-scoped portal endpoint. */
 async function childNotices(child,button,box,n){
  if(button.getAttribute('aria-expanded')==='true'){setExpanded(button,false);noticeBox.hidden=false;box.replaceChildren();return;}
  setExpanded(button,true);button.disabled=true;box.setAttribute('aria-busy','true');
  try{
   const result=await client.portalNotices(tenantId,{studentId:child.id,limit:50},{signal:controller.signal});
   if(!current(n)||button.getAttribute('aria-expanded')!=='true')return;
   // Keep the combined feed available when it also covers siblings.
   noticeBox.hidden=list.childElementCount===1;
   box.replaceChildren(pageHeader({title:'School notices',level:5}));
   if(!result.items.length)box.append(make('p','No school notices to show.',{class:'note'}));
   for(const notice of result.items){const card=recordCard({title:notice.title||'School notice'});card.body.append(make('p',notice.body||''));if(notice.sent_at)card.footer.append(make('time',new Date(notice.sent_at).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}),{datetime:notice.sent_at}));box.append(card.element);}
  }catch(error){
   if(accessLost(error,n))return;
   setExpanded(button,false);
   box.replaceChildren(make('p','School notices could not be loaded. Select View school notices to try again.'));
  }finally{if(current(n)){button.disabled=false;box.removeAttribute('aria-busy');}}
 }
 // Generated by GitHub Copilot - Oct-23-2026
 /** Notices are already filtered by the server to the parent's confirmed, active child links; this only renders them. */
 async function loadNotices(n){
  try{
   const result=await client.portalNotices(tenantId,{limit:50},{signal:controller.signal});
   if(!current(n))return;
   noticeBox.replaceChildren(pageHeader({title:'School notices',level:3}));
   if(!result.items.length){noticeBox.append(make('p','No school notices to show.',{class:'note'}));return;}
   for(const notice of result.items){
    const card=recordCard({title:notice.title||'School notice'});
    card.body.append(make('p',notice.body||''));
    if(notice.sent_at)card.footer.append(make('time',new Date(notice.sent_at).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}),{datetime:notice.sent_at}));
    noticeBox.append(card.element);
   }
  }catch(error){
   if(accessLost(error,n)||error.name==='AbortError')return;
   noticeBox.replaceChildren(make('p','School notices could not be loaded. Please try again.'));
  }
 }
 const words=s=>s?String(s).replaceAll('_',' '):'—';
 /** Recheck financial authority on every open; no financial mutation is exposed to the family. */
 async function feeStatement(child,button,box,n){
  if(button.getAttribute('aria-expanded')==='true'){setExpanded(button,false);box.replaceChildren();return;}
  setExpanded(button,true);button.disabled=true;box.replaceChildren();box.setAttribute('aria-busy','true');
  try{
   const statement=await client.feeStatement(tenantId,child.id,{signal:controller.signal});
   if(!current(n))return;
   box.append(pageHeader({title:'Fees and payments',level:5}));
   for(const total of statement.currency_totals){
    box.append(make('p',total.currency+' '+total.amount+' assigned · '+total.currency+' '+total.paid+' paid · '+total.currency+' '+total.outstanding+' outstanding',{class:'total'}));
   }
   if(!statement.currency_totals.length)box.append(make('p','No charges on the current balance.'));
   if(statement.charges_truncated)box.append(make('p','Showing up to 500 charges, with outstanding charges prioritised. Balances include all charges.',{class:'note'}));
   if(statement.charges.length)box.append(table('Fees for '+(child.display_name||'your child'),['Fee','Period','Due','Assigned','Paid','Outstanding'],statement.charges.map(row=>[row.description,row.period_label,row.due_on,row.currency+' '+row.amount,row.currency+' '+row.paid,row.currency+' '+row.outstanding])));
   const receiptBox=make('section',null,{'aria-label':'Family payment receipt',class:'family-fee-receipt'});
   if(!statement.payments?.length)box.append(make('p','No payments recorded yet.'));
   else box.append(table('Payments for '+(child.display_name||'your child'),['Receipt','Date','Amount','Status','View'],(statement.payments||[]).map(payment=>{
    const view=make('button','View receipt',{type:'button','aria-label':'View receipt '+payment.receipt_number});
    view.addEventListener('click',()=>feeReceipt(payment,view,receiptBox,n));
    return[payment.receipt_number,payment.received_on,payment.currency+' '+payment.amount,words(payment.status),view];
   })),receiptBox);
  }catch(error){
   if(accessLost(error,n))return;
   setExpanded(button,false);
   box.replaceChildren(make('p','Financial details could not be loaded. Select View fees and payments to try again.'));
  }
  finally{if(current(n)){button.disabled=false;box.removeAttribute('aria-busy');}}
 }
 /** Load the existing receipt endpoint so current relationship revocation also covers receipts. */
 async function feeReceipt(payment,button,box,n){
  const selected=beginPanelRead(box,n);
  button.disabled=true;box.setAttribute('aria-busy','true');
  box.replaceChildren(make('p','Loading receipt…',{role:'status'}));
  try{
   const {record}=await client.phase1View(tenantId,'fee_payments',payment.id,{signal:controller.signal});
   if(!selected())return;
   box.replaceChildren(pageHeader({title:'Receipt '+record.receipt_number,level:5}),make('p',(record.school_name||'School')+' · '+record.student_name+' · '+record.received_on+' · '+words(record.method)),
    make('p','Payment status: '+words(record.status)),
    table('Receipt lines',['Fee','Period','Amount'],record.allocations.map(line=>[line.description,line.period_label,record.currency+' '+line.amount])),make('p',(record.status==='reversed'?'Reversed amount: ':'Total received: ')+record.currency+' '+record.amount));
   const print=make('button','Print or save as PDF',{type:'button'});
   print.addEventListener('click',()=>printReport(box));
   box.append(print);
  }catch(error){
   if(accessLost(error,n)||!selected())return;
   box.replaceChildren(make('p','The receipt could not be loaded. Select View receipt to try again.'));
  }finally{
   if(current(n))button.disabled=false;
   if(selected())box.removeAttribute('aria-busy');
  }
 }
 /** Page an authorized history and clear private views if its access expires. */
 async function openHistory(child,button,box,n,{fetchPage,title,tableName,columns,formatRow,emptyTitle,emptyDescription,label}){
  /** Ignore responses after the user closes this history. */
  const expanded=()=>button.getAttribute('aria-expanded')==='true';
  if(expanded()){requests.delete(box);setExpanded(button,false);box.removeAttribute('aria-busy');box.replaceChildren();return;}
  const selected=beginPanelRead(box,n);
  setExpanded(button,true);
  button.disabled=true;
  box.replaceChildren();
  const pageSize=50,rows=[],seenCursors=new Set();
  const daily=label==='Attendance',filterLabel=daily?'Attendance status':'Subject';
  const choice=make('select',null,{'aria-label':filterLabel});
  const output=make('div'),coverage=make('p',null,{class:'note',role:'status'});
  const from=make('input',null,{type:'date'}),to=make('input',null,{type:'date'});
  const filters=make('div',null,{class:'student-report-filters'});
  for(const [caption,control] of [[filterLabel,choice],[label+' from',from],[label+' to',to]]){
   const field=make('label',caption);field.append(control);filters.append(field);
  }
  const reset=actionButton({label:'Reset '+label.toLowerCase()+' filters',onClick:()=>{
   choice.value=from.value=to.value='';renderRows();
  }});
  filters.append(reset);
  let cursor=null,loading=false,currentPage=0;
  const older=actionButton({label:'Load older '+label.toLowerCase(),onClick:()=>page(10).catch(failed)});
  const dateKey=daily?'local_date':'assessed_on';
  const findDates=actionButton({label:'Search older dates',onClick:()=>page(Infinity,from.value).catch(failed)});
  let stop=false;
  const cancel=actionButton({label:'Stop loading',onClick:()=>{stop=true;cancel.disabled=true;}});
  /** Read past the boundary because several assessments can share a date. */
  function dateCovered(){
   return !cursor||Boolean(from.value&&rows.at(-1)?.[dateKey]<from.value);
  }
  /** Keep the coverage message tied to the current date range, even after a reset. */
  function updateCoverage(){
   const invalid=from.value&&to.value&&from.value>to.value;
   findDates.hidden=!from.value||dateCovered()||Boolean(invalid)||loading;
   older.hidden=!cursor||loading;
   cancel.hidden=!loading;
   if(!loading)coverage.textContent=!cursor?'All available records loaded.':dateCovered()&&!invalid?
    'All records for these dates are loaded.':'Older records are available. Filters cover loaded records only.';
  }
  /** Bound the rendered table even when a parent needs several years of history. */
  function renderRows(index=0,focusPager=false){
   currentPage=index;updateCoverage();
   if(from.value&&to.value&&from.value>to.value){
    output.replaceChildren(make('p','Choose a start date on or before the end date.',{role:'alert'}));return;
   }
   const visible=rows.filter(row=>{
    const date=daily?row.local_date:row.assessed_on;
    return (!choice.value||(daily?row.code:row.subject)===choice.value)&&(!from.value||date>=from.value)&&(!to.value||date<=to.value);
   });
   const summary=make('p',visible.length+' of '+rows.length+' loaded · '+visible.filter(row=>daily?row.code==='absent':row.absent).length+' absent',{role:'status'});
   const start=index*20,chunk=visible.slice(start,start+20);
   output.replaceChildren(summary,chunk.length?table(tableName+(child.display_name||'your child'),columns,chunk.map(formatRow)):
    make('p',!dateCovered()?'No matches yet. Load older records or change the filters.':'No records match these filters.'));
   if(visible.length>20){
    const pager=pagination({page:index+1,hasPrevious:index>0,hasNext:start+20<visible.length,label,
     onPrevious:()=>renderRows(index-1,true),onNext:()=>renderRows(index+1,true)});
    pager.querySelector('.ui-pagination-status').textContent='Page '+(index+1)+' of '+Math.ceil(visible.length/20);
    output.prepend(pager);
    if(visible.length>60){
     const jump=make('select',null,{'aria-label':label+' page'});
     for(let i=0;i<visible.length;i+=20)jump.append(make('option','Page '+(i/20+1)+' · '+visible[i][dateKey],{value:String(i/20)}));
     jump.value=String(index);
     jump.addEventListener('change',()=>renderRows(Number(jump.value),true));
     output.prepend(jump);
    }
    if(focusPager){
     const position=pager.querySelector('.ui-pagination-status');
     position.tabIndex=-1;position.focus();
    }
   }
  }
  filters.addEventListener('change',()=>renderRows());
  /** Recheck the current view before applying an error from an older request. */
  function failed(error){
   if(accessLost(error,n)||!selected())return;
   if(coverage.isConnected){
    coverage.textContent='Older records could not be loaded. Your filters are kept. Try again.';
    older.disabled=false;return;
   }
   box.replaceChildren();
   setExpanded(button,false);
   box.append(make('p',label+' could not be loaded. Select the history again to retry.'));
  }
  /** Request each page through the signed client so access is checked for every read. */
  async function page(maxPages=1,until=null){
   if(loading)return;
   loading=true;stop=false;cancel.disabled=false;updateCoverage();older.disabled=true;box.setAttribute('aria-busy','true');
   coverage.textContent='Loading older records…';
   try{
    // Commit a batch together so retrying a failed page cannot duplicate earlier rows.
    const batch=[],seen=new Set();let next=cursor;
    for(let i=0;i<maxPages;i++){
     if(next&&seen.has(next))throw Error('Repeated history cursor');
     seen.add(next);
     const result=await fetchPage(tenantId,child.id,{limit:until?100:pageSize,...(next?{cursor:next}:{})},{signal:controller.signal});
     if(!selected())return;
     next=result.next_cursor;
     if(next&&(seen.has(next)||seenCursors.has(next)))throw Error('Repeated history cursor');
     batch.push(...result.items);
     if(!next||stop||(until&&batch.at(-1)?.[dateKey]<until))break;
     coverage.textContent='Loading older records… '+batch.length+' received';
    }
    for(const token of seen)seenCursors.add(token);
    for(const row of batch)rows.push(row);cursor=next;
    box.replaceChildren(pageHeader({title,level:5}));
    if(!rows.length&&!cursor){box.append(emptyState({title:emptyTitle,description:emptyDescription,level:5}));return;}
    const previous=choice.value,options=new Set(rows.map(row=>daily?row.code:row.subject).filter(Boolean));
    choice.replaceChildren(make('option',daily?'All statuses':'All subjects',{value:''}));
    for(const value of [...options].sort())choice.append(make('option',daily?words(value):value,{value}));
    choice.value=previous;
    box.append(filters,coverage,findDates,older,cancel);
    box.append(output);renderRows(currentPage);
   }finally{
    loading=false;older.disabled=false;updateCoverage();
    if(selected())box.removeAttribute('aria-busy');
   }
  }
  try{await page();}catch(error){failed(error);}finally{if(selected())button.disabled=false;}
 }
 /** Use the daily attendance projection and its domain-specific table. */
 function attendanceHistory(child,button,box,n){
  return openHistory(child,button,box,n,{
   fetchPage:client.portalAttendance,title:'Daily attendance',tableName:'Attendance for ',columns:['Date','Status'],
   formatRow:row=>[row.local_date,words(row.code)],emptyTitle:'No published daily attendance',
   emptyDescription:'Published attendance will appear here when the school releases it.',label:'Attendance'
  });
 }
 /** Use the published results projection and its domain-specific table. */
 function resultsHistory(child,button,box,n){
  return openHistory(child,button,box,n,{
   fetchPage:client.portalResults,title:'Published results',tableName:'Published results for ',columns:['Date','Subject','Assessment','Mark','Grade / GPA','Remark'],
   formatRow:row=>[row.assessed_on,row.subject,row.title,row.absent?'Absent':(row.mark==null?'—':row.mark+' / '+row.max_mark),row.grade_label??'—',row.remark??'—'],
   emptyTitle:'No published results',emptyDescription:'Results will appear here after the school publishes them.',label:'Results'
  });
 }
 const onFocus=()=>{if(alive&&isCurrent())load();};
 const onRoute=()=>{if(alive&&isCurrent())load();};
 refresh.addEventListener('click',load);window.addEventListener('focus',onFocus);window.addEventListener('popstate',onRoute);load();
 return()=>{alive=false;++revision;controller?.abort();window.removeEventListener('focus',onFocus);window.removeEventListener('popstate',onRoute);root.replaceChildren();root.removeAttribute('aria-busy');};
}
