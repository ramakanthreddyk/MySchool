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
    const history=(first,second)=>async(_tenant,_child,{cursor})=>{
     if(cursor&&window.familyMode==='history-denied')throw{status:403};
     return{items:[cursor?second:first],next_cursor:cursor?null:'second-page'};
    };
    const result={assessed_on:'2026-10-01',subject:'Mathematics',title:'Class 6 Quarterly Exam',max_mark:'100.00',mark:null,absent:false,grade_label:'A1',remark:null,published_at:'2026-10-02T09:00:00.000Z'};
    window.disposeFamily=mountFamilyPortal({root,tenantId:'fixture',permissions:new Set(['portal.attendance','portal.results']),isCurrent:()=>true,onSessionEnded:()=>{window.familyEnded=true;},client:{
     portalChildren:async()=>{if(window.familyMode==='denied')throw{status:403};if(window.familyMode==='expired')throw{status:401};if(window.familyMode==='empty')return{items:[],next_cursor:null};return{items:[{id:'synthetic-child',display_name:'Synthetic family child',school_id:'synthetic-school'}],next_cursor:null};},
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
   const resultsNext=page.getByRole('navigation',{name:'Results pages',exact:true}).getByRole('button',{name:'Next',exact:true});
   await resultsNext.click();
   const results=page.getByRole('table',{name:'Published results for Synthetic family child',exact:true});
   await results.getByText('Earlier fixture result',{exact:true}).waitFor();
   assert.equal(await results.getByText('Class 6 Quarterly Exam',{exact:true}).count(),1);
   const attendanceToggle=page.getByRole('button',{name:'View attendance history',exact:true});
   const attendanceNext=page.getByRole('navigation',{name:'Attendance pages',exact:true}).getByRole('button',{name:'Next',exact:true});
   await attendanceToggle.click();
   await attendanceNext.click();
   const attendance=page.getByRole('table',{name:'Attendance for Synthetic family child',exact:true});
   await attendance.getByText('late',{exact:true}).waitFor();
   assert.equal(await attendance.getByText('absent',{exact:true}).count(),1);
   await page.getByRole('button',{name:'Hide attendance history',exact:true}).click();
   await attendanceToggle.click();
   await page.evaluate(()=>{window.familyMode='history-denied';});
   await attendanceNext.click();
   await page.getByText('Your family access changed. Contact the school if you need help.',{exact:true}).waitFor();
   assert.equal(await results.count(),0);
   assert.equal(await attendance.count(),0);
    await page.evaluate(()=>{window.familyMode='denied';window.dispatchEvent(new Event('focus'));});await page.getByText('Your family access changed. Contact the school if you need help.',{exact:true}).waitFor();assert.equal(await page.getByText('Synthetic family child',{exact:true}).count(),0);
   await page.evaluate(()=>{window.familyMode='empty';});await page.getByRole('button',{name:'Refresh children',exact:true}).click();await page.getByRole('heading',{name:'No children available',exact:true}).waitFor();
   await page.screenshot({path:`planning/brain/ui-audit-2026-10-28/family-empty-${label}.png`,fullPage:true});
   await page.evaluate(()=>{window.familyMode='expired';});await page.getByRole('button',{name:'Refresh children',exact:true}).click();await page.waitForFunction(()=>window.familyEnded===true);
   await page.evaluate(()=>window.disposeFamily());assert.equal(await page.locator('#family-test').textContent(),'');await page.close();
  }
 }finally{await browser?.close();web.kill();await f.close();}
});
