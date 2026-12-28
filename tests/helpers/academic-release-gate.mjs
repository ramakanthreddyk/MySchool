import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {tenantA,tenantB} from './auth-fixture.mjs';
import {prepareEnrolment} from './enrolment-fixture.mjs';
import {browserSetupPrerequisites} from './browser-setup-prerequisites.mjs';
import {setupBinding} from './setup-fixture.mjs';
import {phase1Actions,capabilityKey} from '../../backend/setup/catalogue.mjs';
import {freePort,waitForWeb} from './web-fixture.mjs';
import {localFixture} from './local-auth-fixture.mjs';
import {seedStudents} from './student-fixture.mjs';
import {seedGuardians} from './guardian-fixture.mjs';
import {seedGuardianLinks} from './guardian-link-fixture.mjs';
import {academicBrowserJourney,academicCommand,browserWrite,connectAcademicParent,registerAcademicStudent} from './academic-browser-journey.mjs';
import {openFixtureSchool} from './school-operations-browser.mjs';

/** Drive the same labelled Student through registration, Teacher work and approved Family reads. */
export async function runAcademicReleaseGate(){
 const origin='http://127.0.0.1:'+await freePort(),f=await localFixture({webOrigin:origin,oidc:true,mfaAcrValues:['fixture:mfa']});let web,browser,journey;
 const studentName='Academic E2E Student',rosterControl='Academic E2E Roster Control',examTitle='Academic E2E Mathematics';
 try{
  const seed=await prepareEnrolment(f);
  const students=await seedStudents(f,{setup:seed,schools:{[tenantA]:[seed.school]}});
  const guardians=await seedGuardians(f,{students,template:'owner'});
  await seedGuardianLinks(f,{guardians,template:'owner'});
  await browserSetupPrerequisites(f,{profile:'complete'});
  await setupBinding(f,{keys:['tenant_memberships.create','tenant_memberships.view']});
  const academicManagerKeys=[...phase1Actions.assessments.map(action=>'assessments.'+action),'sections.list','sections.view','academic_years.list','academic_years.view','grades.list','grades.view','programmes.list','programmes.view'];
  await setupBinding(f,{template:'academic_head',keys:academicManagerKeys,kind:'school',school:seed.school});
  await setupBinding(f,{template:'attendance_admin',keys:phase1Actions.attendance_sessions.map(action=>'attendance_sessions.'+action),kind:'school',school:seed.school});
  const data=await f.admin(async db=>{
   const sectionA=(await db.query(`INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status)
    SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'6-A',100,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id`,[tenantA,seed.section])).rows[0].id;
   const sectionB=(await db.query(`INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status)
    SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'7-B',100,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id`,[tenantA,seed.section])).rows[0].id;
   const mathematics=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'MATH','Mathematics','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
   const english=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'ENG','English','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
   const secondStudent=seed.student;
   await db.query("UPDATE app.students SET legal_name='Unlinked academic control' WHERE id=$1",[secondStudent]);
   await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES($1,$2,$3,$4,$5,$6,current_date-10,true,'active')",[tenantA,secondStudent,seed.school,seed.programme,seed.year,sectionB]);
   const peer=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES($1,$2,'ACADEMIC-E2E-CONTROL',$3,'active') RETURNING id",[tenantA,seed.school,rosterControl])).rows[0].id;
   await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES($1,$2,$3,$4,$5,$6,current_date,true,'active')",[tenantA,peer,seed.school,seed.programme,seed.year,sectionA]);
   const operator=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Academic release platform operator','active','en',1) RETURNING id")).rows[0].id;
   await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,$2,$3,now())',[operator,f.settings.issuer,'academic-platform']);
   await db.query("INSERT INTO app.platform_operator_bindings(user_id,role,effective_from,granted_by_user_id) VALUES($1,'operations',now()-interval '1 day',$2)",[operator,seed.reviewer]);
   const parentKeys=['portal.children','portal.attendance','portal.results'];
   const ceiling={schema_version:1,kind:'manifest',entries:[...parentKeys.map(text=>({key:'permission',value_type:'text',text})),{key:'scope_kind',value_type:'text',text:'school'}]};
   const parentRole=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES($1,'Academic Parent portal','guardian','active',$2) RETURNING id",[tenantA,ceiling])).rows[0].id;
   await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key=ANY($3::text[])",[tenantA,parentRole,parentKeys]);
   const teacherUser=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Synthetic 6-A teacher','active','en',1) RETURNING id")).rows[0].id;
   await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,$2,$3,clock_timestamp())',[teacherUser,f.settings.issuer,'teacher-workflow']);
   const teacherMember=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',clock_timestamp()-interval '1 day',1) RETURNING id",[tenantA,teacherUser])).rows[0].id;
   const teacherProfile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Synthetic 6-A teacher','TEACHER-6A','active') RETURNING id",[tenantA])).rows[0].id;
   const teacherBinding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,clock_timestamp(),'active') RETURNING id",[tenantA,teacherProfile,teacherMember])).rows[0].id;
   /** Bind an isolated school role with exactly the listed permissions. */
   async function bindRole(membership,template,keys){
    const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES($1,'school',$2) RETURNING id",[tenantA,seed.school])).rows[0].id;
    const ceiling={schema_version:1,kind:'manifest',entries:[...keys.map(key=>({key:'permission',value_type:'text',text:key})),{key:'scope_kind',value_type:'text',text:'school'}]};
    const role=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES($1,$2,$3,'active',$4) RETURNING id",[tenantA,'Teacher workflow '+template,template,ceiling])).rows[0].id;
    for(const key of keys)await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key=$3",[tenantA,role,key]);
    await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES($1,$2,$3,$4,clock_timestamp()-interval '1 day',$5)",[tenantA,membership,role,scope,f.user]);
    return{role,scope};
   }
   const teacherKeys=[...phase1Actions.attendance_sessions.map(action=>'attendance_sessions.'+action),...['list','view','create','edit','enter-results'].map(action=>'assessments.'+action),'sections.list','sections.view'];
   const teacherRole=await bindRole(teacherMember,'teacher',teacherKeys);
   const reviewerMember=(await db.query('SELECT id FROM app.tenant_memberships WHERE tenant_id=$1 AND user_id=$2',[tenantA,seed.reviewer])).rows[0].id;
   await bindRole(reviewerMember,'academic_head',['assessments.list','assessments.view','assessments.review','assessments.publish','enrolments.view','enrolments.approve','students.view','students.view.personal','academic_years.view','programmes.view','sections.view']);
   const replacementUser=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Replacement teacher','active','en',1) RETURNING id")).rows[0].id;
   const replacementMember=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,replacementUser])).rows[0].id;
   const replacementProfile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Replacement teacher','TEACHER-NEXT','active') RETURNING id",[tenantA])).rows[0].id;
   const replacementBinding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,now(),'active') RETURNING id",[tenantA,replacementProfile,replacementMember])).rows[0].id;
   await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantA,replacementMember,teacherRole.role,teacherRole.scope,f.user]);
   for(const resource of ['sections','grades','programmes'])for(const action of ['list','view']){
    const key=capabilityKey(resource,action),capability=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES($1,'F04',$2,false,$3) ON CONFLICT(key) DO UPDATE SET module=EXCLUDED.module,action=EXCLUDED.action RETURNING id",[key,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
    await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES($1,$2,$3,clock_timestamp()-interval '1 day','active',$4,1)",[tenantA,seed.item,capability,{schema_version:1,kind:'manifest',entries:[]}]);
   }
  for(const action of ['list','view']){
  const yearViewKey=capabilityKey('academic_years',action),yearView=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES($1,'F04',$3,false,$2) ON CONFLICT(key) DO UPDATE SET module=EXCLUDED.module,action=EXCLUDED.action RETURNING id",[yearViewKey,{schema_version:1,kind:'manifest',entries:[]},action])).rows[0].id;
  await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES($1,$2,$3,clock_timestamp()-interval '1 day','active',$4,1)",[tenantA,seed.item,yearView,{schema_version:1,kind:'manifest',entries:[]}]);
   }
  const capabilityKeys=Object.entries(phase1Actions).flatMap(([table,actions])=>actions.map(action=>capabilityKey(table,action)));
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,clock_timestamp()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},capabilityKeys]);
   const otherAssessment=(await db.query(`INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark)
    VALUES($1,$2,$3,$4,$5,'Mathematics','7-B restricted exam',current_date,100) RETURNING id`,[tenantA,seed.school,seed.year,sectionB,mathematics])).rows[0].id;
  return{sectionA,sectionB,secondStudent,peer,mathematics,english,teacherBinding,replacementBinding,otherAssessment};
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  journey=academicBrowserJourney({browser,fixture:f,origin});
  const api=`/api/v1/tenants/${tenantA}`,desktop={width:1440,height:900},phone={width:390,height:844};
  const commandTarget={base:f.base,origin};
  journey.stage('Platform Admin','open the same organisation and verify its school');
  const platform=await journey.signIn(await journey.open('platform',desktop),'academic-platform','/platform/onboarding#organisations');
  await platform.page.getByRole('button',{name:'Manage Tenant A',exact:true}).click();
  await platform.page.getByRole('tab',{name:'Schools',exact:true}).click();
  await platform.page.getByText('Placement school',{exact:true}).waitFor();
  journey.stage('School Admin','register the Student and independently approve and apply the placement');
  const admin=await journey.signIn(await journey.open('school-admin',desktop),'subject-one');
  const reviewer=await journey.signIn(await journey.open('school-reviewer',desktop),'placement-reviewer');
  const {student,enrolment}=await registerAcademicStudent({origin,admin,reviewer,school:seed.school,year:seed.year,section:data.sectionA,today:seed.today,name:studentName,reference:'ACADEMIC-E2E-001'});
  assert.equal(enrolment.student_id,student.id);
  const duplicateStudent=await academicCommand(admin,{...commandTarget,path:api+'/students',data:{school_id:seed.school,local_reference:'ACADEMIC-E2E-001',legal_name:'Duplicate academic fixture'}});
  assert.equal(duplicateStudent.status(),409);
  const duplicateEnrolment=await academicCommand(admin,{...commandTarget,path:api+'/enrolments',data:{...seed.body,student_id:student.id,section_id:data.sectionA,effective_from:seed.today}});
  assert.equal(duplicateEnrolment.status(),409);
  const beforeEnrolment=new Date(Date.parse(seed.today)-86400000).toISOString().slice(0,10);
  const historical=await academicCommand(admin,{...commandTarget,path:api+'/attendance-sessions/commands/generate',data:{section_id:data.sectionA,local_date:beforeEnrolment,kind:'daily'}});
  assert.equal(historical.status(),409);
  assert.equal((await historical.json()).code,'PREREQUISITES_NOT_MET');
  assert.equal((await f.admin(db=>db.query('SELECT id FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2 AND local_date=$3',[tenantA,data.sectionA,beforeEnrolment]))).rowCount,0);
  assert.equal((await admin.context.request.get(f.base+api.replace(tenantA,tenantB)+'/students/'+student.id)).status(),404);
  const parent=await journey.open('parent',phone);
  journey.stage('School Admin','create and confirm the Parent account for the same Student');
  const relationship=await connectAcademicParent({origin,admin,parent,school:seed.school,student:student.id,today:seed.today});
  await parent.page.getByRole('heading',{name:studentName,exact:true}).waitFor();
  assert.equal(await parent.page.getByText('Unlinked academic control',{exact:true}).count(),0);
  assert.equal(await parent.page.getByText(rosterControl,{exact:true}).count(),0);
  journey.stage('School Admin','assign the Teacher and create the timetable');
  // Put inactive years ahead of the current year in descending date order.
  await f.admin(db=>db.query(`INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status)
   SELECT $1,$2,'Future '||n,current_date+n*365,current_date+n*365+300,'draft' FROM generate_series(1,30) n`,[tenantA,seed.school]));
  await openFixtureSchool(admin.page,origin,seed.school);
  const readiness=admin.page.getByRole('list',{name:'School readiness checklist'});
  const teacherCheck=readiness.locator('li').filter({hasText:'Teacher role'});
  await teacherCheck.getByText('Access needed',{exact:true}).waitFor({timeout:15000});
  assert.equal(await teacherCheck.locator('a').count(),0);
  await readiness.locator('li').filter({hasText:'Enrolled students'}).getByText('Ready',{exact:true}).waitFor({timeout:5000});
  const calendar=readiness.locator('li').filter({hasText:'Academic year'});
  await calendar.getByText('Ready',{exact:true}).waitFor({timeout:6000});
  const checkAgain=admin.page.getByRole('button',{name:'Refresh readiness',exact:true});
  await admin.page.route(url=>url.pathname.endsWith('/academic-years')&&url.searchParams.get('status')==='active'&&url.searchParams.get('limit')==='1',route=>route.abort('failed'),{times:1});
  await checkAgain.click();
  await calendar.getByText('Check failed',{exact:true}).waitFor({timeout:6000});
  assert.equal(await calendar.locator('a').count(),0);
  await admin.page.getByRole('button',{name:'Hide completed checks'}).click();
  assert.equal(await readiness.locator('.is-ready:visible').count(),0);
  await checkAgain.click();
  await calendar.getByText('Ready',{exact:true}).waitFor({state:'attached',timeout:6000});
  await admin.page.getByRole('button',{name:'Show all checks'}).click();
  assert.ok(await calendar.isVisible());
  admin.root=admin.page.getByRole('region',{name:'School operations for Placement school',exact:true});
  await admin.root.getByRole('button',{name:/^Schedule and workload/}).click();
  await admin.root.getByRole('tab',{name:'Teachers & subjects',exact:true}).click();
  const assignmentForm=admin.root.getByRole('form',{name:'Assign a teacher',exact:true});
  try{await assignmentForm.getByLabel('Teacher',{exact:true}).waitFor({timeout:5000});}catch(error){
   const headers={Origin:origin,'X-Requested-With':'MySchool'},base=f.base+'/api/v1/tenants/'+tenantA+'/';
   const diagnostics={};for(const resource of ['teaching-assignments?schoolId='+seed.school,'teacher-candidates?schoolId='+seed.school,'teacher-subjects?schoolId='+seed.school]){const response=await admin.context.request.get(base+resource,{headers});diagnostics[resource]={status:response.status(),body:(await response.text()).slice(0,500)};}
   throw new Error('Assignment form unavailable. Status: '+(await admin.root.getByRole('status').allTextContents()).join(' / ')+'; endpoints: '+JSON.stringify(diagnostics)+'; content: '+(await admin.root.innerText()).slice(-1200),{cause:error});
  }
  for(const [subjectId,subjectName]of [[data.mathematics,'Mathematics'],[data.english,'English']]){
   if(subjectId===data.mathematics){
    await assignmentForm.getByLabel('Teacher',{exact:true}).selectOption(data.teacherBinding);
    await assignmentForm.getByLabel('Class / section',{exact:true}).selectOption(data.sectionA);
   }else{
    assert.equal(await assignmentForm.getByLabel('Teacher',{exact:true}).inputValue(),data.teacherBinding);
    assert.equal(await assignmentForm.getByLabel('Class / section',{exact:true}).inputValue(),data.sectionA);
    assert.equal(await assignmentForm.getByLabel('Subject',{exact:true}).inputValue(),'');
    assert.equal(await assignmentForm.getByLabel('Starts on',{exact:true}).inputValue(),seed.today);
   }
   await assignmentForm.getByLabel('Subject',{exact:true}).selectOption(subjectId);
   await assignmentForm.getByLabel('Starts on',{exact:true}).fill(seed.today);
   const response=admin.page.waitForResponse(res=>res.request().method()==='POST'&&new URL(res.url()).pathname.endsWith('/teaching-assignments'));
   await assignmentForm.getByRole('button',{name:'Assign teacher',exact:true}).click();
   assert.equal((await response).status(),201);
   await admin.root.getByRole('table',{name:'Teaching assignments',exact:true}).getByText(subjectName,{exact:true}).waitFor();
  }
  await assignmentForm.getByRole('button',{name:'Clear assignment fields'}).click();
  assert.equal(await assignmentForm.getByLabel('Teacher',{exact:true}).inputValue(),'');
  const endAssignment=admin.root.getByRole('button',{name:/^End assignment for /}).first();
  await endAssignment.click();
  const endDialog=admin.root.getByRole('dialog',{name:'End teaching assignment?'});
  await endDialog.getByRole('button',{name:'Close',exact:true}).click();
  assert.equal(await admin.root.getByRole('button',{name:/^End assignment for /}).count(),2);
  const assignmentIds=await f.admin(async db=>Object.fromEntries((await db.query('SELECT id,subject_id FROM app.teacher_assignments WHERE tenant_id=$1 AND staff_binding_id=$2',[tenantA,data.teacherBinding])).rows.map(row=>[row.subject_id,row.id])));
  await admin.root.getByRole('tab',{name:'Timetable',exact:true}).click();
  const timetable=admin.root.getByRole('region',{name:'Weekly timetable',exact:true});
  await timetable.getByText('Add a single lesson',{exact:true}).click();
  const slotForm=admin.root.getByRole('form',{name:'Add a weekly timetable slot',exact:true});
  await slotForm.getByLabel('Teacher, class and subject',{exact:true}).selectOption(assignmentIds[data.mathematics]);await slotForm.getByLabel('Day',{exact:true}).selectOption('1');
  await slotForm.getByLabel('Starts',{exact:true}).fill('09:00');await slotForm.getByLabel('Ends',{exact:true}).fill('09:45');await slotForm.getByRole('button',{name:'Add lesson',exact:true}).click();
  await timetable.getByText('1 active lesson scheduled.',{exact:true}).waitFor();
  await timetable.getByLabel('Class or Teacher',{exact:true}).selectOption(data.sectionA);
  await timetable.locator('.timetable-toolbar').getByLabel('Day',{exact:true}).selectOption('1');
  const daily=timetable.getByRole('table',{name:/^Daily timetable.*Monday$/});
  await daily.getByRole('row').filter({hasText:'09:00–09:45'}).getByText('Mathematics',{exact:true}).waitFor();
  await timetable.getByRole('button',{name:'Repeat lesson on another day'}).click();
  assert.equal(await slotForm.getByLabel('Starts',{exact:true}).inputValue(),'09:00');
  assert.equal(await slotForm.getByLabel('Ends',{exact:true}).inputValue(),'09:45');
  assert.equal(await slotForm.getByLabel('Day',{exact:true}).inputValue(),'');
  const conflictForm=admin.root.getByRole('form',{name:'Add a weekly timetable slot',exact:true});
  await conflictForm.getByLabel('Teacher, class and subject',{exact:true}).selectOption(assignmentIds[data.english]);await conflictForm.getByLabel('Day',{exact:true}).selectOption('1');
  await conflictForm.getByLabel('Starts',{exact:true}).fill('09:30');await conflictForm.getByLabel('Ends',{exact:true}).fill('10:00');
  const conflictResponse=admin.page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname.endsWith('/timetable-slots'));
  await conflictForm.getByRole('button',{name:'Add lesson',exact:true}).click();
  assert.equal((await conflictResponse).status(),409);
  await admin.root.getByText('The lesson could not be added. Check for overlapping lessons or a changed teaching assignment, then try again.',{exact:true}).waitFor();
  const activeSlots=(await f.admin(db=>db.query("SELECT id FROM app.teacher_timetable_slots WHERE tenant_id=$1 AND status='active'",[tenantA]))).rows;
  assert.equal(activeSlots.length,1);

  journey.stage('Teacher','open the assigned class and save and submit attendance');
  const teacher=await journey.signIn(await journey.open('teacher',desktop),'teacher-workflow');await openFixtureSchool(teacher.page,origin,seed.school);
  teacher.root=teacher.page.getByRole('region',{name:'School operations for Placement school',exact:true});await teacher.root.getByRole('button',{name:/^Schedule and workload/}).click();
  await teacher.root.getByRole('tab',{name:'Teachers & subjects',exact:true}).click();
  const assignedTable=teacher.root.getByRole('table',{name:'Teaching assignments',exact:true});
  try{await assignedTable.getByText(/6-A/).first().waitFor({timeout:5000});}catch(error){throw new Error('Teacher assignment view: '+(await teacher.root.innerText()).slice(-1500)+'; responses: '+JSON.stringify(teacher.responses),{cause:error});}assert.equal(await assignedTable.getByText(/7-B/).count(),0);
  const teacherAssignments=await teacher.context.request.get(f.base+'/api/v1/tenants/'+tenantA+'/teaching-assignments?schoolId='+seed.school);
  assert.equal(teacherAssignments.status(),200);
  assert.deepEqual((await teacherAssignments.json()).items.map(row=>row.starts_on),[seed.today,seed.today],'Assignment dates must match the PostgreSQL DATE-only API contract');
  await teacher.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();
  await teacher.root.getByRole('button',{name:/^Attendance/}).click();
  const register=await browserWrite(teacher.page,teacher.root.getByRole('button',{name:/Take attendance for .*6-A/}),api+'/attendance-sessions/commands/generate');
  const attendanceMark=teacher.root.getByLabel('Attendance for '+studentName,{exact:true});
  await attendanceMark.waitFor();
  assert.equal(await teacher.root.getByRole('table',{name:'Mark attendance',exact:true}).getByRole('row').count(),3);
  const unmarkedSubmit=teacher.root.getByRole('button',{name:'Submit register',exact:true});
  assert.equal(await unmarkedSubmit.isDisabled(),true);
  const submitPath=api+'/attendance-sessions/'+register.id+'/commands/submit';
  assert.equal((await academicCommand(teacher,{...commandTarget,path:submitPath,version:register.version})).status(),409);
  await attendanceMark.selectOption('absent');
  await teacher.root.getByLabel('Attendance for '+rosterControl,{exact:true}).selectOption('present');
  const savedAttendance=teacher.page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith('/commands/mark'));
  await teacher.root.getByRole('button',{name:/Save attendance$/}).click();
  assert.equal((await savedAttendance).status(),200);
  await teacher.page.reload();
  await teacher.root.getByRole('button',{name:/^Attendance/}).click();
  await teacher.root.getByRole('button',{name:/Continue attendance for .*6-A/}).click();
  assert.equal(await attendanceMark.inputValue(),'absent');
  const submission=await browserWrite(teacher.page,unmarkedSubmit,submitPath,200);
  try{await teacher.root.getByText('Submitted. This register is read-only.',{exact:true}).waitFor({timeout:5000});}catch(error){throw new Error('Teacher submit UI: '+(await teacher.root.innerText()).slice(-1200)+'; responses: '+JSON.stringify(teacher.responses),{cause:error});}
  await teacher.page.reload();
  await teacher.root.getByRole('button',{name:/^Attendance/}).click();
  await teacher.root.getByRole('button',{name:/View attendance for .*6-A/}).click();
  await teacher.root.getByText('Submitted. This register is read-only.',{exact:true}).waitFor();
  const submitted=await f.admin(async db=>(await db.query("SELECT id,status FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2 AND local_date=$3 AND kind='daily'",[tenantA,data.sectionA,seed.today])).rows);
  assert.deepEqual(submitted,[{id:register.id,status:'submitted'}]);
  const roster=(await f.admin(db=>db.query('SELECT student_id,enrolment_id FROM app.attendance_roster_items WHERE tenant_id=$1 AND session_id=$2',[tenantA,register.id]))).rows;
  assert.equal(roster.length,2);
  assert.deepEqual(roster.find(row=>row.student_id===student.id),{student_id:student.id,enrolment_id:enrolment.id});
  assert.equal(roster.some(row=>row.student_id===data.peer),true);
  assert.equal((await academicCommand(teacher,{...commandTarget,path:submitPath,version:submission.version})).status(),409);
  const adminAttendance=await admin.context.request.get(f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions/'+submitted[0].id);
  assert.equal(adminAttendance.status(),200);const adminAttendanceData=await adminAttendance.json();assert.equal((adminAttendanceData.record||adminAttendanceData).status,'submitted');
  assert.equal(await teacher.root.getByRole('form',{name:'Mark attendance',exact:true}).count(),0);
  const reopen=await teacher.context.request.post(f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions/commands/generate',{headers:{Origin:origin,'X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID()},data:{section_id:data.sectionA,local_date:seed.today,kind:'daily'}});
  assert.equal(reopen.status(),201);assert.equal((await reopen.json()).id,submitted[0].id);
  assert.equal((await f.admin(db=>db.query("SELECT count(*)::int AS n FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2 AND local_date=$3 AND kind='daily'",[tenantA,data.sectionA,seed.today]))).rows[0].n,1);
  const deniedAttendance=await teacher.context.request.post(f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions/commands/generate',{
   headers:{Origin:origin,'X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID()},data:{section_id:data.sectionB,local_date:seed.today,kind:'daily'}
  });assert.equal(deniedAttendance.status(),404);
  const deniedAssessment=await teacher.context.request.get(f.base+'/api/v1/tenants/'+tenantA+'/assessments/'+data.otherAssessment);assert.equal(deniedAssessment.status(),404);
  const deniedCreate=await teacher.context.request.post(f.base+'/api/v1/tenants/'+tenantA+'/assessments',{
   headers:{Origin:origin,'X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID()},data:{section_id:data.sectionB,subject_id:data.mathematics,subject_name:'Mathematics',title:'Denied subject fixture',assessed_on:seed.today,max_mark:'100'}
  });assert.equal(deniedCreate.status(),404);
  journey.stage('Teacher','enter, validate and reload Mathematics marks for the same Student');
  await teacher.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();
  await teacher.root.getByRole('button',{name:/^Assessments and results/}).click();
  assert.equal(await teacher.root.getByRole('button',{name:'Open 7-B restricted exam',exact:true}).count(),0);
  await teacher.root.getByRole('button',{name:'Create assessment',exact:true}).click();
  const examForm=teacher.root.getByRole('form',{name:'Create an assessment',exact:true});
  await examForm.getByLabel('Class / section',{exact:true}).selectOption(data.sectionA);
  await examForm.getByLabel('Subject',{exact:true}).selectOption({label:'Mathematics'});
  await examForm.getByLabel('Assessment name',{exact:true}).fill(examTitle);
  await examForm.getByLabel('Date',{exact:true}).fill(seed.today);
  await examForm.getByLabel('Maximum mark',{exact:true}).fill('20');
  const assessment=await browserWrite(teacher.page,examForm.getByRole('button',{name:'Create assessment',exact:true}),api+'/assessments');
  const reviewPath=api+'/assessments/'+assessment.id+'/commands/review',publishPath=api+'/assessments/'+assessment.id+'/commands/publish';
  assert.equal((await academicCommand(reviewer,{...commandTarget,path:reviewPath,version:assessment.version})).status(),403);
  assert.equal((await academicCommand(reviewer,{...commandTarget,path:publishPath,version:assessment.version})).status(),409);
  const mark=teacher.root.getByLabel(new RegExp('Mark for '+studentName));
  await mark.fill('21');
  await teacher.root.getByRole('button',{name:'Save results',exact:true}).click();
  await teacher.root.getByText(/mark must be between 0 and 20/).waitFor();
  await mark.fill('-1');
  await teacher.root.getByRole('button',{name:'Save results',exact:true}).click();
  await teacher.root.getByText(/mark must be between 0 and 20/).waitFor();
  await mark.fill('17');
  const resultsPath=api+'/assessments/'+assessment.id+'/commands/enter-results',saveResults=teacher.root.getByRole('button',{name:'Save results',exact:true});
  const partial=await browserWrite(teacher.page,saveResults,resultsPath,200);
  const incompleteReview=await academicCommand(reviewer,{...commandTarget,path:reviewPath,version:partial.version});
  assert.equal(incompleteReview.status(),409);
  assert.equal((await incompleteReview.json()).code,'PREREQUISITES_NOT_MET');
  await teacher.root.getByLabel(new RegExp('Mark for '+rosterControl)).fill('20');
  assert.ok(await teacher.root.getByRole('button',{name:'Next unmarked student'}).isHidden());
  await browserWrite(teacher.page,saveResults,resultsPath,200);
  await teacher.page.reload();
  await teacher.root.getByRole('form',{name:'Filter Assessments',exact:true}).waitFor();
  await teacher.root.getByRole('button',{name:new RegExp('Open '+examTitle)}).click();
  assert.equal(Number(await mark.inputValue()),17);
  const commandHeaders={Origin:origin,'X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID()};
  const draft=await teacher.context.request.get(f.base+api+'/assessments/'+assessment.id);
  assert.equal(draft.status(),200);
  const deniedPublication=await teacher.context.request.post(f.base+api+'/assessments/'+assessment.id+'/commands/publish',{headers:{...commandHeaders,'If-Match':draft.headers().etag},data:{}});
  assert.ok([403,404].includes(deniedPublication.status()));
  journey.stage('Parent','draft marks are hidden before publication');
  await parent.page.reload();
  await parent.page.getByRole('heading',{name:studentName,exact:true}).waitFor();
  await parent.page.getByRole('button',{name:'View published results',exact:true}).click();
  await parent.page.getByRole('heading',{name:'No published results',exact:true}).waitFor();
  journey.stage('School Admin','review, publish and reload the exact Teacher assessment');
  await openFixtureSchool(reviewer.page,origin,seed.school);
  reviewer.root=reviewer.page.getByRole('region',{name:'School operations for Placement school',exact:true});
  await reviewer.root.getByRole('button',{name:/^Assessments and results/}).click();
  const reviewedExam=reviewer.root.getByRole('button',{name:new RegExp('Open '+examTitle)});
  await reviewedExam.waitFor();
  assert.equal(await reviewer.root.getByRole('form',{name:'Create an assessment',exact:true}).count(),0);
  assert.equal(reviewer.responses.some(response=>response.path.endsWith('/teaching-assignments')),false);
  await reviewedExam.click();
  await reviewer.root.getByText('2 of 2 students marked · 0 absent · 0 remaining',{exact:true}).waitFor({timeout:10000});
  assert.equal(await reviewer.root.getByRole('table',{name:'Results',exact:true}).locator('thead th').count(),2);
  assert.equal(await reviewer.root.getByRole('button',{name:'Publish results to families',exact:true}).count(),0);
  const reviewed=await browserWrite(reviewer.page,reviewer.root.getByRole('button',{name:'Mark as reviewed',exact:true}),reviewPath,200);
  const publicationRequest=reviewer.page.waitForRequest(request=>request.method()==='POST'&&new URL(request.url()).pathname===publishPath);
  const published=await browserWrite(reviewer.page,reviewer.root.getByRole('button',{name:'Publish results to families',exact:true}),publishPath,200);
  const publishKey=(await publicationRequest).headers()['idempotency-key'];
  assert.ok(publishKey);
  const replay=await academicCommand(reviewer,{...commandTarget,path:publishPath,version:reviewed.version,key:publishKey});
  assert.equal(replay.status(),200);
  assert.equal((await replay.json()).version,published.version);
  assert.equal((await academicCommand(reviewer,{...commandTarget,path:publishPath,version:published.version})).status(),409);
  const locked=await academicCommand(teacher,{...commandTarget,path:api+'/assessments/'+assessment.id+'/commands/enter-results',version:published.version,data:{results:[{student_id:student.id,mark:'18'}]}});
  assert.equal(locked.status(),409);
  await reviewer.page.reload();
  await reviewer.root.getByRole('form',{name:'Filter Assessments',exact:true}).waitFor();
  await reviewedExam.click();
  await reviewer.root.getByText('Published',{exact:true}).last().waitFor();
  await reviewer.root.getByRole('table',{name:'Results',exact:true}).getByRole('row',{name:new RegExp(studentName)}).getByText('17.00',{exact:true}).waitFor();
  const completed=(await f.admin(db=>db.query("SELECT a.status,r.mark,r.student_id,r.enrolment_id FROM app.assessments a JOIN app.assessment_results r ON r.tenant_id=a.tenant_id AND r.assessment_id=a.id WHERE a.tenant_id=$1 AND a.id=$2",[tenantA,assessment.id]))).rows;
  assert.equal(completed.length,2);
  const publishedStudent=completed.find(row=>row.student_id===student.id);
  assert.deepEqual({...publishedStudent,mark:String(publishedStudent?.mark)},{status:'published',mark:'17.00',student_id:student.id,enrolment_id:enrolment.id});
  journey.stage('School Admin','show the published result in the dated teacher report');
  const replacementStart=await f.admin(async db=>{
   const outgoing=(await db.query(`UPDATE app.teacher_assignments SET status='ended',ends_on=current_date,version=version+1
    WHERE tenant_id=$1 AND staff_binding_id=$2 AND section_id=$3 AND subject_id=$4 RETURNING assigned_by_membership_id`,[tenantA,data.teacherBinding,data.sectionA,data.mathematics])).rows[0];
   const replacement=(await db.query(`INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id)
    VALUES ($1,$2,$3,$4,$5,$6,current_date+1,$7) RETURNING starts_on::text AS date`,[tenantA,seed.school,data.replacementBinding,seed.year,data.sectionA,data.mathematics,outgoing.assigned_by_membership_id])).rows[0];
   return replacement.date;
  });
  await admin.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();
  await admin.root.getByRole('button',{name:/^Analysis/}).click();
  await admin.root.getByLabel('To date',{exact:true}).fill(replacementStart);
  await admin.root.getByRole('button',{name:'Analyse',exact:true}).click();
  await admin.root.getByLabel('Show',{exact:true}).selectOption('subject');
  const subjectReport=admin.root.getByRole('table',{name:'Subject by class and teacher',exact:true});
  const replacementRow=subjectReport.getByRole('row').filter({hasText:'Replacement teacher'});await replacementRow.waitFor({timeout:15000});
  assert.equal(await replacementRow.getByRole('cell').nth(3).innerText(),'0');
  const assignedTeacherRow=subjectReport.getByRole('row').filter({hasText:'Synthetic 6-A teacher'}).filter({hasText:'Mathematics'});
  const reportCells=assignedTeacherRow.getByRole('cell');assert.equal(await reportCells.nth(3).innerText(),'2');assert.equal(await reportCells.nth(4).innerText(),'2');assert.equal(await reportCells.nth(6).innerText(),'92.5%');
  journey.stage('Parent','refresh and see the submitted attendance and published mark for the linked child');
  await parent.page.reload();
  const child=parent.page.getByRole('article',{name:studentName,exact:true});
  await child.getByRole('heading',{name:studentName,exact:true}).waitFor();
  await child.getByRole('button',{name:'View attendance history',exact:true}).click();
  const familyAttendance=child.getByRole('table',{name:'Attendance for '+studentName,exact:true});
  await familyAttendance.getByRole('row').filter({hasText:seed.today}).locator('.ui-status--danger').getByText('Absent',{exact:true}).waitFor();
  const familyResults=child.getByRole('table',{name:'Published results for '+studentName,exact:true});
  await familyResults.getByRole('row').filter({hasText:examTitle}).getByText('17.00 / 20.00',{exact:true}).waitFor();
  assert.equal(await familyResults.locator('thead th').count(),4);
  await parent.page.route(url=>url.pathname.endsWith('/portal/notices')&&url.searchParams.has('studentId'),route=>route.abort('failed'),{times:1});
  await child.getByRole('button',{name:'View school notices'}).click();
  await child.getByRole('button',{name:'Retry notices'}).press('Enter',{timeout:6000});
  const notices=child.getByRole('button',{name:'Refresh notices'});
  await notices.waitFor({timeout:6000});
  await notices.click();
  await child.getByText('No school notices to show.',{exact:true}).waitFor({timeout:6000});
  assert.ok(await familyResults.isVisible());
  assert.ok(await familyAttendance.isVisible());
  await child.getByRole('button',{name:'Hide school notices'}).click();
  const children=await parent.context.request.get(f.base+api+'/portal/children');
  assert.equal(children.status(),200);
  assert.deepEqual((await children.json()).items.map(item=>item.id),[student.id]);
  const hiddenAttendance=await parent.context.request.get(f.base+api+'/portal/attendance?studentId='+data.secondStudent);
  assert.equal(hiddenAttendance.status(),404);
  await parent.page.getByRole('button',{name:'Open navigation',exact:true}).press('Enter');
  const drawer=parent.page.getByRole('dialog',{name:'Workspace navigation',exact:true});
  await drawer.getByRole('button',{name:'Family',exact:true}).press('Escape');
  await drawer.waitFor({state:'hidden'});
  journey.stage('All roles','verify the active workspaces fit both desktop and phone');
  for(const viewport of [desktop,phone]){
   for(const session of [platform,admin,teacher,reviewer,parent]){
    await session.page.setViewportSize(viewport);
    const overflow=await session.page.evaluate(()=>{
     const limit=innerWidth;
     if(document.documentElement.scrollWidth<=limit)return null;
     return [...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>limit+1).slice(0,5).map(el=>(el.className&&el.className.baseVal===undefined?el.tagName+'.'+String(el.className).split(' ').join('.'):el.tagName)+' '+Math.round(el.getBoundingClientRect().right)+'px');
    });
    assert.equal(overflow,null,`${session.name} at ${viewport.width}px overflows: ${JSON.stringify(overflow)}`);
   }
  }
  journey.stage('School Admin and Parent','revoke the relationship and verify the previous Family link is denied');
  await admin.page.goto(relationship.url);
  const revoke=admin.page.getByRole('form',{name:'Revoke Parent–Student relationship',exact:true});
  await revoke.getByLabel('Reason for revocation',{exact:true}).fill('Academic release gate relationship finished');
  await revoke.getByRole('checkbox').check();
  await browserWrite(admin.page,revoke.getByRole('button',{name:'Revoke relationship',exact:true}),api+'/guardian-links/'+relationship.link.id+'/admin-relationship/commands/revoke',200);
  await parent.page.reload();
  await parent.page.getByRole('heading',{name:'No children available',exact:true}).waitFor();
  assert.equal(await parent.page.getByRole('heading',{name:studentName,exact:true}).count(),0);
  assert.deepEqual(journey.errors,[]);
 }catch(error){if(journey)throw await journey.fail(error);throw error;
 }finally{await journey?.close();await browser?.close();if(web){web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));}await f.close();}
}
