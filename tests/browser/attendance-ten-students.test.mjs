import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {prepareEnrolment} from '../helpers/enrolment-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {setupBinding} from '../helpers/setup-fixture.mjs';
import {phase1Actions,capabilityKey} from '../../backend/setup/catalogue.mjs';
import {waitForWeb} from '../helpers/web-fixture.mjs';

/** Pick a free loopback port so the test can run beside a developer server. */
async function freePort(){const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;}

/** Create ten clearly synthetic names without adding personal records to a school database. */
function randomDemoNames(){
 const first=['Ari','Bea','Cleo','Dev','Eli','Farah','Gray','Hana','Ivo','Jules','Kai','Lina','Mika','Nico','Omi','Pia','Remy','Sana','Tariq','Uma'];
 const last=['Birch','Cloud','Dale','Ember','Field','Grove','Harbor','Indigo','Juniper','Kite','Lake','Meadow','North','Orchard','Pine','Quarry','River','Stone','Vale','West'];
 const names=new Set();while(names.size<10)names.add('Demo '+first[crypto.randomInt(first.length)]+' '+last[crypto.randomInt(last.length)]);
 return [...names];
}

test('Ten synthetic students can be marked, saved and submitted in a class attendance register',async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin});let web,browser;
 try{
  const seed=await prepareEnrolment(f),names=randomDemoNames(),attendanceKeys=phase1Actions.attendance_sessions.map(action=>'attendance_sessions.'+action);
  await browserSetupPrerequisites(f,{profile:'complete'});
  await setupBinding(f,{template:'attendance_admin',keys:attendanceKeys,kind:'school',school:seed.school});
  const academicKeys=['assessments.list','assessments.view','assessments.create'];
  await setupBinding(f,{template:'academic_head',keys:academicKeys,kind:'school',school:seed.school});
  const teacherRole=await setupBinding(f,{template:'teacher',keys:[...attendanceKeys,...academicKeys],kind:'school',school:seed.school});
  const demoSection=await f.admin(async db=>{
   const section=(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'Demo attendance class',20,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id",[tenantA,seed.section])).rows[0].id;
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
  await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())})},body:''}));
  await page.goto(origin);await page.locator('#login').waitFor();await page.locator('#login').click();await page.getByRole('button',{name:'Tenant A',exact:true}).waitFor();await page.getByRole('button',{name:'Tenant A',exact:true}).click();
  await page.locator('.workspace-sidebar .workspace-nav-link').filter({hasText:'School tools'}).click();
  const root=page.getByRole('region',{name:'School operations for Placement school',exact:true});
  await root.getByRole('button',{name:/^Attendance/}).click();
  const section=root.getByLabel('Class / section',{exact:true});try{await section.waitFor({timeout:8000});}catch(error){throw new Error('Attendance could not offer a class: '+await root.innerText(),{cause:error});}if(await section.evaluate(element=>element.tagName==='SELECT'))await section.selectOption(demoSection);else await section.fill(demoSection);
  await root.getByRole('button',{name:'Open class register',exact:true}).click();
  const register=root.getByRole('form',{name:'Mark attendance',exact:true});await register.waitFor();
  const roster=register.getByRole('table',{name:'Mark attendance',exact:true});
  assert.equal(await roster.getByRole('row').count(),11,'ten students plus the header row should be visible');
  for(const name of names)await register.getByLabel('Attendance for '+name,{exact:true}).waitFor();
  await register.getByRole('button',{name:'Mark everyone present',exact:true}).click();
  const codes=['present','present','present','present','present','absent','absent','late','late','authorised_leave'];
  for(const [index,name]of names.entries()){
   await register.getByLabel('Attendance for '+name,{exact:true}).selectOption(codes[index]);
   if(codes[index]==='late')await register.getByLabel('Minutes late for '+name,{exact:true}).fill(index===7?'5':'12');
  }
  await register.getByRole('button',{name:'Save attendance',exact:true}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Attendance saved.',{exact:true}).waitFor();
  await root.getByRole('button',{name:'Submit register',exact:true}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Register submitted.',{exact:true}).waitFor();
  const session=(await f.admin(db=>db.query("SELECT id,status FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2 ORDER BY created_at DESC LIMIT 1",[tenantA,demoSection]))).rows[0];
  assert.equal(session.status,'submitted');
  const entries=(await f.admin(db=>db.query("SELECT e.code,count(*)::int AS n FROM app.attendance_entries e JOIN app.attendance_roster_items r ON r.tenant_id=e.tenant_id AND r.id=e.roster_item_id WHERE e.tenant_id=$1 AND r.session_id=$2 GROUP BY e.code ORDER BY e.code",[tenantA,session.id]))).rows;
  assert.deepEqual(Object.fromEntries(entries.map(row=>[row.code,row.n])),{absent:2,authorised_leave:1,late:2,present:5});
  fs.mkdirSync('planning/brain/evidence',{recursive:true});
  await root.evaluate(element=>{const scroll=element.querySelector('.table-scroll');if(scroll){scroll.style.maxHeight='none';scroll.style.overflow='visible';}});
  await page.getByRole('region',{name:'Notifications'}).evaluate(element=>{element.hidden=true;});
  await root.getByRole('table',{name:'Attendance',exact:true}).screenshot({path:'planning/brain/evidence/attendance-ten-students.png'});
  await root.getByRole('button',{name:'Back to registers',exact:true}).click();
  const classTable=root.getByRole('table',{name:'Daily attendance by class',exact:true}),classRow=classTable.getByRole('row').filter({hasText:'Demo attendance class'});
  await classRow.getByText('Submitted',{exact:true}).waitFor();
  assert.deepEqual((await classRow.getByRole('cell').allTextContents()).slice(1,6),['5','2','2','1','10']);
  await page.locator('.operations-view').screenshot({path:'planning/brain/evidence/attendance-class-summary-desktop.png'});
  const attendanceDay=root.getByRole('form',{name:'Choose attendance date',exact:true}).getByLabel('Date',{exact:true});
  await attendanceDay.fill(new Date(Date.parse(seed.today)-86400000).toISOString().slice(0,10));await attendanceDay.press('Tab');
  await classRow.getByText('Not taken',{exact:true}).waitFor();
  assert.equal((await classRow.getByRole('cell').allTextContents())[1],'—');
  await attendanceDay.fill(seed.today);await attendanceDay.press('Tab');await classRow.getByText('Submitted',{exact:true}).waitFor();
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,JSON.stringify(await page.evaluate(()=>({documentWidth:document.documentElement.scrollWidth,width:innerWidth,scrolls:[...document.querySelectorAll('.table-scroll')].map(element=>({width:element.clientWidth,scroll:element.scrollWidth,overflow:getComputedStyle(element).overflow,style:element.getAttribute('style')}))}))));
  await page.locator('.operations-view').screenshot({path:'planning/brain/evidence/attendance-class-summary-phone.png'});
  await root.getByRole('form',{name:'Start an attendance register',exact:true}).getByLabel('Class / section',{exact:true}).selectOption(demoSection);
  await root.getByRole('button',{name:'Open class register',exact:true}).click();await root.getByRole('table',{name:'Attendance',exact:true}).waitFor();
  assert.equal((await f.admin(db=>db.query('SELECT count(*)::int AS n FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2',[tenantA,demoSection]))).rows[0].n,1);
  const administrator=await f.login(),reopen=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions/commands/generate',{method:'POST',headers:{Cookie:administrator.session,Origin:origin,'Content-Type':'application/json','X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({section_id:demoSection,local_date:seed.today,kind:'daily'})});assert.equal(reopen.status,201);assert.equal((await reopen.json()).id,session.id);
  assert.equal((await f.admin(db=>db.query('SELECT count(*)::int AS n FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2',[tenantA,demoSection]))).rows[0].n,1);
  const teacher=await f.login({overrides:{sub:'attendance-only-teacher'}}),teacherList=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions?schoolId='+seed.school+'&from='+seed.today+'&to='+seed.today,{headers:{Cookie:teacher.session}});
  assert.equal(teacherList.status,200);const teacherData=await teacherList.json();assert.deepEqual(teacherData.classes.map(item=>item.id),[demoSection]);assert.equal(teacherData.data[0].present_count,5);
  const otherClass=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions/commands/generate',{method:'POST',headers:{Cookie:teacher.session,Origin:origin,'Content-Type':'application/json','X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({section_id:seed.section,local_date:seed.today,kind:'daily'})});assert.equal(otherClass.status,404);
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();}
});
