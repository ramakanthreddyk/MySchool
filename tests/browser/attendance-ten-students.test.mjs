import {checkListActions} from './list-actions.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {prepareEnrolment} from '../helpers/enrolment-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {workspacePath} from '../../frontend/workspace-routing.js';
import {setupBinding,schoolRoleIdentity} from '../helpers/setup-fixture.mjs';
import {phase1Actions,capabilityKey} from '../../backend/setup/catalogue.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';


/** Create clearly synthetic names without adding personal records to a school database. */
function randomDemoNames(size){
 const first=['Ari','Bea','Cleo','Dev','Eli','Farah','Gray','Hana','Ivo','Jules','Kai','Lina','Mika','Nico','Omi','Pia','Remy','Sana','Tariq','Uma'];
 const last=['Birch','Cloud','Dale','Ember','Field','Grove','Harbor','Indigo','Juniper','Kite','Lake','Meadow','North','Orchard','Pine','Quarry','River','Stone','Vale','West'];
 const names=new Set();while(names.size<size)names.add('Demo '+first[crypto.randomInt(first.length)]+' '+last[crypto.randomInt(last.length)]);
 return [...names];
}

for(const size of [10,32])test(size+' synthetic students can be marked, saved and submitted in a class attendance register'+(size>10?' and scored across pages':''),async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin});let web,browser;
 try{
  const seed=await prepareEnrolment(f),names=randomDemoNames(size),attendanceKeys=phase1Actions.attendance_sessions.map(action=>'attendance_sessions.'+action);
  names[7]='LongSurname'.repeat(8);
  await browserSetupPrerequisites(f,{profile:'complete'});
  await setupBinding(f,{template:'attendance_admin',keys:attendanceKeys,kind:'school',school:seed.school});
  const academicKeys=['assessments.list','assessments.view','assessments.create','assessments.enter-results'];
  await setupBinding(f,{template:'academic_head',keys:academicKeys,kind:'school',school:seed.school});
  const teacherRole=await setupBinding(f,{template:'teacher',keys:[...attendanceKeys,...academicKeys],kind:'school',school:seed.school});
  const demoSection=await f.admin(async db=>{
   const section=(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'Demo attendance class',40,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id",[tenantA,seed.section])).rows[0].id;
   const second=size>10?(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'Demo next class',40,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id",[tenantA,seed.section])).rows[0].id:null;
   const keys=[...attendanceKeys.map(key=>capabilityKey('attendance_sessions',key.split('.').at(-1))),...academicKeys.map(key=>capabilityKey('assessments',key.split('.').at(-1)))];
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,now()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},keys]);
   for(const name of (second?[...names,'Next learner']:names)){
    const student=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES ($1,$2,$3,$4,'active') RETURNING id",[tenantA,seed.school,'ATT-DEMO-'+crypto.randomUUID().slice(0,8),name])).rows[0].id;
    await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES ($1,$2,$3,$4,$5,$6,current_date-10,true,'active')",[tenantA,student,seed.school,seed.programme,seed.year,name==='Next learner'?second:section]);
   }
   const teacher=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Demo teacher','active','en',1) RETURNING id")).rows[0].id;
   await db.query("INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,$2,'attendance-only-teacher',now())",[teacher,f.settings.issuer]);
   const membership=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,teacher])).rows[0].id;
   await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantA,membership,teacherRole.role,teacherRole.scope,f.user]);
   const profile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Demo teacher','ATT-TEACHER','active') RETURNING id",[tenantA])).rows[0].id;
   const binding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,now(),'active') RETURNING id",[tenantA,profile,membership])).rows[0].id;
   const subject=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'DEMO','Demo subject','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
   await db.query("INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id) VALUES($1,$2,$3,$4,$5,$6,current_date-10,$7)",[tenantA,seed.school,binding,seed.year,section,subject,f.member]);
   if(second)await db.query("INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark) VALUES($1,$2,$3,$4,$5,'Demo subject','Next exam',current_date,100)",[tenantA,seed.school,seed.year,second,subject]);
   return section;
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  const signIn=await f.login();
  await page.context().addCookies([{name:'myschool_session',value:signIn.session.split('=')[1],url:origin}]);
  await page.goto(origin);await page.getByRole('button',{name:/Tenant A/}).first().click();
  await page.locator('.workspace-sidebar .workspace-nav-link').filter({hasText:'School tools'}).click();
  const root=page.getByRole('region',{name:'School operations for Placement school',exact:true});
  await root.getByRole('button',{name:/^Attendance/}).click();
  const take=root.getByRole('button',{name:/Take attendance for Demo attendance class|Take attendance for Grade \/ Section Demo attendance class/});
  const dailySearch=root.getByRole('searchbox',{name:/Search loaded daily attendance/});
  if(size>10)await dailySearch.fill('Demo');
  await take.click();
  const register=root.getByRole('form',{name:'Mark attendance',exact:true});await register.waitFor();
  const roster=register.getByRole('table',{name:'Mark attendance',exact:true});
  assert.equal(await roster.getByRole('row').count(),11,'ten students plus the header row should be visible');
  if(size>10){
   await page.setViewportSize({width:390,height:844});
   const nav=register.locator('.ui-pagination');
   await nav.getByText('Next',{exact:true}).click();
   assert.ok(await register.locator('.table-count').evaluate(el=>el===document.activeElement&&el.getBoundingClientRect().top<innerHeight));
   await nav.getByText('Previous',{exact:true}).click();
   for(let i=0;i<10;i++)await roster.getByRole('combobox').nth(i).selectOption('present');
   await roster.getByRole('combobox').nth(9).press('Enter');
   await register.getByText('Page 2 of 4').waitFor();
   assert.ok(await roster.getByRole('combobox').first().evaluate(el=>el===document.activeElement));
   await register.getByText('10 of 32 students marked · 22 remaining').waitFor();
   await register.getByRole('searchbox').fill(names[7]);
  }
  const late=register.getByRole('combobox',{name:new RegExp(names[7],'i')});
  const minutes=register.getByLabel('Minutes late for '+names[7],{exact:true});
  await late.selectOption('late');
  await minutes.fill('601');
  await minutes.press('Enter');
  assert.ok(await minutes.evaluate(el=>el===document.activeElement));
  await register.getByRole('searchbox').fill(names[0]);
  await register.getByRole('button',{name:'Fix minutes late'}).click({timeout:5000});
  assert.ok(await minutes.evaluate(el=>el===document.activeElement));
  await minutes.fill('');
  await minutes.press('Enter');
  assert.ok(await register.evaluate(el=>el.contains(document.activeElement)&&document.activeElement.tagName==='SELECT'));
  await register.getByRole('searchbox').fill(names[7]);
  await minutes.fill('5');
  if(size>10){
   await minutes.focus();
   for(const viewport of [{width:390,height:330},{width:844,height:390},{width:390,height:844}]){
    await page.setViewportSize(viewport);
    const toolbar=register.getByRole('group',{name:'Attendance shortcuts'});
    assert.equal(await toolbar.evaluate(el=>getComputedStyle(el).position==='sticky'),viewport.height>=540);
    assert.equal(await toolbar.getByRole('button',{name:'Save attendance'}).count(),1);
    assert.equal(await minutes.inputValue(),'5');
    assert.ok(await minutes.evaluate(el=>el===document.activeElement));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
  }
  const search=register.getByRole('searchbox');
  await search.fill(names[7]);
  await search.press('Enter');
  assert.ok(await late.evaluate(el=>el===document.activeElement));
  if(size>10)await checkListActions(register,'Attendance shortcuts');
  await register.getByRole('button',{name:size>10?'Continue attendance':'Next unmarked student'}).click();
  assert.equal(await search.inputValue(),'');
  assert.equal(await register.evaluate(form=>form.contains(document.activeElement)&&document.activeElement.tagName==='SELECT'&&!document.activeElement.value),true);
  const blankLabels=await roster.getByRole('combobox').evaluateAll(fields=>fields.filter(field=>!field.value).map(field=>field.getAttribute('aria-label')));
  assert.ok(blankLabels.length>=2);
  await register.getByRole('button',{name:/^Mark remaining .* present$/}).click();
  const correction=roster.getByLabel(blankLabels[0],{exact:true});
  await correction.selectOption('absent');
  await register.getByRole('button',{name:'Undo bulk present'}).click();
  assert.equal(await correction.inputValue(),'absent');
  assert.equal(await roster.getByLabel(blankLabels[1],{exact:true}).inputValue(),'');
  await correction.selectOption('present');
  await register.getByRole('button',{name:/^Mark remaining .* present$/}).click();
  if(size>10)await search.fill(names[7]);
  assert.equal(await late.inputValue(),'late');
  assert.equal(await minutes.inputValue(),'5');
  assert.equal(await register.getByRole('button',{name:'Everyone marked'}).isDisabled(),true);
  assert.ok(await register.getByRole('button',{name:'Next unmarked student'}).isHidden());
  const codes=['present','present','present','present','present','absent','absent','late','late','authorised_leave'];
  for(const [index,name]of names.slice(0,10).entries()){
   if(size>10)await search.fill(name);
   await register.getByRole('combobox',{name:new RegExp(name,'i')}).selectOption(codes[index]);
   if(codes[index]==='late')await register.getByLabel('Minutes late for '+name,{exact:true}).fill(index===7?'5':'12');
  }
  await search.fill(names[0]);
  const review=register.getByLabel('Review attendance exceptions',{exact:true});
  assert.equal(await review.locator('option').count(),6);
  await review.selectOption({label:'Late · '+names[7]});
  assert.equal(await search.inputValue(),'');
  assert.ok(await late.evaluate(el=>el===document.activeElement));
  assert.equal(await minutes.inputValue(),'5');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await register.getByText(size+' of '+size+' students marked · 0 remaining').waitFor();
  if(size>10){
   await root.getByRole('button',{name:/Start next class .*Demo next class/}).click();
   await root.getByText('Save your changes before switching classes.').waitFor();
   assert.equal(await minutes.inputValue(),'5');
  }
  await register.getByRole('button',{name:'Save attendance',exact:true}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Attendance saved successfully.',{exact:true}).waitFor();
  await root.getByRole('button',{name:'Submit register',exact:true}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Register submitted and locked.',{exact:true}).waitFor();
  const session=(await f.admin(db=>db.query("SELECT id,status FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2 ORDER BY created_at DESC LIMIT 1",[tenantA,demoSection]))).rows[0];
  assert.equal(session.status,'submitted');
  const entries=(await f.admin(db=>db.query("SELECT e.code,count(*)::int AS n FROM app.attendance_entries e JOIN app.attendance_roster_items r ON r.tenant_id=e.tenant_id AND r.id=e.roster_item_id WHERE e.tenant_id=$1 AND r.session_id=$2 GROUP BY e.code ORDER BY e.code",[tenantA,session.id]))).rows;
  assert.deepEqual(Object.fromEntries(entries.map(row=>[row.code,row.n])),{absent:2,authorised_leave:1,late:2,present:size-5});
  fs.mkdirSync('planning/brain/evidence',{recursive:true});
  await root.evaluate(element=>{const scroll=element.querySelector('.table-scroll');if(scroll){scroll.style.maxHeight='none';scroll.style.overflow='visible';}});
  if(size===10)await page.getByRole('region',{name:'Notifications'}).evaluate(element=>{element.hidden=true;});
  if(size===10)await root.getByRole('table',{name:'Attendance',exact:true}).screenshot({path:'planning/brain/evidence/attendance-ten-students.png'});
  if(size>10){
   await root.getByRole('button',{name:/Start next class .*Demo next class/}).click({timeout:6000});
   await register.getByText('Next learner',{exact:true}).waitFor({timeout:6000});
   assert.equal(await root.getByRole('button',{name:/next class .*Demo attendance class/i}).count(),0);
  }
  await root.getByRole('button',{name:'Back to classes',exact:true}).click();
  if(size>10)assert.equal(await dailySearch.inputValue(),'Demo');
  const classTable=root.getByRole('table',{name:/^Daily attendance by class/}),classRow=classTable.getByRole('row').filter({hasText:'Demo attendance class'});
  await classRow.getByText('Submitted',{exact:true}).waitFor();
  assert.deepEqual((await classRow.getByRole('cell').allTextContents()).slice(1,6),[String(size-5),'2','2','1',String(size)]);
  if(size===10)await page.locator('.operations-view').screenshot({path:'planning/brain/evidence/attendance-class-summary-desktop.png'});
  const attendanceDay=root.locator('form.attendance-date input[type="date"]');
  await attendanceDay.fill(new Date(Date.parse(seed.today)-86400000).toISOString().slice(0,10));await attendanceDay.press('Tab');
  await classRow.getByText('Not taken',{exact:true}).waitFor();
  assert.equal((await classRow.getByRole('cell').allTextContents())[1],'—');
  await attendanceDay.fill(seed.today);await attendanceDay.press('Tab');await classRow.getByText('Submitted',{exact:true}).waitFor();
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,JSON.stringify(await page.evaluate(()=>({documentWidth:document.documentElement.scrollWidth,width:innerWidth,scrolls:[...document.querySelectorAll('.table-scroll')].map(element=>({width:element.clientWidth,scroll:element.scrollWidth,overflow:getComputedStyle(element).overflow,style:element.getAttribute('style')}))}))));
  assert.ok(await page.locator('.workspace-sidebar').evaluate(el=>el.getBoundingClientRect().right<=1),'closed drawer must not slide across the register on rotation');
  if(size===10)await page.locator('.operations-view').screenshot({path:'planning/brain/evidence/attendance-class-summary-phone.png'});
  await root.getByRole('button',{name:/View attendance for Grade \/ Section Demo attendance class|View attendance for Demo attendance class/}).click();await root.getByRole('table',{name:'Attendance',exact:true}).waitFor();
  assert.equal((await f.admin(db=>db.query('SELECT count(*)::int AS n FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2',[tenantA,demoSection]))).rows[0].n,1);
  const administrator=await f.login(),reopen=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions/commands/generate',{method:'POST',headers:{Cookie:administrator.session,Origin:origin,'Content-Type':'application/json','X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({section_id:demoSection,local_date:seed.today,kind:'daily'})});assert.equal(reopen.status,201);assert.equal((await reopen.json()).id,session.id);
  assert.equal((await f.admin(db=>db.query('SELECT count(*)::int AS n FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2',[tenantA,demoSection]))).rows[0].n,1);
  const teacher=await f.login({overrides:{sub:'attendance-only-teacher'}}),teacherList=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions?schoolId='+seed.school+'&from='+seed.today+'&to='+seed.today,{headers:{Cookie:teacher.session}});
  assert.equal(teacherList.status,200);const teacherData=await teacherList.json();assert.deepEqual(teacherData.classes.map(item=>item.id),[demoSection]);assert.equal(teacherData.data[0].present_count,size-5);
  const otherClass=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions/commands/generate',{method:'POST',headers:{Cookie:teacher.session,Origin:origin,'Content-Type':'application/json','X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({section_id:seed.section,local_date:seed.today,kind:'daily'})});assert.equal(otherClass.status,404);
  if(size>10){
   await root.getByRole('button',{name:'Back to all work areas'}).click({timeout:5000});
   await root.getByRole('button',{name:/^Assessments and results/}).click({timeout:5000});
   await root.getByRole('button',{name:'Create assessment',exact:true}).click({timeout:5000});
   const form=root.getByRole('form',{name:'Create an assessment'});
   const section=form.getByLabel('Section',{exact:true});
   if(await section.evaluate(el=>el.tagName==='SELECT',{},{timeout:5000}))await section.selectOption(demoSection);
   else await section.fill(demoSection);
   await form.getByLabel('Subject',{exact:true}).selectOption({label:'Demo subject'},{timeout:5000});
   await form.getByLabel('Assessment title (optional)').fill('Large class');
   await form.getByLabel('Date',{exact:true}).fill(seed.today);
   await form.getByRole('button',{name:'Create assessment'}).click();
   const marks=root.getByRole('form',{name:'Enter results'});
   await marks.waitFor({timeout:6000});
   const lookup=marks.getByRole('searchbox');
   await lookup.fill('Demo');await lookup.press('Enter');
   assert.ok(await lookup.evaluate(el=>el===document.activeElement));
   await lookup.fill(names[7]);await lookup.press('Enter');
   assert.ok(await marks.getByLabel(new RegExp('Mark for '+names[7])).evaluate(el=>el===document.activeElement));
   await lookup.fill('');
   const fields=marks.getByLabel(/^Mark for/);
   await fields.nth(1).fill('0');
   await root.getByRole('button',{name:/Next class .*Next exam/}).click();
   await root.getByText('Save results before continuing.').waitFor();
   assert.equal(await fields.nth(1).inputValue(),'0');
   await fields.first().press('Enter');
   assert.ok(await fields.nth(2).evaluate(el=>el===document.activeElement));
   await fields.nth(1).fill('');
   await checkListActions(marks,'Marking shortcuts');
   assert.equal(await marks.getByRole('group',{name:'Marking shortcuts'}).getByRole('button',{name:'Save results'}).count(),1);
   await marks.getByRole('button',{name:'Continue marking'}).click();
   assert.ok(await marks.getByLabel(/^Mark for/).first().evaluate(el=>el===document.activeElement));
   for(let i=0;i<size;i++){
    const focused=page.locator('input[inputmode="decimal"]:focus');
    if(i===0){
     await focused.fill('99999',{timeout:3000});
     await focused.press('Enter');
     assert.equal(await focused.inputValue(),'99999');
     await marks.getByRole('button',{name:'Fix invalid mark'}).click({timeout:3000});
     assert.equal(await focused.inputValue(),'99999');
    }
    await focused.fill(String(i),{timeout:3000});
    if(i===3){
     await page.setViewportSize({width:844,height:390});
     assert.equal(await focused.inputValue(),'3');
     await page.setViewportSize({width:390,height:320});
     assert.equal(await focused.inputValue(),'3');
     await page.setViewportSize({width:390,height:844});
    }
    await focused.press('Enter');
   }
   await marks.getByText('32 of 32 students marked · 0 remaining').waitFor({timeout:5000});
   assert.ok(await marks.getByRole('button',{name:'Continue marking'}).isHidden());
   const save=marks.getByRole('button',{name:'Save results'});
   assert.ok(await save.evaluate(el=>el===document.activeElement));
   await save.click();
   await page.getByRole('region',{name:'Notifications'}).getByText('Results saved.',{exact:true}).waitFor({timeout:6000});
   const nextExam=root.getByRole('button',{name:/Next class .*Next exam/});
   await page.waitForFunction(()=>document.activeElement?.textContent?.includes('Next exam')&&document.activeElement.tagName==='BUTTON',null,{timeout:6000});
   await page.route('**/assessments/*',route=>route.fulfill({status:503,contentType:'application/json',body:'{"code":"UNAVAILABLE"}'}),{times:1});
   await nextExam.click();
   await page.waitForFunction(()=>document.querySelector('.ui-class-navigation button:last-child:enabled')&&!document.querySelector('.assessment-results-form[inert]'),null,{timeout:6000});
   await nextExam.click({timeout:6000});
   await marks.getByText(/Next learner/).first().waitFor({timeout:6000});
   await root.getByRole('button',{name:'Back to assessments'}).click();
   await root.getByRole('button',{name:/Open Next exam/}).waitFor({timeout:6000});
   const saved=await f.admin(db=>db.query("SELECT r.mark FROM app.assessment_results r JOIN app.assessments a ON a.id=r.assessment_id WHERE a.section_id=$1 AND a.title='Large class' ORDER BY r.mark",[demoSection]));
   assert.deepEqual(saved.rows.map(row=>Number(row.mark)),Array.from({length:size},(_,i)=>i));
  }
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();}
});

