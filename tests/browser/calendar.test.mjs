import {setupBinding} from '../helpers/setup-fixture.mjs';
import {capabilityKey} from '../../backend/setup/catalogue.mjs';
import {routeFixtureLogin} from '../helpers/auth-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {chromium} from 'playwright-core';
import {fixture,tenantA,tenantB} from '../helpers/auth-fixture.mjs';
import {seedCalendar} from '../helpers/calendar-api-fixture.mjs';
test('Calendar desktop/phone: parent selectors, typed forms, validation/conflict drafts, refresh and logout',async()=>{
 const port=await freePort(),origin='http://127.0.0.1:'+port,f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong']}),seed=await seedCalendar(f);let browser;
 await browserSetupPrerequisites(f);const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
 try{
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});fs.mkdirSync('planning/brain/evidence',{recursive:true});
  for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
   const startYear=label==='desktop'?2090:2092,yearLabel=String(startYear)+'–'+String(startYear+1);
   const context=await browser.newContext({viewport,hasTouch:label==='phone'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await routeFixtureLogin(page,f,()=>({overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}}));
   await page.route('https://fixture.example.test/issuer/logout*',route=>route.fulfill({status:302,headers:{Location:origin+'/'},body:''}));
   await page.goto(origin+'/select-tenant');await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();try{await page.locator('#tenants button').waitFor();}catch(error){throw Error('Calendar fixture login: '+await page.locator('body').innerText(),{cause:error});}await page.locator('#tenants button').click();
   await page.goto(origin+'/tenants/'+tenantA+'/schools/'+seed.schools[tenantA]+'/academic-years');await page.getByRole('button',{name:'Create academic year',exact:true}).click();
   await page.getByLabel('Academic year',{exact:true}).fill(yearLabel);await page.getByLabel('Starts on').fill(startYear+'-09-01');await page.getByLabel('Ends on').fill(startYear+'-08-30');
   await page.getByRole('button',{name:'Save',exact:true}).click();
   await page.getByText('End date cannot be before the start date.',{exact:true}).waitFor();
   assert.equal(await page.getByLabel('Academic year',{exact:true}).inputValue(),yearLabel);
   await page.getByLabel('Ends on').fill((startYear+1)+'-06-30');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'View '+yearLabel,exact:true}).waitFor();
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
   await page.getByText(/Term dates must be between/).waitFor();assert.equal(await page.getByLabel('Starts on').getAttribute('aria-invalid'),'true');assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),'Autumn '+label);await page.getByLabel('Starts on').fill(startYear+'-09-01');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Autumn '+label,exact:true}).waitFor();
   const term=await f.admin(async db=>(await db.query('SELECT id FROM app.terms WHERE academic_year_id=$1',[year])).rows[0].id);
   await page.getByRole('button',{name:'Edit Autumn '+label,exact:true}).click();await page.getByLabel('Name',{exact:true}).fill('Autumn edited '+label);await f.admin(db=>db.query('UPDATE app.terms SET ends_on=ends_on-1,version=version+1 WHERE id=$1',[term]));await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Reload current record'}).waitFor({state:'visible'});assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),'Autumn edited '+label);await page.getByRole('button',{name:'Reload current record'}).click();await page.waitForFunction(()=>document.querySelector('#setup [role=status]').textContent.includes('Current version loaded'));
   const latestEnd=await f.admin(async db=>(await db.query('SELECT ends_on::text AS day FROM app.terms WHERE id=$1',[term])).rows[0].day);
   assert.equal(await page.getByLabel('Ends on').inputValue(),latestEnd);
   await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByRole('button',{name:'Edit Autumn edited '+label,exact:true}).waitFor();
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

