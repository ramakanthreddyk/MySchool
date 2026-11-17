import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {fixture} from '../helpers/auth-fixture.mjs';
import {waitForWeb} from '../helpers/web-fixture.mjs';
async function freePort(){const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));return port;}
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
     window.familyMode='success';window.disposeFamily=mountFamilyPortal({root,tenantId:'fixture',permissions:new Set(['portal.results']),isCurrent:()=>true,onSessionEnded:()=>{window.familyEnded=true;},client:{portalChildren:async()=>{if(window.familyMode==='denied')throw{status:403};if(window.familyMode==='expired')throw{status:401};if(window.familyMode==='empty')return{items:[],next_cursor:null};return{items:[{id:'synthetic-child',display_name:'Synthetic family child',school_id:'synthetic-school'}],next_cursor:null};},portalResults:async()=>({items:[{assessed_on:'2026-10-01',subject:'Mathematics',title:'Class 6 Quarterly Exam',max_mark:'100.00',mark:null,absent:false,grade_label:'A1',remark:null,published_at:'2026-10-02T09:00:00.000Z'}],next_cursor:null})}});
   });
   await page.getByRole('heading',{name:'Synthetic family child',exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.getByRole('button',{name:'View published results',exact:true}).click();await page.getByRole('heading',{name:'Published results',exact:true}).waitFor();
    const resultsText=await page.locator('#family-test').innerText();
    assert.equal(resultsText.includes('Class 6 Quarterly Exam'),true);
    assert.equal(resultsText.includes('A1'),true);
    assert.equal(resultsText.includes('null /'),false);
    await page.evaluate(()=>{window.familyMode='denied';window.dispatchEvent(new Event('focus'));});await page.getByText('Your family access changed. Contact the school if you need help.',{exact:true}).waitFor();assert.equal(await page.getByText('Synthetic family child',{exact:true}).count(),0);
   await page.evaluate(()=>{window.familyMode='empty';});await page.getByRole('button',{name:'Refresh children',exact:true}).click();await page.getByRole('heading',{name:'No children available',exact:true}).waitFor();
   await page.screenshot({path:`planning/brain/ui-audit-2026-10-28/family-empty-${label}.png`,fullPage:true});
   await page.evaluate(()=>{window.familyMode='expired';});await page.getByRole('button',{name:'Refresh children',exact:true}).click();await page.waitForFunction(()=>window.familyEnded===true);
   await page.evaluate(()=>window.disposeFamily());assert.equal(await page.locator('#family-test').textContent(),'');await page.close();
  }
 }finally{await browser?.close();web.kill();await f.close();}
});
