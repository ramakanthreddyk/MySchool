import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture,tenantA,tenantB} from '../helpers/auth-fixture.mjs';
import {prepareEnrolment} from '../helpers/enrolment-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {setupBinding} from '../helpers/setup-fixture.mjs';
import {phase1Actions,capabilityKey} from '../../backend/setup/catalogue.mjs';
import {devAccessRelaxed} from '../../backend/access/policy.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';


/** Set up a Teacher with one English assignment and three unrelated assessments. */
async function teacherSchool(f){
 const seed=await prepareEnrolment(f);await browserSetupPrerequisites(f,{profile:'complete'});
 await setupBinding(f,{template:'academic_head',keys:['assessments.list','assessments.view','assessments.create'],kind:'school',school:seed.school});
 await setupBinding(f,{template:'attendance_admin',keys:['attendance_sessions.list','attendance_sessions.view','attendance_sessions.generate'],kind:'school',school:seed.school});
 const role=await setupBinding(f,{template:'teacher',keys:['assessments.list','assessments.view','assessments.create','assessments.edit','assessments.enter-results','attendance_sessions.list','attendance_sessions.view','teaching_assignments.list','timetable_slots.list'],kind:'school',school:seed.school});
 return f.admin(async db=>{
  const keys=Object.entries(phase1Actions).flatMap(([resource,actions])=>actions.map(action=>capabilityKey(resource,action)));
  await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,now()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},keys]);
  const teacher=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Scope Teacher','active','en',1) RETURNING id")).rows[0].id;
  await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,$2,$3,now())',[teacher,f.settings.issuer,'scope-teacher']);
  const membership=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,teacher])).rows[0].id;
  await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantA,membership,role.role,role.scope,f.user]);
  const profile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Scope Teacher','SCOPE-TEACHER','active') RETURNING id",[tenantA])).rows[0].id;
  const binding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,clock_timestamp(),'active') RETURNING id",[tenantA,profile,membership])).rows[0].id;
  const english=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'ENG','English','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
  const maths=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'MATH','Mathematics','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
  const otherSection=(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) SELECT tenant_id,academic_year_id,grade_id,programme_id,campus_id,'Other',20,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id",[tenantA,seed.section])).rows[0].id;
  const assignment=(await db.query("INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id) VALUES($1,$2,$3,$4,$5,$6,current_date-20,$7) RETURNING id",[tenantA,seed.school,binding,seed.year,seed.section,english,f.member])).rows[0].id;
  const assessments={};
  for(const [kind,section,subject,name] of [['assigned',seed.section,english,'English'],['otherSubject',seed.section,maths,'Mathematics'],['otherSection',otherSection,english,'English'],['classLevel',seed.section,null,'Class']]){
   assessments[kind]=(await db.query('INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark) VALUES($1,$2,$3,$4,$5,$6,$7,current_date,100) RETURNING id',[tenantA,seed.school,seed.year,section,subject,name,kind+' scope check'])).rows[0].id;
  }
  await db.query("INSERT INTO app.attendance_sessions(tenant_id,section_id,local_date,kind,status,roster_version) SELECT $1,$2,current_date-n,'daily','open',1 FROM generate_series(0,11) AS n",[tenantA,seed.section]);
  await db.query("INSERT INTO app.attendance_sessions(tenant_id,section_id,local_date,kind,status,roster_version) VALUES($1,$2,current_date,'daily','open',1)",[tenantA,otherSection]);
  return{...seed,teacher,membership,binding,assignment,english,maths,otherSection,assessments};
 });
}

