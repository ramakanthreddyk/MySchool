import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {prepareEnrolment} from '../helpers/enrolment-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {setupBinding} from '../helpers/setup-fixture.mjs';
import {phase1Actions,capabilityKey} from '../../backend/setup/catalogue.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';


/** Seed only the school authority and lesson data needed by the timetable UI. */
async function timetableSchool(f){
 const seed=await prepareEnrolment(f);
 await browserSetupPrerequisites(f,{profile:'complete'});
 await setupBinding(f,{template:'academic_head',keys:['assessments.list','assessments.view','assessments.create'],kind:'school',school:seed.school});
 await setupBinding(f,{template:'attendance_admin',keys:['attendance_sessions.list','attendance_sessions.view','attendance_sessions.generate'],kind:'school',school:seed.school});
 await setupBinding(f,{template:'teacher',keys:[],kind:'school',school:seed.school});
 await setupBinding(f,{template:'owner',keys:['sections.list','grades.list','academic_years.list','students.list','enrolments.list'],kind:'school',school:seed.school});
 return f.admin(async db=>{
  const keys=Object.entries(phase1Actions).flatMap(([resource,actions])=>actions.map(action=>capabilityKey(resource,action)));
  await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,now()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},keys]);
  for(const resource of ['sections','grades','academic_years','students']){
   const key=capabilityKey(resource,'list');
   let capability=(await db.query('SELECT id FROM app.capability_definitions WHERE key=$1',[key])).rows[0]?.id;
   if(!capability)capability=(await db.query('INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,$2,$3,false,$4) RETURNING id',[key,'F04','list',{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,seed.item,capability,{schema_version:1,kind:'manifest',entries:[]}]);
  }
  const profile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Timetable Teacher','STAGE4-TEACHER','active') RETURNING id",[tenantA])).rows[0].id;
  const binding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,clock_timestamp(),'active') RETURNING id",[tenantA,profile,f.member])).rows[0].id;
  const subject=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'S4-MATH','Mathematics','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
  const assignment=(await db.query("INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id) VALUES($1,$2,$3,$4,$5,$6,current_date-10,$7) RETURNING id",[tenantA,seed.school,binding,seed.year,seed.section,subject,f.member])).rows[0].id;
  return{...seed,binding,assignment};
 });
}

