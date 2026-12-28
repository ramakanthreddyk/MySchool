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
import {setupBinding} from '../helpers/setup-fixture.mjs';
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
   const keys=[...attendanceKeys.map(key=>capabilityKey('attendance_sessions',key.split('.').at(-1))),...academicKeys.map(key=>capabilityKey('assessments',key.split('.').at(-1)))];
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,now()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},keys]);
   for(const name of names){
    const student=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES ($1,$2,$3,$4,'active') RETURNING id",[tenantA,seed.school,'ATT-DEMO-'+crypto.randomUUID().slice(0,8),name])).rows[0].id;
    await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES ($1,$2,$3,$4,$5,$6,current_date-10,true,'active')",[tenantA,student,seed.school,seed.programme,seed.year,section]);
   }
   const teacher=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Demo teacher','active','en',1) RETURNING id")).rows[0].id;
   await db.query("INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,$2,'attendance-only-teacher',now())",[teacher,f.settings.issuer]);
   const membership=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,teacher])).rows[0].id;
   await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantA,membership,teacherRole.role,teacherRole.scope,f.user]);
   const profile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Demo teacher','ATT-TEACHER','active') RETURNING id",[tenantA])).rows[0].id;
   const binding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,now(),'active') RETURNING id",[tenantA,profile,membership])).rows[0].id;
   const subject=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'DEMO','Demo subject','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
   await db.query("INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id) VALUES($1,$2,$3,$4,$5,$6,current_date-10,$7)",[tenantA,seed.school,binding,seed.year,section,subject,f.member]);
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
  await root.getByRole('button',{name:'Back to classes',exact:true}).click();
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
   await fields.first().press('Enter');
   assert.ok(await fields.nth(2).evaluate(el=>el===document.activeElement));
   await fields.nth(1).fill('');
   await checkListActions(marks,'Marking shortcuts');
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
   const saved=await f.admin(db=>db.query("SELECT r.mark FROM app.assessment_results r JOIN app.assessments a ON a.id=r.assessment_id WHERE a.section_id=$1 AND a.title='Large class' ORDER BY r.mark",[demoSection]));
   assert.deepEqual(saved.rows.map(row=>Number(row.mark)),Array.from({length:size},(_,i)=>i));
  }
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();}
});