/** Request a school owner using the same authenticated fixture cookie. */
async function schoolRequest(f,cookie,path,{body,version}={}){
 const response=await fetch(f.base+`/api/v1/tenants/${tenantA}/`+path,{method:body?'POST':'GET',headers:{Cookie:cookie,...(body?{Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()}:{}),...(version?{'If-Match':'"'+version+'"'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return{status:response.status,data:await response.json()};
}

test('Teacher uses a multi-class timetable and loses assessment access when the membership ends',async()=>{
 assert.equal(devAccessRelaxed(),false,'acceptance fixture must not bypass authorisation');
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin});let web,browser,context;
 try{
  const seed=await teacherSchool(f),teacherCookie=(await f.login({overrides:{sub:'scope-teacher'}})).session,adminCookie=(await f.login()).session;
  assert.ok(teacherCookie&&adminCookie);
  const list=await schoolRequest(f,teacherCookie,`assessments?schoolId=${seed.school}`);
  assert.equal(list.status,200,JSON.stringify(list.data));
  assert.deepEqual(list.data.data.map(item=>item.id),[seed.assessments.assigned]);
  const filtered=await schoolRequest(f,teacherCookie,`assessments?schoolId=${seed.school}&q=assigned&sort=title&order=asc&limit=1&offset=0`);
  assert.equal(filtered.status,200);assert.equal(filtered.data.total,1);assert.equal(filtered.data.data[0].id,seed.assessments.assigned);
  const deniedSearch=await schoolRequest(f,teacherCookie,`assessments?schoolId=${seed.school}&q=otherSubject&limit=1&offset=0`);
  assert.equal(deniedSearch.status,200);assert.equal(deniedSearch.data.total,0);
  const beyond=await schoolRequest(f,teacherCookie,`assessments?schoolId=${seed.school}&limit=1&offset=1`);
  assert.equal(beyond.status,200);assert.equal(beyond.data.total,1);assert.deepEqual(beyond.data.data,[]);
  const attendance=await schoolRequest(f,teacherCookie,`attendance-sessions?schoolId=${seed.school}&q=Grade&status=open&sort=class&order=asc&limit=1&offset=0`);
  assert.equal(attendance.status,200);assert.equal(attendance.data.total,12);assert.equal(attendance.data.data[0].section_id,seed.section);
  assert.deepEqual(attendance.data.history_classes.map(item=>item.id),[seed.section]);
  const attendanceNext=await schoolRequest(f,teacherCookie,`attendance-sessions?schoolId=${seed.school}&status=open&sort=date&order=desc&limit=10&offset=10`);
  assert.equal(attendanceNext.status,200);assert.equal(attendanceNext.data.total,12);assert.equal(attendanceNext.data.data.length,2);
  const classRange=await schoolRequest(f,teacherCookie,`attendance-sessions?schoolId=${seed.school}&sectionId=${seed.section}&from=${seed.today}&to=${seed.today}&status=open&sort=date&order=asc&limit=10&offset=0`);
  assert.equal(classRange.status,200);assert.equal(classRange.data.total,1);assert.equal(classRange.data.data[0].section_id,seed.section);
  const otherClass=await schoolRequest(f,teacherCookie,`attendance-sessions?schoolId=${seed.school}&sectionId=${seed.otherSection}&limit=10&offset=0`);
  assert.equal(otherClass.status,200);assert.equal(otherClass.data.total,0);
  const hiddenAttendance=await schoolRequest(f,teacherCookie,`attendance-sessions?schoolId=${seed.school}&q=Other&limit=1&offset=0`);
  assert.equal(hiddenAttendance.status,200);assert.equal(hiddenAttendance.data.total,0);
  const otherTenant=await fetch(f.base+`/api/v1/tenants/${tenantB}/attendance-sessions?schoolId=${seed.school}&limit=1&offset=0`,{headers:{Cookie:teacherCookie}});assert.ok([403,404].includes(otherTenant.status));
  assert.equal((await schoolRequest(f,teacherCookie,`assessments/${seed.assessments.assigned}`)).status,200);
  for(const id of [seed.assessments.otherSubject,seed.assessments.otherSection,seed.assessments.classLevel]){
   assert.equal((await schoolRequest(f,teacherCookie,`assessments/${id}`)).status,404);
   assert.equal((await schoolRequest(f,teacherCookie,`assessments/${id}/commands/edit`,{body:{title:'Denied edit'},version:1})).status,404);
  }
  assert.equal((await schoolRequest(f,teacherCookie,'assessments',{body:{section_id:seed.section,subject_id:seed.maths,subject_name:'Mathematics',title:'Denied create',assessed_on:seed.today,max_mark:'100'}})).status,404);
  assert.equal((await schoolRequest(f,teacherCookie,'assessments',{body:{section_id:seed.otherSection,subject_id:seed.english,subject_name:'English',title:'Denied other class',assessed_on:seed.today,max_mark:'100'}})).status,404);
  await f.admin(async db=>{
   const second=(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) SELECT tenant_id,academic_year_id,grade_id,programme_id,campus_id,'West',20,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id",[tenantA,seed.section])).rows[0].id;
   const profile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Other Teacher','OTHER-TEACHER','active') RETURNING id",[tenantA])).rows[0].id;
   const anotherBinding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,clock_timestamp(),'active') RETURNING id",[tenantA,profile,f.member])).rows[0].id;
   const assignments=[];
   for(const [binding,section,subject] of [[seed.binding,second,seed.english],[anotherBinding,seed.otherSection,seed.maths]]){
    const result=await db.query('INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id) VALUES($1,$2,$3,$4,$5,$6,current_date-20,$7) RETURNING id',[tenantA,seed.school,binding,seed.year,section,subject,f.member]);
    assignments.push(result.rows[0].id);
   }
   for(const [assignment,start] of [[seed.assignment,480],[assignments[0],525],[assignments[1],570]])await db.query('INSERT INTO app.teacher_timetable_slots(tenant_id,assignment_id,weekday,start_minute,end_minute,created_by_membership_id) VALUES($1,$2,1,$3,$4,$5)',[tenantA,assignment,start,start+45,f.member]);
  });
  const schoolWeek=await schoolRequest(f,adminCookie,`timetable-slots?schoolId=${seed.school}&weekday=1`);
  assert.equal(schoolWeek.status,200);
  assert.equal(schoolWeek.data.data.length,3);
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  context=await browser.newContext({viewport:{width:1280,height:900}});
  await context.addCookies([{name:'myschool_session',value:teacherCookie.split('=')[1],url:f.base}]);
  const page=await context.newPage(),failed=[],requested=[];page.on('pageerror',error=>failed.push(error.message));
  page.on('response',response=>{const path=new URL(response.url()).pathname;if(path.includes('/api/v1/tenants/')){requested.push(path);if([403,404].includes(response.status()))failed.push(response.status()+' '+path);}});
  const route=await page.goto(origin).then(()=>page.evaluate(async({tenant,school})=>(await import('/workspace-routing.js')).workspacePath(tenant,{view:'dashboard',schoolId:school}),{tenant:tenantA,school:seed.school}));
  await page.goto(origin+route);
  const overview=page.getByRole('region',{name:'School dashboard'});await overview.waitFor();
  await overview.getByText('Assigned classes',{exact:true}).first().waitFor();
  await overview.locator('[aria-busy="true"]').waitFor({state:'hidden',timeout:10000}).catch(()=>{});
  assert.equal(requested.some(path=>path.endsWith('/teacher-candidates')),false,'Teacher Overview must not request administrator candidates');
  assert.deepEqual(failed,[]);
  await page.goto(origin+`/tenants/${tenantA}/workspace/staff/${seed.school}?panel=schedule`);
  const schedule=page.getByRole('region',{name:'Weekly timetable'});
  const week=schedule.getByRole('table',{name:'Teacher timetable matrix'});
  await week.getByText('English — Grade / Section West',{exact:true}).waitFor();
  assert.doesNotMatch(await week.innerText(),/Mathematics|Other/);
  await page.setViewportSize({width:360,height:850});
  await schedule.getByLabel('Day',{exact:true}).selectOption('1');
  const daily=schedule.getByRole('table',{name:'Daily timetable · Scope Teacher · Monday'});
  await daily.getByText('Grade / Section West',{exact:true}).waitFor();
  assert.equal(await daily.locator('tbody tr').count(),2);
  assert.match(await daily.innerText(),/08:00–08:45[\s\S]*08:45–09:30/);
  assert.doesNotMatch(await daily.innerText(),/Mathematics|Other/);
  assert.equal(await schedule.getByText('Configure timetable',{exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await schedule.getByLabel('Day',{exact:true}).selectOption('7');
  await schedule.getByText('No assigned lessons for this day',{exact:true}).waitFor();
  assert.equal(requested.some(path=>path.endsWith('/teacher-candidates')),false);
  assert.deepEqual(failed,[]);
  const before=await schoolRequest(f,adminCookie,`teaching-assignments?schoolId=${seed.school}`);
  assert.equal(before.status,200);assert.equal(before.data.items.find(item=>item.id===seed.assignment).status,'active');
  await schedule.getByLabel('Day',{exact:true}).selectOption('1');
  await daily.getByText('Grade / Section West',{exact:true}).waitFor();
  await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='ended' WHERE tenant_id=$1 AND id=$2",[tenantA,seed.membership]));
  await page.reload();
  await page.getByText('No current access to this organisation.',{exact:true}).waitFor();
  assert.equal(await schedule.count(),0);
  const after=await schoolRequest(f,adminCookie,`teaching-assignments?schoolId=${seed.school}`);
  assert.equal(after.status,200,JSON.stringify(after.data));
  const stale=after.data.items.find(item=>item.id===seed.assignment);
  assert.equal(stale.status,'ended');assert.equal(stale.stored_status,'active');
  assert.notEqual((await schoolRequest(f,teacherCookie,`assessments?schoolId=${seed.school}`)).status,200,'ended membership must lose effective access');
  assert.equal((await schoolRequest(f,adminCookie,`timetable-slots`,{body:{assignment_id:seed.assignment,weekday:6,start_minute:480,end_minute:525}})).status,404,'stale assignment cannot receive a slot');
  assert.equal((await schoolRequest(f,adminCookie,`timetable-generation/commands/preview`,{body:{school_id:seed.school,sections:[{section_id:seed.section,weekdays:[6],day_start:480,period_minutes:45,period_count:2,break_periods:[]}],lessons:[{assignment_id:seed.assignment,lessons_per_week:1,block_periods:1}]}})).status,404,'stale assignment cannot be generated');
  await f.admin(db=>db.query("UPDATE app.teacher_assignments SET status='ended',ends_on=GREATEST(starts_on,current_date),version=version+1 WHERE tenant_id=$1 AND id=$2 AND status='active'",[tenantA,seed.assignment]));
  await f.admin(db=>db.query("UPDATE app.sections SET status='closed' WHERE tenant_id=$1 AND id=$2 AND status='active'",[tenantA,seed.otherSection]));
 }finally{await context?.close();await browser?.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();}
});
