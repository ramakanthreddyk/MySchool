import {checkListActions} from './list-actions.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {fixture} from '../helpers/auth-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';
test('Family panel handles desktop/phone, access loss, session expiry and private-state disposal',async()=>{
 const port=await freePort(),origin='http://127.0.0.1:'+port,f=await fixture({webOrigin:origin});let browser;
 const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
 try{
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  await mkdir('planning/brain/ui-audit-2026-10-28',{recursive:true});
  for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
   const page=await browser.newPage({viewport});await page.goto(origin+'/');
   await page.evaluate(async()=>{
    const {mountFamilyPortal}=await import('/family-portal.js');const root=document.createElement('section');root.id='family-test';root.classList.add('family-portal');document.body.append(root);
    window.familyMode='success';window.childReads=0;
    /** Offer one more page so the same visible control covers cursor handling and access expiry. */
    const history=(first,second)=>async(_tenant,_child,{cursor,limit})=>{
     if(window.familyMode==='siblings'&&!first.code){
      if(window.holdSibling===_child){
       const status=await new Promise(resolve=>{window.finishSibling=resolve;});
       if(status)throw{status};
      }
      return{items:[{...first,title:_child+' exam'}],next_cursor:null,report_version:'revision-'+_child+(window.siblingRevision||0)};
     }
     if(first.code&&window.holdAttendance)await new Promise(resolve=>{window.finishAttendance=resolve;});
     if(!first.code&&limit===1&&window.delayUpdate){
      window.delayUpdate=false;
      await new Promise(resolve=>{window.completeOldCheck=resolve;});
      return{items:[],next_cursor:null,report_version:'outdated'};
     }
     if(!first.code&&limit===100&&window.verifyStats){
      const stats=window.verifyStats;
      stats.calls++;stats.peak=Math.max(stats.peak,++stats.pending);
      if(Number(cursor)===1000&&window.reportDenied)await new Promise(resolve=>{window.finishStalledCheck=resolve;});
      await new Promise(resolve=>setTimeout(resolve,5));
      stats.pending--;
      if(Number(cursor)===1200&&stats.fail)throw{status:503};
      if(Number(cursor)===1100&&window.reportDenied)throw{status:innerWidth>500?403:422};
     }
     if(window.failHistory>0){window.failHistory--;throw {status:503};}
     if(window.familyMode==='archive'){
      const offset=Number(cursor||0);
      if(offset===1000&&window.holdReport)await new Promise(resolve=>{window.resumeReport=resolve;});
      if(offset===1200&&window.failReport){window.failReport=false;throw{status:503};}
      if(first.code&&offset===100&&window.insertDuringRead){
       window.insertDuringRead=false;window.historySize=3121;window.historyShift=20;
      }
      const total=window.historySize??3101;
      const items=Array.from({length:Math.min(limit,total-offset)},(_,i)=>{
       const n=offset+i-(window.historyShift||0),day=!first.code&&Math.abs(n-2850)<=1?2850:n;
       const date=new Date(Date.UTC(2026,9,1-day)).toISOString().slice(0,10);
       return first.code?{local_date:date,code:'present'}:{...first,result_key:'archive-'+n,title:'Archived exam '+n,assessed_on:date,...(window.correction&&n===2890?{mark:'88.00'}:window.correction&&n===3100?{mark:'95.00'}:{})};
      });
      return{items,report_version:window.correction?'archive-v2':'archive-v1',next_cursor:offset+limit<total?String(offset+limit):null};
     }
     if(cursor&&window.familyMode==='history-denied')throw{status:403};
     if(window.familyMode==='long'){
      const offset=Number(cursor||0);
      if(offset===650)await new Promise(resolve=>{window.resumeHistory=resolve;});
      if(window.failOlder&&offset===600){window.failOlder--;throw{status:503};}
      const items=Array.from({length:Math.min(50,721-offset)},(_,i)=>{
       const n=offset+i,date=new Date(Date.UTC(2026,9,1-n)).toISOString().slice(0,10);
       return first.code?{local_date:date,code:n%2?'late':'absent'}:{...first,title:'Exam '+n,assessed_on:date,subject:n%2?'Science':'Mathematics'};
      });
      return{items,next_cursor:offset<700?String(offset+50):null};
     }
     return{items:[cursor?second:first],next_cursor:cursor?null:'second-page'};
    };
    const result={assessed_on:'2026-10-01',subject:'Mathematics',title:'Class 6 Quarterly Exam',max_mark:'100.00',mark:null,absent:false,grade_label:'A1',remark:null,published_at:'2026-10-02T09:00:00.000Z'};
    window.mountTestFamily=(membershipId,historyView)=>mountFamilyPortal({root,membershipId,historyView,tenantId:'10000000-0000-0000-0000-000000000001',permissions:new Set(['portal.attendance','portal.results']),isCurrent:()=>true,onSessionEnded:()=>{window.familyEnded=true;window.endCount=(window.endCount||0)+1;},client:{
     portalNotices:async(_,query)=>{
      if(window.familyMode!=='siblings')return{items:[]};
      if(!query.studentId)return{items:[{title:'Class trip',body:'Bring lunch',student_id:'child-South'},{title:'Former child',body:'Stale notice',student_id:'removed'}]};
      const offset=Number(query.cursor||0);
      return{items:Array.from({length:Math.min(50,105-offset)},(_,i)=>({title:query.studentId+' '+(offset+i),body:query.purpose||'All'})),next_cursor:offset<100?String(offset+50):null};
     },
     portalChildren:async(_,query,{signal})=>{
      if(query.studentId&&query.studentId===window.delayedChild){
       window.linkSignal=signal;
       const denial=await new Promise(resolve=>{window.releaseLink=resolve;});
       if(denial)throw{status:denial};
      }
      if(++window.childReads===1)throw{status:503};if(window.familyMode==='siblings')return{items:['North','South'].map(s=>({id:'child-'+s,access_stamp:'stamp-'+s,display_name:'LongName'.repeat(12),school_name:s})),next_cursor:null};if(window.familyMode==='denied')throw{status:403};if(window.familyMode==='expired')throw{status:401};if(window.familyMode==='empty')return{items:[],next_cursor:null};return{items:[{id:'20000000-0000-0000-0000-000000000001',access_stamp:'synthetic-link',display_name:'Synthetic family child',school_id:'synthetic-school'}],next_cursor:null};},
     feeStatement:async(_,id)=>{
      if(window.delayStatement)await new Promise(resolve=>{window.finishStatement=resolve;});
      return{currency_totals:[],charges:[],payments:[id,id+'-2'].map(key=>({id:key,receipt_number:key,amount:'10.00',currency:'USD',status:'recorded',received_on:'2026-10-01'}))};
     },
     phase1View:async(_,kind,id)=>{
      if(window.delayReceipt)await new Promise((resolve,reject)=>{window.finishReceipt=status=>status?reject({status}):resolve();});
      return{record:{id,student_id:id.replace(/-2$/,''),student_name:id,receipt_number:id,amount:'10.00',currency:'USD',status:'recorded',allocations:[]}};
     },
     portalChildOverview:async()=>({child:{display_name:'Synthetic family child',school_name:'Demo school'}}),
     portalResults:history(result,{...result,title:'Earlier fixture result',mark:'25.00',remark:'Thoughtful reasoning'}),
     portalAttendance:history({local_date:'2026-10-01',code:'absent'},{local_date:'2026-09-30',code:'late'})
    }});
    window.disposeFamily=window.mountTestFamily("first");
   });
   await page.getByRole('heading',{name:'Synthetic family child',exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.childReads),2);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const card=page.locator('#family-test .ui-family-list>.record').first();
    const placement=await card.locator('.ui-family-placement').boundingBox();
    const actions=await card.locator('.ui-record-actions').boundingBox();
    if(label==='desktop')assert.ok(actions.x>=placement.x+placement.width);
    else assert.ok(actions.y>=placement.y+placement.height);
    await page.evaluate(()=>{window.failHistory=2;});
    await page.getByRole('button',{name:'View published results',exact:true}).click();
    const retry=page.getByRole('button',{name:'Retry results',exact:true});
    await retry.waitFor({timeout:8000});
    assert.ok(await retry.evaluate(el=>el.getBoundingClientRect().height>=44&&document.getElementById(el.getAttribute('aria-describedby'))?.role==='alert'));
    await retry.press('Enter');
    await page.getByRole('heading',{name:'Published results',exact:true}).waitFor();
    const resultsText=await page.locator('#family-test').innerText();
    assert.equal(resultsText.includes('Class 6 Quarterly Exam'),true);
    assert.equal(resultsText.includes('A1'),true);
    assert.equal(resultsText.includes('null /'),false);
   const resultsNext=page.getByRole('button',{name:'Load older results',exact:true});
   await page.getByLabel('Subject',{exact:true}).selectOption('Mathematics');
   await page.getByLabel('Results from').fill('2024-01-01');
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   assert.equal(await page.getByLabel('Subject',{exact:true}).inputValue(),'Mathematics');
   assert.equal(await page.getByLabel('Results from').inputValue(),'2024-01-01');
   await page.getByLabel('Results from').fill('');
   assert.equal(await page.getByRole('columnheader',{name:'Remark',exact:true}).count(),0);
   await resultsNext.click();
   assert.equal(await page.getByLabel('Subject',{exact:true}).inputValue(),'Mathematics');
   const results=page.getByRole('table',{name:'Published results for Synthetic family child',exact:true});
   await results.getByText('Earlier fixture result',{exact:true}).waitFor();
   await results.getByText('Thoughtful reasoning',{exact:true}).waitFor({timeout:4000});
   assert.equal(await results.getByText('Class 6 Quarterly Exam',{exact:true}).count(),1);
   const attendanceToggle=page.getByRole('button',{name:'View attendance history',exact:true});
   const attendanceNext=page.getByRole('button',{name:'Load older attendance',exact:true});
   await page.evaluate(()=>{window.holdAttendance=true;});
   await attendanceToggle.click();
   await page.waitForFunction(()=>!!window.finishAttendance);
   await page.getByRole('button',{name:'Hide attendance history',exact:true}).click({timeout:2000});
   await page.evaluate(()=>{window.holdAttendance=false;window.finishAttendance();});
   await attendanceToggle.click();
   await attendanceNext.click();
   const attendance=page.getByRole('table',{name:'Attendance for Synthetic family child',exact:true});
   await attendance.locator('.ui-status--warning').getByText('Late',{exact:true}).waitFor();
   assert.equal(await attendance.locator('.ui-status--danger').getByText('Absent',{exact:true}).count(),1);
   await page.getByLabel('Attendance status').selectOption('absent');
   assert.equal(await attendance.locator('.ui-status--warning').getByText('Late',{exact:true}).count(),0);
   await page.getByText('1 of 2 loaded · 1 absent').waitFor();
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   assert.equal(await page.getByLabel('Attendance status').inputValue(),'absent');
   assert.equal(await results.count(),0);
   await page.getByRole('button',{name:'Hide attendance history',exact:true}).click();
   await attendanceToggle.click();
   await page.evaluate(()=>{window.familyMode='long';});
   await page.getByRole('button',{name:'Refresh children'}).click();
   await attendance.waitFor();
   await page.getByRole('button',{name:'View published results'}).click();
   for(const [domain,filter,value,historyTable,older] of [
    ['Attendance','Attendance status','absent',attendance,attendanceNext],
    ['Results','Subject','Mathematics',results,resultsNext]
   ]){
    await page.getByLabel(filter,{exact:true}).selectOption(value);
    await page.getByLabel(domain+' from').fill('2025-02-08');
    await page.getByLabel(domain+' to').fill('2025-02-10');
    await older.click();
    await page.getByText('No matches yet. Load older records or change the filters.').waitFor();
    await page.evaluate(()=>{window.failOlder=2;});
    const searchOlder=page.getByRole('button',{name:'Search older dates'});
    await searchOlder.click();
    await page.getByText('Older records could not be loaded. Your filters are kept. Try again.').waitFor();
    assert.equal(await page.getByLabel(filter,{exact:true}).inputValue(),value);
    await searchOlder.click();
    await page.getByText('All records for these dates are loaded.').waitFor();
    await historyTable.getByText('2025-02-08',{exact:true}).waitFor();
    assert.equal(await historyTable.locator('tbody tr').count(),2);
    await page.getByRole('button',{name:'Reset '+domain.toLowerCase()+' filters'}).click();
    await page.getByRole('button',{name:'Undo '+domain.toLowerCase()+' reset'}).click();
    assert.equal(await page.getByLabel(filter,{exact:true}).inputValue(),value);
    assert.equal(await historyTable.locator('tbody tr').count(),2);
    await page.getByLabel(domain+' from').fill('2026-07-01');
    await page.getByText('Choose a start date on or before the end date.').waitFor();
    for(const suffix of [' from',' to']){
     assert.ok(await page.getByLabel(domain+suffix).evaluate(el=>el.getAttribute('aria-invalid')==='true'&&document.getElementById(el.getAttribute('aria-describedby'))?.role==='alert'));
    }
    await page.getByRole('button',{name:'Swap '+domain.toLowerCase()+' dates'}).click();
    assert.equal(await page.getByLabel(domain+' from').getAttribute('aria-invalid'),null);
    assert.equal(await page.getByLabel(domain+' from').inputValue(),'2025-02-10');
    assert.equal(await page.getByLabel(domain+' to').inputValue(),'2026-07-01');
    assert.equal(await page.getByLabel(filter,{exact:true}).inputValue(),value);
    await page.getByRole('button',{name:'Reset '+domain.toLowerCase()+' filters'}).click();
    const pager=page.getByRole('navigation',{name:domain+' pages'});
    await pager.getByText('Page 1 of 33').waitFor();
    await checkListActions(page,domain+' shortcuts');
    await page.getByRole('button',{name:'Next '+domain.toLowerCase()+' page',exact:true}).click();
    await pager.getByText('Page 2 of 33').waitFor();
    assert.ok(await pager.evaluate(el=>el.contains(document.activeElement)));
    await page.getByLabel(domain+' page',{exact:true}).selectOption('30');
    await older.click();
    await page.waitForFunction(()=>typeof window.resumeHistory==='function');
    await page.getByRole('button',{name:'Stop loading'}).click();
    await page.evaluate(()=>{window.resumeHistory();delete window.resumeHistory;});
    await pager.getByText('Page 31 of 35').waitFor();
    await older.click();
    await pager.getByText('Page 31 of 37').waitFor();
    await page.getByRole('button',{name:'Back to '+domain.toLowerCase()+' filters'}).click();
    assert.ok(await page.getByLabel(filter,{exact:true}).evaluate(el=>el===document.activeElement));
    await pager.getByText('Page 31 of 37').waitFor();
    const year=page.getByLabel(domain+' calendar year',{exact:true});
    await year.selectOption('2025');
    assert.equal(await page.getByLabel(domain+' from').inputValue(),'2025-01-01');
    assert.equal(await page.getByLabel(domain+' to').inputValue(),'2025-12-31');
    await pager.getByText('Page 1 of 19').waitFor();
    await page.getByLabel(filter,{exact:true}).selectOption(value);
    await year.selectOption('2026');
    assert.equal(await page.getByLabel(filter,{exact:true}).inputValue(),value);
    await page.getByLabel(domain+' from').fill('2026-02-01');
    assert.equal(await year.inputValue(),'custom');
    await year.selectOption('');
    assert.equal(await page.getByLabel(domain+' from').inputValue(),'');
    await page.getByRole('button',{name:'Reset '+domain.toLowerCase()+' filters'}).click();
    await page.getByLabel(domain+' page',{exact:true}).selectOption('36');
    assert.equal(await historyTable.locator('tbody tr').count(),1);
    await page.getByRole('button',{name:'Reset '+domain.toLowerCase()+' filters'}).click();
    await pager.getByText('Page 1 of 37').waitFor();
    await page.getByRole('button',{name:'Undo '+domain.toLowerCase()+' reset'}).click();
    await pager.getByText('Page 37 of 37').waitFor();
    await pager.getByRole('button',{name:'Previous'}).click();
    assert.equal(await historyTable.locator('tbody tr').count(),20);
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByRole('button',{name:'Close attendance history'}).click();
   assert.ok(await attendanceToggle.evaluate(el=>el===document.activeElement));
   await attendanceToggle.click();
   await page.evaluate(()=>{window.familyMode='archive';});
   await page.getByRole('button',{name:'Refresh children'}).click();
   for(const [domain,toggle,historyTable,count] of [
    ['Attendance',attendanceToggle,attendance,1],
    ['Results',page.getByRole('button',{name:'View published results'}),results,3]
   ]){
    if(domain==='Attendance')await attendance.waitFor();else await toggle.click();
    await page.getByLabel(domain+' from').fill('2018-12-12');
    await page.getByLabel(domain+' to').fill('2018-12-12');
    await page.getByRole('button',{name:'Search older dates'}).click();
    assert.equal(await historyTable.locator('tbody tr').count(),count);
    await page.getByRole('button',{name:'Reset '+domain.toLowerCase()+' filters'}).click();
    await page.getByRole('button',{name:'Load older '+domain.toLowerCase()}).click();
    const filterName=domain==='Attendance'?'Attendance status':'Subject';
    const filterValue=domain==='Attendance'?'present':'Mathematics';
    await page.getByLabel(filterName,{exact:true}).selectOption(filterValue);
    await page.getByLabel(domain+' from').fill('2017-01-01');
    const pageNumber=page.getByLabel('Go to page for '+domain,{exact:true});
    await pageNumber.fill('156');await pageNumber.press('Enter');
    assert.equal(await historyTable.locator('tbody tr').count(),1);
    await page.evaluate(async()=>{
     const {captureFamilyHistory}=await import('/family-portal.js');
     const controls=captureFamilyHistory(document);
     window.disposeFamily();
     window.failHistory=2;
     window.disposeFamily=window.mountTestFamily('first',controls);
    });
    await page.getByRole('button',{name:'Retry '+domain.toLowerCase(),exact:true}).click();
    await pageNumber.waitFor();
    assert.equal(await pageNumber.inputValue(),'156');
    assert.equal(await page.getByLabel(filterName,{exact:true}).inputValue(),filterValue);
    assert.equal(await page.getByLabel(domain+' from').inputValue(),'2017-01-01');
    assert.equal(await historyTable.locator('tbody tr').count(),1);
    const last=await historyTable.locator('tbody').innerText();
    for(const [size,expected,remaining] of [[3121,157,1],[3077,154,17],[3055,153,15],[3121,157,1],[0,0,0]]){
     await page.evaluate(({size,domain})=>{
      window.insertDuringRead=size===3121&&domain==='Attendance';
      window.historyShift=window.insertDuringRead?0:20;window.historySize=window.insertDuringRead?3101:size;window.dispatchEvent(new Event('focus'));
     },{size,domain});
     if(expected){
      await pageNumber.waitFor();
      assert.equal(await pageNumber.inputValue(),String(expected));
      assert.equal(await historyTable.locator('tbody tr').count(),remaining);
      if(size===3121)assert.equal(await historyTable.locator('tbody').innerText(),last);
     }else{
      await page.getByText('No records match these filters.').waitFor();
      assert.equal(await historyTable.count(),0);
     }
     assert.equal(await page.getByLabel(filterName,{exact:true}).inputValue(),filterValue);
     assert.equal(await page.getByLabel(domain+' from').inputValue(),'2017-01-01');
    }
    if(domain==='Results'){
     await page.getByRole('button',{name:'Show all subjects'}).click();
     assert.equal(await page.getByLabel(filterName,{exact:true}).inputValue(),'');
     assert.equal(await page.getByLabel('Results from').inputValue(),'2017-01-01');
    }
    await page.evaluate(()=>{delete window.historySize;delete window.historyShift;});
   }
   await page.evaluate(()=>{window.holdReport=true;window.failReport=true;});
   await page.getByRole('button',{name:'View child report'}).click();
   const report=page.getByRole('region',{name:'Child report'});
   const print=report.getByRole('button',{name:'Print or save as PDF'});
   await page.waitForFunction(()=>typeof window.resumeReport==='function');
   await report.getByRole('button',{name:'Pause report'}).click();
   await page.evaluate(()=>{window.holdReport=false;window.resumeReport();});
   await report.getByText('Paused after 1100 results.').waitFor();
   assert.equal(await print.count(),0);
   await report.getByRole('button',{name:'Resume report'}).click();
   await report.getByText(/Loading stopped after 1200 results/).waitFor();
   assert.equal(await print.count(),0);
   await report.getByRole('button',{name:'Resume report'}).click();
   await report.getByLabel('Go to page for Report',{exact:true}).fill('156');
   await report.getByRole('button',{name:'Go to entered page for Report'}).click();
   await report.getByText('Archived exam 3100',{exact:true}).waitFor();
   assert.equal(await report.locator('tbody tr').count(),1);
   await page.evaluate(()=>{window.print=()=>{
    const exams=document.querySelectorAll('[data-print-scope] tbody tr');
    window.printStats=window.verifyStats;window.verifyStats=null;
    window.completeReport=exams.length===3101&&Array.from(exams).every((row,index)=>row.cells[2].textContent==='Archived exam '+index);
    window.dispatchEvent(new Event('afterprint'));
   };});
   await page.evaluate(()=>{window.correction=true;});
   await print.click();
   await report.getByText(/Correction 1 of 2 · Page 145/).waitFor();
   await page.evaluate(()=>{window.delayUpdate=true;});
   await report.getByRole('button',{name:'Next correction'}).click();
   await page.waitForFunction(()=>!!window.completeOldCheck);
   await report.getByText('95.00 / 100.00',{exact:true}).waitFor();
   await report.getByRole('button',{name:'Previous correction'}).click();
   await report.getByText('Archived exam 2890',{exact:true}).waitFor();
   await report.getByText('88.00 / 100.00',{exact:true}).waitFor();
   const currentCorrection=await report.locator('tr[aria-current=true]').elementHandle();
   await page.evaluate(()=>window.completeOldCheck());
   assert.ok(await currentCorrection.evaluate(row=>row.isConnected&&row===document.activeElement));
   assert.equal(await page.evaluate(()=>!!window.completeReport),false);
   await page.evaluate(()=>{window.delayUpdate=true;window.completeOldCheck=null;});
   const manualUpdate=report.getByRole('button',{name:'Check for updates'});
   await manualUpdate.click();
   await page.waitForFunction(()=>!!window.completeOldCheck);
   await report.getByText('Checking for updates…').waitFor();
   await page.evaluate(()=>{window.verifyStats={calls:0,pending:0,peak:0,fail:true};});
   await print.click();
   await report.getByText(/Could not verify this report/).waitFor();
   await page.evaluate(()=>window.completeOldCheck());
   assert.equal(await report.getByText('Checking for updates…').count(),0);
   assert.equal(await manualUpdate.getAttribute('aria-busy'),null);
   assert.equal(await page.locator('.family-print-sheet').count(),0);
   assert.ok(await report.getByText('Archived exam 2890',{exact:true}).isVisible());
   await page.evaluate(()=>{window.verifyStats={calls:0,pending:0,peak:0,fail:false};});
   await report.getByRole('button',{name:'Retry verification and print'}).click();
   await page.waitForFunction(()=>window.completeReport===true);
   assert.deepEqual(await page.evaluate(()=>window.printStats),{calls:32,pending:0,peak:3,fail:false});
   assert.equal(await page.locator('.family-print-sheet').count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByRole('button',{name:'View child report'}).click();
   await print.waitFor();
   await page.evaluate(()=>{window.reportDenied=true;window.verifyStats={calls:0,pending:0,peak:0,fail:true};window.completeReport=false;});
   await print.click();
   await page.getByText('Your family access changed. Your linked children have been refreshed.').waitFor();
   assert.equal(await page.evaluate(()=>window.completeReport),false);
   assert.equal(await report.locator('table').count(),0);
   await page.evaluate(()=>{window.finishStalledCheck();window.reportDenied=false;});
   assert.equal(await page.evaluate(()=>window.completeReport),false);
   await attendanceToggle.click();
   await page.evaluate(()=>{window.familyMode='history-denied';});
   await attendanceNext.click();
   await page.getByText('Your family access changed. Your linked children have been refreshed.',{exact:true}).waitFor();
   assert.equal(await results.count(),0);
   assert.equal(await attendance.count(),0);
   assert.equal(await report.count(),0);
    await page.evaluate(()=>{window.familyMode='denied';window.dispatchEvent(new Event('focus'));});await page.getByText('Your family access changed. Contact the school if you need help.',{exact:true}).waitFor();assert.equal(await page.getByText('Synthetic family child',{exact:true}).count(),0);
   await page.evaluate(()=>{window.familyMode='siblings';});
   await page.getByRole('button',{name:'Refresh children',exact:true}).click();
   const jump=page.getByLabel('Jump to child',{exact:true});
   const trip=page.getByRole('article',{name:'Class trip',exact:true});
   await trip.getByText('LongName'.repeat(12)+' · South',{exact:true}).waitFor({timeout:5000});
   assert.equal(await page.getByText('Stale notice',{exact:true}).count(),0);
   await page.getByRole('button',{name:'Refresh notices',exact:true}).click();
   await trip.getByText('Bring lunch',{exact:true}).waitFor({timeout:5000});
   await jump.selectOption({label:'South · '+'LongName'.repeat(12)});
   if(label==='phone'){
    for(const size of [{width:844,height:390},{width:320,height:420},viewport]){
     await page.setViewportSize(size);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
   }
   assert.ok(await page.evaluate(()=>document.activeElement.innerText.includes('South')));
   await page.getByRole('button',{name:'Back to child list'}).last().click();
   assert.ok(await jump.evaluate(el=>el===document.activeElement));
   await jump.selectOption({label:'North · '+'LongName'.repeat(12)});
   assert.ok(await page.evaluate(()=>document.activeElement.innerText.includes('North')));
   const reportToggle=school=>page.locator('[aria-controls="family-report-child-'+school+'"]');
   await page.evaluate(()=>{window.siblingPrints=0;window.print=()=>{window.siblingPrints++;};});
   for(const [from,to,viaPicker,operation,denial] of [['North','South',true,print,0],['South','North',false,print,403],['North','South',false,page.getByRole('button',{name:'Check for updates'}),404]]){
    await reportToggle(from).click();
    await page.getByText('child-'+from+' exam',{exact:true}).waitFor();
    await page.evaluate(id=>{window.holdSibling=id;window.finishSibling=null;},'child-'+from);
    await operation.click();await page.waitForFunction(()=>!!window.finishSibling);
    if(viaPicker)await jump.selectOption({label:to+' · '+'LongName'.repeat(12)});
    await reportToggle(to).click();
    await page.getByText('child-'+to+' exam',{exact:true}).waitFor();
    await page.evaluate(code=>{window.holdSibling=null;window.finishSibling(code);},denial);
    assert.ok(await page.getByText('child-'+to+' exam',{exact:true}).isVisible());
    assert.equal(await page.getByText('child-'+from+' exam',{exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>window.siblingPrints),0);
    await reportToggle(to).click();
   }
   for(const [from,to,denial] of [['North','South',403],['South','North',0],['North',null,404],['South',null,0]]){
    await reportToggle(from).click();
    await page.getByText('child-'+from+' exam',{exact:true}).waitFor();
    await page.evaluate(id=>{
     window.delayedChild=id;window.releaseLink=null;
     window.siblingRevision=(window.siblingRevision||0)+1;
    },'child-'+from);
    await page.getByRole('button',{name:'Check for updates'}).click();
    await page.waitForFunction(()=>!!window.releaseLink);
    assert.equal(await print.count(),0);
    if(to){
     if(denial)await jump.selectOption({label:to+' · '+'LongName'.repeat(12)});
     await reportToggle(to).click();
     await page.getByText('child-'+to+' exam',{exact:true}).waitFor();
    }else await reportToggle(from).click();
    assert.ok(await page.evaluate(()=>window.linkSignal.aborted));
    await page.evaluate(code=>{window.delayedChild=null;window.releaseLink(code);},denial);
    assert.equal(await reportToggle(from).getAttribute('aria-expanded'),'false');
    assert.equal(await page.getByText('child-'+from+' exam',{exact:true}).count(),0);
    assert.equal(await print.count(),to?1:0);
    if(to){
     assert.ok(await page.getByText('child-'+to+' exam',{exact:true}).isVisible());
     await reportToggle(to).click();
    }
   }
   const fees=school=>page.locator('[aria-controls="family-fees-child-'+school+'"]');
   const view=school=>page.getByRole('button',{name:'View receipt child-'+school,exact:true});
   await page.evaluate(()=>{window.delayStatement=true;});
   await fees('North').click();
   await page.waitForFunction(()=>!!window.finishStatement);
   await fees('North').click({timeout:3000});
   await page.evaluate(()=>{window.delayStatement=false;window.finishStatement();});
   assert.equal(await view('North').count(),0);
   for(const mode of ['jump','open','close']){
    await fees('North').click();
    await page.evaluate(()=>{window.delayReceipt=true;window.finishReceipt=null;});
    await view('North').click();
    await page.waitForFunction(()=>!!window.finishReceipt);
    if(mode==='jump')await jump.selectOption({label:'South · '+'LongName'.repeat(12)});
    if(mode==='close')await fees('North').click();
    if(mode==='open'){
     await fees('South').click();
     await page.evaluate(()=>{window.delayReceipt=false;});
     await view('South').click();
     await page.getByText('Receipt child-South',{exact:true}).waitFor();
    }
    await page.evaluate(mode=>window.finishReceipt(mode==='open'?404:0),mode);
    assert.equal(await fees('North').getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('#family-fees-child-North').textContent(),'');
    if(mode==='open'){
     await page.getByText('Receipt child-South',{exact:true}).waitFor({timeout:3000});
     await fees('South').click();
    }
    if(mode==='jump')assert.ok(await page.evaluate(()=>document.activeElement.innerText.includes('South')));
   }
   // The fake reader deliberately ignores cancellation and settles out of order.
   await page.evaluate(()=>{window.prints=[];window.print=()=>{
    window.prints.push(document.querySelector('[data-print-scope]').innerText);
    window.dispatchEvent(new Event('afterprint'));
   };});
   const printReceipt=page.getByRole('button',{name:'Print or save as PDF',exact:true});
   for(const school of ['North','South']){
    const sibling=school==='North'?'South':'North';
    await fees(school).click();
    await page.evaluate(()=>{window.delayReceipt=true;window.finishReceipt=null;});
    await view(school).click();
    await page.waitForFunction(()=>!!window.finishReceipt);
    await page.evaluate(()=>{window.oldRead=window.finishReceipt;window.finishReceipt=null;});
    await view(school+'-2').click();
    await page.waitForFunction(()=>!!window.finishReceipt);
    await page.evaluate(()=>{window.delayReceipt=false;});
    await view(school).click({timeout:3000});
    await page.getByText('Receipt child-'+school,{exact:true}).waitFor();
    await page.evaluate(()=>{window.finishReceipt(404);window.oldRead();});
    assert.equal(await page.getByText('Receipt child-'+school,{exact:true}).count(),1);
    await page.evaluate(()=>{window.delayReceipt=true;window.finishReceipt=null;});
    await printReceipt.click();
    await page.waitForFunction(()=>!!window.finishReceipt);
    await fees(sibling).click();
    await page.evaluate(()=>{window.delayReceipt=false;});
    await view(sibling).click();
    await page.getByText('Receipt child-'+sibling,{exact:true}).waitFor();
    await page.evaluate(()=>window.finishReceipt());
    assert.equal(await page.evaluate(()=>window.prints.length),0);
    assert.equal(await page.locator('[data-print-scope]').count(),0);
    await fees(sibling).click();
   }
   for(const school of ['North','South']){
    const panel=page.locator('#family-notices-child-'+school);
    await page.locator('[aria-controls="family-notices-child-'+school+'"]').click();
    await panel.getByLabel('Notice type').selectOption('academic');
    await panel.getByText('academic',{exact:true}).first().waitFor();
    for(const offset of [50,100]){
     await panel.getByRole('button',{name:'Older notices'}).click();
     await panel.getByText('child-'+school+' '+offset,{exact:true}).waitFor();
    }
    await panel.getByRole('button',{name:'Latest notices'}).click();
    await panel.getByText('child-'+school+' 0',{exact:true}).waitFor();
    assert.equal(await panel.getByLabel('Notice type').inputValue(),'academic');
   }
   await page.evaluate(()=>{
    window.disposeFamily();
    window.disposeFamily=window.mountTestFamily('second');
   });
   await trip.waitFor();
   assert.equal(await page.getByRole('button',{name:'Hide school notices'}).count(),0);
   assert.equal(await page.getByLabel('Notice type').inputValue(),'');
   assert.equal(await page.evaluate(()=>JSON.stringify(history.state).includes('first')),false);
   // A session denial applies across siblings, even after the first request was cancelled.
   const from=label==='phone'?'South':'North',to=from==='North'?'South':'North';
   await reportToggle(from).click();
   await page.getByText('child-'+from+' exam',{exact:true}).waitFor();
   await page.evaluate(id=>{window.holdSibling=id;window.finishSibling=null;},'child-'+from);
   await report.getByRole('button',{name:'Check for updates'}).click();
   await page.waitForFunction(()=>!!window.finishSibling);
   await reportToggle(to).click();
   await page.getByText('child-'+to+' exam',{exact:true}).waitFor();
   await page.evaluate(()=>{window.holdSibling=null;window.finishSibling(401);});
   await page.getByText('Your session ended. Sign in again.',{exact:true}).waitFor();
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   assert.equal(await report.count(),0);
   assert.equal(await jump.count(),0);
   assert.equal(await page.evaluate(()=>window.endCount),1);
   await page.evaluate(()=>{
    window.disposeFamily();window.familyEnded=false;
    window.disposeFamily=window.mountTestFamily('third');
   });
   await trip.waitFor();
   await page.evaluate(()=>{window.familyMode='empty';document.dispatchEvent(new Event('visibilitychange'));});await page.getByRole('heading',{name:'No children available',exact:true}).waitFor();
   assert.equal(await jump.count(),0);
   await page.screenshot({path:`planning/brain/ui-audit-2026-10-28/family-empty-${label}.png`,fullPage:true});
   await page.evaluate(()=>{window.familyMode='expired';});await page.getByRole('button',{name:'Refresh children',exact:true}).click();await page.waitForFunction(()=>window.familyEnded===true);
   await page.evaluate(()=>window.disposeFamily());assert.equal(await page.locator('#family-test').textContent(),'');await page.close();
  }
 }finally{await browser?.close();web.kill();await f.close();}
});
