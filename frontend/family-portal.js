import {adjustmentReceipts} from './ui.js';
import {archivedReport} from './student-report.js';
import {readSession} from './api/session-client.js';
import {familyRoute,familyHomePath,familyAttendancePath,familyResultsPath} from './family-routing.js';
import {dom as make,dataTable as table,pageHeader,emptyState,recordCard,pagination,tableRange,listActions,actionButton,printButton,receiptActions,statusBadge,printReport,dateRangeFeedback,offerRetry} from './ui.js';

const historySnapshots=new WeakMap();
/** Capture controls for the active route only. Never persist records or reuse pagination cursors. */
export function captureFamilyHistory(workspace){
 return historySnapshots.get(workspace.querySelector('.family-portal'))?.()??null;
}

/** Show only the children and authorised school records shared with this authenticated family. */
export function mountFamilyPortal({root,historyView=null,client,tenantId,membershipId=null,permissions=new Set(),initialAttendanceStudentId=null,initialResultsStudentId=null,isCurrent,onSessionEnded}){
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
  if(error.status===401){alive=false;refresh.disabled=true;onSessionEnded();}
  return true;
 }
 const heading=pageHeader({title:'My children',level:3}),status=make('p',null,{role:'status','aria-live':'polite'}),list=make('div',null,{class:'ui-family-list'}),refresh=actionButton({label:'Refresh children',iconName:'Refresh'});
 const noticeBox=make('section',null,{'aria-label':'School notices',class:'ui-family-notices'});
 const toolbar=make('div',null,{class:'ui-family-toolbar'});
 refresh.type='button';toolbar.append(heading,refresh);root.append(toolbar,status,list,noticeBox);
 /** Cancel pending private reads before clearing a view whose family access was denied. */
 function clearAccessViews({keepSchedules=false}={}){openReport=null;pendingReview=null;if(!keepSchedules){pendingHistory=null;schedules.clear();links.clear();}pendingFees.clear();feeViews.clear();saveNotices(true);noticeViews.delete(noticeBox);++revision;controller?.abort();list.replaceChildren();noticeBox.replaceChildren();status.classList.remove('ui-family-count');refresh.disabled=false;root.removeAttribute('aria-busy');}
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
 let pendingHistory=historyView;
 /** Retain the original controls while the child list or its older pages are still loading. */
 function snapshotHistory(){
  const route=familyRoute(location.pathname);
  if(!route?.studentId||route.tenantId!==tenantId||!membershipId)return null;
  const box=document.getElementById('family-'+route.view+'-'+route.studentId);
  const state=filterReaders.get(box)?.()??pendingHistory;
  return state?.membershipId===membershipId&&state.path===location.pathname?state:null;
 }
 historySnapshots.set(root,snapshotHistory);
 /** Refresh the shared children before reading notices so denied access cannot leave notices behind. */
 let openReport=null,pendingReview=null;
 const reviewReaders=new WeakMap(),reportReads=new WeakMap();
 /** Invalidate first, even if the client ignores cancellation and replies later. */
 function closeReport(button,box){
  requests.delete(box);reviewReaders.delete(box);
  reportReads.get(box)?.abort();reportReads.delete(box);
  setExpanded(button,false);box.removeAttribute('aria-busy');box.replaceChildren();
 }
 async function load(resume=false,accessMessage=null,returning=false){
  if(!alive||!isCurrent())return;
  pendingReview=returning?(reviewReaders.get(openReport?.box)?.()??pendingReview):null;
  openReport=null;
  retryChildren=false;
  refresh.querySelector('span').textContent='Refresh children';
  refresh.removeAttribute('aria-describedby');refresh.classList.remove('ui-read-retry');
  const route=familyRoute(location.pathname),selected=route?.tenantId===tenantId?route:null;
  pendingHistory=(resume===true||initialHistory)?snapshotHistory():null;
  const previous=pendingHistory;
  const saved=history.state?.familyNotices;
  const restore=membershipId&&saved?.membershipId===membershipId&&saved.tenantId===tenantId?saved.views:null;
  if(saved&&!restore)saveNotices(true);
  if(restore?.all)noticeViews.set(noticeBox,restore.all);
  const reopen=[];

  /** Remove the previous child's preview and invalidate all of its outstanding reads. */
  function switchChild(id){
   if(openReport&&openReport.id!==id){
    const {button,box}=openReport;
    closeReport(button,box);
    openReport=null;
   }
  }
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
     card.addEventListener('click',()=>switchChild(child.id),true);
     const placement=make('dl',null,{class:'ui-family-placement'});
     for(const [label,value] of [['School',child.school_name||'Not available'],['Class',child.class_name||'Not assigned'],['Section',child.section_name||'Not assigned']]){
      const item=make('div');item.append(make('dt',label),make('dd',value));placement.append(item);
     }
     // Keep the actions above long histories so parents can always find the other view.
     const actions=card.querySelector('.ui-record-actions');actions.classList.add('ui-task-grid');card.insertBefore(placement,childCard.body);card.insertBefore(actions,childCard.body);
     const feesOpen=childCard.addAction({label:'View fees and payments',iconName:'Fees'}),feesBox=make('div');
     feesOpen.type='button';feesOpen.setAttribute('aria-expanded','false');
     feesBox.id='family-fees-'+child.id;feesOpen.setAttribute('aria-controls',feesBox.id);
     feesOpen.addEventListener('click',()=>feeStatement(child,feesOpen,feesBox,n,false,null,[],null,schedules.get(child.id)));childCard.body.append(feesBox);
     if(links.has(child.id)&&links.get(child.id)!==child.access_stamp){
      schedules.delete(child.id);
      pendingFees.delete(child.id);
      changedAccess=true;
     }
     links.set(child.id,child.access_stamp);
     const controls=previous?.stamp&&previous.stamp===child.access_stamp?previous:null;
     if(pendingFees.has(child.id)){
      const {paymentId,history,pageState,fromPicker,restorePrint,chargePage,chargeCount,schedule,reviewPage}=pendingFees.get(child.id);
      reopen.push(()=>feeStatement(child,feesOpen,feesBox,n,false,paymentId,history,pageState,{fromPicker,restorePrint,chargePage,chargeCount,schedule,reviewPage}));
     }
     if(permissions.has('portal.attendance')){
    const attendanceOpen=childCard.addAction({label:'View attendance history',iconName:'Attendance'}),attendanceBox=make('div');
    attendanceBox.id='family-attendance-'+child.id;attendanceOpen.setAttribute('aria-controls',attendanceBox.id);
    bindHistory(attendanceOpen,familyAttendancePath(tenantId,child.id),()=>attendanceHistory(child,attendanceOpen,attendanceBox,n));
    childCard.body.append(attendanceBox);
      if(pendingAttendance===child.id){pendingAttendance=null;queueMicrotask(()=>{if(current(n))attendanceHistory(child,attendanceOpen,attendanceBox,n,controls);});}
     }
     if(permissions.has('portal.results')){
    const resultsOpen=childCard.addAction({label:'View published results',iconName:'Exams'}),resultsBox=make('div');
    resultsBox.id='family-results-'+child.id;resultsOpen.setAttribute('aria-controls',resultsBox.id);
    bindHistory(resultsOpen,familyResultsPath(tenantId,child.id),()=>resultsHistory(child,resultsOpen,resultsBox,n));
    childCard.body.append(resultsBox);
      if(pendingResults===child.id){pendingResults=null;queueMicrotask(()=>{if(current(n))resultsHistory(child,resultsOpen,resultsBox,n,controls);});}
      const reportOpen=childCard.addAction({label:'View child report',iconName:'Analysis'}),reportBox=make('section',null,{'aria-label':'Child report'});
      reportOpen.type='button';reportOpen.setAttribute('aria-expanded','false');
      reportBox.id='family-report-'+child.id;reportOpen.setAttribute('aria-controls',reportBox.id);
      reportOpen.addEventListener('click',()=>{
       openReport=reportOpen.getAttribute('aria-expanded')==='true'?null:{id:child.id,button:reportOpen,box:reportBox};
       childReport(child,reportOpen,reportBox,n);
      });childCard.body.append(reportBox);
      if(pendingReview?.id===child.id&&pendingReview.stamp&&pendingReview.stamp===child.access_stamp){
       const review=pendingReview;
       openReport={id:child.id,button:reportOpen,box:reportBox};
       reopen.push(()=>childReport(child,reportOpen,reportBox,n,review));
      }
     }
     const noticesOpen=childCard.addAction({label:'View school notices',iconName:'Schools'}),noticesBox=make('div');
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
     switchChild(id);
     ++printRevision;
     for(const [other,view] of feeViews)if(other!==id)view.close();
     jump.value='';card.focus({preventScroll:true});card.scrollIntoView({block:'start'});
    });
    list.prepend(picker);
   }
   if(pendingReview&&!openReport&&!accessMessage)accessMessage='Family access changed. Your correction review has closed.';
   pendingReview=null;pendingHistory=null;
   // Back can revisit a link from a different parent in this tab.
   if((pendingAttendance||pendingResults)&&selected?.studentId&&familyRoute(location.pathname)?.studentId===selected.studentId){
    history.replaceState(history.state,'',familyHomePath(tenantId));
   }
   const missingHistory=cards.some(card=>card.id===(pendingAttendance||pendingResults));
   status.textContent=pendingAttendance||pendingResults?(missingHistory?'You no longer have access to this history.':'That child is not available for your current family access.'):count?count===1?'1 child shared with you.':count+' children shared with you.':'';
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
   // Only a connection failure may carry the review through a manual retry.
   const retryReview=error instanceof TypeError||error.name==='TimeoutError'||[408,502,503,504].includes(error.status)?pendingReview:null;
   const retrySelections=[...pendingFees];
   // No denial occurred. Keep comparison markers for closed siblings until fresh links prune them.
   clearAccessViews({keepSchedules:true});
   pendingReview=retryReview;
   for(const [id,{paymentId,history,restorePrint,chargePage,chargeCount,schedule,reviewPage}] of retrySelections){
    pendingFees.set(id,{paymentId,history,restorePrint,chargePage,chargeCount,schedule,reviewPage});
   }
   retryChildren=true;
   status.textContent='Your children could not be loaded. Please try again.'+(pendingReview?' Retry to resume your correction review.':'');
   refresh.querySelector('span').textContent='Retry loading children';
   const stamp=revision;
   controller=new AbortController();
   whenVisible(refresh,controller.signal,()=>{
    if(current(stamp))offerRetry(refresh,status);
   });
  }finally{if(current(n)){refresh.disabled=false;root.removeAttribute('aria-busy');}}
 }
 /** Build a printable report from the current linked-child projection and each separately authorised history. */
 async function childReport(child,button,box,n,review=null){
  if(button.getAttribute('aria-expanded')==='true'){
   closeReport(button,box);return;
  }
  const cancel=new AbortController();
  reportReads.set(box,cancel);
  const signal=AbortSignal.any([controller.signal,cancel.signal]);
  const selected=beginPanelRead(box,n);
  setExpanded(button,true);
  const pages=[],seen=new Set(),progress=make('p',null,{role:'status'});
  let rows=[],linked,reportVersion,reviewPending=false,historicalMarks=[],historicalDays=[],cursor=null,paused=false,loading=false;
  let previousRows=null,previewOffset=0,attendanceDenied=false,corrections=[];
  let selectedKey=null,latestChanges=[],checkSequence=0,printing=false;
  let group=review?.group??'all',latestKeys=new Set(review?.latest);
  const reviewedKeys=new Set(review?.keys);
  if(review){
   selectedKey=review.selectedKey;previousRows=review.before;reviewPending=true;
  }
  // Comparison only, in this mount. Never render saved marks or put them in browser history.
  reviewReaders.set(box,()=>selectedKey&&!printing?{
   id:child.id,version:reportVersion,stamp:child.access_stamp,selectedKey,group,latest:[...latestKeys],keys:[...reviewedKeys],
   before:previousRows??rows.map(({result_key,mark,grade_label,absent,remark})=>({result_key,mark,grade_label,absent,remark}))
  }:null);
  /** A changed report needs a fresh cursor chain, even after an interrupted comparison. */
  function resetPages(){
   pages.length=0;seen.clear();rows=[];cursor=null;historicalDays=[];historicalMarks=[];reportVersion=null;
  }
  /** Attendance has separate permissions from marks. Remove its open history immediately on denial. */
  async function readAttendance(signal){
   if(!permissions.has('portal.attendance'))return null;
   try{
    const data=await client.portalAttendance(tenantId,child.id,{limit:1},{signal});
    if(selected())attendanceDenied=false;
    return data;
   }catch(error){
    if(![403,404].includes(error.status))throw error;
    if(selected()){
     attendanceDenied=true;
     const toggle=root.querySelector('[aria-controls="family-attendance-'+child.id+'"]');
     if(toggle?.getAttribute('aria-expanded')==='true')toggle.click();
    }
    return null;
   }
  }
  /** Match only existing records. New publications may shift every subsequent row. */
  function correctedIndexes(){
   if(!previousRows)return [];
   const before=new Map(previousRows.filter(row=>row.result_key).map(row=>[row.result_key,row]));
   const changed=[];
   rows.forEach((row,index)=>{
    const old=before.get(row.result_key);
    if(old&&(old.mark!==row.mark||old.grade_label!==row.grade_label||old.absent!==row.absent||old.remark!==row.remark)){
     reviewedKeys.add(row.result_key);latestChanges.push(index);
    }
    if(reviewedKeys.has(row.result_key))changed.push(index);
   });
   // Reappearing publications must not inherit a withdrawn correction badge.
   reviewedKeys.clear();
   for(const index of changed)reviewedKeys.add(rows[index].result_key);
   return changed;
  }
  const pause=actionButton({label:'Pause report',onClick:()=>{paused=true;pause.disabled=true;}});
  const resume=actionButton({label:'Resume report',onClick:loadReport});
  box.replaceChildren(progress,pause,resume);
  let interrupted=false,checkingLink=false;
  /** Never compare a saved review against results from a replacement guardian link. */
  async function sameGuardian(signal){
   checkingLink=true;
   const fresh=await client.portalChildren(tenantId,{studentId:child.id,limit:1},{signal});
   if(!selected())return false;
   const match=fresh.items.find(item=>item.id===child.id);
   if(!child.access_stamp||match?.access_stamp!==child.access_stamp){
    recordAccessLost({status:403},n,'Family access changed. Your report has closed. Check your linked children.');
    return false;
   }
   checkingLink=false;
   return true;
  }
  /** A partial download must never be offered as a complete printable record. */
  async function loadReport(){
   if(loading||!selected())return;
   loading=true;paused=false;pause.disabled=false;pause.hidden=false;resume.hidden=true;
   box.setAttribute('aria-busy','true');progress.textContent='Preparing report…';
   try{
    const resumed=!!cursor||interrupted;
    if(resumed&&!await sameGuardian(signal))return;
    interrupted=false;
    // Restart once if the report changes mid-read. Never loop indefinitely on a busy class.
    for(let pass=0;pass<2;pass++){
     const overview=await client.portalChildOverview(tenantId,child.id,{signal});
     if(!selected())return;
     linked=overview.child;
     historicalDays=(await readAttendance(signal))?.historical||[];
     if(!selected())return;
     if(cursor){
      const head=await client.portalResults(tenantId,child.id,{limit:100,reportVersion:1},{signal});
      if(!selected())return;
      if(!head.report_version)throw Error('Missing report version');
      if(reportVersion!==head.report_version||pages[0].next!==head.next_cursor){
       reviewPending=true;resetPages();continue;
      }
     }
     do{
      const result=await client.portalResults(tenantId,child.id,{limit:100,...(cursor?{cursor}:{reportVersion:1})},{signal});
      if(!selected())return;
      if(result.next_cursor&&seen.has(result.next_cursor))throw Error('Repeated report cursor');
      if(result.next_cursor)seen.add(result.next_cursor);
      if(!cursor){
       if(!result.report_version)throw Error('Missing report version');
       reportVersion=result.report_version;historicalMarks=result.historical||[];
      }
      pages.push({cursor,start:rows.length,count:result.items.length,next:result.next_cursor});
      rows.push(...result.items);cursor=result.next_cursor;
      progress.textContent=rows.length+' results loaded…';
      if(paused&&cursor){progress.textContent='Paused after '+rows.length+' results.';return;}
     }while(cursor);
     if((resumed||reviewPending)&&pages.length>1){
      const head=await client.portalResults(tenantId,child.id,{limit:100,reportVersion:1},{signal});
      if(!selected())return;
      if(!head.report_version)throw Error('Missing report version');
      if(reportVersion!==head.report_version){
       reviewPending=true;resetPages();continue;
      }
     }
     if((resumed||reviewPending)&&!await sameGuardian(signal))return;
     latestChanges=[];
     corrections=correctedIndexes();
     const originalGroup=group;
     if(latestChanges.length)group='all';
     else latestChanges=corrections.filter(index=>latestKeys.has(rows[index].result_key));
     latestKeys=new Set(latestChanges.map(index=>rows[index].result_key));
     if(!latestChanges.length||latestChanges.length===corrections.length)group='all';
     const retained=corrections.find(index=>rows[index].result_key===selectedKey);
     const withdrawn=!!selectedKey&&retained===undefined;
     let corrected=retained??latestChanges[0]??corrections[0];
     if(withdrawn){
      // Prefer the next surviving neighbour, then the previous one, in the same filter.
      const oldPosition=previousRows.findIndex(row=>row.result_key===selectedKey);
      const candidates=new Map(corrections.filter(index=>group==='all'||(group==='new')===latestKeys.has(rows[index].result_key))
       .map(index=>[rows[index].result_key,index]));
      const next=previousRows.slice(oldPosition+1).find(row=>candidates.has(row.result_key));
      const neighbour=next??previousRows.slice(0,oldPosition).reverse().find(row=>candidates.has(row.result_key));
      corrected=candidates.get(neighbour?.result_key)??corrected;
     }
     selectedKey=rows[corrected]?.result_key??null;
     previousRows=null;
     if(corrected>=0)previewOffset=Math.floor(corrected/20)*20;
     previewOffset=Math.min(previewOffset,Math.floor(Math.max(0,rows.length-1)/20)*20);
     renderReport();
     if(reviewPending){
      reviewPending=false;
      const unchanged=review&&review.version===reportVersion;
      review=null;
      const notice=make('p',unchanged?'Report access checked.':'Report details changed. Review the updated report before printing.',{role:'status',tabindex:'-1',class:'report-updated'});
      if(withdrawn){
       notice.textContent='The selected result is no longer available.';
       if(!corrections.length)notice.textContent+=' No corrections remain.';
       else{
        if(originalGroup!=='all'&&group==='all')notice.textContent+=' Showing all remaining corrections.';
        notice.textContent+=' Another correction is selected on page '+(previewOffset/20+1)+'.';
       }
      }else if(corrections.length===1)notice.textContent+=' Updated result on page '+(previewOffset/20+1)+' for '+rows[corrected].title+'.';
      if(corrections.length>1)notice.textContent+=' '+corrections.length+' corrected results.';
      if(retained!==undefined)notice.textContent+=' Your selection is on page '+(previewOffset/20+1)+'.';
      box.prepend(notice);
      const retainedRow=retained===undefined?null:box.querySelector('.report-corrected[aria-current=true]');
      if(retainedRow)focusCorrection(retainedRow);
      else notice.focus();
     }
     return;
    }
    progress.textContent='The report changed again. Resume to load the latest results.';
   }catch(error){
    if(error.status!==401&&!selected())return;
    interrupted=true;
    if(error.status===422&&cursor&&!checkingLink){
     resetPages();reviewPending=true;
     progress.textContent='Report access changed. Resume to check the latest records.';return;
    }
    if(recordAccessLost(error,n))return;
    if(!cursor)resetPages();
    if(checkingLink){
     progress.textContent='Could not confirm family access. Resume to check again before viewing the report.';
     return;
    }
    progress.textContent=(reviewPending?'Report changed. ':'')+'Loading stopped after '+rows.length+' results. Resume to retry or close the report to start over.';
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
  /** Keep only one small group in memory. A failed connection must never mask a denial. */
  async function verifyGroup(requests){
   let interrupted;
   const answers=await Promise.all(requests.map(async request=>{
    try{return await request;}
    catch(error){
     // Clear private data immediately, even if another request is still stalled.
     if([401,403,404,422].includes(error.status))throw error;
     interrupted=error;
    }
   }));
   if(interrupted)throw interrupted;
   return answers;
  }
  /** Preserve the review notice through an interruption or a manual pause. */
  async function refreshPreview(){
   ++checkSequence;reviewPending=true;
   previousRows=rows;resetPages();
   box.replaceChildren(progress,pause,resume);
   await loadReport();
  }
  let updateRead=null;
  /** Superseding a check must also retire its busy state and announcement. */
  function stopUpdate(){
   if(!updateRead)return;
   const {request,control,status}=updateRead;
   updateRead=null;
   ++checkSequence;request.abort();
   control.removeAttribute('aria-busy');
   status.textContent='';
  }
  /** Check the report version without interrupting navigation or a newer print request. */
  async function checkUpdates(control,status,manual=false){
   if(loading||printing||!selected())return;
   if(manual&&updateRead?.manual)return;
   stopUpdate();
   const sequence=++checkSequence,request=new AbortController();
   updateRead={request,control,status,manual};
   control.setAttribute('aria-busy','true');
   if(manual)status.textContent='Checking for updates…';
   try{
    const head=await client.portalResults(tenantId,child.id,{limit:1,reportVersion:1},{signal:AbortSignal.any([signal,request.signal])});
    if(!selected()||sequence!==checkSequence||!control.isConnected)return;
    if(!head.report_version)throw Error('Missing report version');
    if(head.report_version!==reportVersion)return await refreshPreview();
    status.textContent=manual?'Report is up to date.':'';
   }catch(error){
    if(error.status!==401&&(!selected()||sequence!==checkSequence||!control.isConnected))return;
    if(recordAccessLost(error,n))return;
    status.textContent='Could not check for updates. Try again.';
   }finally{
    if(updateRead?.request===request){
     control.removeAttribute('aria-busy');
     updateRead=null;
    }
   }
  }
  /** Verify the exact page boundaries and values from the preview, including older corrections. */
  async function printAll(event){
   const print=event.currentTarget;
   if(!selected()||print.disabled||printing)return;
   stopUpdate();++checkSequence;printing=true;
   const attempt=++printRevision;
   const active=()=>selected()&&attempt===printRevision;
   box.querySelector('.report-check')?.remove();
   box.querySelector('.report-updated')?.remove();
   const message=make('p','Checking report access…',{role:'status',class:'report-check'});
   print.disabled=true;print.after(message);
   const fetchPage=page=>client.portalResults(tenantId,child.id,{limit:100,...(page.cursor?{cursor:page.cursor}:{reportVersion:1})},{signal});
   const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   const matches=(page,result)=>page.next===result.next_cursor&&same(rows.slice(page.start,page.start+page.count),result.items);
   try{
    // Check the first page last, so a new publication during a long verification is detected.
    for(let i=1;i<pages.length;i+=3){
     const group=pages.slice(i,i+3);
     message.textContent='Checking results · '+(i-1)+' of '+pages.length+' pages checked';
     const results=await verifyGroup(group.map(fetchPage));
     if(!active())return;
     if(!group.every((page,index)=>matches(page,results[index])))return await refreshPreview();
    }
    message.textContent='Checking latest results and access…';
    const [overview,attendance]=await verifyGroup([
     client.portalChildOverview(tenantId,child.id,{signal}),
     readAttendance(signal)
    ]);
    if(!active())return;
    // Make the complete published-results revision the last read before opening print.
    const first=await fetchPage(pages[0]);
    if(!active())return;
    if(!first.report_version)throw Error('Missing report version');
    if(first.report_version!==reportVersion||!same(linked,overview.child)||!matches(pages[0],first)||!same(first.historical||[],historicalMarks)||
       !same(attendance?.historical||[],historicalDays))return await refreshPreview();
    printSheet();
   }catch(error){
    if(error.status!==401&&!active())return;
    // A changed guardian scope can invalidate an existing results cursor.
    if(recordAccessLost(error.status===422?{status:403}:error,n)||!active())return;
    message.textContent='Could not verify this report. Check your connection and retry.';
    message.setAttribute('role','alert');
    print.querySelector('span').textContent='Retry verification and print';
   }finally{
    printing=false;
    if(message.getAttribute('role')==='status')message.remove();
    print.disabled=false;
    if(active()&&document.activeElement===document.body)print.focus();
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
  function identity(){
   const current=[linked.class_name,linked.section_name&&'Section '+linked.section_name].filter(Boolean).join(' · ');
   return [linked.school_name,current&&'Current class · '+current].filter(Boolean).join(' · ');
  }
  /** Bring the selected result back into view without triggering another update check. */
  function focusCorrection(row){
   row.focus({preventScroll:true});
   row.scrollIntoView({block:'center'});
  }
  /** Keep only one screen page in the DOM even for a multi-year report. */
  function renderReport(){
   box.replaceChildren(pageHeader({title:'Report for '+linked.display_name,description:identity(),level:5}));
   if(attendanceDenied)box.append(make('p','Attendance is unavailable. This report includes results only.',{role:'status'}));
   const prior=[...historicalDays,...historicalMarks];
   if(prior.length)box.append(archivedReport(prior,'',true));
   const updateStatus=make('span',null,{role:'status'});
   const check=actionButton({label:'Check for updates',iconName:'Refresh',onClick:()=>checkUpdates(check,updateStatus,true)});
   const actions=listActions('Report actions',check,updateStatus);
   if(rows.length||prior.length)actions.prepend(printButton('Print or save as PDF',printAll));
   box.append(actions);
   if(!rows.length&&prior.length)return;
   if(!rows.length){box.append(emptyState({title:'No published results',description:'A report will show results after the school publishes them.',level:5}));return;}
   const preview=make('div'),jump=make('select',null,{'aria-label':'Report page'});
   box.append(make('p',rows.length+' published results · Printing includes every page.'));
   const controls=make('div'),pageCount=Math.ceil(rows.length/20);
   const latest=new Set(latestChanges);
   const groups={all:corrections,new:latestChanges,earlier:corrections.filter(index=>!latest.has(index))};
   let visible=groups[group];
   let selectedChange=Math.max(0,visible.findIndex(index=>rows[index].result_key===selectedKey));
   if(groups.new.length&&groups.earlier.length){
    const filter=make('select',null,{'aria-label':'Show corrections'});
    for(const [value,label] of [['all','All'],['new','New'],['earlier','Earlier']]){
     filter.append(make('option',label+' corrections ('+groups[value].length+')',{value}));
    }
    filter.value=group;
    filter.addEventListener('change',()=>{
     group=filter.value;visible=groups[group];
     visit(Math.max(0,visible.findIndex(index=>rows[index].result_key===selectedKey)));
    });
    box.append(filter);
    const recent=latestChanges.find(index=>rows[index].result_key!==selectedKey);
    if(recent!==undefined&&group==='all'){
     const shortcut=actionButton({label:'Go to new correction',iconName:'ArrowRight',onClick:()=>visit(corrections.indexOf(recent))});
     actions.append(shortcut);
     filter.addEventListener('change',()=>shortcut.remove(),{once:true});
    }
   }
   const position=make('span',null,{role:'status','aria-live':'polite'});
   const locate=actionButton({label:'Show correction',onClick:()=>visit(selectedChange)});
   const previous=actionButton({label:'Previous correction',iconName:'ArrowLeft',onClick:()=>visit(selectedChange-1)});
   const next=actionButton({label:'Next correction',iconName:'ArrowRight',onClick:()=>visit(selectedChange+1)});
   const bar=listActions('Corrected results',previous,position,next);
   bar.classList.add('report-corrections');
   if(corrections.length)box.append(bar);
   if(rows.length>20&&rows.length<=2000){
    for(let i=0;i<rows.length;i+=20)jump.append(make('option','Page '+(i/20+1)+' · '+rows[i].assessed_on,{value:String(i)}));
    jump.addEventListener('change',()=>show(Number(jump.value)/20+1));
    controls.append(jump);
   }
   /** Keep the selected correction reachable after manual page navigation. */
   function visit(index){
    selectedChange=index;
    const target=visible[index];
    selectedKey=rows[target].result_key;
    show(Math.floor(target/20)+1);
    const row=preview.querySelector('tbody').rows[target%20];
    focusCorrection(row);
    checkUpdates(check,updateStatus);
   }
   /** Both pager sizes and the correction controls share the same visible slice. */
   function show(page,focusPager=false){
    previewOffset=(page-1)*20;
    if(rows.length>2000){
     const pager=pagination({label:'Report',page,pages:pageCount,onPage:value=>show(value,true),hasPrevious:page>1,hasNext:page<pageCount,
      onPrevious:()=>show(page-1,true),onNext:()=>show(page+1,true)});
     controls.replaceChildren(pager);
     if(focusPager){
      const label=pager.querySelector('.ui-pagination-status');
      label.tabIndex=-1;label.focus();
     }
    }else jump.value=String(previewOffset);
    const results=resultTable(rows.slice(previewOffset,previewOffset+20),true);
    preview.replaceChildren(results);
    if(!visible.length)return;
    const target=visible[selectedChange],targetPage=Math.floor(target/20)+1;
    previous.disabled=selectedChange===0;next.disabled=selectedChange===visible.length-1;
    position.textContent='Correction '+(selectedChange+1)+' of '+visible.length+' · Page '+targetPage;
    if(targetPage!==page||visible.length===1){
     const back=actionButton({label:targetPage===page?'Show correction':'Return to correction',onClick:()=>visit(selectedChange)});
     bar.replaceChildren(position,back);
    }else{
     locate.querySelector('span').textContent=position.textContent;
     locate.setAttribute('aria-label','Show '+position.textContent.toLowerCase());
     bar.replaceChildren(previous,locate,next);
    }
    for(const index of visible){
     if(index<previewOffset||index>=previewOffset+20)continue;
     const row=results.tBodies[0].rows[index-previewOffset];
     row.tabIndex=-1;row.classList.add('report-corrected');
     if(index===target)row.setAttribute('aria-current','true');
     row.cells[2].replaceChildren(make('span',rows[index].title),make('strong',index===target?'Selected correction':latest.has(index)?'New correction':'Corrected',{class:'report-change-label'}));
    }
   }
   show(1+previewOffset/20);box.append(controls,preview);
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
  let history=[],academicYears=[],yearKey=restore?.yearKey||'',yearNotice='';
  const archivePanel=make('div');
  let archivePage=restore?.archivePage||0,archiveKeys=restore?.archiveKeys||[];
  let yearLabel=restore?.yearLabel||'',withdrawn=null;
  /** Preserve the original selection while a year is missing, unless the parent edits it. */
  function clearArchivePosition(){archivePage=0;archiveKeys=[];withdrawn=null;}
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
   yearKey=prior.yearKey;yearLabel=prior.yearLabel;yearNotice=prior.yearNotice;withdrawn=prior.withdrawn;archiveKeys=prior.archiveKeys;archivePage=prior.archivePage;choice.value=prior.choice;from.value=prior.from;to.value=prior.to;
   const saved=prior;missingSubject=saved.missingSubject;prior=null;undo.hidden=true;
   renderRows(saved.index,false,saved.position);reset.focus();
  }});
  undo.hidden=true;
  const reset=actionButton({label:'Reset '+label.toLowerCase()+' filters',onClick:()=>{
   if(choice.value||from.value||to.value||currentPage){
    prior={yearKey,yearLabel,yearNotice,withdrawn,archiveKeys,archivePage,choice:choice.value,from:from.value,to:to.value,index:currentPage,missingSubject,position:grouped()?group.position:null};
    undo.hidden=false;
   }
   yearKey='';yearLabel='';yearNotice='';clearArchivePosition();missingSubject=null;renameNotice='';choice.value=from.value=to.value='';renderRows();
  }});
  // Use school calendar dates directly. A shortcut never assumes that an entire year is loaded.
  const year=make('select',null,{'aria-label':label+' calendar year'});
  const yearField=make('label','Date shortcuts');
  yearField.append(year);
  year.addEventListener('change',()=>{
   const range=academicYears.find(y=>year.value===y.starts_on+'/'+y.ends_on);
   yearKey=range?.year_key||'';yearLabel=range?.label||'';
   from.value=range?.starts_on??(year.value?year.value+'-01-01':'');
   to.value=range?.ends_on??(year.value?year.value+'-12-31':'');
  });
  filters.classList.add('family-history-filters');
  filters.insertBefore(yearField,from.parentElement);
  const dates=dateRangeFeedback(from,to,label.toLowerCase(),()=>{
   dateEdited();renderRows();
  });
  filters.append(dates.panel,reset,undo);
  let cursor=null,loading=false,currentPage=0,pendingPage=null,pendingDepth=0;
  const older=actionButton({label:'Load older '+label.toLowerCase(),onClick:()=>page(10).catch(failed)});
  const path=daily?familyAttendancePath(tenantId,child.id):familyResultsPath(tenantId,child.id);
  let pageKeys=[],missingSubject=null,renameNotice='',group=null;
  // Reserve the old option names even when one course temporarily has no results.
  const subjects=new Map(),values=new Map(restore?.subjectOptions),reserved=new Set(values.values());
  /** Give same-name subjects distinct options without displaying identifiers. */
  function subjectValue(row){
   if(!row.subject)return '';
   const key=JSON.stringify([row.subject,row.subject_key]);
   if(!values.has(key)){
    let value=row.subject;
    for(let n=2;reserved.has(value);n++)value=row.subject+' ('+n+')';
    reserved.add(value);values.set(key,value);
   }
   if(!subjects.has(values.get(key)))subjects.set(values.get(key),row);
   return values.get(key);
  }
  /** Follow both historical result keys and known subject identities. */
  function inGroup(row){return group.ids.has(historyKey(row))||group.identities.has(row.subject_key);}
  /** Keep the saved view distinct from a single subject. */
  function grouped(){return group&&choice.value===group.value;}
  /** Retain opaque keys across loaded pages so changes outside the visible page are detected. */
  function subjectKeys(){
   if(daily||!choice.value)return [];
   if(grouped())return [...new Set([...group.ids,...rows.filter(inGroup).map(historyKey).filter(Boolean)])];
   return rows.filter(row=>subjectValue(row)===choice.value).map(historyKey).filter(Boolean);
  }
  /** Date edits reset pagination but must not discard an unavailable subject's identity. */
  function dateEdited(event){
   if(event?.target!==year){yearKey='';yearLabel='';}
   yearNotice='';clearArchivePosition();
   prior=null;undo.hidden=true;
   if(missingSubject)missingSubject={...missingSubject,yearKey,yearLabel,archiveKeys,archivePage,start:from.value,end:to.value,page:0,pageKeys:[],preferred:0};
   if(grouped()&&group.partial){group.preferred=0;group.position=null;pageKeys=[];currentPage=0;}
  }
  for(const event of ['input','change']){
   choice.addEventListener(event,()=>{clearArchivePosition();missingSubject=null;renameNotice='';});
   for(const field of [from,to,year])field.addEventListener(event,dateEdited);
  }
  /** Dates identify daily attendance. Published result keys distinguish same-day assessments. */
  function historyKey(row){return daily?row?.local_date:row?.result_key;}
  filterReaders.set(box,()=>restore??(expanded()?withdrawn??missingSubject??{path,membershipId,stamp:child.access_stamp,loaded:Math.max(rows.length,pendingDepth),
   yearKey,yearLabel,archiveKeys,archivePage,preferred:grouped()?group.preferred:pendingPage,subjectOptions:[...values],subjectLabels:grouped()?group.labels:[choice.value],
   identities:grouped()?[...group.identities]:[subjects.get(choice.value)?.subject_key].filter(Boolean),
   filter:grouped()?group.original:choice.value,subjectKeys:subjectKeys(),split:Boolean(grouped()),start:from.value,end:to.value,page:currentPage,pageKeys,
   boundary:historyKey(rows.at(-1)),oldest:rows.at(-1)?.[dateKey],complete:!cursor&&rows.length>0}:null));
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
  /** Archive totals cover whole years. Do not turn an aggregate into daily status counts. */
  function renderArchive(){
   archivePanel.replaceChildren();
   if(!history.length)return;
   const selected=subjects.get(choice.value)?.subject||choice.value;
   const records=[];
   for(const item of history){
    const range=academicYears.find(y=>item.year_key?y.year_key===item.year_key:y.label===item.academic_year_label);
    if(yearKey&&range?.year_key!==yearKey)continue;
    if((from.value||to.value)&&(!range||(from.value&&range.ends_on<from.value)||(to.value&&range.starts_on>to.value)))continue;
    if(daily){
     if(item.archive.attendance)records.push(item);
    }else for(const mark of item.archive.marks||[]){
     if(choice.value&&!(grouped()?group.labels.some(value=>(subjects.get(value)?.subject||value)===mark.subject):selected===mark.subject))continue;
     records.push({...item,archive:{marks:[mark]}});
    }
   }
   if(!records.length){
    archivePanel.append(make('p','No historical records match these filters.',{class:'note'}));return;
   }
   const pages=Math.ceil(records.length/20);
   const keys=records.map(record=>record.archive.marks?.[0]?.mark_key);
   const positions=new Map(keys.map((key,i)=>[key,i]));
   const anchor=archiveKeys.find(key=>positions.has(key));
   if(anchor){
    const moved=Math.floor(positions.get(anchor)/20);
    if(moved!==archivePage)archivePanel.append(make('p','Your historical marks moved to page '+(moved+1)+'.',{role:'status'}));
    archivePage=moved;
   }
   const index=Math.min(archivePage,pages-1);
   if(!archiveKeys.length)archiveKeys=keys.slice(index*20,index*20+20).filter(Boolean);
   if(from.value||to.value||choice.value)archivePanel.append(make('p',daily?
    'Historical attendance shows whole-year totals for overlapping school years. Status filters apply to daily entries only.':
    'Historical marks match by subject name and overlapping school year. Individual dates are unavailable.',{class:'note'}));
   if(pages>1){
    /** Keep archive navigation independent from dated records. */
    const move=page=>{
     archivePage=page-1;archiveKeys=[];renderArchive();
     if(missingSubject)missingSubject={...missingSubject,archivePage,archiveKeys};
     const status=archivePanel.querySelector('.ui-pagination-status');
     status.tabIndex=-1;status.focus();
    };
    archivePanel.append(pagination({label:'Historical '+label.toLowerCase(),page:index+1,pages,onPage:move,
     hasPrevious:index>0,hasNext:index+1<pages,onPrevious:()=>move(index),onNext:()=>move(index+2)}));
   }
   archivePanel.append(archivedReport(records.slice(index*20,index*20+20),'',true));
  }
  /** Bound the rendered table even when a parent needs several years of history. */
  function renderRows(index=0,focusPager=false,recover=null){
   pageKeys=[];
   currentPage=index;updateCoverage();
   const startYear=from.value.slice(0,4);
   const academic=academicYears.find(y=>y.starts_on===from.value&&y.ends_on===to.value&&(!y.year_key||y.year_key===yearKey));
   year.value=academic?academic.starts_on+'/'+academic.ends_on:from.value===startYear+'-01-01'&&to.value===startYear+'-12-31'?startYear:'';
   if(!year.value&&(from.value||to.value))year.value='custom';
   if(!dates.check()){archivePanel.replaceChildren();output.replaceChildren();return;}
   if(yearKey&&!academicYears.some(y=>y.year_key===yearKey)){
    year.value='unavailable';archivePanel.replaceChildren();
    output.replaceChildren(make('p','School year unavailable. Your selection is saved. Choose another year or all dates to view records.',{role:'status'}));
    return;
   }
   renderArchive();
   if(history.length&&!rows.length&&!cursor&&!missingSubject){
    output.replaceChildren(...(yearNotice?[make('p',yearNotice,{role:'status'})]:[]));return;
   }
   const visible=rows.filter(row=>{
    const date=daily?row.local_date:row.assessed_on;
    return (!choice.value||(grouped()?inGroup(row):(daily?row.code:subjectValue(row))===choice.value))&&(!from.value||date>=from.value)&&(!to.value||date<=to.value);
   });
   // Follow the first surviving row on the old page, even if its page number changed.
   let found=false;
   // A manual choice during a withdrawal wins until the full selection returns.
   const requested=grouped()&&group.partial&&focusPager?index:recover?.preferred;
   if(Number.isInteger(requested))index=requested;
   else if(recover?.pageKeys.length){
    const positions=new Map(visible.map((row,i)=>[historyKey(row),i]));
    const key=recover.pageKeys.find(key=>positions.has(key));
    if(key){index=Math.floor(positions.get(key)/20);found=true;}
   }
   currentPage=index=Math.min(index,Math.max(0,Math.ceil(visible.length/20)-1));
   // A clamped fallback is not a new page choice, even if the subject labels have merged.
   const wanted=requested??(!found?recover?.page:null);
   pendingPage=Number.isInteger(wanted)&&wanted>index?wanted:null;
   pendingDepth=pendingPage===null?0:Math.max(rows.length,recover?.loaded||0);
   const summary=make('p',visible.length+' of '+rows.length+' loaded · '+visible.filter(row=>daily?row.code==='absent':row.absent).length+' absent',{role:'status'});
   if(yearNotice)summary.textContent+=' · '+yearNotice;
   const start=index*20,chunk=visible.slice(start,start+20);
   pageKeys=chunk.map(historyKey).filter(Boolean);
   if(grouped()){
    // Do not replace the parent's anchor with an arbitrary fallback during a withdrawal.
    if(recover?.pageKeys.length&&group.partial)pageKeys=recover.pageKeys;
    group.preferred=group.partial?(requested??group.preferred):pendingPage;
    group.position={page:index,pageKeys,start:from.value,end:to.value,preferred:group.preferred};
    if(group.partial)summary.textContent+=' · Some selected results are unavailable. Showing the remaining results.';
   }
   if(Number.isInteger(requested)&&requested!==index&&chunk.length){
    summary.textContent+=' · Page '+(requested+1)+' is unavailable. Showing page '+(index+1)+'.';
   }else if(!Number.isInteger(requested)&&recover?.pageKeys.length&&chunk.length&&(!found||recover.page!==index)){
    summary.textContent+=(found?' · Your records moved to page ':' · Previous records unavailable. Showing page ')+(index+1)+'.';
   }
   // Keep optional assessment fields only when this page has values to show.
   const indexes=columns.map((_,i)=>i).filter(i=>!optionalColumns[i]||chunk.some(row=>String(row[optionalColumns[i]]??'').trim()));
   const values=chunk.map(row=>{const cells=formatRow(row);return indexes.map(i=>cells[i]);});
   output.replaceChildren(summary,chunk.length?table(tableName+(child.display_name||'your child'),indexes.map(i=>columns[i]),values):
    make('p',!dateCovered()?'No matches yet. Load older records or change the filters.':'No records match these filters.'));
   if(grouped())summary.textContent+=' · Previously selected subjects, including new marks where the subject is confirmed.';
   else if(renameNotice)summary.textContent+=' · '+renameNotice;
   if(!daily&&!grouped()&&choice.value&&!history.some(item=>item.archive.marks?.some(mark=>mark.subject===choice.value))&&!rows.some(row=>subjectValue(row)===choice.value)){
    summary.textContent+=' · '+choice.value+' is unavailable in the loaded results.';
    output.append(actionButton({label:'Show all subjects',onClick:()=>{
     choice.value='';choice.dispatchEvent(new Event('change',{bubbles:true}));choice.focus();
    }}));
   }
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
  filters.addEventListener('change',event=>{
   prior=null;undo.hidden=true;
   const saved=event.target===choice&&grouped()&&group.position;
   if(saved&&saved.start===from.value&&saved.end===to.value)renderRows(saved.page,false,saved);
   else renderRows();
  });
  /** Recheck the current view before applying an error from an older request. */
  function failed(error){
   if(error.status!==401&&!selected())return;
   if(recordAccessLost(restore&&error.status===422?{status:403}:error,n))return;
   if(coverage.isConnected){
    coverage.textContent='Older records could not be loaded. Your filters are kept. Try again.';
    older.disabled=false;return;
   }
   box.replaceChildren();
   setExpanded(button,false);
   const message=make('p',label+' could not be loaded.',{role:'alert'});
   const retry=actionButton({label:'Retry '+label.toLowerCase(),iconName:'Refresh',onClick:()=>{
    if(selected())openHistory(child,button,box,n,{restore,fetchPage,title,tableName,columns,optionalColumns,formatRow,emptyTitle,emptyDescription,label});
   }});
   box.append(message,retry);offerRetry(retry,message);
  }
  /** Attendance has no report revision. Compare earlier pages in small groups, newest last. */
  async function unchangedPages(pages,batch){
   for(let end=pages.length;end>0;end-=3){
    if(!selected())return false;
    const matches=await Promise.all(pages.slice(Math.max(0,end-3),end).map(async part=>{
     const fresh=await readSession(signal=>fetchPage(tenantId,child.id,part.query,{signal}),{
      signal:historySignal,current:selected
     });
     return fresh.next_cursor===part.next&&fresh.items.length===part.count&&
      fresh.items.every((row,i)=>JSON.stringify(row)===JSON.stringify(batch[part.start+i]));
    }));
    if(matches.includes(false))return false;
   }
   return true;
  }
  /** Request each page through the signed client so access is checked for every read. */
  async function page(maxPages=1,until=null){
   if(loading)return;
   loading=true;stop=false;cancel.disabled=false;updateCoverage();older.disabled=true;box.setAttribute('aria-busy','true');
   coverage.textContent='Loading older records…';
   try{
    // Commit a batch together so retrying a failed page cannot duplicate earlier rows.
    const batch=[],seen=new Set();let next=cursor;
    const target=restore?.loaded||0,parts=[];
    let boundaryFound=false,version=null,restarted=false;
    for(let i=0;i<maxPages;i++){
     if(next&&seen.has(next))throw Error('Repeated history cursor');
     seen.add(next);
     const limit=target?(batch.length<target?Math.min(100,target-batch.length):100):until?100:pageSize;
     const query={limit,...(next?{cursor:next}:target>pageSize&&!daily?{reportVersion:1}:{})};
     const result=await readSession(signal=>fetchPage(tenantId,child.id,query,{signal}),{
      signal:historySignal,current:()=>selected()&&!stop
     });
     if(!selected())return;
     if(!next){history=result.historical||[];academicYears=result.academic_years||[];version=result.report_version;}
     next=result.next_cursor;
     if(next&&(seen.has(next)||seenCursors.has(next)))throw Error('Repeated history cursor');
     if(target&&next)parts.push({query,next,count:result.items.length,start:batch.length});
     batch.push(...result.items);
     if(target&&restore.boundary)boundaryFound ||= result.items.some(row=>historyKey(row)===restore.boundary);
     const covered=target&&!restore.complete&&batch.length>=target&&
      (!restore.boundary||boundaryFound||batch.at(-1)?.[dateKey]<restore.oldest);
     if(!next||stop||covered||(until&&batch.at(-1)?.[dateKey]<until)){
      if(target&&seen.size>1){
       let unchanged;
       if(!daily&&version){
        const head=await readSession(signal=>fetchPage(tenantId,child.id,{limit:1,reportVersion:1},{signal}),{
         signal:historySignal,current:selected
        });
        unchanged=head.report_version===version;
       }else unchanged=await unchangedPages(parts,batch);
       if(!selected())return;
       if(!unchanged){
        if(restarted)throw Error('History changed during recovery');
        restarted=true;batch.length=0;parts.length=0;seen.clear();next=null;boundaryFound=false;continue;
       }
      }
      break;
     }
     if(target){
      if(!result.items.length)throw Error('Empty history page with cursor');
      box.firstChild.textContent='Restoring '+label.toLowerCase()+'… '+batch.length+' records checked';
      continue;
     }
     coverage.textContent='Loading older records… '+batch.length+' received';
    }
    if(restore&&batch.length>pageSize){
     const fresh=await client.portalChildren(tenantId,{studentId:child.id,limit:1},{signal:historySignal});
     if(!selected())return;
     if(!fresh.items.some(item=>item.id===child.id&&item.access_stamp===restore.stamp)){
      recordAccessLost({status:403},n);return;
     }
    }
    for(const token of seen)seenCursors.add(token);
    for(const row of batch)rows.push(row);cursor=next;
    box.replaceChildren(pageHeader({title,level:5}));

    const recovering=restore||missingSubject;
    const keepFilters=restore&&(restore.filter||restore.start||restore.end);
    if(!history.length&&!rows.length&&!cursor&&!keepFilters)restore=null;
    if(!history.length&&!rows.length&&!cursor&&!keepFilters){box.append(emptyState({title:emptyTitle,description:emptyDescription,level:5}));return;}
    const previous=choice.value,options=new Set(rows.map(row=>daily?row.code:subjectValue(row)).filter(Boolean));
    if(!daily)for(const item of history)for(const mark of item.archive.marks||[])if(mark.subject)options.add(mark.subject);
    choice.parentElement.hidden=daily&&!rows.length&&!cursor&&!restore?.filter;
    choice.replaceChildren(make('option',daily?'All statuses':'All subjects',{value:''}));
    const repeated=new Set([...subjects].filter(([value,row])=>value!==row.subject).map(([,row])=>row.subject));
    for(const value of [...options].sort()){
     const row=subjects.get(value);
     const caption=daily?words(value):repeated.has(row?.subject)?value+' · '+row.title+' · '+row.assessed_on:value;
     choice.append(make('option',caption,{value}));
    }
    choice.value=previous;
    let retainedFilter=recovering?.filter||previous;
    missingSubject=null;
    if(!daily&&retainedFilter&&recovering){
     const keys=recovering.subjectKeys?.length?recovering.subjectKeys:recovering.pageKeys;
     const ids=new Set(keys);
     const identities=new Set(recovering.identities);
     const matched=rows.filter(row=>ids.has(historyKey(row)));
     for(const row of matched)if(row.subject_key)identities.add(row.subject_key);
     const labels=new Set(matched.map(item=>item.subject));
     const priorLabels=recovering.subjectLabels||[];
     const knownLabels=new Set(recovering.subjectOptions?.map(([,value])=>value));
     const surviving=rows.filter(row=>ids.has(historyKey(row))||
      (identities.has(row.subject_key)&&(recovering.split||(!matched.length&&!knownLabels.has(subjectValue(row)))||labels.has(row.subject)||priorLabels.includes(subjectValue(row)))));
     const names=new Set(surviving.map(subjectValue).filter(Boolean));
     const [name]=names;
     if(names.size>1||(recovering.split&&name&&matched.length<ids.size)){
      const partial=matched.length<ids.size;
      const labels=partial&&recovering.split?[...new Set([...priorLabels,...names])]:[...names];
      group={original:retainedFilter,identities,ids,partial,labels,value:'Previously selected: '+labels.sort().join(' + ')};
     }else if(!name&&identities.size&&options.has(retainedFilter)){
      missingSubject=recovering;
      retainedFilter+=' (unavailable)';
      while(options.has(retainedFilter))retainedFilter+=' (saved)';
     }else if(name&&name!==retainedFilter){
      renameNotice=retainedFilter+' is now listed as '+name+'.';
      retainedFilter=name;
     }else if(!name&&!options.has(retainedFilter)){
      missingSubject=recovering;
      renameNotice='';
     }
    }
    if(group){
     const active=recovering||previous===group.value;
     while(options.has(group.value))group.value+=' (saved)';
     options.add(group.value);
     choice.append(make('option',group.value,{value:group.value}));
     if(active)retainedFilter=group.value;
    }
    if(retainedFilter&&!options.has(retainedFilter)){
     choice.append(make('option',daily?words(retainedFilter):retainedFilter,{value:retainedFilter}));
     choice.value=retainedFilter;
    }
    choice.value=retainedFilter;
    if(restore){
     const corrected=yearKey&&academicYears.find(y=>y.year_key===yearKey);
     from.value=corrected?.starts_on??restore.start;
     to.value=corrected?.ends_on??restore.end;
     if(corrected&&(from.value!==restore.start||to.value!==restore.end)){
      yearNotice='School year dates updated to '+from.value+' – '+to.value+'.';
     }
     if(corrected){
      if(yearLabel&&yearLabel!==corrected.label)yearNotice='School year renamed from '+yearLabel+' to '+corrected.label+'. '+yearNotice;
      yearLabel=corrected.label;
     }else if(yearKey)withdrawn=restore;
     currentPage=restore.page;
     restore=null;
    }
    const years=[...new Set(rows.map(row=>row[dateKey]?.slice(0,4)).filter(Boolean))].sort().reverse();
    year.setAttribute('aria-label',label+(academicYears.length||yearKey?' date shortcuts':' calendar year'));
    const academicOptions=academicYears.map(y=>make('option','Academic year '+y.label+' · '+y.starts_on+' – '+y.ends_on,{value:y.starts_on+'/'+y.ends_on}));
    year.replaceChildren(make('option','All dates',{value:''}),make('option','Custom dates',{value:'custom',disabled:true,hidden:true}),...academicOptions,...years.map(y=>make('option','Calendar year '+y,{value:y})));
    if(withdrawn)year.append(make('option',(yearLabel||'Selected year')+' (unavailable)',{value:'unavailable',disabled:true}));
    yearField.hidden=!academicOptions.length&&years.length<2&&!from.value&&!to.value;
    box.append(filters,coverage,findDates,older,cancel);
    box.append(output,archivePanel);renderRows(currentPage,false,recovering);
   }finally{
    loading=false;older.disabled=false;updateCoverage();
    if(selected())box.removeAttribute('aria-busy');
   }
  }
  try{await page(restore?.loaded?Infinity:1);}catch(error){failed(error);}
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
 const onFocus=()=>{clearTimeout(visibilityTimer);if(alive&&isCurrent())load(true,null,true);};
 // Switching tabs can restore visibility without sending focus. Coalesce the usual pair.
 const onVisibility=()=>{
  clearTimeout(visibilityTimer);
  if(document.visibilityState==='visible')visibilityTimer=setTimeout(onFocus,0);
 };
 document.addEventListener('visibilitychange',onVisibility);
 // A guardian link can change without a change in workspace permissions.
 const afterPreview=()=>{if(root.querySelector('.family-fee-receipt[data-print-scope],.family-print-sheet[data-print-scope]')){clearTimeout(visibilityTimer);load(true);}};
 window.addEventListener('afterprint',afterPreview);
 const onRoute=()=>{if(alive&&isCurrent())load();};
 refresh.addEventListener('click',()=>load(retryChildren,null,retryChildren));window.addEventListener('focus',onFocus);window.addEventListener('popstate',onRoute);load();
 return()=>{historySnapshots.delete(root);alive=false;schedules.clear();links.clear();clearTimeout(visibilityTimer);document.removeEventListener('visibilitychange',onVisibility);++revision;controller?.abort();window.removeEventListener('afterprint',afterPreview);window.removeEventListener('focus',onFocus);window.removeEventListener('popstate',onRoute);root.replaceChildren();root.removeAttribute('aria-busy');};
}
