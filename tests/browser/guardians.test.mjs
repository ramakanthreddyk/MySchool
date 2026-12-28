import {checkListActions} from './list-actions.mjs';
import {prepareEnrolment} from '../helpers/enrolment-fixture.mjs';
import {seedStudents} from '../helpers/student-fixture.mjs';
import {assignModuleProfile} from '../helpers/setup-fixture.mjs';
import {routeFixtureLogin} from '../helpers/auth-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {seedGuardianLinks} from '../helpers/guardian-link-fixture.mjs';
import {seedGuardians} from '../helpers/guardian-fixture.mjs';
test('Desktop/phone guardian collection: contacts, lost response, conflict, guarded routes and private draft revocation',async()=>{
 for(const [label,viewport]of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
  const webPort=await freePort(),origin='http://127.0.0.1:'+webPort,f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong']}),seed=await seedGuardians(f);
  await browserSetupPrerequisites(f);const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(webPort),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});let browser;
  try{
   await waitForWeb(web,origin,f.base);
   browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});const page=await browser.newPage({viewport,hasTouch:label==='phone'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await routeFixtureLogin(page,f,()=>({overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}}));
   await page.route('https://fixture.example.test/issuer/logout*',route=>route.fulfill({status:302,headers:{Location:origin+'/'},body:''}));
   const signedIn=await f.login({overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}});
   await page.context().addCookies([{name:'myschool_session',value:signedIn.session.split('=')[1],url:origin}]);
   await page.goto(origin+'/select-tenant');await page.locator('#tenants button').first().click();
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

