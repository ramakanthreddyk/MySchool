import {adjustmentReceipts} from './ui.js';
import {archivedReport} from './student-report.js';
import {readSession} from './api/session-client.js';
import {familyRoute,familyHomePath,familyAttendancePath,familyResultsPath} from './family-routing.js';
import {dom as make,dataTable as table,pageHeader,emptyState,recordCard,pagination,tableRange,listActions,actionButton,printButton,receiptActions,statusBadge,printReport,dateRangeFeedback,offerRetry} from './ui.js';

/** Show only the children and authorised school records shared with this authenticated family. */
export function mountFamilyPortal({root,client,tenantId,membershipId=null,permissions=new Set(),initialAttendanceStudentId=null,initialResultsStudentId=null,isCurrent,onSessionEnded}){
 let alive=true,revision=0,controller;
 let initialHistory={attendance:initialAttendanceStudentId,results:initialResultsStudentId};
 const current=n=>alive&&isCurrent()&&n===revision;
 const requests=new WeakMap(),feeViews=new Map(),pendingFees=new Map();
 // Remember only per-child schedule markers in this mount, never balances or receipt selections.
 const schedules=new Map(),links=new Map();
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
 function clearAccessViews({keepSchedules=false}={}){if(!keepSchedules){schedules.clear();links.clear();}pendingFees.clear();feeViews.clear();saveNotices(true);noticeViews.delete(noticeBox);++revision;controller?.abort();list.replaceChildren();noticeBox.replaceChildren();status.classList.remove('ui-family-count');refresh.disabled=false;root.removeAttribute('aria-busy');}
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
    if(location.pathname===path)history.replaceState(history.state,'',returnPath);
   }else if(location.pathname!==path){
    if(!familyRoute(location.pathname))returnPath=location.pathname;
    history.pushState(history.state,'',path);
   }
   toggle();
  });
 }
 // Access checks temporarily hide the workspace. Wait before returning keyboard focus.
 function whenVisible(element,signal,callback){
  const hidden=element.closest('[hidden]');
  if(!hidden){callback();return;}
  const observer=new MutationObserver(()=>{
   if(!hidden.hidden){observer.disconnect();callback();}
  });
  observer.observe(hidden,{attributes:true,attributeFilter:['hidden']});
  signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
 }
 let retryChildren=false,printRevision=0;
 const filterReaders=new WeakMap(),historyReads=new WeakMap();
 /** Refresh the shared children before reading notices so denied access cannot leave notices behind. */
 async function load(resume=false,accessMessage=null){
  retryChildren=false;
  refresh.querySelector('span').textContent='Refresh children';
  refresh.removeAttribute('aria-describedby');refresh.classList.remove('ui-read-retry');
  const route=familyRoute(location.pathname),selected=route?.tenantId===tenantId?route:null;
  // Carry only controls across a focus refresh, never records or a persisted child selection.
  const previous=resume===true&&selected?.studentId?
   filterReaders.get(document.getElementById('family-'+selected.view+'-'+selected.studentId))?.():null;
  const saved=history.state?.familyNotices;
  const restore=membershipId&&saved?.membershipId===membershipId&&saved.tenantId===tenantId?saved.views:null;
  if(saved&&!restore)saveNotices(true);
  if(restore?.all)noticeViews.set(noticeBox,restore.all);
  const reopen=[];
  // Carry selections only within this mount. Recheck child access before reading fresh balances.
  // A second focus event can supersede the child lookup before the panel remounts.
  // Keep only the selection, never the old DOM, until the latest lookup succeeds.
  if(resume!==true||feeViews.size)pendingFees.clear();
  if(resume===true){
   for(const [id,{paymentId,history,pageState,fromPicker,restorePrint,chargePage,chargeCount,schedule,reviewPage}] of feeViews){
    pendingFees.set(id,{paymentId,history,pageState,fromPicker,restorePrint,chargePage,chargeCount,schedule,reviewPage});
   }
  }
  feeViews.clear();
  const priorNotices=new Map();
  for(const button of list.querySelectorAll('[aria-expanded="true"][aria-controls^="family-notices-"]')){
   const id=button.getAttribute('aria-controls');
   priorNotices.set(id,noticeViews.get(document.getElementById(id)));
  }
  let pendingAttendance=selected?.view==='attendance'?selected.studentId:initialHistory?.attendance;
  let pendingResults=selected?.view==='results'?selected.studentId:initialHistory?.results;
  initialHistory=null;
  const n=++revision;controller?.abort();controller=new AbortController();
  list.replaceChildren();noticeBox.removeAttribute('aria-busy');noticeBox.replaceChildren();status.textContent='Loading children…';status.classList.remove('ui-family-count');refresh.disabled=true;root.setAttribute('aria-busy','true');
  try{
   const cards=[];
   let changedAccess=false;
   let cursor=null,count=0;
   do{
    const query={limit:100,...(cursor?{cursor}:{})};
    const result=await readSession(signal=>client.portalChildren(tenantId,query,{signal}),{
     signal:controller.signal,current:()=>current(n),
     onRetry:()=>{status.textContent='Connection interrupted. Loading children again…';}
    });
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
     feesOpen.addEventListener('click',()=>feeStatement(child,feesOpen,feesBox,n,false,null,[],null,schedules.get(child.id)));childCard.body.append(feesBox);
     if(links.has(child.id)&&links.get(child.id)!==child.access_stamp){
      schedules.delete(child.id);
      pendingFees.delete(child.id);
      changedAccess=true;
     }
     links.set(child.id,child.access_stamp);
     if(pendingFees.has(child.id)){
      const {paymentId,history,pageState,fromPicker,restorePrint,chargePage,chargeCount,schedule,reviewPage}=pendingFees.get(child.id);
      reopen.push(()=>feeStatement(child,feesOpen,feesBox,n,false,paymentId,history,pageState,{fromPicker,restorePrint,chargePage,chargeCount,schedule,reviewPage}));
     }
     if(permissions.has('portal.attendance')){
    const attendanceOpen=childCard.addAction({label:'View attendance history'}),attendanceBox=make('div');
    attendanceBox.id='family-attendance-'+child.id;attendanceOpen.setAttribute('aria-controls',attendanceBox.id);
    bindHistory(attendanceOpen,familyAttendancePath(tenantId,child.id),()=>attendanceHistory(child,attendanceOpen,attendanceBox,n));
    childCard.body.append(attendanceBox);
      if(pendingAttendance===child.id){pendingAttendance=null;queueMicrotask(()=>{if(current(n))attendanceHistory(child,attendanceOpen,attendanceBox,n,previous);});}
     }
     if(permissions.has('portal.results')){
    const resultsOpen=childCard.addAction({label:'View published results'}),resultsBox=make('div');
    resultsBox.id='family-results-'+child.id;resultsOpen.setAttribute('aria-controls',resultsBox.id);
    bindHistory(resultsOpen,familyResultsPath(tenantId,child.id),()=>resultsHistory(child,resultsOpen,resultsBox,n));
    childCard.body.append(resultsBox);
      if(pendingResults===child.id){pendingResults=null;queueMicrotask(()=>{if(current(n))resultsHistory(child,resultsOpen,resultsBox,n,previous);});}
      const reportOpen=childCard.addAction({label:'View child report'}),reportBox=make('section',null,{'aria-label':'Child report'});
      reportOpen.type='button';reportOpen.setAttribute('aria-expanded','false');
      reportBox.id='family-report-'+child.id;reportOpen.setAttribute('aria-controls',reportBox.id);
      reportOpen.addEventListener('click',()=>childReport(child,reportOpen,reportBox,n));childCard.body.append(reportBox);
     }
     const noticesOpen=childCard.addAction({label:'View school notices'}),noticesBox=make('div');
     noticesOpen.type='button';noticesOpen.setAttribute('aria-expanded','false');
     noticesBox.id='family-notices-'+child.id;noticesOpen.setAttribute('aria-controls',noticesBox.id);
     noticesOpen.addEventListener('click',()=>childNotices(child,noticesOpen,noticesBox,n));childCard.body.append(noticesBox);
     if(restore?.[child.id]&&!priorNotices.has(noticesBox.id))priorNotices.set(noticesBox.id,restore[child.id]);
     if(priorNotices.has(noticesBox.id)){
      noticeViews.set(noticesBox,priorNotices.get(noticesBox.id));
      reopen.push(()=>childNotices(child,noticesOpen,noticesBox,n));
     }
     cards.push({card,id:child.id,name:child.display_name||'Child',placement:[child.school_name,child.class_name,child.section_name].filter(Boolean).join(' · ')});
     list.append(card);count++;
    }
    cursor=result.next_cursor;if(count>1000)throw Error('Collection bound');
   }while(cursor);
   const linked=new Set(cards.map(card=>card.id));
   for(const id of links.keys())if(!linked.has(id)){links.delete(id);schedules.delete(id);}
   // Use only the current authorised list. Removal of the list also removes the child shortcuts.
   if(cards.length>1){
    const jump=make('select',null,{'aria-label':'Jump to child'});
    jump.append(make('option','Choose a child',{value:''}));
    const picker=make('label','Jump to child',{class:'family-child-picker'});picker.append(jump);
    const names=new Set(),repeated=new Set();
    for(const {name} of cards){if(names.has(name))repeated.add(name);names.add(name);}
    cards.forEach(({card,name,placement},index)=>{
     // Put the distinguishing information first in narrow native pickers.
     const label=(repeated.has(name)?[placement,name]:[name,placement]).filter(Boolean).join(' · ');
     jump.append(make('option',label,{value:String(index)}));
     card.tabIndex=-1;
     card.append(actionButton({label:'Back to child list',iconName:'ArrowUp',variant:'quiet',onClick:()=>jump.focus()}));
    });
    jump.addEventListener('change',()=>{
     if(!jump.value||!current(n))return;
     const {card,id}=cards[Number(jump.value)];
     ++printRevision;
     for(const [other,view] of feeViews)if(other!==id)view.close();
     jump.value='';card.focus({preventScroll:true});card.scrollIntoView({block:'start'});
    });
    list.prepend(picker);
   }
   // Back can revisit a link from a different parent in this tab.
   if((pendingAttendance||pendingResults)&&selected?.studentId&&familyRoute(location.pathname)?.studentId===selected.studentId){
    history.replaceState(history.state,'',familyHomePath(tenantId));
   }
   status.textContent=pendingAttendance||pendingResults?'That child is not available for your current family access.':count?count===1?'1 child shared with you.':count+' children shared with you.':'';
   status.classList.toggle('ui-family-count',!pendingAttendance&&!pendingResults);
   if(!count)list.append(emptyState({title:'No children available',description:'Children will appear here when the school shares access with your account.'}));
   noticeBox.hidden=false;
   // A retry can succeed with fewer linked children. Never fetch a missing child's receipt.
   if(changedAccess&&!accessMessage)accessMessage='Family access changed. Open fees again to see the latest records.';
   if(accessMessage||[...pendingFees].some(([id,view])=>view.paymentId&&!cards.some(card=>card.id===id))){
    status.classList.remove('ui-family-count');
    status.textContent=accessMessage||'This receipt is no longer available with your current family access.';
    status.tabIndex=-1;
    whenVisible(status,controller.signal,()=>{
     if(current(n)&&document.activeElement===document.body)status.focus();
    });
   }
   pendingFees.clear();
   for(const open of reopen)open();
   const recipients=new Map(cards.map(({id,name,placement})=>[id,cards.length>1?[name,placement].filter(Boolean).join(' · '):'']));
   if(count)loadNotices(n,noticeBox,null,false,recipients);
   else saveNotices(true);
  }catch(error){
   if(accessLost(error,n))return;
   // Retain only in-memory navigation identifiers, never a statement or receipt.
   const retrySelections=[...pendingFees];
   // No denial occurred. Keep comparison markers for closed siblings until fresh links prune them.
   clearAccessViews({keepSchedules:true});
   for(const [id,{paymentId,history,restorePrint,chargePage,chargeCount,schedule,reviewPage}] of retrySelections){
    pendingFees.set(id,{paymentId,history,restorePrint,chargePage,chargeCount,schedule,reviewPage});
   }
   retryChildren=true;
   status.textContent='Your children could not be loaded. Please try again.';
   refresh.querySelector('span').textContent='Retry loading children';
   const stamp=revision;
   controller=new AbortController();
   whenVisible(refresh,controller.signal,()=>{
    if(current(stamp))offerRetry(refresh,status);
   });
  }finally{if(current(n)){refresh.disabled=false;root.removeAttribute('aria-busy');}}
 }
 /** Build a printable report from the current linked-child projection and each separately authorised history. */
 async function childReport(child,button,box,n){
  if(button.getAttribute('aria-expanded')==='true'){
   requests.delete(box);setExpanded(button,false);box.removeAttribute('aria-busy');box.replaceChildren();return;
  }
  const selected=beginPanelRead(box,n);
  setExpanded(button,true);
  const rows=[],seen=new Set(),progress=make('p',null,{role:'status'});
  let linked,historicalMarks=[],historicalDays=[],cursor=null,paused=false,loading=false;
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
    if(permissions.has('portal.attendance')){
     try{
      historicalDays=(await client.portalAttendance(tenantId,child.id,{limit:1},{signal:controller.signal})).historical||[];
     }catch(error){
      if(![403,404].includes(error.status))throw error;
      historicalDays=[];
     }
     if(!selected())return;
    }
    do{
     const result=await client.portalResults(tenantId,child.id,{limit:100,...(cursor?{cursor}:{})},{signal:controller.signal});
     if(!selected())return;
     if(result.next_cursor&&seen.has(result.next_cursor))throw Error('Repeated report cursor');
     if(result.next_cursor)seen.add(result.next_cursor);
     if(!cursor)historicalMarks=result.historical||[];
     rows.push(...result.items);cursor=result.next_cursor;
     progress.textContent=rows.length+' results loaded…';
     if(paused&&cursor){progress.textContent='Paused after '+rows.length+' results.';return;}
    }while(cursor);
    renderReport();
   }catch(error){
    if(error.status!==401&&!selected())return;
    if(recordAccessLost(error,n))return;
    progress.textContent='Loading stopped after '+rows.length+' results. Resume to retry or close the report to start over.';
   }finally{
    loading=false;
    if(selected()){pause.hidden=true;resume.hidden=false;box.removeAttribute('aria-busy');}
   }
  }
  /** Use identical columns and values for the screen preview and complete printed document. */
  function resultTable(items,preview){
   const showGrade=items.some(row=>row.grade_label?.trim());
   return table('Published results for '+linked.display_name,['Date','Subject','Assessment','Mark',...(showGrade?['Grade']:[])],
    items.map(row=>[row.assessed_on,row.subject,row.title,row.absent?'Absent':row.mark==null?'—':row.mark+' / '+row.max_mark,...(showGrade?[row.grade_label||'—']:[])]),{mobileCards:preview});
  }
  /** Recheck the child and each included history before printing the loaded report. */
  async function printAll(event){
   const print=event.currentTarget;
   if(!selected()||print.disabled)return;
   const attempt=++printRevision,{signal}=controller;
   box.querySelector('.report-check')?.remove();
   const message=make('p','Checking report access…',{role:'status',class:'report-check'});
   print.disabled=true;print.after(message);
   try{
    const [overview]=await Promise.all([
     client.portalChildOverview(tenantId,child.id,{signal}),
     client.portalResults(tenantId,child.id,{limit:1},{signal}),
     historicalDays.length?client.portalAttendance(tenantId,child.id,{limit:1},{signal}):null
    ]);
    if(!selected()||attempt!==printRevision)return;
    linked=overview.child;
    printSheet();
   }catch(error){
    if(error.status!==401&&(!selected()||attempt!==printRevision))return;
    if(recordAccessLost(error,n))return;
    message.textContent='Could not verify or print this report. Please try again.';
    message.setAttribute('role','alert');
   }finally{
    if(message.getAttribute('role')==='status')message.remove();
    print.disabled=false;
    if(selected()&&attempt===printRevision&&document.activeElement===document.body)print.focus();
   }
  }
  /** Only materialize the full table for the print dialog and discard it on cancellation too. */
  function printSheet(){
   if(!selected())return;
   const sheet=make('section',null,{class:'family-print-sheet'});
   sheet.append(make('h2','Report for '+linked.display_name),make('p',identity()));
   if(rows.length)sheet.append(make('p',rows.length+' published results'),resultTable(rows,false));
   sheet.append(archivedReport([...historicalDays,...historicalMarks],'',true));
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
   const prior=[...historicalDays,...historicalMarks];
   if(prior.length)box.append(archivedReport(prior,'',true));
   if(!rows.length&&prior.length){box.append(printButton('Print or save as PDF',printAll));return;}
   if(!rows.length){box.append(emptyState({title:'No published results',description:'A report will show results after the school publishes them.',level:5}));return;}
   const preview=make('div'),jump=make('select',null,{'aria-label':'Report page'});
   box.append(make('p',rows.length+' published results · Printing includes every page.'),printButton('Print or save as PDF',printAll));
   if(rows.length>2000){
    const controls=make('div'),pages=Math.ceil(rows.length/20);
    /** Navigate the preview only. Printing retains the full result set. */
    function show(page){
     const offset=(page-1)*20;
     const pager=pagination({label:'Report',page,pages,onPage:show,hasPrevious:page>1,hasNext:page<pages,
      onPrevious:()=>show(page-1),onNext:()=>show(page+1)});
     controls.replaceChildren(pager);
     preview.replaceChildren(resultTable(rows.slice(offset,offset+20),true));
     if(controls.isConnected){
      const position=pager.querySelector('.ui-pagination-status');
      position.tabIndex=-1;position.focus();
     }
    }
    show(1);box.append(controls,preview);return;
   }
   if(rows.length>20){
    for(let i=0;i<rows.length;i+=20)jump.append(make('option','Page '+(i/20+1)+' · '+rows[i].assessed_on,{value:String(i)}));
    jump.addEventListener('change',()=>preview.replaceChildren(resultTable(rows.slice(Number(jump.value),Number(jump.value)+20),true)));
    box.append(jump);
   }
   preview.append(resultTable(rows.slice(0,20),true));box.append(preview);
  }
  await loadReport();
 }
 const noticeViews=new WeakMap();
 /** Store controls only on this history entry. Reopen only after checking current family access. */
 function saveNotices(clear=false){
  if(!membershipId)return;
  const views={all:noticeViews.get(noticeBox)};
  for(const button of list.querySelectorAll('[aria-expanded="true"][aria-controls^="family-notices-"]')){
   const id=button.getAttribute('aria-controls');
   views[id.slice('family-notices-'.length)]=noticeViews.get(document.getElementById(id))||{history:[],purpose:''};
  }
  try{history.replaceState({...history.state,familyNotices:clear?null:{membershipId,tenantId,views}},'');}
  catch{/* Storage restrictions must not block reading notices. */}
 }
 /** Keep the same accessible retry and refresh actions for one child and the combined feed. */
 async function loadNotices(n,box=noticeBox,child=null,focus=false,recipients=null,view=noticeViews.get(box)||{history:[],purpose:''}){
  if(!current(n)||box.hasAttribute('aria-busy'))return;
  const selected=beginPanelRead(box,n);
  box.setAttribute('aria-busy','true');
  try{
   const {history,purpose}=view,cursor=history.at(-1);
   const show=(history,purpose=view.purpose)=>loadNotices(n,box,child,true,recipients,{history,purpose});
   const result=await client.portalNotices(tenantId,{limit:50,...(purpose?{purpose}:{}),...(cursor?{cursor}:{}),...(child?{studentId:child.id}:{})},{signal:controller.signal});
   if(!selected())return;
   const update=actionButton({label:'Refresh notices',iconName:'Refresh',variant:'quiet',onClick:()=>loadNotices(n,box,child,true,recipients)});
   noticeViews.set(box,view);saveNotices();
   const nav=listActions('Notice history');
   const filter=make('select',null,{'aria-label':'Notice type'});
   for(const [value,label] of [['','All notices'],['academic','Academic'],['transaction','Transactions']])filter.append(make('option',label,{value}));
   filter.value=purpose;
   filter.addEventListener('change',()=>show([],filter.value));
   nav.append(filter,update);
   if(history.length>1)nav.append(actionButton({label:'Latest notices',onClick:()=>show([])}));
   if(history.length)nav.append(actionButton({label:'Newer notices',onClick:()=>show(history.slice(0,-1))}));
   if(history.length||result.next_cursor)nav.append(make('span','Notice page '+(history.length+1),{role:'status'}));
   if(result.next_cursor)nav.append(actionButton({label:'Older notices',onClick:()=>show([...history,result.next_cursor])}));
   box.replaceChildren(pageHeader({title:'School notices',level:child?5:3}),nav);
   // A notice response may cover a different set of children than this rendered list.
   const visible=result.items.filter(item=>!item.student_id||(child?item.student_id===child.id:recipients?.has(item.student_id)));
   if(!visible.length)box.append(make('p','No school notices to show.',{class:'note'}));
   for(const notice of visible){
    const card=recordCard({title:notice.title||'School notice',metadata:recipients?.get(notice.student_id)||''});
    card.body.append(make('p',notice.body||''));
    if(notice.sent_at)card.footer.append(make('time',new Date(notice.sent_at).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}),{datetime:notice.sent_at}));
    box.append(card.element);
   }
   if(focus)filter.focus();
  }catch(error){
   if(error.status!==401&&(!selected()||error.name==='AbortError'))return;
   // A scoped cursor can be invalidated by a change to any linked child.
   // A denied first page of the combined feed is terminal, not a reason to loop.
   if(child||view.history.length){
    if(recordAccessLost(error,n))return;
   }else if(accessLost(error,n))return;
   if(error.status===422&&view.history.length){
    box.removeAttribute('aria-busy');
    await loadNotices(n,box,child,focus,recipients,{history:[],purpose:view.purpose});
    if(current(n)&&root.contains(box)&&box.querySelector('select'))box.prepend(make('p','The previous page changed. Showing the latest matching notices.',{role:'status'}));
    return;
   }
   const message=make('p','School notices could not be loaded.',{role:'alert'});
   const retry=actionButton({label:'Retry notices',iconName:'Refresh',onClick:()=>loadNotices(n,box,child,true,recipients,view)});
   box.replaceChildren(message,retry);offerRetry(retry,message);
   if(view.history.length)box.append(actionButton({label:'Latest notices',onClick:()=>loadNotices(n,box,child,true,recipients,{...view,history:[]})}));
   if(focus)retry.focus();
  }finally{if(selected())box.removeAttribute('aria-busy');}
 }
 /** Closing a panel invalidates any pending child read without reloading results or fees. */
 function childNotices(child,button,box,n){
  const open=button.getAttribute('aria-expanded')!=='true';
  setExpanded(button,open);noticeBox.hidden=open&&list.childElementCount===1;
  if(open)loadNotices(n,box,child);
  else{requests.delete(box);box.removeAttribute('aria-busy');box.replaceChildren();saveNotices();}
 }
 const words=s=>s?String(s).replaceAll('_',' '):'—';
 // A denied record may belong to just one sibling.
 // Discard private views first, then request fresh links without replaying the denied read.
 function recordAccessLost(error,n,message='Your family access changed. Your linked children have been refreshed.'){
  if(!current(n))return true;
  if(![403,404].includes(error.status))return accessLost(error,n);
  clearAccessViews();
  // Drop the old history route before reloading, even if the child still has other permissions.
  if(familyRoute(location.pathname)?.studentId)history.replaceState(history.state,'',familyHomePath(tenantId));
  load(false,message);
  return true;
 }
 function financeAccessLost(error,n){
  return recordAccessLost(error,n,'Fees or receipt unavailable. Your linked children have been refreshed.');
 }
 /** Recheck financial authority on every open; no financial mutation is exposed to the family. */
 async function feeStatement(child,button,box,n,refreshOnly=false,reopenId=null,history=[],previousPage=null,resume={}){
  if(!current(n)||!root.contains(box))return;
  const closing=!refreshOnly&&button.getAttribute('aria-expanded')==='true';
  // Keep only the chosen child's payments open, including during a pending read.
  for(const view of feeViews.values())view.close();
  if(closing)return;
  const cancel=new AbortController();
  const signal=AbortSignal.any([controller.signal,cancel.signal]);
  const selected=beginPanelRead(box,n);
  const chargePage=resume.chargePage||1;
  const selection={paymentId:reopenId,history,pageState:previousPage,signal,...resume,chargePage,close(){
   requests.delete(box);feeViews.delete(child.id);cancel.abort();
   box.removeAttribute('aria-busy');box.replaceChildren();setExpanded(button,false);
  }};
  feeViews.set(child.id,selection);
  setExpanded(button,true);box.replaceChildren(make('p','Loading fees and payments…',{role:'status'}));box.setAttribute('aria-busy','true');
  try{
   const statement=await client.feeStatement(tenantId,child.id,{signal,beforePaymentId:history.at(-1),chargePage});
   if(!selected())return;
   box.replaceChildren();
   // Compare the whole authorised schedule even when the current page is unchanged.
   const chargeCount=statement.charge_count;
   const pages=Math.ceil(chargeCount/statement.charge_page_size);
   const schedule=statement.charge_schedule;
   const changed=(resume.chargeCount!==undefined&&resume.chargeCount!==chargeCount)||
    (resume.schedule!==undefined&&schedule!==undefined&&resume.schedule!==schedule);
   // Page one also needs a durable notice across retries. Keep an existing return destination.
   const reviewPage=resume.reviewPage||(changed?chargePage:null);
   Object.assign(selection,{chargeCount,schedule,reviewPage});
   const chargeState={chargePage,chargeCount,schedule,reviewPage};
   schedules.set(child.id,{chargeCount,schedule,reviewPage});
   // Keep the current page and at most one displaced selection in memory.
   const payments=statement.payments||[];
   const arrivals=previousPage?payments.filter(row=>!previousPage.has(row.id)):[];
   const reversals=payments.filter(row=>{
    const before=previousPage?.get(row.id);
    return row.status==='reversed'&&(before?.status==='recorded'||before?.notifyReversal);
   });
   const added=previousPage?payments.filter(row=>!previousPage.has(row.id)||(previousPage.get(row.id).added&&(previousPage.get(row.id).grouped||row.id===reopenId))):[];
   const grouped=new Set(added.map(row=>row.id));
   selection.pageState=new Map(payments.map(row=>[row.id,{status:row.status,added:grouped.has(row.id),grouped:added.length>1&&grouped.has(row.id)}]));
   const displaced=reopenId&&!selection.pageState.has(reopenId);
   const priorSelection=previousPage?.get(reopenId);
   if(displaced)selection.pageState.set(reopenId,{status:priorSelection?.status});
   const update=actionButton({label:'Refresh balance and receipts',onClick:()=>feeStatement(child,button,box,n,true,selection.paymentId,history,selection.pageState,chargeState)});
   box.append(pageHeader({title:'Fees and payments',level:5}),update);
   if(refreshOnly)update.focus();
   for(const total of statement.currency_totals){
    if(total.credit)box.append(make('p','Available credit: '+total.currency+' '+total.credit,{class:'total'}),make('p','Ask the school to apply this credit to another fee or arrange a refund.',{class:'note'}));
    if(total.refunded)box.append(make('p','Refunded: '+total.currency+' '+total.refunded+' · Paid totals below exclude refunds.'));
    box.append(make('p',total.currency+' '+total.amount+' assigned · '+total.currency+' '+total.paid+' paid · '+total.currency+' '+total.outstanding+' outstanding',{class:'total'}));
   }
   if(!statement.currency_totals.length)box.append(make('p','No charges on the current balance.'));
   if(statement.charges.length&&statement.payments?.length){
    box.append(actionButton({label:'Jump to payments and receipts',iconName:'Receipt',onClick:()=>firstReceipt?.focus()}));
   }

   /** Reauthorize each fee page independently of the selected receipt. */
   const go=(page,returnPage=null)=>{
    if(selected()&&page>=1&&page<=pages&&page!==chargePage)
     feeStatement(child,button,box,n,true,selection.paymentId,history,selection.pageState,{chargePage:page,chargeCount,schedule,reviewPage:returnPage,focusCharges:true});
   };
   if(reviewPage){
    const notice=make('div',null,{role:'status'});
    notice.append(make('p','The fee list changed. Check for new charges, cancellations or changed due dates.'));
    if(chargePage>1)notice.append(actionButton({label:'Review from first charge',onClick:()=>go(1,chargePage)}));
    else if(reviewPage>1&&reviewPage<=pages)notice.append(actionButton({label:'Return to fee page '+reviewPage,onClick:()=>go(reviewPage)}));
    notice.append(actionButton({label:'Dismiss fee update',onClick:()=>{
     if(!selected())return;
     selection.reviewPage=chargeState.reviewPage=null;
     schedules.set(child.id,{chargeCount,schedule,reviewPage:null});
     notice.remove();update.focus();
    }}));
    box.append(notice);
   }
   if(pages>1){
    const nav=pagination({label:'Fee charges',page:chargePage,pages,onPage:go,
     hasPrevious:chargePage>1,hasNext:chargePage<pages,onPrevious:()=>go(chargePage-1),onNext:()=>go(chargePage+1)});
    box.append(make('p',tableRange(chargePage,statement.charge_page_size,statement.charges.length,statement.charge_count)+' charges, earliest due first. Balances include all pages.',{class:'note'}),nav);
    if(resume.focusCharges){
     const position=nav.querySelector('.ui-pagination-status');
     position.tabIndex=-1;position.focus();
    }
   }else if(statement.charges_truncated)box.append(make('p','Showing up to 500 charges. Balances include all charges.',{class:'note'}));
   if(statement.charges.length)box.append(table('Fees for '+(child.display_name||'your child'),['Fee','Period','Due','Status','Assigned','Paid','Outstanding'],statement.charges.map(row=>[row.description,row.period_label,row.due_on,statusBadge(row.state||row.status||'open'),row.currency+' '+row.amount,row.currency+' '+row.paid,row.currency+' '+row.outstanding])));
   box.append(adjustmentReceipts(statement));
   const receiptBox=make('section',null,{'aria-label':'Family payment receipt',class:'family-fee-receipt'});
   let reopen,firstReceipt,picker;
   // Table and picker actions share the same receipt read but return to different controls.
   let viaPicker=false,restoring=false;
   function openAdded(id){
    viaPicker=true;
    try{views.get(id)?.click();}finally{viaPicker=false;}
   }
   const addedNav=listActions('Browse added receipts'),views=new Map();
   /** Keep browsing outside the printable receipt and use the same authorised read as the table. */
   function syncAdded(id){
    addedNav.replaceChildren();
    if(!picker)return;
    const index=added.findIndex(row=>row.id===id);
    if(index<0)return;
    picker.value=id;
    const move=offset=>openAdded(added[index+offset].id);
    const prev=actionButton({label:'Previous added receipt',onClick:()=>move(-1)});
    const next=actionButton({label:'Next added receipt',onClick:()=>move(1)});
    prev.disabled=index===0;next.disabled=index===added.length-1;
    addedNav.append(prev,make('span',(index+1)+' of '+added.length,{role:'status'}),next);
   }
   /** Reuse the authorised receipt read even if newer payments displaced this row. */
   function receiptButton(payment,label,ariaLabel){
    const view=actionButton({label,iconName:'Receipt',ariaLabel});
    view.addEventListener('click',()=>{
     if(!restoring){
      selection.fromPicker=viaPicker;
      selection.restorePrint=false;
     }
     selection.paymentId=payment.id;
     syncAdded(payment.id);
     /** Reconcile a reversal detected after the statement read, including a receipt outside this page. */
     function reconcile(){
      const baseline=new Map(selection.pageState);
      if(displaced&&payment.id===reopenId){
       // Reversals are final. Avoid a refresh loop and carry other changes into the combined notice.
       baseline.set(payment.id,{status:'reversed',notifyReversal:true});
       for(const row of reversals)baseline.set(row.id,{...baseline.get(row.id),notifyReversal:true});
      }
      return feeStatement(child,button,box,n,true,payment.id,history,baseline,chargeState);
     }
     feeReceipt(payment,view,receiptBox,n,reconcile,selection,child.id,()=>{
      addedNav.replaceChildren();
      if(selection.fromPicker&&picker)picker.focus();else view.focus();
     },restoring&&resume.focusCharges);
    });
    return view;
   }
   if(priorSelection?.notifyReversal){
    const summary=reversals.length?(reversals.length+1)+' payments were reversed, including your selected receipt.':'Your selected payment was reversed.';
    box.append(make('p',summary+' Your balance has been updated.',{role:'status',class:'note'}));
   }else if(reversals.length){
    const summary=reversals.length===1?'Payment '+reversals[0].receipt_number+' was reversed.':reversals.length+' payments on this page were reversed.';
    box.append(make('p',summary+' Your balance has been updated.',{role:'status',class:'note'}));
   }
   if(added.length){
    const changes=listActions('New receipts on this page');
    const count=added.length===1?'1 payment added to this page.':added.length+' receipts in this group.';
    const latest=arrivals.length&&arrivals.length<added.length?' '+arrivals.length+' new since the last refresh.':'';
    changes.append(make('span',count+latest,{role:'status'}));
    const first=added[0];
    if(added.length===1)changes.append(receiptButton(first,'View added receipt '+first.receipt_number,'View added receipt '+first.receipt_number));
    else{
     picker=make('select',null,{'aria-label':'Choose added receipt',class:'family-added-picker'});
     for(const row of added){
      const text=[row.receipt_number,row.received_on,row.currency+' '+row.amount,words(row.status)].join(' · ');
      const recent=arrivals.length<added.length&&!previousPage.has(row.id);
      picker.append(make('option',recent?'New · '+text:text,{value:row.id}));
     }
     changes.append(picker,actionButton({label:'View selected receipt',iconName:'Receipt',onClick:()=>openAdded(picker.value)}),
      actionButton({label:'Dismiss new receipts',variant:'quiet',onClick:()=>{
       for(const item of selection.pageState.values()){item.grouped=false;item.added=false;}
       picker=null;changes.remove();addedNav.replaceChildren();update.focus();
      }}));
    }
    box.append(changes);
   }
   if(history.length||statement.next_payment){
    const nav=listActions('Receipt history');
    if(history.length>1)nav.append(actionButton({label:'Latest receipts',onClick:()=>feeStatement(child,button,box,n,true,null,[],null,chargeState)}));
    if(history.length)nav.append(actionButton({label:'Newer receipts',onClick:()=>feeStatement(child,button,box,n,true,null,history.slice(0,-1),null,chargeState)}));
    nav.append(make('span','Receipt page '+(history.length+1)));
    if(statement.next_payment)nav.append(actionButton({label:'Older receipts',onClick:()=>feeStatement(child,button,box,n,true,null,[...history,statement.next_payment],null,chargeState)}));
    const actions=nav;
    box.append(actions);
   }
   if(!statement.payments?.length)box.append(make('p','No payments recorded yet.'));
   else box.append(table('Payments for '+(child.display_name||'your child'),['Receipt','Date','Amount','Status','View'],(statement.payments||[]).map(payment=>{
    const view=receiptButton(payment,'View receipt','View receipt '+payment.receipt_number);
    views.set(payment.id,view);firstReceipt??=view;
    if(payment.id===reopenId)reopen=view;
    return[payment.receipt_number,payment.received_on,payment.currency+' '+payment.amount,statusBadge(payment.status),view];
   })),receiptBox);
   box.append(addedNav);
   restoring=true;
   if(reopen)reopen.click();
   else if(reopenId){
    const moved=receiptButton({id:reopenId,status:priorSelection?.status},'Reopen earlier receipt','Reopen earlier receipt');
    box.append(make('p','Your selected receipt moved to another page.',{role:'status'}),moved,receiptBox);
    moved.click();
   }else if(history.length&&!resume.focusCharges)firstReceipt?.focus();
   restoring=false;
  }catch(error){
   if(!selected()&&error.status!==401)return;
   if(financeAccessLost(error,n))return;
   // Retry remains part of the open panel. Closing must cancel the pending selection.
   const message=make('p','Fees and receipts could not be loaded.',{role:'alert'});
   const retry=actionButton({label:'Retry fees and receipts',iconName:'Refresh',onClick:()=>feeStatement(child,button,box,n,true,reopenId,history,previousPage,resume)});
   box.replaceChildren(message,retry);offerRetry(retry,message);
  }
  finally{if(selected())box.removeAttribute('aria-busy');}
 }
 /** Load the existing receipt endpoint so current relationship revocation also covers receipts. */
 async function feeReceipt(payment,button,box,n,refreshStatement,selection,studentId,returnFocus,keepPosition=false){
  // An earlier read must not block selecting its row again (A → B → A).
  selection.cancelReceipt?.();
  const cancel=new AbortController();
  const signal=AbortSignal.any([selection.signal,cancel.signal]);
  const selected=beginPanelRead(box,n);
  selection.cancelReceipt=()=>{
   requests.delete(box);cancel.abort();button.disabled=false;box.removeAttribute('aria-busy');
  };
  function backToPayments(){
   if(!selected())return;
   selection.paymentId=null;selection.restorePrint=false;selection.cancelReceipt();box.replaceChildren();returnFocus();
  }
  button.disabled=true;box.setAttribute('aria-busy','true');
  box.replaceChildren(make('p','Loading receipt…',{role:'status'}),
   actionButton({label:'Cancel receipt loading',variant:'quiet',onClick:backToPayments}));
  box.tabIndex=-1;if(!keepPosition)box.focus();
  try{
   const {record}=await client.phase1View(tenantId,'fee_payments',payment.id,{signal});
   if(!selected())return;
   if(record.id!==payment.id||record.student_id!==studentId)throw {status:404};
   if(!payment.status)selection.pageState.set(payment.id,{status:record.status});
   // A reversal can happen between loading the statement and opening an old receipt.
   if(payment.status==='recorded'&&record.status==='reversed'){
    await refreshStatement();
    return;
   }
   box.replaceChildren(pageHeader({title:'Receipt '+record.receipt_number+(record.status==='reversed'?' (reversed)':''),level:5}),make('p',(record.school_name||'School')+' · '+record.student_name+' · '+record.received_on+' · '+words(record.method)),
    make('p','Payment status: '+words(record.status)),
    table('Receipt lines',['Fee','Period','Amount'],record.allocations.map(line=>[line.description,line.period_label,record.currency+' '+line.amount])),make('p',(record.status==='reversed'?'Reversed amount: ':'Total received: ')+record.currency+' '+record.amount));
   if(record.status==='reversed')box.append(make('p','This receipt is no longer valid as proof of payment. The amount has been removed from your paid total. Corrections appear under a new receipt number.',{class:'note'}));
   /** A different user may have reversed this payment since the family opened it. */
   async function verifyReceipt(){
    try{
     const fresh=await client.phase1View(tenantId,'fee_payments',payment.id,{signal});
     if(!selected())return false;
     if(fresh.record.id!==payment.id||fresh.record.student_id!==studentId)throw {status:404};
     if(fresh.record.status!==record.status){await refreshStatement();return false;}
     selection.restorePrint=true;
     return true;
    }catch(error){
     if((!selected()&&error.status!==401)||financeAccessLost(error,n))return false;
     throw error;
    }
   }
   const actions=receiptActions(box,'Print or save as PDF',backToPayments,verifyReceipt);
   box.append(actions);
   // A focus event from preview can rebuild the receipt while the workspace checks access.
   if(selection.restorePrint){
    const restore=()=>{
     if(!selected())return;
     selection.restorePrint=false;
     if(document.activeElement===document.body||document.activeElement===box)actions.querySelector('button').focus();
    };
    whenVisible(box,signal,restore);
   }
  }catch(error){
   if((!selected()&&error.status!==401)||financeAccessLost(error,n))return;
   const retry=actionButton({label:'Retry receipt',iconName:'Refresh',onClick:()=>{if(selected())button.click();}});
   const message=make('p','The receipt could not be loaded. Retry to open the same receipt.',{role:'alert'});
   box.replaceChildren(message,retry,
    actionButton({label:'Back to payments',variant:'quiet',onClick:backToPayments}));
   offerRetry(retry,message);
  }finally{
   if(selected()){button.disabled=false;box.removeAttribute('aria-busy');}
  }
 }
 /** Page an authorized history and clear private views if its access expires. */
 async function openHistory(child,button,box,n,{restore,fetchPage,title,tableName,columns,optionalColumns={},formatRow,emptyTitle,emptyDescription,label}){
  /** Ignore responses after the user closes this history. */
  const expanded=()=>button.getAttribute('aria-expanded')==='true';
  if(expanded()){requests.delete(box);historyReads.get(box)?.abort();historyReads.delete(box);setExpanded(button,false);box.removeAttribute('aria-busy');box.replaceChildren();return;}
  const selected=beginPanelRead(box,n);
  setExpanded(button,true);
  const read=new AbortController();
  historyReads.set(box,read);
  const historySignal=AbortSignal.any([controller.signal,read.signal]);
  box.replaceChildren(make('p','Loading '+label.toLowerCase()+'…',{role:'status'}));
  let history=[];
  const pageSize=50,rows=[],seenCursors=new Set();
  const daily=label==='Attendance',filterLabel=daily?'Attendance status':'Subject';
  const choice=make('select',null,{'aria-label':filterLabel});
  const output=make('div'),coverage=make('p',null,{class:'note',role:'status'});
  const from=make('input',null,{type:'date'}),to=make('input',null,{type:'date'});
  const filters=make('div',null,{class:'student-report-filters'});
  for(const [caption,control] of [[filterLabel,choice],[label+' from',from],[label+' to',to]]){
   const field=make('label',caption);field.append(control);filters.append(field);
  }
  // Restore only this child's most recent filter set and its matching page.
  let prior=null;
  const undo=actionButton({label:'Undo '+label.toLowerCase()+' reset',iconName:'Undo',variant:'quiet',onClick:()=>{
   if(!prior)return;
   choice.value=prior.choice;from.value=prior.from;to.value=prior.to;
   const index=prior.index;prior=null;undo.hidden=true;renderRows(index);reset.focus();
  }});
  undo.hidden=true;
  const reset=actionButton({label:'Reset '+label.toLowerCase()+' filters',onClick:()=>{
   if(choice.value||from.value||to.value||currentPage){
    prior={choice:choice.value,from:from.value,to:to.value,index:currentPage};
    undo.hidden=false;
   }
   choice.value=from.value=to.value='';renderRows();
  }});
  // Use school calendar dates directly. A shortcut never assumes that an entire year is loaded.
  const year=make('select',null,{'aria-label':label+' calendar year'});
  const yearField=make('label','Calendar year in loaded records');
  yearField.append(year);
  year.addEventListener('change',()=>{
   from.value=year.value?year.value+'-01-01':'';
   to.value=year.value?year.value+'-12-31':'';
  });
  filters.classList.add('family-history-filters');
  filters.insertBefore(yearField,from.parentElement);
  const dates=dateRangeFeedback(from,to,label.toLowerCase(),()=>{
   prior=null;undo.hidden=true;renderRows();
  });
  filters.append(dates.panel,reset,undo);
  let cursor=null,loading=false,currentPage=0;
  const older=actionButton({label:'Load older '+label.toLowerCase(),onClick:()=>page(10).catch(failed)});
  filterReaders.set(box,()=>expanded()?{filter:choice.value,start:from.value,end:to.value,page:currentPage}:null);
  const dateKey=daily?'local_date':'assessed_on';
  const findDates=actionButton({label:'Search older dates',iconName:'Search',onClick:()=>page(Infinity,from.value).catch(failed)});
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
   const startYear=from.value.slice(0,4);
   year.value=from.value===startYear+'-01-01'&&to.value===startYear+'-12-31'?startYear:'';
   if(!year.value&&(from.value||to.value))year.value='custom';
   if(!dates.check()){output.replaceChildren();return;}
   const visible=rows.filter(row=>{
    const date=daily?row.local_date:row.assessed_on;
    return (!choice.value||(daily?row.code:row.subject)===choice.value)&&(!from.value||date>=from.value)&&(!to.value||date<=to.value);
   });
   currentPage=index=Math.min(index,Math.max(0,Math.ceil(visible.length/20)-1));
   const summary=make('p',visible.length+' of '+rows.length+' loaded · '+visible.filter(row=>daily?row.code==='absent':row.absent).length+' absent',{role:'status'});
   const start=index*20,chunk=visible.slice(start,start+20);
   // Keep optional assessment fields only when this page has values to show.
   const indexes=columns.map((_,i)=>i).filter(i=>!optionalColumns[i]||chunk.some(row=>String(row[optionalColumns[i]]??'').trim()));
   const values=chunk.map(row=>{const cells=formatRow(row);return indexes.map(i=>cells[i]);});
   output.replaceChildren(summary,chunk.length?table(tableName+(child.display_name||'your child'),indexes.map(i=>columns[i]),values):
    make('p',!dateCovered()?'No matches yet. Load older records or change the filters.':'No records match these filters.'));
   if(chunk.length>5){
    const actions=listActions(label+' shortcuts');
    if(start+chunk.length<visible.length)actions.append(actionButton({
     label:'Next '+label.toLowerCase()+' page',iconName:'ArrowRight',onClick:()=>renderRows(index+1,true)
    }));
    actions.append(actionButton({label:'Back to '+label.toLowerCase()+' filters',iconName:'ArrowUp',onClick:()=>{
     choice.focus({preventScroll:true});filters.scrollIntoView({block:'center'});
    }}),actionButton({label:'Close '+label.toLowerCase()+' history',iconName:'Close',variant:'quiet',onClick:()=>{
     if(!expanded()||button.disabled)return;
     button.click();button.focus();
    }}));
    output.append(actions);
   }
   if(visible.length>20){
    const pager=pagination({page:index+1,pages:visible.length>2000?Math.ceil(visible.length/20):null,
     onPage:page=>renderRows(page-1,true),hasPrevious:index>0,hasNext:start+20<visible.length,label,
     onPrevious:()=>renderRows(index-1,true),onNext:()=>renderRows(index+1,true)});
    pager.querySelector('.ui-pagination-status').textContent='Page '+(index+1)+' of '+Math.ceil(visible.length/20);
    output.prepend(pager);
    if(visible.length>60&&visible.length<=2000){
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
  filters.addEventListener('change',()=>{prior=null;undo.hidden=true;renderRows();});
  /** Recheck the current view before applying an error from an older request. */
  function failed(error){
   if(error.status!==401&&!selected())return;
   if(recordAccessLost(error,n))return;
   if(coverage.isConnected){
    coverage.textContent='Older records could not be loaded. Your filters are kept. Try again.';
    older.disabled=false;return;
   }
   box.replaceChildren();
   setExpanded(button,false);
   const message=make('p',label+' could not be loaded.',{role:'alert'});
   const retry=actionButton({label:'Retry '+label.toLowerCase(),iconName:'Refresh',onClick:()=>{
    if(selected())button.click();
   }});
   box.append(message,retry);offerRetry(retry,message);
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
     const query={limit:until?100:pageSize,...(next?{cursor:next}:{})};
     const result=await readSession(signal=>fetchPage(tenantId,child.id,query,{signal}),{
      signal:historySignal,current:()=>selected()&&!stop
     });
     if(!selected())return;
     if(!next)history=result.historical||[];
     next=result.next_cursor;
     if(next&&(seen.has(next)||seenCursors.has(next)))throw Error('Repeated history cursor');
     batch.push(...result.items);
     if(!next||stop||(until&&batch.at(-1)?.[dateKey]<until))break;
     coverage.textContent='Loading older records… '+batch.length+' received';
    }
    for(const token of seen)seenCursors.add(token);
    for(const row of batch)rows.push(row);cursor=next;
    box.replaceChildren(pageHeader({title,level:5}));
    if(history.length)box.append(archivedReport(history,'',true));
    if(history.length&&!rows.length&&!cursor)return;
    if(!rows.length&&!cursor){box.append(emptyState({title:emptyTitle,description:emptyDescription,level:5}));return;}
    const previous=choice.value,options=new Set(rows.map(row=>daily?row.code:row.subject).filter(Boolean));
    choice.replaceChildren(make('option',daily?'All statuses':'All subjects',{value:''}));
    for(const value of [...options].sort())choice.append(make('option',daily?words(value):value,{value}));
    choice.value=previous;
    if(restore){
     from.value=restore.start;
     to.value=restore.end;
     if(options.has(restore.filter))choice.value=restore.filter;
     currentPage=restore.page;
     restore=null;
    }
    const years=[...new Set(rows.map(row=>row[dateKey]?.slice(0,4)).filter(Boolean))].sort().reverse();
    year.replaceChildren(make('option','All dates',{value:''}),make('option','Custom dates',{value:'custom',disabled:true,hidden:true}),...years.map(y=>make('option',y,{value:y})));
    yearField.hidden=years.length<2;
    box.append(filters,coverage,findDates,older,cancel);
    box.append(output);renderRows(currentPage);
   }finally{
    loading=false;older.disabled=false;updateCoverage();
    if(selected())box.removeAttribute('aria-busy');
   }
  }
  try{await page();}catch(error){failed(error);}
 }
 /** Use the daily attendance projection and its domain-specific table. */
 function attendanceHistory(child,button,box,n,previous){
  return openHistory(child,button,box,n,{restore:previous,
   fetchPage:client.portalAttendance,title:'Daily attendance',tableName:'Attendance for ',columns:['Date','Status'],
   formatRow:row=>[row.local_date,statusBadge(row.code)],emptyTitle:'No published daily attendance',
   emptyDescription:'Published attendance will appear here when the school releases it.',label:'Attendance'
  });
 }
 /** Use the published results projection and its domain-specific table. */
 function resultsHistory(child,button,box,n,previous){
  return openHistory(child,button,box,n,{restore:previous,
   fetchPage:client.portalResults,title:'Published results',tableName:'Published results for ',columns:['Date','Subject','Assessment','Mark','Grade / GPA','Remark'],
   optionalColumns:{4:'grade_label',5:'remark'},
   formatRow:row=>[row.assessed_on,row.subject,row.title,row.absent?'Absent':(row.mark==null?'—':row.mark+' / '+row.max_mark),row.grade_label??'—',row.remark??'—'],
   emptyTitle:'No published results',emptyDescription:'Results will appear here after the school publishes them.',label:'Results'
  });
 }
 let visibilityTimer;
 const onFocus=()=>{clearTimeout(visibilityTimer);if(alive&&isCurrent())load(true);};
 // Switching tabs can restore visibility without sending focus. Coalesce the usual pair.
 const onVisibility=()=>{
  clearTimeout(visibilityTimer);
  if(document.visibilityState==='visible')visibilityTimer=setTimeout(onFocus,0);
 };
 document.addEventListener('visibilitychange',onVisibility);
 // A guardian link can change without a change in workspace permissions.
 const afterPreview=()=>{if(root.querySelector('.family-fee-receipt[data-print-scope],.family-print-sheet[data-print-scope]'))onFocus();};
 window.addEventListener('afterprint',afterPreview);
 const onRoute=()=>{if(alive&&isCurrent())load();};
 refresh.addEventListener('click',()=>load(retryChildren));window.addEventListener('focus',onFocus);window.addEventListener('popstate',onRoute);load();
 return()=>{alive=false;schedules.clear();links.clear();clearTimeout(visibilityTimer);document.removeEventListener('visibilitychange',onVisibility);++revision;controller?.abort();window.removeEventListener('afterprint',afterPreview);window.removeEventListener('focus',onFocus);window.removeEventListener('popstate',onRoute);root.replaceChildren();root.removeAttribute('aria-busy');};
}