test('Timetable Admin UI saves settings, previews, commits and moves a lesson in one browser session',async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin,mfaAcrValues:['fixture:mfa']});let web,browser,context;
 try{
  const seed=await timetableSchool(f);
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  context=await browser.newContext({viewport:{width:1280,height:900}});
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  const session=(await f.login()).session;assert.ok(session);
  await context.addCookies([{name:'myschool_session',value:session.split('=')[1],url:f.base}]);
  await page.goto(origin);
  const probe=await page.evaluate(async base=>({me:(await fetch(base+'/api/v1/me',{credentials:'include'})).status,memberships:(await fetch(base+'/api/v1/me/memberships',{credentials:'include'})).status,auth:await fetch(base+'/auth/status',{credentials:'include'}).then(r=>r.json())}),f.base);
  assert.equal(probe.me,200,'one fixture cookie must authenticate browser requests: '+JSON.stringify(probe));
  try{await page.locator('#tenants button').waitFor({timeout:5000});}catch(error){throw new Error('Fixture session did not reach tenant picker: '+JSON.stringify(probe)+'; errors '+JSON.stringify(errors)+'; '+(await page.locator('body').innerText()).slice(0,500),{cause:error});}
  await page.getByRole('button',{name:'Tenant A',exact:true}).click();
  const path=await page.evaluate(async({tenant,school})=>(await import('/workspace-routing.js')).workspacePath(tenant,{view:'staff',schoolId:school}),{tenant:tenantA,school:seed.school});
  await page.goto(origin+path);
  const root=page.getByRole('region',{name:'School operations for Placement school',exact:true});await root.waitFor();
  await root.getByRole('button',{name:/^Schedule and workload/}).click();
  await root.getByRole('tab',{name:'Timetable',exact:true}).click();
  await root.getByText('Configure timetable',{exact:true}).click();
  const section=root.getByRole('form',{name:'Save section timetable settings'});
  try{await section.waitFor({timeout:8000});}catch(error){throw new Error('Timetable settings did not render: '+JSON.stringify(errors)+'; '+(await root.innerText()).slice(0,1600),{cause:error});}
  await section.getByLabel('Starts',{exact:true}).fill('08:00');
  await section.getByLabel('Minutes per period').fill('45');await section.getByLabel('Periods per day').fill('4');
  for(const day of ['Monday','Tuesday','Wednesday','Thursday','Friday'])await section.getByLabel(day,{exact:true}).uncheck();
  await section.getByLabel('Saturday',{exact:true}).check();await section.getByLabel('Break period numbers').fill('3');
  await section.getByRole('button',{name:'Save section settings'}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Section timetable settings saved.').waitFor();
  const reopen=async()=>{const summary=root.getByText('Configure timetable',{exact:true});if(!await summary.evaluate(node=>node.parentElement.open))await summary.click();};
  await reopen();
  const requirements=root.getByRole('form',{name:'Save weekly subject requirements'});
  await requirements.getByLabel('Lessons per week for Mathematics Timetable Teacher').fill('2');
  await requirements.getByRole('button',{name:'Save weekly requirements'}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Weekly requirements saved.').waitFor();
  await reopen();
  const availability=root.getByRole('form',{name:'Save teacher availability'});
  await availability.getByLabel('Availability day').selectOption('6');
  await availability.getByLabel('From').fill('08:00');await availability.getByLabel('To').fill('09:30');
  await availability.getByRole('button',{name:'Add window'}).click();
  await availability.getByRole('button',{name:'Save availability'}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Teacher availability saved.').waitFor();
  await reopen();
  await root.getByLabel('Timetable view').selectOption('teacher');
  assert.equal(await root.getByLabel('Class or Teacher').inputValue(),seed.binding,'Teacher view uses the stable binding id');
  const teacherMatrix=root.getByRole('table',{name:'Teacher timetable matrix'});
  await teacherMatrix.getByText('Unavailable',{exact:true}).first().waitFor();
  await teacherMatrix.getByText('Outside working hours',{exact:true}).first().waitFor();
  await root.getByLabel('Timetable view').selectOption('class');
  await root.getByText('Configure timetable',{exact:true}).click();
  assert.equal(await section.isVisible(),false);
  await root.getByRole('button',{name:'Generate preview'}).click();
  const proposal=root.getByRole('region',{name:'Generated timetable preview'});
  await proposal.getByText('2 proposed lessons · 0 lessons still to schedule').waitFor();
  const classMatrix=root.getByRole('table',{name:'Class timetable matrix'}),timetableDay=root.locator('.timetable-toolbar').getByLabel('Day',{exact:true});
  await classMatrix.getByText('Break',{exact:true}).first().waitFor();
  assert.equal(await classMatrix.getByText('Proposed: Mathematics — Timetable Teacher',{exact:true}).count(),2);
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const scroll=classMatrix.locator('..');
  const timeColumn=await scroll.evaluate(panel=>{
   const cell=panel.querySelector('tbody th');
   const before=cell.getBoundingClientRect().left;
   panel.scrollLeft=panel.scrollWidth;
   return {scrollLeft:panel.scrollLeft,delta:cell.getBoundingClientRect().left-before};
  });
  assert.ok(timeColumn.scrollLeft>0,'the weekly timetable scrolls inside its panel');
  assert.ok(Math.abs(timeColumn.delta)<2,'the time column stays visible when scrolling');
  await timetableDay.selectOption('6');
  const daily=root.getByRole('table',{name:/^Daily timetable/});
  await daily.getByText('Proposed',{exact:true}).first().waitFor();
  assert.equal(await daily.getByText('Proposed',{exact:true}).count(),2);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await proposal.getByRole('button',{name:'Save generated timetable'}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Generated timetable saved.').waitFor();
  await reopen();
  const extended=root.getByRole('form',{name:'Save teacher availability'});
  await extended.getByLabel('Availability day').selectOption('6');
  await extended.getByLabel('From').fill('10:15');await extended.getByLabel('To').fill('11:00');
  await extended.getByRole('button',{name:'Add window'}).click();await extended.getByRole('button',{name:'Save availability'}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Teacher availability saved.').waitFor();
  await reopen();
  const move=root.getByRole('form',{name:'Move a timetable lesson'});
  await move.getByLabel('New period').selectOption('6:615:660');
  await move.getByRole('button',{name:'Move lesson'}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Lesson moved; the original remains in history.').waitFor();
  await reopen();
  await root.getByRole('table',{name:'Class timetable matrix',exact:true}).getByText('10:15–11:00',{exact:true}).waitFor();
  const snapshot=await f.admin(db=>db.query('SELECT status,start_minute,end_minute FROM app.teacher_timetable_slots WHERE tenant_id=$1 AND assignment_id=$2 ORDER BY start_minute',[tenantA,seed.assignment]));
  assert.equal(snapshot.rows.length,3);assert.equal(snapshot.rows.filter(row=>row.status==='active').length,2);
  assert.ok(snapshot.rows.some(row=>row.status==='active'&&row.start_minute===615));
  const extra=root.getByRole('form',{name:'Save weekly subject requirements'});
  await extra.getByLabel('Lessons per week for Mathematics Timetable Teacher').fill('4');
  await extra.getByRole('button',{name:'Save weekly requirements'}).click();
  await page.getByRole('region',{name:'Notifications'}).getByText('Weekly requirements saved.').waitFor();
  await reopen();
  await root.getByRole('button',{name:'Generate preview'}).click();
  const shortfall=root.getByRole('region',{name:'Generated timetable preview'});
  await shortfall.getByText('1 proposed lesson · 1 lesson still to schedule').waitFor();
  const shortfallText=await shortfall.getByRole('table',{name:'Lessons still to schedule'}).innerText();
  assert.match(shortfallText,/already has lessons|availability does not cover/,shortfallText);
  assert.equal(await shortfall.getByRole('button',{name:'Save generated timetable'}).count(),0);
  assert.deepEqual(errors,[]);
  for(const slot of (await f.admin(db=>db.query("SELECT id,version FROM app.teacher_timetable_slots WHERE tenant_id=$1 AND assignment_id=$2 AND status='active'",[tenantA,seed.assignment]))).rows){
   const response=await page.evaluate(async({base,tenant,id,version})=>fetch(base+`/api/v1/tenants/${tenant}/timetable-slots/${id}/commands/cancel`,{method:'POST',credentials:'include',headers:{Origin:location.origin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':crypto.randomUUID(),'If-Match':'"'+version+'"'},body:'{}'}).then(r=>r.status),{base:f.base,tenant:tenantA,id:slot.id,version:slot.version});
   assert.equal(response,200);
  }
  const ended=await page.evaluate(async({base,tenant,id})=>fetch(base+`/api/v1/tenants/${tenant}/teaching-assignments/${id}/commands/end`,{method:'POST',credentials:'include',headers:{Origin:location.origin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':crypto.randomUUID(),'If-Match':'"1"'},body:'{}'}).then(r=>r.status),{base:f.base,tenant:tenantA,id:seed.assignment});
  assert.equal(ended,200);
  await f.admin(db=>db.query("UPDATE app.sections SET status='closed' WHERE tenant_id=$1 AND id=$2 AND status='active'",[tenantA,seed.section]));
 }finally{await context?.close();await browser?.close();if(web){web.kill();await new Promise(resolve=>web.once('exit',resolve));}await f.close();}
});