test('North and South setup require a current calendar, active class and applied placement',async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong']});
 let browser,web;
 try{
  const seed=await seedCalendar(f);
  await browserSetupPrerequisites(f,{profile:'complete'});
  await setupBinding(f,{keys:['academic_years.view','academic_years.activate'],template:'academic_head'});
  const tables=['programmes','grades','sections','enrolments'];
  await setupBinding(f,{keys:tables.flatMap(table=>[table+'.list',table+'.view'])});
  await f.admin(async db=>{
   for(const table of [...tables,'academic_years'])for(const action of table==='academic_years'?['activate']:['list','view']){
    const cap=(await db.query('INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,$2,$3,false,$4) ON CONFLICT (key) DO UPDATE SET module=EXCLUDED.module RETURNING id',[capabilityKey(table,action),table==='enrolments'?'F03':'F04',action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
    await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,seed.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);
   }
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true});
  const page=await browser.newPage();page.setDefaultTimeout(8000);
  await routeFixtureLogin(page,f,()=>({overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}}));
  await page.goto(origin);await page.locator('#login').click();await page.getByRole('button',{name:'Tenant A',exact:true}).click();
  for(const name of ['North','South']){
   const {school,campus,programme,grade,student}=await f.admin(async db=>{
    const school=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES($1,$2,$3,'active','en','UTC') RETURNING id",[tenantA,name,name.toUpperCase()])).rows[0].id;
    const campus=(await db.query("INSERT INTO app.campuses(tenant_id,school_id,name,code,address,timezone,status) VALUES ($1,$2,'Campus','C','Fixture','UTC','active') RETURNING id",[tenantA,school])).rows[0].id;
    const programme=(await db.query("INSERT INTO app.programmes(tenant_id,school_id,code,name,parallel_allowed,status) VALUES ($1,$2,'P','Programme',false,'active') RETURNING id",[tenantA,school])).rows[0].id;
    const grade=(await db.query("INSERT INTO app.grades(tenant_id,school_id,programme_id,code,name,status) VALUES ($1,$2,$3,'G','Grade','active') RETURNING id",[tenantA,school,programme])).rows[0].id;
    const student=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES($1,$2,'QA-1','Learner','active') RETURNING id",[tenantA,school])).rows[0].id;
    await db.query("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES ($1,$2,'Future',current_date+365,current_date+650,'active')",[tenantA,school]);
    const old=(await db.query("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES ($1,$2,'Previous',current_date-400,current_date-40,'active') RETURNING id",[tenantA,school])).rows[0].id;
    await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES ($1,$2,$3,$4,$5,'Old',50,'active')",[tenantA,old,grade,programme,campus]);
    return {school,campus,programme,grade,student};
   });
   const journey=page.getByRole('region',{name:'Setup journey for '+name});
   /** Reopen school details to check fresh setup state after a fixture change. */
   async function check(expected){
    await page.goto(origin+'/tenants/'+tenantA+'/admin/schools/'+school);
    await journey.getByRole('status').filter({hasText:expected}).waitFor();
   }
   await check(/Next: Academic year/);
   await journey.getByRole('button',{name:/Continue setup/}).click();
   const query=page.getByLabel('Search records',{exact:true});
   await query.fill('Futu');
   await page.getByLabel('Filter by status').selectOption('upcoming');
   await page.getByRole('button',{name:'Search',exact:true}).click();
   await page.getByText('Future',{exact:true}).waitFor();
   await page.getByText('Previous',{exact:true}).waitFor({state:'hidden'});
   await page.reload();
   await page.getByText('Future',{exact:true}).waitFor();
   assert.equal(await query.inputValue(),'Futu');
   assert.equal(await page.getByLabel('Filter by status').inputValue(),'upcoming');
   assert.ok(!page.url().includes('Futu'));
   await page.getByRole('button',{name:'Clear filters',exact:true}).click();
   await page.getByText('Previous',{exact:true}).waitFor();
   await page.reload();
   await page.getByText('Previous',{exact:true}).waitFor();
   assert.equal(await query.inputValue(),'');
   const year=await f.admin(async db=>(await db.query("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES ($1,$2,'Current',current_date-30,current_date+300,'active') RETURNING id",[tenantA,school])).rows[0].id);
   await check(/Next: Academic year/);
   await journey.getByRole('button',{name:'Continue setup — terms'}).click();
   assert.equal(new URL(page.url()).searchParams.get('academic_year_id'),year);
   await f.admin(db=>db.query("INSERT INTO app.terms(tenant_id,academic_year_id,name,sequence,starts_on,ends_on,status) VALUES ($1,$2,'Term',1,current_date-30,current_date+90,'active')",[tenantA,year]));
   await check(/Next: Classes & sections/);
   const section=await f.admin(async db=>(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES ($1,$2,$3,$4,$5,'A',50,'active') RETURNING id",[tenantA,year,grade,programme,campus])).rows[0].id);
   await f.admin(db=>db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES ($1,$2,$3,$4,$5,$6,current_date-5,true,'draft')",[tenantA,student,school,programme,year,section]));
   await check(/Next: Enrol students/);
   await f.admin(db=>db.query("UPDATE app.enrolments SET status='active' WHERE tenant_id=$1 AND school_id=$2",[tenantA,school]));
   await check(/All steps done/);
   // A second editor changes both the year label and end date before this draft is saved.
   await page.setViewportSize({width:name==='North'?1280:390,height:844});
   const conflict=await f.admin(async db=>(await db.query("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES ($1,$2,'Planning','2098-01-01','2098-12-30','draft') RETURNING id",[tenantA,school])).rows[0].id);
   await page.goto(origin+'/tenants/'+tenantA+'/schools/'+school+'/academic-years');
   await page.getByRole('button',{name:'Edit Planning',exact:true}).click();
   const label=page.getByLabel('Academic year',{exact:true}),save=page.getByRole('button',{name:'Save',exact:true});
   await label.fill('My dates');
   await page.getByLabel('Starts on',{exact:true}).fill('2098-01-02');
   await f.admin(db=>db.query("UPDATE app.academic_years SET label='Other dates',ends_on='2098-12-31',version=version+1 WHERE id=$1",[conflict]));
   await save.click();
   await page.getByRole('button',{name:'Reload current record'}).click();
   const keep=page.getByRole('button',{name:'Keep my edit for Academic year'});
   await keep.waitFor();
   assert.ok(await save.isDisabled());
   assert.equal(await page.getByLabel('Ends on',{exact:true}).inputValue(),'2098-12-31');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(name==='North')await keep.click();
   else await page.getByRole('button',{name:'Use saved value for Academic year'}).click();
   await save.click();
   const expected=name==='North'?'My dates':'Other dates';
   await page.getByRole('button',{name:'Edit '+expected,exact:true}).waitFor();
   const saved=await f.admin(async db=>(await db.query('SELECT label,starts_on::text AS first,ends_on::text AS last FROM app.academic_years WHERE id=$1',[conflict])).rows[0]);
   assert.deepEqual(saved,{label:expected,first:'2098-01-02',last:'2098-12-31'});
   await page.getByRole('button',{name:'Activate '+expected,exact:true}).click();
   await page.getByText('Add a draft term before activating this year.').waitFor();
   assert.ok(await page.getByRole('button',{name:'Confirm activation'}).isDisabled());
   await page.getByRole('button',{name:'Add term to this year'}).click();
   await page.waitForURL(url=>url.href.includes(conflict));
   const termName=name+' spring';
   await page.getByLabel('Name',{exact:true}).fill(termName);
   await page.getByLabel('Starts on').fill('2098-01-02');
   await page.getByLabel('Ends on').fill('2098-05-31');
   await save.click();
   await page.getByRole('button',{name:'Activate '+termName,exact:true}).click();
   await page.getByText(expected+' must be active first.').waitFor();
   await page.getByRole('button',{name:'Manage academic years'}).click();
   await page.getByRole('button',{name:'Activate '+expected,exact:true}).click();
   await page.getByText(/1 term to check/).waitFor();
   await page.getByLabel('Reason for activation').fill('Approved school calendar');
   const confirm=page.getByRole('button',{name:'Confirm activation'});
   await confirm.click();
   await page.getByRole('button',{name:'Review terms for '+expected}).click();
   await page.getByRole('button',{name:'Activate '+termName,exact:true}).click();
   await page.getByText(expected+' is active.').waitFor();
   await confirm.click();
   await page.getByRole('button',{name:'View '+termName,exact:true}).waitFor();
   const active=await f.admin(db=>db.query("SELECT status FROM app.terms WHERE academic_year_id=$1",[conflict]));
   assert.equal(active.rows[0].status,'active');
  }
 }finally{await browser?.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();}
});