for(const [name,width] of [['North',320],['South',390]])test(name+' teacher skips completed assessments and recovers concurrent marks and attendance edits',async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin});
 let web,browser;
 try{
  const seed=await prepareEnrolment(f),keys=['assessments.list','assessments.view','assessments.enter-results',...['list','view','generate','mark','submit'].map(action=>'attendance_sessions.'+action)];
  await browserSetupPrerequisites(f,{profile:'complete'});
  const role=await schoolRoleIdentity(f,name,{template:'teacher',keys,school:seed.school});
  const peerRole=await schoolRoleIdentity(f,name+' peer',{template:'teacher',keys,school:seed.school});
  await f.admin(async db=>{
   await db.query('UPDATE app.schools SET name=$2 WHERE id=$1',[seed.school,name]);
   const grants=keys.map(key=>capabilityKey(...key.split('.')));
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,now()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},grants]);
   const member=(await db.query('SELECT membership_id FROM app.role_bindings WHERE id=$1',[role.binding])).rows[0].membership_id;
   const profile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Demo teacher','ATT-TEACHER','active') RETURNING id",[tenantA])).rows[0].id;
   const binding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,now(),'active') RETURNING id",[tenantA,profile,member])).rows[0].id;
   const peerMember=(await db.query('SELECT membership_id FROM app.role_bindings WHERE id=$1',[peerRole.binding])).rows[0].membership_id;
   const peerProfile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Demo teacher','ATT-PEER','active') RETURNING id",[tenantA])).rows[0].id;
   const peerBinding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,now(),'active') RETURNING id",[tenantA,peerProfile,peerMember])).rows[0].id;
   const subject=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'DEMO','Demo subject','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
   const second=(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'Second',40,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id",[tenantA,seed.section])).rows[0].id;
   for(const section of [seed.section,second]){
    await db.query("INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id) VALUES($1,$2,$3,$4,$5,$6,current_date-30,$7)",[tenantA,seed.school,binding,seed.year,section,subject,f.member]);
    await db.query("INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id) VALUES($1,$2,$3,$4,$5,$6,current_date-30,$7)",[tenantA,seed.school,peerBinding,seed.year,section,subject,f.member]);
    const student=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES ($1,$2,$3,$4,'active') RETURNING id",[tenantA,seed.school,section===second?'B':'A',name+' learner'])).rows[0].id;
    await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES ($1,$2,$3,$4,$5,$6,current_date-26,true,'active')",[tenantA,student,seed.school,seed.programme,seed.year,section]);
   }
   await db.query(`INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark)
    SELECT $1,$2,$3,CASE WHEN n=0 THEN $4::uuid ELSE $5::uuid END,$6,'Demo subject','Exam '||n,current_date-n,100 FROM generate_series(0,27) n`,[tenantA,seed.school,seed.year,seed.section,second,subject]);
   await db.query(`INSERT INTO app.assessment_results(tenant_id,assessment_id,student_id,enrolment_id,mark,absent,grade_label,entered_by_user_id,entered_at)
    SELECT a.tenant_id,a.id,e.student_id,e.id,CASE WHEN a.title NOT IN ('Exam 1','Exam 2') THEN 0 END,a.title='Exam 1',CASE WHEN a.title='Exam 2' THEN 'A' END,$2,now()
    FROM app.assessments a JOIN app.enrolments e ON e.tenant_id=a.tenant_id AND e.section_id=a.section_id
    WHERE a.school_id=$1 AND a.title NOT IN ('Exam 0','Exam 24','Exam 27')`,[seed.school,f.user]);
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true});
  const context=await browser.newContext({viewport:{width,height:800}});const page=await context.newPage();
  page.setDefaultTimeout(8000);
  const signIn=await f.login({overrides:{sub:name}});
  await page.context().addCookies([{name:'myschool_session',value:signIn.session.split('=')[1],url:origin}]);
  await page.goto(origin);await page.getByRole('button',{name:/Tenant A/}).first().click();
  await page.goto(origin+workspacePath(tenantA,{view:'staff',schoolId:seed.school,panel:'assessments'}));
  const root=page.locator('.assessment-list'),button=name=>root.getByRole('button',{name});
  await root.getByText('Page 1 of 3').waitFor();
  assert.equal(await root.getByText('Complete',{exact:true}).count(),9);
  await button(/^Open Exam 0 for/).click();
  await root.getByLabel(/^Mark for/).fill('0');
  // Use an independent authenticated browser session so both saves start at the same ETag.
  const peer=await browser.newPage({viewport:{width:1280,height:800}});
  peer.setDefaultTimeout(8000);
  const other=await f.login({overrides:{sub:name+' peer'}});
  await peer.context().addCookies([{name:'myschool_session',value:other.session.split('=')[1],url:origin}]);
  await peer.goto(origin);await peer.getByRole('button',{name:/Tenant A/}).first().click();
  await peer.goto(origin+workspacePath(tenantA,{view:'staff',schoolId:seed.school,panel:'assessments'}));
  const peerList=peer.locator('.assessment-list');
  await peerList.getByRole('button',{name:/^Open Exam 0 for/}).click();
  await peerList.getByLabel(/^Remark for/).fill('Peer note');
  /** Wait for the peer's refreshed roster before racing the next save. */
  async function peerSave(value){
   await peerList.getByLabel(/^Mark for/).fill(value);
   await peerList.getByRole('button',{name:'Save results'}).click();
   await peerList.locator('[data-unsaved-results]').waitFor({state:'detached'});
   assert.equal(Number(await peerList.getByLabel(/^Mark for/).inputValue()),Number(value));
  }
  await peerSave('55');
  // Interrupt only the comparison read. The rejected save must leave the original form intact.
  await page.route('**/assessments/*',route=>route.fulfill({status:503,contentType:'application/json',body:'{"code":"UNAVAILABLE"}'}),{times:1});
  await button('Save results').click();
  await root.getByText(/Could not check the latest marks/).waitFor();
  assert.equal(await root.getByLabel(/^Mark for/).inputValue(),'0');
  await button('Save results').click();
  const review=root.getByRole('region',{name:'Review unsaved results'});
  await review.getByText(/Mark 55/).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await peerSave('65');
  await button('Keep my edit').click();
  assert.equal(await root.getByLabel(/^Mark for/).inputValue(),'0');
  assert.equal(await root.getByLabel(/^Remark for/).inputValue(),'Peer note');
  await button('Save results').click();
  await review.getByText(/Mark 65/).waitFor();
  await button('Use saved edit').click();
  assert.equal(Number(await root.getByLabel(/^Mark for/).inputValue()),65);
  assert.equal(await root.locator('[data-unsaved-results]').count(),0);
  await root.getByLabel(/^Mark for/).fill('0');
  await peerList.getByLabel(/^Remark for/).fill('Updated note');
  await peerSave('65');
  await button('Save results').click();
  await review.getByText('Your edits are ready to review.').waitFor();
  await button('Review restored edits').click();
  assert.ok(await root.getByLabel(/^Mark for/).evaluate(el=>el===document.activeElement));
  assert.equal(await root.getByLabel(/^Remark for/).inputValue(),'Updated note');
  assert.equal(await root.getByLabel(/^Mark for/).inputValue(),'0');
  if(name==='South')await page.route('**/assessments/*',route=>route.fulfill({status:503,contentType:'application/json',body:'{"code":"UNAVAILABLE"}'}),{times:1});
  await button('Save results').click();
  if(name==='South'){
   await button('Refresh saved results').waitFor();
   assert.equal(await root.locator('.assessment-results-form[inert]').count(),1);
   await button('Refresh saved results').click();
  }
  await page.getByText('Results saved.',{exact:true}).waitFor();
  await button(/Next class .*Exam 24/).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // A roster correction must invalidate a visible suggestion without opening an empty class.
  /** Simulate a concurrent correction to the second section’s placement date. */
  const changeStart=days=>f.admin(db=>db.query('UPDATE app.enrolments SET effective_from=current_date-$2::integer WHERE school_id=$1 AND section_id<>$3',[seed.school,days,seed.section]));
  await changeStart(23);
  await button(/Next class .*Exam 24/).click();
  await root.getByText('No other missing marks in this list.').waitFor();
  await changeStart(26);
  await button('Check again').click();
  await root.getByRole('heading',{name:'Exam 0',exact:true}).waitFor();
  await button(/Next class .*Exam 24/).click();
  await root.getByRole('heading',{name:'Exam 24',exact:true}).waitFor();
  assert.ok(await root.getByLabel(/^Mark for/).evaluate(el=>el===document.activeElement));
  await button('Back to assessments').click();
  await root.getByText('Page 3 of 3').waitFor();
  await root.getByText('No students',{exact:true}).waitFor();
  await root.getByLabel('Status',{exact:true}).selectOption('incomplete');
  await root.getByText('No students',{exact:true}).waitFor({state:'detached'});
  assert.equal(await root.locator('tbody tr').count(),1);
  await button(/^Open Exam 24 for/).click();
  await root.getByText('No other missing marks in this list.').waitFor();
  await root.getByLabel(/^Mark for/).fill('82');
  await button('Save results').click();
  await root.getByText('1 of 1 students marked · 0 remaining').waitFor();
  await page.waitForFunction(()=>!document.querySelector('[data-unsaved-results]'));
  await button('Back to assessments').click();
  await root.getByText('No missing marks in this list',{exact:true}).waitFor();
  assert.equal(await root.getByLabel('Status',{exact:true}).inputValue(),'incomplete');
  await button('Clear filters').click();
  await root.getByText('Page 1 of 3').waitFor();
  await root.getByLabel('Sort Assessments',{exact:true}).selectOption('results');
  await page.waitForFunction(()=>!document.querySelector('.operations-view[aria-busy=true]'));
  await root.getByLabel('Sort direction').selectOption('asc');
  await button(/^Open Exam 27 for/).waitFor();
  await button(/^Open Exam 27 for/).click();
  await root.getByText('No other missing marks in this list.').waitFor();
  // A second staff member records results while this teacher is still on the detail screen.
  await changeStart(27);
  await f.admin(async db=>{
   await db.query(`INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status)
    SELECT tenant_id,$2,school_id,programme_id,academic_year_id,section_id,current_date-27,true,'active' FROM app.enrolments WHERE school_id=$1 AND section_id<>$3`,[seed.school,seed.student,seed.section]);
   await db.query(`INSERT INTO app.assessment_results(tenant_id,assessment_id,student_id,enrolment_id,mark,absent,entered_by_user_id,entered_at)
    SELECT a.tenant_id,a.id,e.student_id,e.id,70,false,$2,now() FROM app.assessments a JOIN app.enrolments e ON e.section_id=a.section_id AND e.tenant_id=a.tenant_id
    WHERE a.school_id=$1 AND a.title='Exam 27'`,[seed.school,f.user]);
  });
  await button('Back to assessments').click();
  await root.getByText('Page 3 of 3').waitFor();
  assert.ok(await button(/^Open Exam 27 for/).evaluate(el=>el===document.activeElement));
  await button(/^Open Exam 27 for/).click();
  // An ineligible student must disappear without losing the other student's draft.
  await root.getByLabel(/^Mark for Placement fixture/).fill('88');
  await root.getByLabel(new RegExp('^Mark for '+name+' learner')).fill('79');
  await f.admin(db=>db.query('UPDATE app.enrolments SET effective_from=current_date-26 WHERE student_id=$1',[seed.student]));
  await button('Save results').click();
  await review.getByText(/no longer on this roster/).waitFor();
  assert.equal(await root.getByLabel(/^Mark for Placement fixture/).count(),0);
  assert.equal(await root.getByLabel(/^Mark for/).inputValue(),'79');
  await button('Save results').click();
  await review.waitFor({state:'detached'});
  await checkAttendanceRecovery(page,peer,origin,seed.school,name);
  await checkLargeRegister(f,seed,page,peer,origin,name);
  await peer.close();
  const suggestion=button(/^Next assessment/);
  await suggestion.waitFor();
  const title=await suggestion.evaluate(el=>el.textContent.split(' · ').at(-2));
  await f.admin(db=>db.query(`INSERT INTO app.assessment_results(tenant_id,assessment_id,student_id,enrolment_id,mark,absent,entered_by_user_id,entered_at)
    SELECT a.tenant_id,a.id,e.student_id,e.id,71,false,$2,now() FROM app.assessments a JOIN app.enrolments e ON e.section_id=a.section_id AND e.tenant_id=a.tenant_id
    WHERE a.school_id=$1 AND a.title=$3 AND e.student_id=$4`,[seed.school,f.user,title,seed.student]));
  await suggestion.click();
  await root.getByText(/The list changed/).waitFor();
  await root.getByRole('heading',{name:'Exam 27',exact:true}).waitFor();
  await f.admin(db=>db.query("UPDATE app.teacher_assignments SET status='ended',ends_on=current_date WHERE school_id=$1 AND section_id IN (SELECT id FROM app.sections WHERE academic_year_id=$2 AND name='Second')",[seed.school,seed.year]));
  await suggestion.click();
  await page.getByText(/Private details have been cleared/).first().waitFor();
  assert.equal(await root.count(),0);
  // This exam intentionally remains incomplete. Create it after testing next-assessment navigation.
  const permissionPage=await page.context().newPage();
  permissionPage.setDefaultTimeout(15000);
  await checkMarksPermission(f,role,seed,permissionPage,origin,name);
  await permissionPage.close();
 }finally{if(browser)await browser.close();if(web)web.kill();await f.close();}
});

