import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {seedSetup} from './helpers/setup-fixture.mjs';
import {waitForWeb} from './helpers/web-fixture.mjs';

test('inspect isolated setup workspace after provider login',async()=>{
 const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
 const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
 const origin='http://127.0.0.1:'+port,f=await fixture({webOrigin:origin});
 await seedSetup(f);
 const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
 let browser;
 try{
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  await mkdir('planning/brain/ui-audit-2026-10-28',{recursive:true});
  for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
   const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())})},body:''}));
   await page.goto(origin+'/tenants/'+tenantA+'/admin/schools');
   await page.locator('#login').click();
   await page.getByRole('button',{name:'Schools',exact:true}).waitFor();
   assert.equal(new URL(page.url()).pathname,'/tenants/'+tenantA+'/admin/schools');
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('myschool.pendingRoute')),null);
   if(label==='phone'){
    assert.equal(await page.locator('.workspace-sidebar').evaluate(el=>getComputedStyle(el).position),'fixed');
    assert.notEqual(await page.locator('.workspace-sidebar').evaluate(el=>getComputedStyle(el).transform),'none');
    assert.equal(await page.locator('.workspace-mobile-bar').isVisible(),true);
    await page.getByRole('button',{name:'Open navigation',exact:true}).click();
    assert.equal(await page.locator('.workspace-nav').isVisible(),true);
    await page.getByRole('button',{name:'Close navigation',exact:true}).click();
   }
   assert.equal(await page.locator('#setup > .ui-page-header').first().isHidden(),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.screenshot({path:`planning/brain/ui-audit-2026-10-28/setup-fixed-${label}.png`,fullPage:true});
   console.log(label,JSON.stringify({path:new URL(page.url()).pathname,account:await page.locator('#account').innerText(),setupHidden:await page.locator('#setup').isHidden(),setupText:await page.locator('#setup').innerText(),errors}));
   assert.deepEqual(errors,[]);
   await page.goto(origin+'/select-tenant');
   await page.evaluate(()=>sessionStorage.setItem('myschool.pendingRoute','//evil.example/path'));
   await page.reload();await page.getByRole('button',{name:'Tenant A',exact:true}).waitFor();
   assert.equal(new URL(page.url()).pathname,'/select-tenant');
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('myschool.pendingRoute')),null);
   await page.evaluate(path=>sessionStorage.setItem('myschool.pendingRoute',path),'/tenants/'+tenantB+'/admin/schools');
   await page.reload();await page.getByText('No current access to this organisation.',{exact:true}).waitFor();
   assert.equal(await page.locator('#setup').isHidden(),true);
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('myschool.pendingRoute')),null);
   await page.close();
  }
 }finally{await browser?.close();web.kill();if(web.exitCode===null)await new Promise(resolve=>web.once('exit',resolve));await f.close();}
});
