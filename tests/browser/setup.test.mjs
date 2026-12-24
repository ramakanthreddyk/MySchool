import {routeFixtureLogin} from '../helpers/auth-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {chromium} from 'playwright-core';
import {fixture,tenantA,tenantB} from '../helpers/auth-fixture.mjs';
import {seedSetup,setupBinding,assignModuleProfile} from '../helpers/setup-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
test('Organisation Admin creates and reloads a school subject',async()=>{
 const port=await freePort(),origin='http://127.0.0.1:'+port,f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong']});let browser,web;
 try{
  const seed=await seedSetup(f);await assignModuleProfile(f,'core');
  const school=await f.admin(async db=>{
   const id=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Subject fixture school','SUB','active','en','UTC') RETURNING id",[tenantA])).rows[0].id;
   for(const action of ['list','view','create','edit']){
    await db.query("INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES ($1,'F04',$2,'internal',false) ON CONFLICT (key) DO NOTHING",['subjects.'+action,action]);
    const cap=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,'F04',$2,false,$3) ON CONFLICT (key) DO UPDATE SET module='F04' RETURNING id",['academic-structure.subjects.'+action,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
    await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,seed.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);
   }return id;
  });
  await setupBinding(f,{keys:['subjects.list','subjects.view','subjects.create','subjects.edit'],kind:'school',school});
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});const page=await browser.newPage();
  await routeFixtureLogin(page,f,()=>({overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}}));
  await page.goto(origin+'/tenants/'+tenantA+'/schools/'+school+'/subjects');await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();
  await page.getByRole('button',{name:'Create subject',exact:true}).click({timeout:15000});await page.getByLabel('Name',{exact:true}).fill('Fixture mathematics');await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.getByRole('button',{name:'Edit Fixture mathematics',exact:true}).waitFor();await page.reload();await page.getByRole('button',{name:'Edit Fixture mathematics',exact:true}).waitFor();
  await page.getByRole('button',{name:'Edit Fixture mathematics',exact:true}).click();await page.getByLabel('Name',{exact:true}).fill('Fixture maths');await page.getByLabel('Status',{exact:true}).selectOption('retired');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Fixture maths',exact:true}).waitFor();
  await page.getByRole('button',{name:'Edit Fixture maths',exact:true}).click();await page.getByLabel('Status',{exact:true}).selectOption('active');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Fixture maths',exact:true}).waitFor();
  await f.admin(db=>db.query(`INSERT INTO app.subjects(tenant_id,school_id,code,name,status)
   SELECT $1,$2,'ART-'||n,'Art course '||n,'active' FROM generate_series(1,28) n`,[tenantA,school]));
  const query=page.getByLabel('Search records',{exact:true});
  await query.fill('Art course');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  const pager=page.getByRole('navigation',{name:'Subjects pages'});
  await pager.getByText('Next',{exact:true}).click();
  await pager.getByText('Page 2',{exact:true}).waitFor();
  const rows=page.getByRole('table',{name:'Subjects records'}).locator('tbody tr');
  assert.equal(await rows.count(),3);
  const subject=await rows.first().locator('th').innerText();
  await page.getByRole('button',{name:'Edit '+subject,exact:true}).click();
  await page.getByLabel('Name',{exact:true}).fill(subject+' revised');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.getByRole('button',{name:'Edit '+subject+' revised',exact:true}).waitFor();
  await page.reload();
  await pager.getByText('Page 2',{exact:true}).waitFor();
  assert.equal(await query.inputValue(),'Art course');
  assert.equal(await rows.count(),3);
 }finally{if(browser)await browser.close();if(web){web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));}await f.close();}
});
test('Desktop/phone setup forms: lost-response retry, draft/version conflict, modules, deep guards and logout',async()=>{
 const port=await freePort(),origin='http://127.0.0.1:'+port,f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong']});let browser;
  const seeded=await seedSetup(f);await browserSetupPrerequisites(f);
 const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
 try{
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});fs.mkdirSync('planning/brain/evidence',{recursive:true});
  for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
   const context=await browser.newContext({viewport,hasTouch:label==='phone'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await routeFixtureLogin(page,f,()=>({overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}}));
   await page.route('https://fixture.example.test/issuer/logout*',route=>route.fulfill({status:302,headers:{Location:origin+'/'},body:''}));
   await page.goto(origin+'/tenants/'+tenantA+'/admin/schools');await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();await page.getByRole('button',{name:'Schools',exact:true}).waitFor();await page.getByRole('button',{name:'Schools',exact:true}).click();
   try{await page.getByRole('button',{name:'Create school',exact:true}).waitFor({timeout:5000});}catch(error){throw Error('School setup unavailable: '+await page.locator('#setup').innerText()+'; page errors: '+errors.join('; '),{cause:error});}
   await page.getByRole('button',{name:'Create school',exact:true}).click();const name='Setup '+label;
   await page.getByLabel('Name',{exact:true}).fill(name);await page.getByLabel('Code',{exact:true}).fill(label.toUpperCase());await page.getByLabel('Primary language').fill('en');await page.getByLabel('Calendar timezone').fill('Invalid/Timezone');
   assert.match(await page.locator('#setup-code-hint').textContent(),/SCHOOL01/);assert.match(await page.locator('#setup-calendar_timezone-hint').textContent(),/Asia\/Kolkata/);
   await page.getByRole('button',{name:'Save',exact:true}).click();assert.equal(await page.getByLabel('Calendar timezone').getAttribute('aria-invalid'),'true');assert.match(await page.locator('#setup-calendar_timezone-error').textContent(),/time zone/i);assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),name);
   await page.getByLabel('Calendar timezone').fill('UTC');assert.equal(await page.getByLabel('Calendar timezone').getAttribute('aria-invalid'),null);
   if(label==='desktop'){
    let lost=true;const keys=[];
    await page.route(f.base+'/api/v1/tenants/'+tenantA+'/schools',async route=>{if(route.request().method()!=='POST'){await route.continue();return;}keys.push(route.request().headers()['idempotency-key']);if(lost){lost=false;const response=await route.fetch();assert.equal(response.status(),201);await route.abort('failed');}else await route.continue();});
    await page.getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]').textContent.includes('Save could not be confirmed'));
    assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),name);await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit '+name,exact:true}).waitFor();assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);await page.unroute(f.base+'/api/v1/tenants/'+tenantA+'/schools');
   }else{await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit '+name,exact:true}).waitFor();}
   const school=await f.admin(async db=>(await db.query('SELECT id FROM app.schools WHERE tenant_id=$1 AND code=$2',[tenantA,label.toUpperCase()])).rows[0].id);
   await page.getByRole('button',{name:'Edit '+name,exact:true}).click();await page.getByLabel('Name',{exact:true}).fill(name+' edited');
   await f.admin(db=>db.query('UPDATE app.schools SET name=$3,version=version+1 WHERE tenant_id=$1 AND id=$2',[tenantA,school,name+' concurrent']));
   await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Reload current record'}).waitFor({state:'visible'});assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),name+' edited');
   await page.getByRole('button',{name:'Reload current record'}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]').textContent.includes('Current version loaded'));await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit '+name+' edited',exact:true}).waitFor();
   assert.equal((await page.locator('#selection').textContent()).includes(name+' edited'),true);
   await page.getByLabel('Search records').fill('no matching school '+label);await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByText('No records match your filters.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Clear filters',exact:true}).click();await page.getByRole('button',{name:'View '+name+' edited',exact:true}).waitFor();
   await page.getByLabel('Filter by status').selectOption('active');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByText('No records match your filters.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Clear filters',exact:true}).click();await page.getByRole('button',{name:'View '+name+' edited',exact:true}).click();await page.locator('.record-details').waitFor();const details=await page.locator('.record-details').textContent();assert.match(details,/Primary languageen/);assert.doesNotMatch(details,/Version|\d{4}-\d{2}-\d{2}T/);
   assert.equal(new URL(page.url()).pathname,'/tenants/'+tenantA+'/admin/schools/'+school);await page.reload();await page.locator('.record-details').waitFor();assert.ok((await page.locator('.record-details').textContent()).includes(name+' edited'));
   await page.getByRole('button',{name:'Back to schools',exact:true}).click();await page.getByRole('button',{name:'Edit '+name+' edited',exact:true}).waitFor();
   const editedSchoolRow=page.locator('.setup-row').filter({hasText:name+' edited'});await editedSchoolRow.getByRole('button',{name:'Campuses',exact:true}).click();await page.getByRole('button',{name:'Create campus',exact:true}).click();assert.ok(new URL(page.url()).pathname.includes('/schools/'+school+'/campuses'));
   await page.getByLabel('Name',{exact:true}).fill('Campus '+label);await page.getByLabel('Address').fill('Fixture address');await page.getByLabel('Timezone',{exact:true}).fill('Invalid/Timezone');await page.getByRole('button',{name:'Save',exact:true}).click();assert.equal(await page.getByLabel('Timezone',{exact:true}).getAttribute('aria-invalid'),'true');await page.getByLabel('Timezone',{exact:true}).fill('UTC');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Campus '+label,exact:true}).waitFor();
   await page.getByRole('button',{name:'View Campus '+label,exact:true}).click();await page.locator('.record-details').waitFor();assert.doesNotMatch(await page.locator('.record-details').textContent(),/Version|\d{4}-\d{2}-\d{2}T/);await page.getByRole('button',{name:'Back to campuses',exact:true}).click();
   await page.getByRole('button',{name:'Edit Campus '+label,exact:true}).click();await page.getByLabel('Address').fill('Edited fixture address');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Campus '+label,exact:true}).waitFor();
   const campus=await f.admin(async db=>(await db.query('SELECT school_id,address FROM app.campuses WHERE tenant_id=$1 AND name=$2',[tenantA,'Campus '+label])).rows[0]);
   assert.equal(campus.school_id,school);assert.equal(campus.address,'Edited fixture address');
   await page.getByRole('button',{name:'Accounting entities',exact:true}).click();await page.getByRole('button',{name:'Create accounting entity',exact:true}).click();await page.getByLabel('Name',{exact:true}).fill('Entity '+label);await page.getByLabel('Currency').fill('USD');await page.getByLabel('Country code').fill('US');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Entity '+label,exact:true}).waitFor();
   await page.getByRole('button',{name:'View Entity '+label,exact:true}).click();await page.locator('.record-details').waitFor();assert.doesNotMatch(await page.locator('.record-details').textContent(),/Version|\d{4}-\d{2}-\d{2}T/);await page.getByRole('button',{name:'Back to accounting entities',exact:true}).click();
   await page.getByRole('button',{name:'Edit Entity '+label,exact:true}).click();assert.equal(await page.getByLabel('Currency').getAttribute('readonly'),'');await page.getByLabel('Legal identifier').fill('L-'+label);await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Entity '+label,exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:'planning/brain/evidence/setup-'+label+'.png',fullPage:true});
   await page.reload();await page.getByRole('button',{name:'Edit Entity '+label,exact:true}).waitFor();
   await page.getByRole('button',{name:'Edit Entity '+label,exact:true}).click();await page.getByLabel('Name',{exact:true}).fill('Blocked private draft');
   await f.admin(db=>db.query("UPDATE app.subscription_contracts SET status='closed' WHERE id=$1",[seeded.contract]));
   await page.getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]').textContent.includes('Current access changed'));
   assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),'Blocked private draft');
   await f.admin(async db=>{assert.equal((await db.query("SELECT count(*)::int AS n FROM app.accounting_entities WHERE name='Blocked private draft'")).rows[0].n,0);await db.query("UPDATE app.subscription_contracts SET status='active' WHERE id=$1",[seeded.contract]);});
   await page.goto(origin+'/tenants/'+tenantB+'/admin/schools/'+school);await page.waitForFunction(()=>document.querySelector('#selection').textContent.includes('No current access'));assert.equal(await page.locator('#setup').isVisible(),false);
   await page.goto(origin+'/tenants/'+tenantA+'/admin/schools/90000000-0000-0000-0000-000000000001');await page.waitForFunction(()=>document.querySelector('#setup')?.textContent.toLowerCase().includes('current access'));assert.equal(await page.locator('.record-details').count(),0);
   await page.goto(origin+'/tenants/'+tenantA+'/admin/schools');await page.getByRole('button',{name:'Edit '+name+' edited',exact:true}).waitFor();await page.getByRole('button',{name:'Create school',exact:true}).click();await page.getByLabel('Name',{exact:true}).fill('Private unsaved draft');
   if(!await page.locator('#account-menu').evaluate(el=>el.open))await page.locator('#account-link').click();await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('body').textContent().then(t=>t.includes('Private unsaved draft')),false);assert.equal(await page.locator('#setup').isVisible(),false);assert.equal(await page.evaluate(()=>localStorage.length),0);
   assert.deepEqual(errors,[]);await context.close();
  }
 }finally{if(browser)await browser.close();web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));await f.close();}
});