/** Exercise two independent teacher sessions with a real partial register and a late submission. */
async function checkAttendanceRecovery(page,peer,origin,schoolId,name){
 const mobile=await page.context().newPage();
 await mobile.setViewportSize(page.viewportSize());
 mobile.setDefaultTimeout(8000);
 const url=origin+workspacePath(tenantA,{view:'staff',schoolId,panel:'attendance'});
 const local=mobile.locator('.attendance-content'),other=peer.locator('.attendance-content');
 const byButton=(area,name)=>area.getByRole('button',{name,exact:true});
 const learner='Attendance for '+name+' learner',minutes='Minutes late for '+name+' learner';
 await mobile.goto(url);
 await local.getByRole('button',{name:/Take attendance for .*Second/}).click();
 await local.getByLabel(learner).selectOption('late');
 await local.getByLabel(minutes).fill('7');
 await peer.goto(url);
 await other.getByRole('button',{name:/Continue attendance for .*Second/}).click();
 await other.getByLabel('Attendance for Placement fixture').selectOption('absent');
 await byButton(other,'Save attendance').click();
 await other.getByText(/1 of 2 students marked/).waitFor();
 // Interrupt the first comparison without resending the rejected command.
 await mobile.route('**/attendance-sessions/*',route=>route.fulfill({status:503,contentType:'application/json',body:'{"code":"UNAVAILABLE"}'}),{times:1});
 await byButton(local,'Save attendance').click();
 await byButton(local,'Retry').click();
 await byButton(local,'Review restored edits').click();
 assert.equal(await local.getByLabel(minutes).inputValue(),'7');
 assert.equal(await local.getByLabel('Attendance for Placement fixture').inputValue(),'absent');
 await other.getByLabel(learner).selectOption('late');
 await other.getByLabel(minutes).fill('12');
 await byButton(other,'Save attendance').click();
 await other.getByText(/Saved. Submit the register/).waitFor();
 await byButton(local,'Save attendance').click();
 const review=local.getByRole('region',{name:'Review unsaved attendance'});
 await review.getByText('Late · 7 min').waitFor();
 await review.getByText('Late · 12 min').waitFor();
 assert.ok(await byButton(local,'Submit register').isDisabled());
 assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 if(name==='South'){
  await byButton(review,'Use saved edit').click();
  assert.equal(await local.getByLabel(minutes).inputValue(),'12');
  assert.ok(await byButton(local,'Submit register').isEnabled());
  assert.equal(await local.locator('[data-unsaved-attendance]').count(),0);
  await local.getByLabel(minutes).fill('8');
  assert.ok(await byButton(local,'Submit register').isDisabled());
 }
 await byButton(other,'Submit register').click();
 await other.getByText(/Submitted. This register/).waitFor();
 if(name==='North')await byButton(review,'Keep my edit').click();
 await byButton(local,'Save attendance').click();
 await local.getByText(/Your pending changes were not applied/).waitFor();
 await local.getByText('Late · 12 min').waitFor();
 assert.equal(await local.getByRole('form',{name:'Mark attendance'}).count(),0);
 await mobile.close();
}

