import {familyRoute,familyHomePath,familyAttendancePath,familyResultsPath} from './family-routing.js';
import {dom as make,dataTable as table,pageHeader,emptyState,recordCard,pagination} from './ui.js';

/** Show only the children and published records shared with this authenticated family. */
export function mountFamilyPortal({root,client,tenantId,permissions=new Set(),initialAttendanceStudentId=null,initialResultsStudentId=null,isCurrent,onSessionEnded}){
 let alive=true,revision=0,controller;
 let initialHistory={attendance:initialAttendanceStudentId,results:initialResultsStudentId};
 const current=n=>alive&&isCurrent()&&n===revision;
 const heading=pageHeader({title:'My children',level:3}),status=make('p',null,{role:'status','aria-live':'polite'}),list=make('div',null,{class:'ui-family-list'}),refresh=make('button','Refresh children');
 const noticeBox=make('section',null,{'aria-label':'School notices',class:'ui-family-notices'});
 const toolbar=make('div',null,{class:'ui-family-toolbar'});
 refresh.type='button';toolbar.append(heading,refresh);root.append(toolbar,status,list,noticeBox);
 /** Cancel pending private reads before clearing a view whose family access was denied. */
 function clearAccessViews(){++revision;controller?.abort();list.replaceChildren();noticeBox.replaceChildren();refresh.disabled=false;root.removeAttribute('aria-busy');}
 /** Refresh the shared children before reading notices so denied access cannot leave notices behind. */
 async function load(){
  const route=familyRoute(location.pathname),selected=route?.tenantId===tenantId?route:null;
  let pendingAttendance=selected?.view==='attendance'?selected.studentId:initialHistory?.attendance;
  let pendingResults=selected?.view==='results'?selected.studentId:initialHistory?.results;
  initialHistory=null;
  const n=++revision;controller?.abort();controller=new AbortController();
  list.replaceChildren();noticeBox.replaceChildren();status.textContent='';refresh.disabled=true;root.setAttribute('aria-busy','true');
  try{
   let cursor=null,count=0;
   do{
    const result=await client.portalChildren(tenantId,{limit:100,...(cursor?{cursor}:{})},{signal:controller.signal});
    if(!current(n))return;
    for(const child of result.items){
     const childCard=recordCard({title:child.display_name||'Child'}),card=childCard.element;
     card.setAttribute('aria-label','My Child: '+(child.display_name||'Child'));
     childCard.body.append(make('p','My Child',{class:'note'}),make('p','School: '+(child.school_name||'Not available')),make('p','Class: '+(child.class_name||'Not assigned')),make('p','Section: '+(child.section_name||'Not assigned')));
     // Keep the actions above long histories so parents can always find the other view.
     const actions=card.querySelector('.ui-record-actions');card.insertBefore(actions,childCard.body);
     const feesOpen=childCard.addAction({label:'View fees and payments'}),feesBox=make('div');
     feesOpen.type='button';feesOpen.setAttribute('aria-expanded','false');
     feesBox.id='family-fees-'+child.id;feesOpen.setAttribute('aria-controls',feesBox.id);
     feesOpen.addEventListener('click',()=>feeStatement(child,feesOpen,feesBox,n));childCard.body.append(feesBox);
     if(permissions.has('portal.attendance')){
    const attendanceOpen=childCard.addAction({label:'View attendance history'}),attendanceBox=make('div');let returnPath=familyRoute(location.pathname)?familyHomePath(tenantId):location.pathname;
    attendanceBox.id='family-attendance-'+child.id;attendanceOpen.setAttribute('aria-controls',attendanceBox.id);
    attendanceOpen.type='button';attendanceOpen.setAttribute('aria-expanded','false');attendanceOpen.addEventListener('click',()=>{if(attendanceOpen.getAttribute('aria-expanded')==='true'){history.replaceState(null,'',returnPath);}else{if(!familyRoute(location.pathname))returnPath=location.pathname;history.pushState(null,'',familyAttendancePath(tenantId,child.id));}attendanceHistory(child,attendanceOpen,attendanceBox,n);});childCard.body.append(attendanceBox);
      if(pendingAttendance===child.id){pendingAttendance=null;queueMicrotask(()=>{if(current(n))attendanceHistory(child,attendanceOpen,attendanceBox,n);});}
     }
     if(permissions.has('portal.results')){
    const resultsOpen=childCard.addAction({label:'View published results'}),resultsBox=make('div');let returnPath=familyRoute(location.pathname)?familyHomePath(tenantId):location.pathname;
    resultsBox.id='family-results-'+child.id;resultsOpen.setAttribute('aria-controls',resultsBox.id);
    resultsOpen.type='button';resultsOpen.setAttribute('aria-expanded','false');resultsOpen.addEventListener('click',()=>{if(resultsOpen.getAttribute('aria-expanded')==='true'){history.replaceState(null,'',returnPath);}else{if(!familyRoute(location.pathname))returnPath=location.pathname;history.pushState(null,'',familyResultsPath(tenantId,child.id));}resultsHistory(child,resultsOpen,resultsBox,n);});childCard.body.append(resultsBox);
      if(pendingResults===child.id){pendingResults=null;queueMicrotask(()=>{if(current(n))resultsHistory(child,resultsOpen,resultsBox,n);});}
      const reportOpen=childCard.addAction({label:'View child report'}),reportBox=make('section',null,{'aria-label':'Child report'});
      reportOpen.type='button';reportOpen.setAttribute('aria-expanded','false');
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
   if(!count)list.append(emptyState({title:'No children available',description:'Children will appear here when the school shares access with your account.'}));
   loadNotices(n);
  }catch(error){
   if(!current(n))return;list.replaceChildren();noticeBox.replaceChildren();
   if(error.status===401){status.textContent='Your session ended. Sign in again.';onSessionEnded();}
   else status.textContent=[403,404].includes(error.status)?'Your family access changed. Contact the school if you need help.':'Your children could not be loaded. Please try again.';
  }finally{if(current(n)){refresh.disabled=false;root.removeAttribute('aria-busy');}}
 }
 /** Build a printable report from the current linked-child projection and published results only. */
 async function childReport(child,button,box,n){
  if(button.getAttribute('aria-expanded')==='true'){button.setAttribute('aria-expanded','false');box.replaceChildren();return;}
  button.setAttribute('aria-expanded','true');button.disabled=true;box.replaceChildren();box.setAttribute('aria-busy','true');
  try{
   const overview=await client.portalChildOverview(tenantId,child.id,{signal:controller.signal});
   if(!current(n))return;
   const rows=[];let cursor=null;
   do{const page=await client.portalResults(tenantId,child.id,{limit:100,...(cursor?{cursor}:{})},{signal:controller.signal});if(!current(n))return;rows.push(...page.items);cursor=page.next_cursor;}while(cursor&&rows.length<1000);
   const linked=overview.child;
   box.dataset.printScope='family-report';
   box.append(pageHeader({title:'Report for '+linked.display_name,description:[linked.school_name,linked.class_name,linked.section_name&&'Section '+linked.section_name].filter(Boolean).join(' · '),level:5}));
   box.append(rows.length?table('Published results for '+linked.display_name,['Date','Subject','Assessment','Mark','Grade'],rows.map(row=>[row.assessed_on,row.subject,row.title,row.absent?'Absent':row.mark==null?'—':row.mark+' / '+row.max_mark,row.grade_label??'—'])):emptyState({title:'No published results',description:'A report will show results after the school publishes them.',level:5}));
   if(cursor)box.append(make('p','This report shows the first 1,000 published results. Contact the school for older results.',{class:'note'}));
   const print=make('button','Print or save as PDF',{type:'button'});
   print.addEventListener('click',()=>{document.body.classList.add('printing-report');const done=()=>{document.body.classList.remove('printing-report');window.removeEventListener('afterprint',done);};window.addEventListener('afterprint',done);window.print();});
   box.append(print);
  }catch(error){
   if(!current(n))return;box.replaceChildren();button.setAttribute('aria-expanded','false');
   if(error.status===401){clearAccessViews();onSessionEnded();}
   else if([403,404].includes(error.status)){clearAccessViews();status.textContent='Your family access changed. Contact the school if you need help.';}
   else box.append(make('p','The child report could not be loaded. Close and reopen it to try again.'));
  }finally{if(current(n)){button.disabled=false;box.removeAttribute('aria-busy');}}
 }
 /** Read notices for this child through the same relationship-scoped portal endpoint. */
 async function childNotices(child,button,box,n){
  if(button.getAttribute('aria-expanded')==='true'){button.setAttribute('aria-expanded','false');box.replaceChildren();return;}
  button.setAttribute('aria-expanded','true');button.disabled=true;box.setAttribute('aria-busy','true');
  try{
   const result=await client.portalNotices(tenantId,{studentId:child.id,limit:50},{signal:controller.signal});
   if(!current(n)||button.getAttribute('aria-expanded')!=='true')return;
   box.replaceChildren(pageHeader({title:'School notices',level:5}));
   if(!result.items.length)box.append(make('p','No school notices to show.',{class:'note'}));
   for(const notice of result.items){const card=recordCard({title:notice.title||'School notice'});card.body.append(make('p',notice.body||''));box.append(card.element);}
  }catch(error){
   if(!current(n))return;
   box.replaceChildren();button.setAttribute('aria-expanded','false');
   if(error.status===401){clearAccessViews();onSessionEnded();}
   else if([403,404].includes(error.status)){clearAccessViews();status.textContent='Your family access changed. Contact the school if you need help.';}
   else box.append(make('p','School notices could not be loaded. Close and reopen this view to try again.'));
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
   if(!current(n)||error.name==='AbortError')return;
   if(error.status===401){clearAccessViews();onSessionEnded();return;}
   if([403,404].includes(error.status)){clearAccessViews();status.textContent='Your family access changed. Contact the school if you need help.';return;}
   noticeBox.replaceChildren(make('p','School notices could not be loaded. Please try again.'));
  }
 }
 const words=s=>s?String(s).replaceAll('_',' '):'—';
 /** Recheck financial authority on every open; no financial mutation is exposed to the family. */
 async function feeStatement(child,button,box,n){
  if(button.getAttribute('aria-expanded')==='true'){button.setAttribute('aria-expanded','false');box.replaceChildren();return;}
  button.setAttribute('aria-expanded','true');button.disabled=true;box.replaceChildren();box.setAttribute('aria-busy','true');
  try{
   const statement=await client.feeStatement(tenantId,child.id,{signal:controller.signal});
   if(!current(n))return;
   box.append(pageHeader({title:'Fees and payments',level:5}));
   for(const total of statement.currency_totals){
    box.append(make('p',total.currency+' '+total.amount+' assigned · '+total.currency+' '+total.paid+' paid · '+total.currency+' '+total.outstanding+' outstanding',{class:'total'}));
   }
   if(!statement.currency_totals.length)box.append(make('p','No charges on the current balance.'));
   if(statement.charges_truncated)box.append(make('p','Showing up to 500 charges, with outstanding charges prioritised. Balances include all charges.',{class:'note'}));
   box.append(table('Fees for '+(child.display_name||'your child'),['Fee','Period','Due','Assigned','Paid','Outstanding'],statement.charges.map(row=>[row.description,row.period_label,row.due_on,row.currency+' '+row.amount,row.currency+' '+row.paid,row.currency+' '+row.outstanding])));
   const receiptBox=make('section',null,{'aria-label':'Family payment receipt'});
   box.append(table('Payments for '+(child.display_name||'your child'),['Receipt','Date','Amount','Status','View'],(statement.payments||[]).map(payment=>{
    const view=make('button','View receipt',{type:'button','aria-label':'View receipt '+payment.receipt_number});
    view.addEventListener('click',()=>feeReceipt(payment,view,receiptBox,n));
    return[payment.receipt_number,payment.received_on,payment.currency+' '+payment.amount,words(payment.status),view];
   })),receiptBox);
  }catch(error){feeFailure(error,box,n);}
  finally{if(current(n)){button.disabled=false;box.removeAttribute('aria-busy');}}
 }
 /** Load the existing receipt endpoint so current relationship revocation also covers receipts. */
 async function feeReceipt(payment,button,box,n){
  button.disabled=true;box.replaceChildren();
  try{
   const {record}=await client.phase1View(tenantId,'fee_payments',payment.id,{signal:controller.signal});
   if(!current(n))return;
   box.append(pageHeader({title:'Receipt '+record.receipt_number,level:5}),make('p',(record.school_name||'School')+' · '+record.student_name+' · '+record.received_on+' · '+words(record.method)),
    table('Receipt lines',['Fee','Period','Amount'],record.allocations.map(line=>[line.description,line.period_label,record.currency+' '+line.amount])),make('p','Total received: '+record.currency+' '+record.amount));
  }catch(error){feeFailure(error,box,n);}
  finally{if(current(n))button.disabled=false;}
 }
 /** Remove all private family views when an authorised financial read loses access. */
 function feeFailure(error,box,n){
  if(!current(n))return;
  box.replaceChildren();
  if(error.status===401){clearAccessViews();onSessionEnded();}
  else if([403,404].includes(error.status)){clearAccessViews();status.textContent='Your family access changed. Contact the school if you need help.';}
  else box.append(make('p','Financial details could not be loaded. Close and reopen this view to try again.'));
 }
 /** Current published daily history; every page is reauthorized by the server. */
 async function attendanceHistory(child,button,box,n){
  if(button.getAttribute('aria-expanded')==='true'){button.setAttribute('aria-expanded','false');box.replaceChildren();return;}
  button.setAttribute('aria-expanded','true');button.disabled=true;box.replaceChildren();
  let cursor=null;const rows=[];
  async function page(){
   box.setAttribute('aria-busy','true');
   try{
   const result=await client.portalAttendance(tenantId,child.id,{limit:50,...(cursor?{cursor}:{})},{signal:controller.signal});
   if(!current(n)||button.getAttribute('aria-expanded')!=='true')return;
   rows.push(...result.items);cursor=result.next_cursor;
   box.replaceChildren(pageHeader({title:'Daily attendance',level:5}));
   if(rows.length)box.append(table('Attendance for '+(child.display_name||'your child'),['Date','Status'],rows.map(row=>[row.local_date,words(row.code)])));
   else box.append(emptyState({title:'No published daily attendance',description:'Published attendance will appear here when the school releases it.',level:5}));
   if(cursor){const more=pagination({page:Math.ceil(rows.length/50),hasNext:true,onNext:async()=>{more.querySelector('button:last-child').disabled=true;try{await page();}catch(error){attendanceError(error);}},label:'Attendance'});box.append(more);}
   }finally{if(current(n))box.removeAttribute('aria-busy');}
  }
  function attendanceError(error){
   if(!current(n)||button.getAttribute('aria-expanded')!=='true')return;
   box.replaceChildren();button.setAttribute('aria-expanded','false');
   if(error.status===401){status.textContent='Your session ended. Sign in again.';onSessionEnded();}
   else if([403,404].includes(error.status)){clearAccessViews();status.textContent='Your family access changed. Contact the school if you need help.';}
   else box.append(make('p','Attendance could not be loaded. Close and reopen this view to try again.'));
  }
  try{await page();}catch(error){attendanceError(error);}finally{if(current(n))button.disabled=false;}
 }
 /** Current published assessment marks; each page is authorized again by the server. */
 async function resultsHistory(child,button,box,n){
  if(button.getAttribute('aria-expanded')==='true'){button.setAttribute('aria-expanded','false');box.replaceChildren();return;}
  button.setAttribute('aria-expanded','true');button.disabled=true;box.replaceChildren();
  let cursor=null;const rows=[];
  async function page(){
   box.setAttribute('aria-busy','true');
   try{
   const result=await client.portalResults(tenantId,child.id,{limit:50,...(cursor?{cursor}:{})},{signal:controller.signal});
   if(!current(n)||button.getAttribute('aria-expanded')!=='true')return;
   rows.push(...result.items);cursor=result.next_cursor;
   box.replaceChildren(pageHeader({title:'Published results',level:5}));
   if(rows.length)box.append(table('Published results for '+(child.display_name||'your child'),['Date','Subject','Assessment','Mark','Grade / GPA','Remark'],rows.map(row=>[row.assessed_on,row.subject,row.title,row.absent?'Absent':(row.mark===null||row.mark===undefined?'—':row.mark+' / '+row.max_mark),row.grade_label??'—',row.remark??'—'])));
   else box.append(emptyState({title:'No published results',description:'Results will appear here after the school publishes them.',level:5}));
   if(cursor){const more=pagination({page:Math.ceil(rows.length/50),hasNext:true,onNext:async()=>{more.querySelector('button:last-child').disabled=true;try{await page();}catch(error){resultsError(error);}},label:'Results'});box.append(more);}
   }finally{if(current(n))box.removeAttribute('aria-busy');}
  }
  function resultsError(error){
   if(!current(n)||button.getAttribute('aria-expanded')!=='true')return;
   box.replaceChildren();button.setAttribute('aria-expanded','false');
   if(error.status===401){status.textContent='Your session ended. Sign in again.';onSessionEnded();}
   else if([403,404].includes(error.status)){clearAccessViews();status.textContent='Your family access changed. Contact the school if you need help.';}
   else box.append(make('p','Results could not be loaded. Close and reopen this view to try again.'));
  }
  try{await page();}catch(error){resultsError(error);}finally{if(current(n))button.disabled=false;}
 }
 const onFocus=()=>{if(alive&&isCurrent())load();};
 const onRoute=()=>{if(alive&&isCurrent())load();};
 refresh.addEventListener('click',load);window.addEventListener('focus',onFocus);window.addEventListener('popstate',onRoute);load();
 return()=>{alive=false;++revision;controller?.abort();window.removeEventListener('focus',onFocus);window.removeEventListener('popstate',onRoute);root.replaceChildren();root.removeAttribute('aria-busy');};
}
