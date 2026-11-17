import {waitForWeb} from '../helpers/web-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {seedActivation} from '../helpers/activation-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const value=s.address().port;await new Promise(r=>s.close(r));return value;}
async function openSetup(page,origin){
 const setupNav=page.getByRole('button',{name:'School setup',exact:true});
 if(await setupNav.count()){await setupNav.click();return;}
 const setupQuick=page.getByRole('button',{name:'Open school setup',exact:true});
 if(await setupQuick.count()){await setupQuick.click();return;}
 await page.goto(`${origin}/tenants/${tenantA}/admin/schools`);
 await page.getByRole('heading',{name:'School workspace',exact:true}).waitFor();
}
test('Desktop/phone activation: retained conflict draft, immediate school/year activation, refresh and logout',async()=>{
 for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
  const webPort=await port(),origin='http://127.0.0.1:'+webPort,f=await fixture({webOrigin:origin,strongAcrValues:['urn:fixture:strong']}),seed=await seedActivation(f);await browserSetupPrerequisites(f);
  const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(webPort),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});let browser;
  try{
   await waitForWeb(web,origin,f.base);
   browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});const page=await browser.newPage({viewport,hasTouch:label==='phone'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())},{overrides:{acr:'urn:fixture:strong',auth_time:Math.floor(Date.now()/1000)}})},body:''}));
   await page.route('https://fixture.example.test/issuer/logout*',route=>route.fulfill({status:302,headers:{Location:origin+'/'},body:''}));
   await page.goto(origin+'/select-tenant');await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();await page.locator('#tenants button').waitFor();await page.locator('#tenants button').click();
   await openSetup(page,origin);
   const schoolsNav=page.getByRole('button',{name:'Schools',exact:true});
   if(await schoolsNav.count()){
    await schoolsNav.click();await page.getByRole('button',{name:'Activate Activation school',exact:true}).click();await page.getByLabel('Reason for activation').fill('Approved browser activation');
    await f.admin(db=>db.query('UPDATE app.schools SET version=version+1 WHERE id=$1',[seed.school]));await page.getByRole('button',{name:'Confirm activation',exact:true}).click();await page.getByRole('button',{name:'Reload current record',exact:true}).waitFor({state:'visible'});assert.equal(await page.getByLabel('Reason for activation').inputValue(),'Approved browser activation');
    await page.getByRole('button',{name:'Reload current record',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]')?.textContent.includes('Current version loaded'));await page.getByRole('button',{name:'Confirm activation',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]')?.textContent.includes('Activation completed'));
    assert.equal(await page.getByRole('button',{name:'Activate Activation school',exact:true}).count(),0);
   }
   await page.getByRole('button',{name:'Academic years — Activation school',exact:true}).click();await page.getByRole('button',{name:'Activate Activation year',exact:true}).click();await page.getByLabel('Reason for activation').fill('Approved academic calendar');await page.getByRole('button',{name:'Confirm activation',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]')?.textContent.includes('Activation completed'));
   await page.reload();await page.getByRole('button',{name:'View Activation year',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Activate Activation year',exact:true}).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);fs.mkdirSync('planning/brain/evidence',{recursive:true});await page.screenshot({path:'planning/brain/evidence/activation-'+label+'.png',fullPage:true});
   if(!await page.locator('#account-menu').evaluate(el=>el.open))await page.locator('#account-link').click();await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#setup').isVisible(),false);assert.deepEqual(errors,[]);
  }finally{if(browser)await browser.close();web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));await f.close();}
 }
});