for(const [name,width] of [['North',1280],['South',390]])test(name+' directory returns after guardian and enrolment edits',{timeout:160000},async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong']});
 let web,browser;
 try{
  const seed=await prepareEnrolment(f);
  const students=await seedStudents(f,{setup:seed,schools:{[tenantA]:[seed.school]}});
  const guardians=await seedGuardians(f,{students});
  await seedGuardianLinks(f,{guardians});
  await assignModuleProfile(f,'complete');
  await browserSetupPrerequisites(f);
  await f.admin(async db=>{
   await db.query('UPDATE app.schools SET name=$1 WHERE id=$2',[name,seed.school]);
   await db.query(`INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility)
    SELECT $1,$2::text||CASE WHEN n<=14 THEN ' parent ' ELSE ' family ' END||n,'en','normal' FROM generate_series(1,2515) n`,[tenantA,name]);
   await db.query(`WITH roster AS (
    INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name)
    SELECT $1,$2,CASE WHEN n<=14 THEN 'REG-00' ELSE 'REG-' END||n,$3::text||CASE WHEN n<=14 THEN ' learner ' ELSE ' pupil ' END||n FROM generate_series(1,2515) n RETURNING id
   ) INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status)
    SELECT $1,id,$2,$4,$5,$6,current_date-5,false,'draft' FROM roster`,[tenantA,seed.school,name,seed.programme,seed.year,seed.section]);
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true});
  const page=await browser.newPage({viewport:{width,height:844}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(8000);
  const auth=await f.login({overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}});
  await page.context().addCookies([{name:'myschool_session',value:auth.session.split('=')[1],url:origin}]);
  const base=origin+'/tenants/'+tenantA,studentReads=[];
  page.on('request',request=>{
   const url=new URL(request.url());
   if(url.pathname.endsWith('/students')&&url.searchParams.has('limit'))studentReads.push(url.searchParams);
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const field=name=>page.getByLabel(name,{exact:true});
  for(const [title,url,query,status] of [
   ['Guardians',base+'/admin/guardians?school='+seed.school,name+' parent','active'],
   ['Enrolments',base+'/schools/'+seed.school+'/enrolments',name+' learner','draft']
  ]){
   await page.goto(url);
   const pager=page.getByRole('navigation',{name:title+' pages'});
   const rows=page.getByRole('table',{name:title+' records'}).locator('tbody tr');
   await field('Search records').fill(query);
   await field('Filter by status').selectOption(status);
   await button('Clear filters').waitFor();
   if(!await field('Rows per page').isVisible())await button('Rows per page').click();
   await field('Rows per page').selectOption('10');
   await checkListActions(page,title+' shortcuts');
   await button('Back to filters').click();
   assert.ok(await field('Search records').evaluate(el=>el===document.activeElement));
   await pager.getByText('Next',{exact:true}).click();
   await button('First page').click();
   await pager.getByText('Page 1',{exact:true}).waitFor();
   assert.equal(await field('Search records').inputValue(),query);
   await pager.getByText('Next',{exact:true}).click();
   /** A correct page number must also point to the final four matching records. */
   async function check(){
    await pager.getByText('Page 2',{exact:true}).waitFor();
    assert.equal(await rows.count(),4);
    assert.equal(await field('Search records').inputValue(),query);
    assert.equal(await field('Filter by status').inputValue(),status);
    assert.equal(await field('Rows per page').inputValue(),'10');
    assert.equal(page.url(),url);
   }
   await check();
   const label=await rows.first().locator('th').innerText();
   assert.ok(label.includes(name),label);
   await button('View '+label).click();
   await button('Edit record').waitFor();
   await page.goBack();
   await check();
   await button('View '+label).click();
   await button('Edit record').click();
   await button('Cancel').waitFor();
   await page.reload();
   await button('Cancel').click();
   await button('Back to '+title.toLowerCase()).click();
   await check();
   await button('Edit '+label).click();
   await button('Cancel').click();
   await check();
   await button('Edit '+label).click();
   if(title==='Guardians')await field('Full name').fill(label+' updated');
   else await field('Billable').selectOption({label:'Yes'});
   await button('Save').click();
   await check();
   await rows.first().getByText(title==='Guardians'?label+' updated':'Billable',{exact:true}).waitFor();
   await page.reload();
   await check();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(title==='Enrolments'){
    await button('Review drafts on this page').click();
    await page.getByText('4 drafts available.',{exact:true}).waitFor();
    await button('Select this page').click();
    await page.getByText('4 selected · 0 outside this page').waitFor();
    // A stalled South read or a transient North outage should recover without resetting page two.
    const routePattern='**/enrolments?*';
    const reads=[];
    let release;
    const stalled=new Promise(resolve=>{release=resolve;});
    await page.route(routePattern,async route=>{
     reads.push(route.request().url());
     if(reads.length>1)return route.continue();
     if(name==='North')return route.fulfill({status:503,json:{code:'UNAVAILABLE'}});
     await stalled;await route.abort().catch(()=>{});
    });
    try{
     await button('Back to enrolments').click();
     await check();
     assert.equal(reads.length,2);assert.equal(reads[0],reads[1]);
    }finally{release();await page.unroute(routePattern);}
    const activationReads=[];
    await page.route(routePattern,route=>{
     activationReads.push(route.request().url());
     return route.fulfill({status:503,json:{code:'UNAVAILABLE'}});
    });
    await button('Activate approved enrolments').click();
    await button('Retry loading placements').waitFor({timeout:8000});
    assert.equal(activationReads.length,2);
    assert.equal(activationReads[0],activationReads[1]);
    await page.unroute(routePattern);
    assert.ok(await button('Retry loading placements').evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent.includes('Could not load')));
    await button('Retry loading placements').press('Enter');
    await page.getByText('No approved placements are waiting for activation.').waitFor();
    let denied=0;
    await page.route(routePattern,route=>{denied++;return route.fulfill({status:403,json:{code:'FORBIDDEN'}});});
    await button('Back to enrolments').click();
    await button('Retry loading').waitFor();
    assert.equal(denied,1);assert.equal(await rows.count(),0);
    await page.unroute(routePattern);
    await button('Retry loading').click();
    await check();
    await button('Bulk review drafts').click();
    await page.getByText(/100 drafts available.*More available/).waitFor();
    await button('Select this page').click();
    await button('Load next 100').click();
    await page.getByText(/200 drafts available.*More available/).waitFor();
    await page.getByText('25 selected · 0 outside this page').waitFor();
    await button('Clear selection').click();
    await button('Select 200 more matching from loaded rows').click();
    await page.getByText('200 selected · 175 outside this page').waitFor();
    const selectedLabel=await page.getByRole('checkbox',{name:/^Select .*REG-/}).first().getAttribute('aria-label');
    await field('Find draft student').fill(selectedLabel.slice(7));
    await button('Deselect 1 matching').click();
    await page.getByText('199 selected · 199 outside this page').waitFor();
    await button('Undo selection change').click();
    await field('Find draft student').fill('');
    await page.getByRole('navigation',{name:'Draft placements pages'}).getByRole('button',{name:'Next'}).click();
    assert.ok(await page.evaluate(()=>document.activeElement.textContent.includes('26')));
    await button('Back to selection tools').click();
    assert.ok(await page.evaluate(()=>document.activeElement.textContent.includes('200 selected')));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await button('Clear selection').click();
    assert.ok(await button('Review selected drafts').isDisabled());
    await button('Undo selection change').click();
    await page.getByText('200 selected · 175 outside this page').waitFor();
    await button('Review selected drafts').click();
    assert.ok(await button('Approve 200 selected').isDisabled());
    await button('Change selection').click();
    await button('Clear selection').click();
    await button('Load remaining placements').click();
    await page.getByText('2515 drafts available.',{exact:true}).waitFor({timeout:60000});
    assert.ok(await button('Select 2515 more matching').isDisabled());
    await field('Find draft student').fill('REG-001');
    await button('Select 6 more matching').click();
    await page.getByText('6 selected · 0 outside this page').waitFor();
    await button('Back to enrolments').click();
    await check();
    await field('Search records').fill('REG-0014');
    await button('Search').click();
    await rows.getByText(name+' learner 14',{exact:true}).waitFor();
    assert.equal(await rows.count(),1);
   }
   await button('Clear filters').click();
   await pager.getByText('Page 1',{exact:true}).waitFor();
   const term=title==='Guardians'?name+' family 2515':'REG-2515';
   await field('Search records').fill(term);
   await button('Search').click();
   await rows.getByText(title==='Guardians'?term:name+' pupil 2515',{exact:true}).waitFor();
   assert.equal(await rows.count(),1);
   if(title==='Enrolments'){
    assert.ok(studentReads.length>0&&studentReads.every(q=>q.has('ids')&&q.get('ids').split(',').length<=50));
    await button('Create enrolment').click();
    await field('Find student').fill(term);
    await field('Find student').press('Enter');
    const select=field('Student');
    await select.locator('option').filter({hasText:'REG-2515'}).waitFor({state:'attached'});
    assert.equal(await select.locator('option').count(),2);
    assert.equal(await select.inputValue(),'');
    await select.selectOption({index:1});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await button('Cancel').click();
    await rows.getByText(name+' pupil 2515',{exact:true}).waitFor();
   }
  }
  await page.goto(base+'/schools/'+seed.school+'/guardian-links');
  await button('Create guardian link').click();
  const guardian=field('Guardian');
  await field('Find guardian').fill(name+' family 2515');
  await button('Find guardian').click();
  await guardian.locator('option').filter({hasText:'family 2515'}).waitFor({state:'attached'});
  assert.equal(await guardian.locator('option').count(),2);
  assert.equal(await guardian.inputValue(),'');
  await guardian.selectOption({index:1});
  await field('Find student').fill('REG-2515');
  await field('Find student').press('Enter');
  await field('Student').locator('option').filter({hasText:'REG-2515'}).waitFor({state:'attached'});
  assert.ok(await guardian.inputValue());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();}
});