/** A peer changes both a confirmed row and two pending rows between real 200-entry commands. */
async function checkLargeRegister(f,seed,page,peer,origin,name){
 await f.admin(async db=>{
  const section=(await db.query(`INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status)
   SELECT tenant_id,academic_year_id,grade_id,programme_id,campus_id,'Large',250,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id`,[tenantA,seed.section])).rows[0].id;
  await db.query(`INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id)
   SELECT tenant_id,school_id,staff_binding_id,academic_year_id,$3,subject_id,starts_on,assigned_by_membership_id FROM app.teacher_assignments WHERE tenant_id=$1 AND section_id=$2`,[tenantA,seed.section,section]);
  await db.query(`INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark)
   SELECT tenant_id,school_id,academic_year_id,section_id,subject_id,'Demo subject','Batch exam',current_date-1,100
   FROM app.teacher_assignments WHERE section_id=$1 LIMIT 1`,[section]);
  await db.query(`WITH students AS (
   INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status)
   SELECT $1,$2,'BATCH-'||n,'Batch '||lpad(n::text,3,'0'),'active' FROM generate_series(1,231) n RETURNING id,tenant_id,school_id)
   INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status)
   SELECT tenant_id,id,school_id,$3,$4,$5,current_date-2,true,'active' FROM students`,[tenantA,seed.school,seed.programme,seed.year,section]);
 });
 const mobile=await page.context().newPage();
 mobile.setDefaultTimeout(15000);
 const url=origin+workspacePath(tenantA,{view:'staff',schoolId:seed.school,panel:'attendance'});
 const local=mobile.locator('.attendance-content'),other=peer.locator('.attendance-content');
 const form=local.locator('.attendance-mark-form'),search=form.getByRole('searchbox');
 const button=(area,label)=>area.getByRole('button',{name:label,exact:true});
 const size=form.getByLabel('Rows per page for Mark attendance'),sort=form.getByLabel('Sort Mark attendance');
 await mobile.goto(url);
 await local.getByRole('button',{name:/Take attendance for .*Large$/}).click();
 await button(form,'Mark all present').click();
 await search.fill('Batch 0');
 await size.selectOption('25');
 await sort.selectOption('0:descending');
 await button(form,'Next').click();
 /** Confirm the original search and display order, including the actual visible first row. */
 async function checkView(){
  await form.getByText('Page 2 of 4').waitFor();
  assert.equal(await search.inputValue(),'Batch 0');
  assert.equal(await size.inputValue(),'25');
  assert.equal(await sort.inputValue(),'0:descending');
  assert.equal(await form.locator('tbody tr:visible th').first().innerText(),'Batch 074');
 }
 await checkView();
 const batches=[];
 let release;
 const paused=new Promise(resolve=>{release=resolve;});
 await mobile.route('**/attendance-sessions/*/commands/mark',async route=>{
  const req=route.request();
  batches.push({ids:req.postDataJSON().entries.map(e=>e.roster_item_id),key:req.headers()['idempotency-key']});
  if(batches.length===2)await paused;
  if(name==='South'&&batches.length===3){
   const response=await route.fetch();
   assert.ok(response.ok());
   await route.fulfill({status:503,contentType:'application/json',body:'{"code":"UNAVAILABLE"}'});
  }else await route.continue();
 });
 const secondBatch=mobile.waitForRequest(req=>req.url().endsWith('/commands/mark')&&req.postDataJSON().entries.length===31);
 await button(form,'Save attendance').click();
 try{
  await secondBatch;
  await peer.goto(url);
  await other.getByRole('button',{name:/Continue attendance for .*Large$/}).click();
  await other.getByText('200 of 231 students marked · 31 remaining').waitFor();
  for(const n of ['001','205','229']){
   await other.getByRole('searchbox').fill('Batch '+n);
   await other.getByLabel('Attendance for Batch '+n,{exact:true}).selectOption('absent');
  }
  await button(other,'Save attendance').click();
  await other.getByText('202 of 231 students marked · 29 remaining').waitFor();
 }finally{release();}
 const panel=local.getByRole('region',{name:'Review unsaved attendance'});
 await panel.getByText(/200 entries already saved/).waitFor();
 await panel.getByText('Batch 205',{exact:true}).waitFor();
 await button(panel,'Keep my edit').click();
 await panel.getByText('Batch 229',{exact:true}).waitFor();
 await button(panel,'Use saved edit').click();
 await panel.getByText('30 unsaved across all pages.').waitFor();
 await checkView();
 await button(panel,'Review restored edits').click();
 await button(form,'Return to previous view').click();
 await checkView();
 await button(panel,'Review restored edits').click();
 await button(form,'Save attendance').click();
 if(name==='South')await button(mobile,'Retry the same request').click();
 await local.getByText(/Saved. Submit the register/).waitFor();
 await checkView();
 await button(local,'Back to classes').click();
 await local.getByRole('button',{name:/Continue attendance for .*Large$/}).click();
 await checkView();
 assert.deepEqual(batches.map(b=>b.ids.length),name==='South'?[200,31,30,30]:[200,31,30]);
 const first=new Set(batches[0].ids);
 assert.ok(batches[2].ids.every(id=>!first.has(id)));
 if(name==='South'){assert.ok(batches[2].key);assert.deepEqual(batches[2],batches[3]);}
 for(const [n,value] of [['001','absent'],['205','present'],['229','absent']]){
  await search.fill('Batch '+n);
  assert.equal(await form.getByLabel('Attendance for Batch '+n,{exact:true}).inputValue(),value);
 }
 await search.fill('Batch 0');
 await button(form,'Next').click();
 await checkView();
 await button(local,'Submit register').click();
 await local.getByText(/Submitted. This register/).waitFor();
 const locked=local.locator('.table-tools').filter({has:mobile.getByRole('table',{name:'Attendance',exact:true})});
 await locked.getByText('Page 2 of 4').waitFor();
 assert.equal(await locked.getByRole('searchbox').inputValue(),'Batch 0');
 assert.equal(await locked.locator('tbody tr:visible > :first-child').first().innerText(),'Batch 074');
 await checkLargeMarks(mobile,peer,origin,seed,name,f);
 await mobile.close();
}

