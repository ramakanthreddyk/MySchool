import {waitForWeb} from '../helpers/web-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import {chromium} from 'playwright-core';
import {fixture,tenantA,tenantB} from '../helpers/auth-fixture.mjs';
import {seedCalendar} from '../helpers/calendar-api-fixture.mjs';
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
test('Calendar desktop/phone: parent selectors, typed forms, validation/conflict drafts, refresh and logout',async()=>{
 const port=await freePort(),origin='http://127.0.0.1:'+port,f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong']}),seed=await seedCalendar(f);let browser;
 await browserSetupPrerequisites(f);const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
 try{
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});fs.mkdirSync('planning/brain/evidence',{recursive:true});
  for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
   const startYear=label==='desktop'?2090:2092,yearLabel=String(startYear)+'–'+String(startYear+1);
   const context=await browser.newContext({viewport,hasTouch:label==='phone'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())},{overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}})},body:''}));
   await page.route('https://fixture.example.test/issuer/logout*',route=>route.fulfill({status:302,headers:{Location:origin+'/'},body:''}));
   await page.goto(origin+'/select-tenant');await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();try{await page.locator('#tenants button').waitFor();}catch(error){throw Error('Calendar fixture login: '+await page.locator('body').innerText(),{cause:error});}await page.locator('#tenants button').click();
   await page.goto(origin+'/tenants/'+tenantA+'/schools/'+seed.schools[tenantA]+'/academic-years');await page.getByRole('button',{name:'Create academic year',exact:true}).click();
   await page.getByLabel('Academic year',{exact:true}).fill(yearLabel);await page.getByLabel('Starts on').fill(startYear+'-09-01');await page.getByLabel('Ends on').fill((startYear+1)+'-06-30');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'View '+yearLabel,exact:true}).waitFor();
   const year=await f.admin(async db=>(await db.query('SELECT id FROM app.academic_years WHERE label=$1',[yearLabel])).rows[0].id);
   await page.getByRole('button',{name:'Add term to '+yearLabel,exact:true}).click();
   const termForm=page.getByRole('form',{name:'Create term',exact:true});
   await termForm.waitFor();
   await page.reload();
   await termForm.waitFor({timeout:5000});
   assert.equal(new URL(page.url()).searchParams.get('academic_year_id'),year);
   await page.goto(origin+'/tenants/'+tenantA+'/schools/'+seed.schools[tenantA]+'/terms?academic_year_id='+year);
   if(label==='desktop'){let fail=true;await page.route(f.base+'/api/v1/tenants/'+tenantA+'/academic-years?*',route=>{if(fail){fail=false;return route.fulfill({status:503,contentType:'application/json',body:'{"code":"UNAVAILABLE"}'});}return route.continue();});}
   await page.getByRole('button',{name:'Create term',exact:true}).click();
   if(label==='desktop'){await page.getByRole('button',{name:'Retry form',exact:true}).click();await page.unroute(f.base+'/api/v1/tenants/'+tenantA+'/academic-years?*');}
   await page.getByLabel('Name',{exact:true}).fill('Autumn '+label);await page.getByLabel('Starts on').fill(startYear+'-08-01');await page.getByLabel('Ends on').fill(startYear+'-12-31');await page.getByRole('button',{name:'Save',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#setup [role=status]').textContent.includes('Some values are invalid'));assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),'Autumn '+label);await page.getByLabel('Starts on').fill(startYear+'-09-01');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Autumn '+label,exact:true}).waitFor();
   const term=await f.admin(async db=>(await db.query('SELECT id FROM app.terms WHERE academic_year_id=$1',[year])).rows[0].id);
   await page.getByRole('button',{name:'Edit Autumn '+label,exact:true}).click();await page.getByLabel('Name',{exact:true}).fill('Autumn edited '+label);await f.admin(db=>db.query('UPDATE app.terms SET version=version+1 WHERE id=$1',[term]));await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Reload current record'}).waitFor({state:'visible'});assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),'Autumn edited '+label);await page.getByRole('button',{name:'Reload current record'}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]').textContent.includes('Current version loaded'));await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Autumn edited '+label,exact:true}).waitFor();
   await page.goto(origin+'/tenants/'+tenantA+'/schools/'+seed.schools[tenantA]+'/campus-accounting-assignments');await page.getByRole('button',{name:'Add assignment',exact:true}).click();await page.getByLabel('Campus',{exact:true}).selectOption(seed.campus);await page.getByLabel('Accounting entity',{exact:true}).selectOption(seed.entity);await page.getByLabel('Charge category').fill('tuition-'+label);await page.getByLabel('Starts on').fill('2090-01-01');await page.getByLabel('Ends on').fill('2090-06-30');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit tuition-'+label,exact:true}).waitFor();
   await page.getByRole('button',{name:'Edit tuition-'+label,exact:true}).click();assert.equal(await page.getByLabel('Campus',{exact:true}).isDisabled(),true);assert.equal(await page.getByLabel('Charge category').getAttribute('readonly'),'');await page.getByLabel('Ends on').fill('2090-07-31');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit tuition-'+label,exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:'planning/brain/evidence/calendar-'+label+'.png',fullPage:true});await page.reload();await page.getByRole('button',{name:'Edit tuition-'+label,exact:true}).waitFor();
   await page.goto(origin+'/tenants/'+tenantB+'/schools/'+seed.schools[tenantB]+'/terms');await page.waitForFunction(()=>document.querySelector('#selection').textContent.includes('No current access'));assert.equal(await page.locator('#setup').isVisible(),false);
   await page.goto(origin+'/tenants/'+tenantA+'/schools/'+seed.schools[tenantA]+'/terms');await page.getByRole('button',{name:'Edit Autumn edited '+label,exact:true}).waitFor();
   if(label==='phone'){
    await f.admin(db=>db.query('UPDATE app.sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[f.user]));await page.getByRole('button',{name:'Create term',exact:true}).click();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#setup').isVisible(),false);assert.equal((await page.locator('#account').textContent()).includes('Your session ended'),true);
    await page.locator('#login').click();await page.getByRole('button',{name:'Edit Autumn edited '+label,exact:true}).waitFor();
   }
   if(!await page.locator('#account-menu').evaluate(el=>el.open))await page.locator('#account-link').click();await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#setup').isVisible(),false);assert.deepEqual(errors,[]);await context.close();
  }
 }finally{if(browser)await browser.close();web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));await f.close();}
});
