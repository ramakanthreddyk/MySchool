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
    const {mountFamilyPortal}=await import('/family-portal.js');const root=document.createElement('section');root.id='family-test';document.body.append(root);
    window.familyMode='success';
    /** Offer one more page so the same visible control covers cursor handling and access expiry. */
    const history=(first,second)=>async(_tenant,_child,{cursor,limit})=>{
     if(window.familyMode==='archive'){
      const offset=Number(cursor||0);
      if(offset===1000&&window.holdReport)await new Promise(resolve=>{window.resumeReport=resolve;});
      if(offset===1200&&window.failReport){window.failReport=false;throw{status:503};}
      const items=Array.from({length:Math.min(limit,3101-offset)},(_,i)=>{
       const n=offset+i,day=!first.code&&Math.abs(n-2850)<=1?2850:n;
       const date=new Date(Date.UTC(2026,9,1-day)).toISOString().slice(0,10);
       return first.code?{local_date:date,code:'present'}:{...first,title:'Archived exam '+n,assessed_on:date};
      });
      return{items,next_cursor:offset+limit<3101?String(offset+limit):null};
     }
     if(cursor&&window.familyMode==='history-denied')throw{status:403};
     if(window.familyMode==='long'){
      const offset=Number(cursor||0);
      if(offset===650)await new Promise(resolve=>{window.resumeHistory=resolve;});
      if(window.failOlder&&offset===600){window.failOlder=false;throw{status:503};}
      const items=Array.from({length:Math.min(50,721-offset)},(_,i)=>{
       const n=offset+i,date=new Date(Date.UTC(2026,9,1-n)).toISOString().slice(0,10);
       return first.code?{local_date:date,code:n%2?'late':'absent'}:{...first,title:'Exam '+n,assessed_on:date,subject:n%2?'Science':'Mathematics'};
      });
      return{items,next_cursor:offset<700?String(offset+50):null};
     }
     return{items:[cursor?second:first],next_cursor:cursor?null:'second-page'};
    };
    const result={assessed_on:'2026-10-01',subject:'Mathematics',title:'Class 6 Quarterly Exam',max_mark:'100.00',mark:null,absent:false,grade_label:'A1',remark:null,published_at:'2026-10-02T09:00:00.000Z'};
    window.disposeFamily=mountFamilyPortal({root,tenantId:'fixture',permissions:new Set(['portal.attendance','portal.results']),isCurrent:()=>true,onSessionEnded:()=>{window.familyEnded=true;},client:{
     portalChildren:async()=>{if(window.familyMode==='denied')throw{status:403};if(window.familyMode==='expired')throw{status:401};if(window.familyMode==='empty')return{items:[],next_cursor:null};return{items:[{id:'synthetic-child',display_name:'Synthetic family child',school_id:'synthetic-school'}],next_cursor:null};},
     portalChildOverview:async()=>({child:{display_name:'Synthetic family child',school_name:'Demo school'}}),
     portalResults:history(result,{...result,title:'Earlier fixture result',mark:'25.00'}),
     portalAttendance:history({local_date:'2026-10-01',code:'absent'},{local_date:'2026-09-30',code:'late'})
    }});
   });
   await page.getByRole('heading',{name:'Synthetic family child',exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.getByRole('button',{name:'View published results',exact:true}).click();await page.getByRole('heading',{name:'Published results',exact:true}).waitFor();
    const resultsText=await page.locator('#family-test').innerText();
    assert.equal(resultsText.includes('Class 6 Quarterly Exam'),true);
    assert.equal(resultsText.includes('A1'),true);
    assert.equal(resultsText.includes('null /'),false);
   const resultsNext=page.getByRole('button',{name:'Load older results',exact:true});
   await page.getByLabel('Subject',{exact:true}).selectOption('Mathematics');
   await resultsNext.click();
   assert.equal(await page.getByLabel('Subject',{exact:true}).inputValue(),'Mathematics');
   const results=page.getByRole('table',{name:'Published results for Synthetic family child',exact:true});
   await results.getByText('Earlier fixture result',{exact:true}).waitFor();
   assert.equal(await results.getByText('Class 6 Quarterly Exam',{exact:true}).count(),1);
   const attendanceToggle=page.getByRole('button',{name:'View attendance history',exact:true});
   const attendanceNext=page.getByRole('button',{name:'Load older attendance',exact:true});
   await attendanceToggle.click();
   await attendanceNext.click();
   const attendance=page.getByRole('table',{name:'Attendance for Synthetic family child',exact:true});
   await attendance.getByText('late',{exact:true}).waitFor();
   assert.equal(await attendance.getByText('absent',{exact:true}).count(),1);
   await page.getByLabel('Attendance status').selectOption('absent');
   assert.equal(await attendance.getByText('late',{exact:true}).count(),0);
   await page.getByText('1 of 2 loaded · 1 absent').waitFor();
   await page.getByRole('button',{name:'Hide attendance history',exact:true}).click();
   await attendanceToggle.click();
   await page.evaluate(()=>{window.familyMode='long';});
   await page.getByRole('button',{name:'Refresh children'}).click();
   await attendanceToggle.click();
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
    await page.evaluate(()=>{window.failOlder=true;});
    const searchOlder=page.getByRole('button',{name:'Search older dates'});
    await searchOlder.click();
    await page.getByText('Older records could not be loaded. Your filters are kept. Try again.').waitFor();
    assert.equal(await page.getByLabel(filter,{exact:true}).inputValue(),value);
    await searchOlder.click();
    await page.getByText('All records for these dates are loaded.').waitFor();
    await historyTable.getByText('2025-02-08',{exact:true}).waitFor();
    assert.equal(await historyTable.locator('tbody tr').count(),2);
    await page.getByLabel(domain+' from').fill('2026-07-01');
    await page.getByText('Choose a start date on or before the end date.').waitFor();
    await page.getByRole('button',{name:'Reset '+domain.toLowerCase()+' filters'}).click();
    const pager=page.getByRole('navigation',{name:domain+' pages'});
    await pager.getByText('Page 1 of 33').waitFor();
    await page.getByLabel(domain+' page',{exact:true}).selectOption('30');
    await older.click();
    await page.waitForFunction(()=>typeof window.resumeHistory==='function');
    await page.getByRole('button',{name:'Stop loading'}).click();
    await page.evaluate(()=>{window.resumeHistory();delete window.resumeHistory;});
    await pager.getByText('Page 31 of 35').waitFor();
    await older.click();
    await pager.getByText('Page 31 of 37').waitFor();
    await page.getByLabel(domain+' page',{exact:true}).selectOption('36');
    assert.equal(await historyTable.locator('tbody tr').count(),1);
    await pager.getByRole('button',{name:'Previous'}).click();
    assert.equal(await historyTable.locator('tbody tr').count(),20);
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByRole('button',{name:'Hide attendance history'}).click();
   await attendanceToggle.click();
   await page.evaluate(()=>{window.familyMode='archive';});
   await page.getByRole('button',{name:'Refresh children'}).click();
   for(const [domain,toggle,historyTable,count] of [
    ['Attendance',attendanceToggle,attendance,1],
    ['Results',page.getByRole('button',{name:'View published results'}),results,3]
   ]){
    await toggle.click();
    await page.getByLabel(domain+' from').fill('2018-12-12');
    await page.getByLabel(domain+' to').fill('2018-12-12');
    await page.getByRole('button',{name:'Search older dates'}).click();
    assert.equal(await historyTable.locator('tbody tr').count(),count);
    await page.getByRole('button',{name:'Reset '+domain.toLowerCase()+' filters'}).click();
    await page.getByRole('button',{name:'Load older '+domain.toLowerCase()}).click();
    await page.getByLabel(domain+' page',{exact:true}).selectOption('155');
    assert.equal(await historyTable.locator('tbody tr').count(),1);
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
   await report.getByLabel('Report page').selectOption('3100');
   await report.getByText('Archived exam 3100',{exact:true}).waitFor();
   assert.equal(await report.locator('tbody tr').count(),1);
   await page.evaluate(()=>{window.print=()=>{
    const exams=document.querySelectorAll('[data-print-scope] tbody tr');
    window.completeReport=exams.length===3101&&Array.from(exams).every((row,index)=>row.cells[2].textContent==='Archived exam '+index);
    window.dispatchEvent(new Event('afterprint'));
   };});
   await print.click();
   assert.equal(await page.evaluate(()=>window.completeReport),true);
   assert.equal(await page.locator('.family-print-sheet').count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByRole('button',{name:'Hide attendance history'}).click();
   await attendanceToggle.click();
   await page.evaluate(()=>{window.familyMode='history-denied';});
   await attendanceNext.click();
   await page.getByText('Your family access changed. Contact the school if you need help.',{exact:true}).waitFor();
   assert.equal(await results.count(),0);
   assert.equal(await attendance.count(),0);
   assert.equal(await report.count(),0);
    await page.evaluate(()=>{window.familyMode='denied';window.dispatchEvent(new Event('focus'));});await page.getByText('Your family access changed. Contact the school if you need help.',{exact:true}).waitFor();assert.equal(await page.getByText('Synthetic family child',{exact:true}).count(),0);
   await page.evaluate(()=>{window.familyMode='empty';});await page.getByRole('button',{name:'Refresh children',exact:true}).click();await page.getByRole('heading',{name:'No children available',exact:true}).waitFor();
   await page.screenshot({path:`planning/brain/ui-audit-2026-10-28/family-empty-${label}.png`,fullPage:true});
   await page.evaluate(()=>{window.familyMode='expired';});await page.getByRole('button',{name:'Refresh children',exact:true}).click();await page.waitForFunction(()=>window.familyEnded===true);
   await page.evaluate(()=>window.disposeFamily());assert.equal(await page.locator('#family-test').textContent(),'');await page.close();
  }
 }finally{await browser?.close();web.kill();await f.close();}
});
