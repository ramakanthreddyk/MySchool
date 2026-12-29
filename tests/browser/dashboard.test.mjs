import {routeFixtureLogin} from '../helpers/auth-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {seedStudents} from '../helpers/student-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';
import {sectionLabel,schoolClassLabel,tidyClassLabel} from '../../frontend/ui.js';

test('Class labels handle both short and prefixed section names',()=>{
 assert.equal(sectionLabel('A'),'Section A');
 assert.equal(sectionLabel('Section A'),'Section A');
 assert.equal(schoolClassLabel('Class 6','Section A'),'Class 6 / Section A');
 assert.equal(tidyClassLabel('Class 6 / Section Section A · 2026–2027'),'Class 6 / Section A · 2026–2027');
});


/** Exercise real school counts, multi-school scope, links, empty data and the mobile shell. */
test('Operational dashboard uses scoped school data on desktop and mobile',async()=>{
 const port=await freePort(),origin='http://127.0.0.1:'+port,f=await fixture({webOrigin:origin});let web,browser;
 try{
  const seed=await seedStudents(f);await browserSetupPrerequisites(f);
  const emptySchool=seed.schools[tenantA][1],longSchool='South '+ 'Academy'.repeat(13);
  await f.admin(db=>db.query('UPDATE app.schools SET name=$1 WHERE id=$2',[longSchool,emptySchool]));
  const restrictedSchool=await f.admin(async db=>{
   const inserted=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Restricted school','S3','active','en','UTC') RETURNING id",[tenantA])).rows[0].id;
   const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES ($1,'school',$2) RETURNING id",[tenantA,emptySchool])).rows[0].id;
   await db.query('INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval \'1 day\',$5)',[tenantA,f.member,seed.role,scope,f.user]);
   await db.query('INSERT INTO app.policy_bindings(tenant_id,policy_version_id,scope_id,effective_from) VALUES ($1,$2,$3,now()-interval \'1 day\')',[tenantA,seed.policy,scope]);
   await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES ($1,$2,'DASH-1','Dashboard fixture student','active')",[tenantA,seed.schools[tenantA][0]]);
   return inserted;
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,f.base);browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
   const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
   // Use the rendered dashboard for two schools with different submission coverage.
   await page.goto(origin);
   const values=await page.evaluate(async({tenantId,ids})=>{
    const {mountSchoolDashboard}=await import('/school-dashboard.js');
    const context={capability_grants:[],bindings:[{scope_kind:'organisation',permission_keys:['attendance_sessions.list'],field_grants:[],capability_keys:[]}],scope_denials:[],field_grants:[],permission_keys:['attendance_sessions.list'],capability_keys:[]};
    const schools=ids.map((id,i)=>({id,name:i?'South':'North'}));
    const observed=[];
    for(const state of ['empty','open','partial','zero','leave','complete']){
     const root=document.createElement('div');document.body.append(root);
     const client={phase1List:async(_,resource,{schoolId})=>{
      const north=schoolId===ids[0];
      const data=state==='empty'?[]:[{section_id:schoolId,kind:'daily',status:state==='open'||state==='partial'&&!north?'open':north?'submitted':'locked',
       roster_count:5,present_count:state==='zero'||state==='leave'?0:north?2:1,late_count:north&&!['zero','leave'].includes(state)?1:0,
       absent_count:state==='zero'?5:state==='leave'?0:north?1:4,authorised_leave_count:state==='leave'?5:north&&state!=='zero'?1:0}];
      return{data,total:data.length,classes:[{id:schoolId,student_count:5}]};
     }};
     const dispose=mountSchoolDashboard({root,tenantId,schools,context,client,isCurrent:()=>true});
     for(let tries=0;tries<100&&root.hasAttribute('aria-busy');tries++)await new Promise(resolve=>setTimeout(resolve,10));
     const metric=[...root.querySelectorAll('.dashboard-metric')].find(el=>el.textContent.includes('Attendance today'));
     observed.push(metric?.querySelector('.ui-card-value')?.textContent||root.innerText.slice(0,100));
     dispose();root.remove();
    }
    return observed;
   },{tenantId:tenantA,ids:seed.schools[tenantA].slice(0,2)});
   assert.deepEqual(values,['Not taken','In progress','75%','0%','No eligible marks','44%']);
   await routeFixtureLogin(page,f);
   await page.goto(origin+'/select-tenant');await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();
   await page.getByRole('button',{name:'Tenant A',exact:true}).waitFor();await page.getByRole('button',{name:'Tenant A',exact:true}).click();
   try{await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor({timeout:8000});}catch(error){const state=await page.evaluate(()=>({selection:document.querySelector('#selection')?.outerHTML,hidden:document.querySelector('#selection')?.hidden,account:document.querySelector('#account')?.textContent}));throw new Error('Workspace did not render. Page errors: '+errors.join(' | ')+'; state: '+JSON.stringify(state)+'; content: '+(await page.locator('body').innerText()).slice(0,1000),{cause:error});}await page.getByRole('navigation',{name:'Breadcrumb'}).getByText('Tenant A',{exact:true}).waitFor();
   const openMenu=async()=>{if(label==='phone')await page.getByRole('button',{name:'Open navigation'}).click();};
   await openMenu();
   const schoolPicker=page.getByLabel('Active school');await schoolPicker.waitFor();assert.equal(await schoolPicker.locator('option').count(),4);
   try{await page.locator('.dashboard-schools-section').getByRole('heading',{name:'Your schools',exact:true}).waitFor({timeout:5000});}catch(error){throw new Error('Initial dashboard: '+(await page.locator('body').innerText()).slice(0,1200),{cause:error});}
   await schoolPicker.selectOption(emptySchool);await page.waitForURL(new RegExp('school='+emptySchool));
   await page.getByRole('navigation',{name:'Breadcrumb'}).getByText(longSchool,{exact:true}).waitFor();
   await page.locator('.dashboard-metric').filter({hasText:'Students'}).locator('.ui-card-value').filter({hasText:/^0$/}).waitFor();
   assert.equal(await page.locator('.dashboard-metric').filter({hasText:'Students'}).locator('.ui-card-value').innerText(),'0');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const skip=page.getByRole('button',{name:'Skip to workspace content'});
   await skip.focus();
   await skip.press('Enter');
   assert.ok(await page.locator('.workspace-main').evaluate(el=>el===document.activeElement));
   await openMenu();
   await schoolPicker.selectOption(seed.schools[tenantA][0]);await page.waitForURL(new RegExp('school='+seed.schools[tenantA][0]));
   if(label==='phone')await page.getByRole('button',{name:'Open navigation',exact:true}).click();
   const studentNav=page.locator('.workspace-sidebar .workspace-nav-link').filter({hasText:'Students'});
   await studentNav.waitFor();
   await page.locator('.dashboard-metric').filter({hasText:'Students'}).locator('.ui-card-value').filter({hasText:/^1$/}).waitFor();
   assert.equal(await page.locator('.dashboard-metric').filter({hasText:'Students'}).locator('.ui-card-value').innerText(),'1');
   const metrics=await page.locator('.dashboard-metrics').boundingBox();
   const actions=await page.locator('.dashboard-quick-actions').boundingBox();
   if(label==='desktop'){
    assert.ok(actions.x>=metrics.x+metrics.width&&Math.abs(actions.y-metrics.y)<12);
    await page.screenshot({path:'planning/brain/evidence/dashboard-selected-desktop.png',fullPage:true});
   }else assert.ok(actions.y>=metrics.y+metrics.height);
   if(label==='phone'){
    const find=page.getByRole('searchbox',{name:'Find a menu item'});
    for(const selector of ['.workspace-menu-button','.workspace-drawer-close','#account-link']){
     const rect=await page.locator(selector).boundingBox();
     assert.ok(rect&&rect.width>=44&&rect.height>=44,selector+' '+JSON.stringify(rect));
    }
    assert.equal(await page.getByRole('dialog',{name:'Workspace navigation'}).count(),1);
    assert.ok(await page.locator('.workspace-main').evaluate(el=>el.inert));
    assert.ok(await page.locator('.masthead').evaluate(el=>el.inert));
    await find.fill('no match xyz');
    await page.getByText('No menu items match. Try a different word.').waitFor();
    await page.getByRole('button',{name:'Show all menu items'}).click();
    assert.equal(await find.inputValue(),'');
    assert.ok(await find.evaluate(el=>el===document.activeElement));
    await find.fill('no match xyz');
    await find.press('Escape');
    assert.equal(await find.inputValue(),'');
    await studentNav.waitFor();
    await find.fill('roster records');
    await studentNav.waitFor();
    await find.fill('stud');
    await page.setViewportSize({width:360,height:300});
    await page.locator('.workspace-sidebar[data-short-screen]').waitFor();
    assert.ok(await studentNav.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    await page.setViewportSize({width:844,height:390});
    await page.waitForFunction(()=>!document.body.classList.contains('sidebar-drawer-open')&&document.activeElement.matches('.workspace-nav-link'));
    assert.ok(await page.locator('.workspace-main').evaluate(el=>!el.inert));
    assert.ok(await page.locator('.masthead').evaluate(el=>!el.inert));
    await page.setViewportSize(viewport);
    await page.waitForFunction(()=>document.querySelector('.workspace-sidebar').inert);
    assert.equal(await studentNav.evaluate(el=>{el.focus();return el===document.activeElement;}),false);
    await openMenu();
    await find.fill('stud');
    await page.getByRole('button',{name:'Close navigation'}).click();
    await page.getByRole('button',{name:'Open navigation'}).click();
    assert.equal(await find.inputValue(),'');
    await find.fill('students');
    await find.press('Enter');
   }else await studentNav.click();
   await page.waitForURL(new RegExp('/tenants/'+tenantA+'/schools/'+seed.schools[tenantA][0]+'/students$'));
   await page.goto(origin+'/tenants/'+tenantA+'/workspace?school='+seed.schools[tenantA][0]);await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
   for(const school of [emptySchool,seed.schools[tenantA][0]]){
    const home=origin+'/tenants/'+tenantA+'/workspace?school='+school;
    for(const action of ['Import students','My batch history']){
     await page.goto(home);
     await page.getByRole('link',{name:action,exact:true}).click();
     await page.getByRole('heading',{name:new RegExp('^'+action)}).waitFor();
     assert.ok(page.url().endsWith('/schools/'+school+'/students'));
    }
   }
   await page.goto(origin+'/tenants/'+tenantA+'/workspace?school='+seed.schools[tenantA][0]);
   await openMenu();
   await schoolPicker.selectOption(restrictedSchool);await page.waitForURL(new RegExp('school='+restrictedSchool));
   await page.getByRole('navigation',{name:'Breadcrumb'}).getByText('Restricted school',{exact:true}).waitFor();
   if(label==='phone')await page.getByRole('button',{name:'Open navigation',exact:true}).click();
   assert.equal(await page.getByRole('link',{name:/Import students|My batch history/}).count(),0);
   assert.equal(await page.locator('.workspace-sidebar .workspace-nav-link').filter({hasText:'Students'}).count(),0);
   await schoolPicker.selectOption('');await page.waitForURL(new RegExp('/workspace$'));
   await page.locator('.dashboard-metric').filter({hasText:'Students'}).locator('.ui-card-description').getByText(/Partial/).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
   if(label==='desktop')await page.screenshot({path:'planning/brain/evidence/dashboard-desktop.png',fullPage:true});
   fs.mkdirSync('planning/brain/evidence',{recursive:true});await page.screenshot({path:'planning/brain/evidence/dashboard-'+label+'.png',fullPage:true});
   await context.close();
  }
 }finally{await browser?.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();}
});