/** Race a second teacher against a later request while viewing a filtered mobile page. */
async function checkLargeMarks(mobile,peer,origin,seed,name,f){
 const url=origin+workspacePath(tenantA,{view:'staff',schoolId:seed.school,panel:'assessments'});
 const button=(area,label)=>area.getByRole('button',{name:label,exact:true});
 const open=page=>page.getByRole('button',{name:/^Open Batch exam for/}).click();
 const marks=page=>page.getByRole('form',{name:'Enter results'});
 const form=marks(mobile),other=marks(peer),search=form.getByRole('searchbox');
 await mobile.goto(url);await open(mobile);
 await form.getByText('Paste marks from a spreadsheet').click();
 await form.getByLabel('Student numbers and marks').fill(Array.from({length:231},(_,i)=>'BATCH-'+(i+1)+'\t70').join('\n'));
 await button(form,'Fill blank marks').click();
 await form.getByText(/Filled 231 blank marks/).waitFor();
 await search.fill('Batch 230');
 await form.getByLabel(/^Mark for Batch 230/).fill('');
 await form.getByLabel(/^Grade\/GPA for Batch 230/).selectOption('A');
 await search.fill('Batch 231');
 await form.getByLabel(/^Absent: Batch 231/).check();
 await search.fill('Batch 0');
 await form.getByLabel('Rows per page for Results').selectOption('25');
 await form.getByLabel('Sort Results').selectOption('0:descending');
 await button(form,'Next').click();
 async function checkView(){
  await form.getByText('Page 2 of 4').waitFor();
  assert.equal(await search.inputValue(),'Batch 0');
  assert.match(await form.locator('tbody tr:visible th').first().innerText(),/^Batch 074/);
 }
 await checkView();
 let release;
 const paused=new Promise(resolve=>{release=resolve;}),batches=[];
 await mobile.route('**/assessments/*/commands/enter-results',async route=>{
  const request=route.request();
  batches.push({rows:request.postDataJSON().results,key:request.headers()['idempotency-key']});
  if(batches.length===2)await paused;
  if(name==='South'&&batches.length===4){
   const response=await route.fetch();
   assert.ok(response.ok());
   await route.fulfill({status:503,json:{code:'UNAVAILABLE'}});
  }else await route.continue();
 });
 const second=mobile.waitForRequest(req=>req.url().endsWith('/commands/enter-results')&&req.postDataJSON().results.length===31);
 await button(form,'Save results').click();
 try{
  await second;
  await transferStudent(f,seed,'BATCH-228');
  await peer.goto(url);await open(peer);
  for(const n of ['001','205','229']){
   await other.getByRole('searchbox').fill('Batch '+n);
   await other.getByLabel(new RegExp('^Mark for Batch '+n)).fill('85');
   if(n==='205')await other.getByLabel(/^Remark for Batch 205/).fill('Peer note');
  }
  await button(other,'Save results').click();
  await other.locator('xpath=self::*[@data-unsaved-results]').waitFor({state:'detached'});
  if(name==='North')await mobile.route('**/assessments/*',route=>route.fulfill({status:503,json:{code:'UNAVAILABLE'}}),{times:1});
 }finally{release();}
 if(name==='North')await button(mobile,'Check latest marks').click();
 const review=mobile.locator('.marks-review');
 await review.getByText(/200 results already saved/).waitFor();
 await review.getByText(/1 student is no longer on this roster/).waitFor();
 assert.equal(await form.getByLabel(/^Mark for Batch 228/).count(),0);
 await review.getByText(/^Batch 205/).waitFor();
 await button(review,'Keep my edit').click();
 await review.getByText(/^Batch 229/).waitFor();
 await button(review,'Use saved edit').click();
 await review.getByText('29 unsaved across all pages.').waitFor();
 await checkView();
 await button(review,'Review restored edits').click();
 await button(form,'Return to previous view').click();
 await checkView();
 await button(review,'Review restored edits').click();
 // A second edit lands during review. The transfer starts the day after the assessment.
 await form.getByLabel(/^Remark for Batch 205/).fill('My correction');
 await other.getByRole('searchbox').fill('Batch 205');
 await other.getByLabel(/^Mark for Batch 205/).fill('91');
 await other.getByLabel(/^Remark for Batch 205/).fill('Second note');
 await button(other,'Save results').click();
 await other.locator('xpath=self::*[@data-unsaved-results]').waitFor({state:'detached'});
 const original=await moveToday(f,seed,'BATCH-205');
 await button(form,'Save results').click();
 await review.getByText(/200 results already saved/).waitFor();
 await review.getByText('Review changes · 1 remaining').waitFor();
 await review.getByText(/^Batch 205/).waitFor();
 assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await button(review,name==='North'?'My score and saved remark':'Saved score and my remark').click();
 await review.getByText('29 unsaved across all pages.').waitFor();
 await checkView();
 await button(form,'Save results').click();
 if(name==='South')await button(mobile,'Retry the same request').click();
 await mobile.locator('[data-unsaved-results]').waitFor({state:'detached'});
 await checkView();
 assert.deepEqual(batches.map(b=>b.rows.length),name==='South'?[200,31,29,29,29]:[200,31,29,29]);
 const confirmed=new Set(batches[0].rows.map(r=>r.student_id));
 assert.ok(batches.slice(2).flatMap(b=>b.rows).every(r=>!confirmed.has(r.student_id)));
 if(name==='South'){assert.ok(batches[3].key);assert.deepEqual(batches[3],batches[4]);}
 await button(mobile,'Back to assessments').click();await open(mobile);await checkView();
 for(const [n,value] of [['001',85],['205',name==='North'?70:91],['229',85]]){
  await search.fill('Batch '+n);
  assert.equal(Number(await form.getByLabel(new RegExp('^Mark for Batch '+n)).inputValue()),value);
 }
 assert.equal(await form.getByLabel(/^Remark for Batch 205/).inputValue(),name==='North'?'Second note':'My correction');
 const history=await f.admin(db=>db.query(`SELECT r.enrolment_id FROM app.assessment_results r JOIN app.assessments a ON a.id=r.assessment_id
  WHERE a.school_id=$1 AND a.title='Batch exam' AND r.student_id=$2`,[seed.school,original.student_id]));
 assert.deepEqual(history.rows,[{enrolment_id:original.id}]);
 assert.equal(await form.getByLabel(/^Grade\/GPA for Batch 230/).inputValue(),'A');
 assert.ok(await form.getByLabel(/^Absent: Batch 231/).isChecked());
}

