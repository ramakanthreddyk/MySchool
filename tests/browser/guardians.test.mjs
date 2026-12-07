import {waitForWeb} from '../helpers/web-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {seedGuardians} from '../helpers/guardian-fixture.mjs';
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const value=s.address().port;await new Promise(r=>s.close(r));return value;}
test('Desktop/phone guardian collection: contacts, lost response, conflict, guarded routes and private draft revocation',async()=>{
 for(const [label,viewport]of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
  const webPort=await port(),origin='http://127.0.0.1:'+webPort,f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong']}),seed=await seedGuardians(f);
  await browserSetupPrerequisites(f);const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(webPort),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});let browser;
  try{
   await waitForWeb(web,origin,f.base);
   browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});const page=await browser.newPage({viewport,hasTouch:label==='phone'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())},{overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}})},body:''}));
   await page.route('https://fixture.example.test/issuer/logout*',route=>route.fulfill({status:302,headers:{Location:origin+'/'},body:''}));
   await page.goto(origin+'/select-tenant');await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();try{await page.locator('#tenants button').waitFor();}catch(error){throw Error('Guardian fixture login: '+await page.locator('body').innerText(),{cause:error});}await page.locator('#tenants button').click();
   if(label==='phone')await page.getByRole('button',{name:'Open navigation',exact:true}).click();await page.getByRole('button',{name:'Parents & guardians',exact:true}).click();await page.getByRole('button',{name:'Create guardian',exact:true}).click();await page.getByLabel('Full name',{exact:true}).waitFor();assert.ok(page.url().endsWith('/admin/guardians/new'));
   await page.getByLabel('Full name',{exact:true}).fill('Browser guardian '+label);await page.getByLabel('Preferred language',{exact:true}).selectOption('en');await page.getByRole('button',{name:'Add contact',exact:true}).click();
   const firstContact=page.getByLabel('Contact value 1',{exact:true});
   await firstContact.fill('invalid-address');
   await page.getByText('Enter an email address such as name@example.com.',{exact:true}).waitFor();
   await page.getByLabel('Contact kind 1',{exact:true}).selectOption('phone');
   await firstContact.fill('1234567890');
   await page.getByText('Enter a phone number with its country code, such as +491234567890.',{exact:true}).waitFor();
   await page.getByLabel('Contact kind 1',{exact:true}).selectOption('email');
   await firstContact.fill(label+'@EXAMPLE.TEST');await page.getByLabel('Primary contact 1',{exact:true}).check();
   await page.getByRole('button',{name:'Add contact',exact:true}).click();
   await page.getByLabel('Contact value 2',{exact:true}).fill(label+'@example.test');
   await page.getByText('This contact already exists for this purpose.',{exact:true}).waitFor();
   await page.getByLabel('Contact value 2',{exact:true}).fill('second@example.test');
   await page.getByLabel('Primary contact 2',{exact:true}).check();
   await page.getByText('Only one contact of this kind can be primary for this purpose.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Remove contact 2',exact:true}).click();
   assert.equal(await page.getByRole('button',{name:'Verify contact',exact:true}).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   if(label==='desktop'){
    let lost=true;await page.route(f.base+'/api/v1/tenants/'+tenantA+'/guardians',async route=>{if(route.request().method()==='POST'&&lost){lost=false;await route.fetch();return route.abort('failed');}return route.continue();});await page.getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]')?.textContent.includes('Save could not be confirmed'));assert.equal(await page.getByLabel('Contact value 1',{exact:true}).inputValue(),label+'@EXAMPLE.TEST');
   }
   await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Browser guardian '+label,exact:true}).waitFor();
   const id=await f.admin(async db=>{const rows=(await db.query('SELECT id FROM app.guardians WHERE legal_name=$1',['Browser guardian '+label])).rows;assert.equal(rows.length,1);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_contacts')).rows[0].n,1);return rows[0].id;});
   await page.getByRole('button',{name:'Edit Browser guardian '+label,exact:true}).click();await page.getByLabel('Full name',{exact:true}).fill('Edited guardian '+label);assert.equal(await page.getByLabel('Contact visibility',{exact:true}).isDisabled(),true);
   await f.admin(db=>db.query('UPDATE app.guardians SET version=version+1 WHERE id=$1',[id]));await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Reload current record',exact:true}).waitFor({state:'visible'});assert.equal(await page.getByLabel('Full name',{exact:true}).inputValue(),'Edited guardian '+label);await page.getByRole('button',{name:'Reload current record',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]')?.textContent.includes('Current version loaded'));await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'View Edited guardian '+label,exact:true}).waitFor();
   await page.getByLabel('Search records',{exact:true}).fill('no-match');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByText('No records match your filters.',{exact:true}).waitFor();await page.getByRole('button',{name:'Clear filters',exact:true}).click();await page.getByRole('button',{name:'View Edited guardian '+label,exact:true}).click();await page.getByText(label+'@example.test · email · communication · Awaiting verification',{exact:true}).waitFor();await page.reload();await page.getByRole('button',{name:'Edit record',exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal((await page.locator('#setup').textContent()).includes('Check connection'),false);fs.mkdirSync('planning/brain/evidence',{recursive:true});await page.screenshot({path:'planning/brain/evidence/guardians-'+label+'.png',fullPage:true});
   await page.goto(origin+'/tenants/'+tenantA+'/admin/guardians/'+id+'/edit');await page.getByLabel('Full name',{exact:true}).waitFor();await page.getByRole('button',{name:'Add contact',exact:true}).click();
   await page.getByLabel('Contact value 1',{exact:true}).fill(label+'@example.test');
   await page.getByText('This contact already exists for this purpose.',{exact:true}).waitFor();
   await page.getByLabel('Contact value 1',{exact:true}).fill('draft@example.test');
   await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id=(SELECT id FROM app.permissions WHERE key='guardian_contacts.view.personal')",[seed.role]));await page.getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]')?.textContent.includes('This guardian form has closed'));assert.equal(await page.locator('#setup form').count(),0);assert.equal((await page.locator('#setup').textContent()).includes('draft@example.test'),false);
   await page.goto(origin+'/tenants/'+tenantA+'/admin/guardians/'+id);await page.getByText('Restricted contact details · email · communication · Awaiting verification',{exact:true}).waitFor();assert.equal((await page.locator('#setup').textContent()).includes(label+'@example.test'),false);
   await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id=(SELECT id FROM app.permissions WHERE key='guardians.view.personal')",[seed.role]));await page.goto(origin+'/tenants/'+tenantA+'/admin/guardians');await page.getByText('Guardian record',{exact:true}).waitFor();assert.equal((await page.locator('#setup').textContent()).includes('Edited guardian '+label),false);assert.equal(await page.getByRole('button',{name:'Create guardian',exact:true}).count(),0);assert.equal(await page.getByLabel('Search records',{exact:true}).count(),0);await page.getByText('Search is unavailable with your current access.',{exact:false}).waitFor();
   if(!await page.locator('#account-menu').evaluate(el=>el.open))await page.locator('#account-link').click();await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#setup').isVisible(),false);assert.deepEqual(errors,[]);
  }finally{if(browser)await browser.close();web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));await f.close();}
 }
});