async function moveToday(f,seed,reference){
 return f.admin(async db=>{
  const old=(await db.query(`UPDATE app.enrolments e SET status='ended',effective_to=current_date-1
   FROM app.students s WHERE e.student_id=s.id AND s.school_id=$1 AND s.local_reference=$2 AND e.status='active'
   RETURNING e.id,e.student_id`,[seed.school,reference])).rows[0];
  await db.query(`INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status)
   SELECT tenant_id,$1,$2,programme_id,academic_year_id,id,current_date,true,'active' FROM app.sections WHERE academic_year_id=$3 AND name='Second'`,[old.student_id,seed.school,seed.year]);
  return old;
 });
}

async function transferStudent(f,seed,reference){
 const moved=await f.admin(db=>db.query(`UPDATE app.enrolments e SET section_id=(SELECT id FROM app.sections WHERE academic_year_id=$1 AND name='Second') FROM app.students s
  WHERE e.student_id=s.id AND s.school_id=$2 AND s.local_reference=$3`,[seed.year,seed.school,reference]));
 assert.equal(moved.rowCount,1);
}

/** Remove only the teacher's edit grant, either before a later write or during comparison. */
async function checkMarksPermission(f,role,seed,page,origin,name){
 await f.admin(db=>db.query(`INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark)
  SELECT tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,'Permission exam',current_date,100
  FROM app.assessments WHERE school_id=$1 AND title='Batch exam'`,[seed.school]));
 const path='**/assessments/*/commands/enter-results';
 await page.goto(origin+workspacePath(tenantA,{view:'staff',schoolId:seed.school,panel:'assessments'}));
 await page.getByRole('button',{name:/^Open Permission exam for/}).click();
 const form=page.getByRole('form',{name:'Enter results'});
 await form.waitFor();
 assert.equal(await form.getByLabel(/^Mark for Batch 205/).count(),0);
 await form.getByText('Paste marks from a spreadsheet').click();
 await form.getByLabel('Student numbers and marks').fill(Array.from({length:231},(_,i)=>i+1).filter(n=>n!==228&&n!==205).map(n=>'BATCH-'+n+'\t60').join('\n'));
 await form.getByRole('button',{name:'Fill blank marks'}).click();
 await form.getByText(/Filled 229 blank marks/).waitFor();
 const revoke=()=>f.admin(db=>db.query(`DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id=(SELECT id FROM app.permissions WHERE key='assessments.enter-results')`,[role.role]));
 let writes=0;
 await page.route(path,async route=>{
  if(++writes===2){
   if(name==='North')await revoke();
   else{
    await moveToday(f,seed,'BATCH-227');
    await page.route('**/assessments/*',async read=>{await revoke();await read.continue();},{times:1});
   }
  }
  await route.continue();
 });
 try{
  await form.getByRole('button',{name:'Save results'}).click();
  await page.getByText(/200 results already saved/).waitFor();
  assert.equal(await form.count(),0);
  assert.equal(await page.locator('.marks-review').count(),0);
  if(name==='North')await page.getByText(/Private details have been cleared/).first().waitFor();
  else{
   await page.getByText(/No additional marks were saved/).waitFor();
   assert.equal(await page.getByText(/Batch 227/).count(),0);
  }
  assert.equal(writes,2);
  const saved=await f.admin(db=>db.query(`SELECT count(*)::int AS total FROM app.assessment_results r JOIN app.assessments a ON a.id=r.assessment_id WHERE a.school_id=$1 AND a.title='Permission exam'`,[seed.school]));
  assert.equal(saved.rows[0].total,200);
 }finally{
  await f.admin(db=>db.query(`INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='assessments.enter-results' ON CONFLICT DO NOTHING`,[tenantA,role.role]));
 }
}
