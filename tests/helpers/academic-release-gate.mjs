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
export async function runAcademicReleaseGate({campus='North'}={}){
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
  return{sectionA,sectionB,parentRole,secondStudent,peer,mathematics,english,teacherBinding,replacementBinding,otherAssessment};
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
  const assessmentUrl=f.base+api+'/assessments/';
  assert.equal((await teacher.context.request.get(assessmentUrl+assessment.id)).status(),200);
  const prior=await f.admin(async db=>{
   const placement=(await db.query(`INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,effective_to,billable,status)
    VALUES ($1,$2,$3,$4,$5,$6,current_date-10,current_date-1,false,'ended') RETURNING id`,[tenantA,student.id,seed.school,seed.programme,seed.year,data.sectionB])).rows[0];
   const ids=[];
   for(const [title,days] of [['Earlier class exam',1],['Late publication',2],['Whole class review',0]]){
    const id=(await db.query(`INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark,last_entered_by_user_id)
     VALUES ($1,$2,$3,$4,$5,$9,$6,current_date-$7::int,20,$8) RETURNING id`,[tenantA,seed.school,seed.year,days?data.sectionB:data.sectionA,days?data.mathematics:null,title,days,f.user,days?'Mathematics':'Whole class'])).rows[0].id;
    await db.query(`INSERT INTO app.assessment_results(tenant_id,assessment_id,student_id,enrolment_id,mark,entered_by_user_id,entered_at)
     VALUES ($1,$2,$3,$4,13,$5,now())`,[tenantA,id,student.id,days?placement.id:enrolment.id,f.user]);
    await db.query("UPDATE app.assessments SET status='reviewed',reviewed_by_user_id=$2,reviewed_at=now() WHERE id=$1",[id,seed.reviewer]);
    ids.push(id);
   }
   return ids;
  });
  const publishPrior=id=>f.admin(db=>db.query("UPDATE app.assessments SET status='published',published_by_user_id=$2,published_at=now() WHERE id=$1",[id,seed.reviewer]));
  await publishPrior(prior[0]);
  await publishPrior(prior[2]);
  assert.equal((await teacher.context.request.get(assessmentUrl+prior[2])).status(),404);
  assert.equal((await teacher.context.request.get(assessmentUrl+prior[0])).status(),404);
  const teacherHistory=await teacher.context.request.get(f.base+api+'/student-journeys/'+student.id);
  assert.equal(teacherHistory.status(),200);
  const history=await teacherHistory.json();
  assert.deepEqual(history.years.flatMap(year=>year.results.map(result=>result.title)),[examTitle]);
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
  assert.equal((await teacher.context.request.get(assessmentUrl+assessment.id)).status(),404);
  await f.admin(db=>db.query('UPDATE app.schools SET name=$2 WHERE id=$1',[seed.school,campus]));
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
  await familyResults.getByText('Earlier class exam').waitFor();
  assert.equal(await familyResults.getByText('Late publication').count(),0);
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
  journey.stage('Parent','verify prior marks and recheck publication before printing');
  // Put the corrected result beyond page one without changing the newest results.
  const oldest=await f.admin(async db=>{
   const exams=(await db.query(`INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark,last_entered_by_user_id)
    SELECT $1,$2,$3,$4,$5,'Mathematics',CASE WHEN n=100 THEN 'History item 100' ELSE 'Matching exam' END,current_date-(CASE WHEN n=100 THEN 4 ELSE 3 END),20,$6
    FROM generate_series(1,100) n RETURNING id,title`,[tenantA,seed.school,seed.year,data.sectionB,data.mathematics,f.user])).rows;
   const ids=exams.map(exam=>exam.id);
   await db.query(`INSERT INTO app.assessment_results(tenant_id,assessment_id,student_id,enrolment_id,mark,entered_by_user_id,entered_at)
    SELECT $1,a.id,$2,e.id,11,$3,now() FROM app.assessments a JOIN app.enrolments e ON e.section_id=a.section_id AND e.tenant_id=a.tenant_id
    WHERE a.id=ANY($4::uuid[]) AND e.student_id=$2`,[tenantA,student.id,f.user,ids]);
   await db.query("UPDATE app.assessments SET status='reviewed',reviewed_by_user_id=$2,reviewed_at=now() WHERE id=ANY($1::uuid[])",[ids,seed.reviewer]);
   await db.query("UPDATE app.assessments SET status='published',published_by_user_id=$2,published_at=now() WHERE id=ANY($1::uuid[])",[ids,seed.reviewer]);
   return exams.find(exam=>exam.title==='History item 100').id;
  });
  await child.getByRole('button',{name:'View child report'}).click();
  const report=child.getByRole('region',{name:'Child report'}),print=report.getByRole('button',{name:'Print or save as PDF'});
  await report.getByText('Earlier class exam').waitFor();
  await report.getByText(new RegExp(campus+'.*Current class')).waitFor();
  assert.equal(await report.getByText('Late publication').count(),0);
  await parent.page.evaluate(()=>{window.print=()=>{window.printed=document.querySelector('[data-print-scope]').textContent;window.dispatchEvent(new Event('afterprint'));};});
  await publishPrior(prior[1]);
  await print.click();
  await report.getByText(/Review the updated report/).waitFor();
  assert.equal(await parent.page.evaluate(()=>window.printed),undefined);
  const resultsRoute=url=>url.pathname.endsWith('/portal/results')&&url.searchParams.get('limit')==='100';
  const target=await (await admin.context.request.get(assessmentUrl+oldest)).json();
  const reportHead=url=>resultsRoute(url)&&url.searchParams.has('reportVersion');
  const baseline=await (await parent.context.request.get(f.base+api+'/portal/results?studentId='+student.id+'&limit=100&reportVersion=1')).json();
  assert.match(baseline.report_version,/^[a-f0-9]{64}$/);
  let resumeHead;
  const blocked=new Promise(resolve=>{resumeHead=resolve;});
  await parent.page.route(reportHead,async route=>{await blocked;await route.continue();},{times:1});
  const verifiedOlder=parent.page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/portal/results')&&new URL(response.url()).searchParams.has('cursor'));
  const checkingHead=parent.page.waitForRequest(request=>reportHead(new URL(request.url())));
  try{
   await print.click();
   assert.equal((await verifiedOlder).status(),200);
   await checkingHead;
   const correction=await academicCommand(admin,{...commandTarget,path:api+'/assessments/'+oldest+'/commands/correct',version:target.version,
    data:{result_id:target.roster.find(row=>row.student_id===student.id).result.id,absent:false,mark:'19',reason:'Correct historical mark during verification'}});
   assert.equal(correction.status(),200);
   await parent.page.route(url=>resultsRoute(url)&&url.searchParams.has('cursor'),route=>route.abort('failed'),{times:1});
  }finally{resumeHead();}
  await report.getByText(/Report changed. Loading stopped after 100 results/).waitFor();
  assert.equal(await print.count(),0);
  await report.getByRole('button',{name:'Resume report'}).click();
  await report.getByText(/Review the updated report/).waitFor();
  assert.equal(await report.getByLabel('Report page').inputValue(),'100');
  await report.getByText('19.00 / 20.00',{exact:true}).waitFor();
  assert.equal(await parent.page.evaluate(()=>window.printed),undefined);
  const latest=await (await parent.context.request.get(f.base+api+'/portal/results?studentId='+student.id+'&limit=100&reportVersion=1')).json();
  assert.deepEqual(latest.items,baseline.items);
  assert.equal(latest.next_cursor,baseline.next_cursor);
  assert.notEqual(latest.report_version,baseline.report_version);
  journey.stage('Parent','recheck class and archived history after the earlier verification reads');
  for(const change of ['class','attendance','marks']){
   let finish;
   const gate=new Promise(resolve=>{finish=resolve;});
   await parent.page.route(reportHead,async route=>{await gate;await route.continue();},{times:1});
   const pending=parent.page.waitForRequest(request=>reportHead(new URL(request.url())));
   try{
    await print.click();await pending;
    if(change==='class')await f.admin(db=>db.query("UPDATE app.grades SET name='6-Updated' WHERE id=(SELECT grade_id FROM app.sections WHERE id=$1)",[data.sectionA]));
    else await f.admin(db=>db.query(`INSERT INTO app.school_history(tenant_id,enrolment_id,revision,actor_id,snapshot)
      SELECT tenant_id,id,$2,$3,$4 FROM app.enrolments WHERE student_id=$1 AND status='ended'`,
      [student.id,change==='attendance'?1:2,f.user,{attendance:{present:9,held:10},marks:change==='marks'?[{subject:'Earlier science',score:18,maximum:20}]:[]}]));
   }finally{finish();}
   await report.getByText(/Review the updated report/).waitFor();
   await report.getByText(/Current class.*6-Updated/).waitFor();
   if(change!=='class')await report.getByRole('table',{name:'Historical attendance'}).getByText('90.0%').waitFor();
   if(change==='marks')await report.getByText('Earlier science').waitFor();
   assert.equal(await parent.page.evaluate(()=>window.printed),undefined);
  }
  journey.stage('Parent','resume a corrected report after another correction and attendance access changes');
  /** Use the current version so both corrections reach the published assessment. */
  async function correctPublished(value,id=oldest){
   const current=await (await admin.context.request.get(assessmentUrl+id)).json();
   const update=await academicCommand(admin,{...commandTarget,path:api+'/assessments/'+id+'/commands/correct',version:current.version,
    data:{result_id:current.roster.find(row=>row.student_id===student.id).result.id,absent:false,mark:String(value),reason:'Rechecked historical assessment'}});
   assert.equal(update.status(),200);
  }
  const attendanceTable=report.getByRole('table',{name:'Historical attendance'});
  for(const restore of [false,true]){
   await correctPublished(restore?15:16);
   let reads=0;
   await parent.page.route(url=>resultsRoute(url)&&url.searchParams.has('cursor'),route=>++reads===2?route.abort('failed'):route.continue(),{times:2});
   await print.click();
   await report.getByText(/Report changed. Loading stopped after 100 results/).waitFor();
   await correctPublished(restore?18:14);
   if(restore)await f.admin(db=>db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='portal.attendance'",[tenantA,data.parentRole]));
   else await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id IN (SELECT id FROM app.permissions WHERE key='portal.attendance')",[data.parentRole]));
   await report.getByRole('button',{name:'Resume report'}).click();
   await report.getByText(/Updated result on page 6/).waitFor();
   assert.equal(await report.getByLabel('Report page').inputValue(),'100');
   await report.getByText((restore?'18':'14')+'.00 / 20.00',{exact:true}).waitFor();
   assert.equal(await attendanceTable.count(),restore?1:0);
   if(!restore){
    await report.getByText(/Attendance is unavailable/).waitFor();
    assert.equal(await familyAttendance.count(),0);
   }
   assert.equal(await parent.page.evaluate(()=>window.printed),undefined);
  }
  journey.stage('Parent','review corrections with identical assessment details across multiple pages');
  const matching=await f.admin(db=>db.query("SELECT id,published_at FROM app.assessments WHERE school_id=$1 AND title='Matching exam' ORDER BY id DESC",[seed.school]));
  assert.equal(matching.rowCount,99);
  assert.equal(new Set(matching.rows.map(row=>String(row.published_at))).size,1);
  const matchingRows=baseline.items.filter(item=>item.title==='Matching exam');
  assert.equal(new Set(matchingRows.map(row=>row.result_key)).size,matchingRows.length);
  for(const [index,value] of [[0,7],[1,8],[53,9],[98,10]])await correctPublished(value,matching.rows[index].id);
  await print.click();
  const changes=report.getByRole('group',{name:'Corrected results'});
  const nextChange=changes.getByRole('button',{name:'Next correction'});
  const backChange=changes.getByRole('button',{name:'Previous correction'});
  const selectedRow=report.locator('tr[aria-current=true]');
  await changes.getByText('Correction 5 of 5 · Page 6').waitFor();
  const latestChange=report.getByRole('button',{name:'Go to new correction'});
  await latestChange.click();
  await changes.getByText('Correction 1 of 5 · Page 1').waitFor();
  assert.ok(await backChange.isDisabled());
  await changes.getByRole('button',{name:/Show correction 1 of 5/}).click();
  for(const [index,offset] of [0,0,40,100].entries()){
   if(index)await nextChange.click();
   assert.equal(await report.getByLabel('Report page').inputValue(),String(offset));
   assert.equal(await selectedRow.locator('td').nth(3).innerText(),(7+index)+'.00 / 20.00');
   assert.ok(await selectedRow.evaluate(row=>row===document.activeElement));
   await parent.page.waitForFunction(()=>{
    const mark=document.querySelector('.report-corrected[aria-current=true] td:nth-child(4)');
    if(!mark)return false;
    const rect=mark.getBoundingClientRect();
    return rect.top>=0&&rect.bottom<=innerHeight&&mark.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2));
   },null,{timeout:4000});
  }
  await nextChange.click();
  assert.ok(await nextChange.isDisabled());
  await backChange.click();
  await report.getByLabel('Report page').selectOption('20');
  await changes.getByRole('button',{name:'Return to correction'}).click();
  await backChange.click();
  assert.equal(await selectedRow.locator('td').nth(3).innerText(),'9.00 / 20.00');
  assert.ok(await parent.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await parent.page.evaluate(()=>window.printed),undefined);
  journey.stage('Parent','keep a selected correction when a new change and backdated publications reorder the report');
  const checkUpdates=report.getByRole('button',{name:'Check for updates'});
  await correctPublished(6,matching.rows[20].id);
  /** Shift page boundaries without modifying any of the existing grades. */
  async function publishBackdated(start,end){
   await f.admin(async db=>{
    const inserted=await db.query(`INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark,last_entered_by_user_id)
     SELECT $1,$2,$3,$4,$5,'Mathematics','Backdated result '||n,current_date-2,20,$6 FROM generate_series($7::integer,$8::integer) n RETURNING id`,
     [tenantA,seed.school,seed.year,data.sectionB,data.mathematics,f.user,start,end]);
    const ids=inserted.rows.map(item=>item.id);
    await db.query(`INSERT INTO app.assessment_results(tenant_id,assessment_id,student_id,enrolment_id,mark,entered_by_user_id,entered_at)
     SELECT $1,a.id,$2,e.id,12,$3,now() FROM app.assessments a JOIN app.enrolments e ON e.section_id=a.section_id AND e.tenant_id=a.tenant_id
     WHERE a.id=ANY($4::uuid[]) AND e.student_id=$2`,[tenantA,student.id,f.user,ids]);
    await db.query("UPDATE app.assessments SET status='reviewed',reviewed_by_user_id=$2,reviewed_at=now() WHERE id=ANY($1::uuid[])",[ids,seed.reviewer]);
    await db.query("UPDATE app.assessments SET status='published',published_by_user_id=$2,published_at=now() WHERE id=ANY($1::uuid[])",[ids,seed.reviewer]);
   });
  }
  await publishBackdated(1,3);
  await checkUpdates.click();
  await changes.getByText('Correction 4 of 6 · Page 4').waitFor();
  assert.equal(await report.getByLabel('Report page').inputValue(),'60');
  assert.ok(await selectedRow.evaluate(row=>row===document.activeElement));
  assert.equal(await selectedRow.locator('td').nth(3).innerText(),'9.00 / 20.00');
  await latestChange.click();
  assert.equal(await selectedRow.locator('td').nth(3).innerText(),'6.00 / 20.00');
  await correctPublished(5,matching.rows[53].id);
  await nextChange.click();
  await selectedRow.getByText('5.00 / 20.00',{exact:true}).waitFor();
  await changes.getByText('Correction 4 of 6 · Page 4').waitFor();
  await checkUpdates.click();
  await report.getByText('Report is up to date.').waitFor();
  journey.stage('Parent','review a new batch separately and recheck permissions on tab return');
  await correctPublished(4,matching.rows[10].id);
  await correctPublished(3,matching.rows[75].id);
  await checkUpdates.click();
  const scope=report.getByLabel('Show corrections');
  await scope.locator('option').filter({hasText:'New corrections (2)'}).waitFor({state:'attached'});
  await scope.selectOption('new');
  assert.ok(await backChange.isDisabled());
  await nextChange.click();
  assert.ok(await nextChange.isDisabled());
  await selectedRow.getByText('3.00 / 20.00',{exact:true}).waitFor();
  const otherTab=await parent.page.context().newPage();
  const reportPage=report.getByLabel('Report page');
  const newOffset=Number(await reportPage.inputValue());
  await otherTab.bringToFront();
  const childrenRoute=url=>url.pathname.endsWith('/portal/children');
  await parent.page.route(childrenRoute,route=>route.abort('failed'),{times:2});
  await parent.page.bringToFront();
  await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const retryChildren=parent.page.getByRole('button',{name:'Retry loading children'});
  await retryChildren.waitFor();
  assert.equal(await report.count(),0);
  await parent.page.getByText(/Retry to resume your correction review/).waitFor();
  await publishBackdated(4,23);
  await retryChildren.click();
  await changes.getByText(/Correction 2 of 2/).waitFor();
  assert.equal(Number(await reportPage.inputValue()),newOffset+20);
  assert.ok(await nextChange.isDisabled());
  assert.equal(await scope.inputValue(),'new');
  await selectedRow.getByText('3.00 / 20.00',{exact:true}).waitFor();
  assert.equal(await attendanceTable.count(),1);
  await scope.selectOption('earlier');
  await changes.getByText(/Correction 1 of 6/).waitFor();
  await nextChange.click();
  await changes.getByText(/Correction 2 of 6/).waitFor();
  await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await changes.getByText(/Correction 2 of 6/).waitFor();
  assert.equal(await scope.inputValue(),'earlier');
  const earlierOffset=Number(await reportPage.inputValue());
  await report.getByText('Report access checked.',{exact:false}).waitFor();
  await publishBackdated(24,43);
  await checkUpdates.click();
  await parent.page.waitForFunction(offset=>Number(document.querySelector('select[aria-label="Report page"]')?.value)===offset,earlierOffset+20);
  assert.equal(await scope.inputValue(),'earlier');
  await changes.getByText(/Correction 2 of 6/).waitFor();
  await selectedRow.getByText('8.00 / 20.00',{exact:true}).waitFor();
  await otherTab.close();
  assert.equal(await parent.page.evaluate(()=>window.printed),undefined);
  await parent.page.route(resultsRoute,route=>route.abort('failed'),{times:1});
  await print.click();
  await report.getByText(/Could not verify this report/).waitFor();
  assert.equal(await parent.page.evaluate(()=>window.printed),undefined);
  await report.getByRole('button',{name:'Retry verification and print'}).click();
  await parent.page.waitForFunction(()=>window.printed);
  const printed=await parent.page.evaluate(()=>window.printed);
  for(const title of ['Earlier class exam','Late publication','Whole class review',examTitle])assert.equal(printed.split(title).length,2);
  assert.ok(printed.includes('18.00 / 20.00'));
  assert.equal(printed.split('Matching exam').length,100);
  assert.equal(printed.split('Backdated result ').length,44);
  assert.ok(printed.includes('5.00 / 20.00'));
  assert.ok(!printed.includes('Selected correction'));
  for(const updated of ['6-Updated','Earlier science','90.0%'])assert.ok(printed.includes(updated));
  assert.match(printed,/13.00 \/ 20.00/);
  assert.equal(await parent.page.locator('.family-print-sheet').count(),0);
  await child.getByRole('button',{name:'View child report'}).click();
  await print.waitFor();
  await correctPublished(2,matching.rows[75].id);
  await checkUpdates.click();
  await selectedRow.getByText("2.00 / 20.00",{exact:true}).waitFor();
  journey.stage('Parent','recover a filtered review after repeated failures and withdrawn results');
  /** Exhaust the automatic retry twice before permitting recovery. */
  async function interruptReview(){
   await parent.page.route(childrenRoute,route=>route.abort('failed'),{times:4});
   await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await retryChildren.waitFor();
   await retryChildren.click();
   await parent.page.getByText(/Retry to resume your correction review/).waitFor();
   assert.equal(await report.count(),0);
  }
  await correctPublished(15,matching.rows[10].id);
  await correctPublished(16,matching.rows[20].id);
  await checkUpdates.click();
  await scope.selectOption('new');
  await selectedRow.getByText('15.00 / 20.00',{exact:true}).waitFor();
  // Published assessments are immutable. Simulate a changed family projection only.
  const withdrawn=new Set();
  const omitWithdrawn=async route=>{
   const response=await route.fetch();
   const data=await response.json();
   data.items=data.items.filter(row=>!withdrawn.has(row.result_key));
   await route.fulfill({response,json:data});
  };
  await parent.page.route(resultsRoute,omitWithdrawn);
  for(const [index,score] of [[10,16],[20,2],[75,null]]){
   await interruptReview();
   withdrawn.add(matchingRows[index].result_key);
   await retryChildren.click();
   await report.getByText(/The selected result is no longer available/).waitFor();
   if(score){
    await selectedRow.getByText(score+'.00 / 20.00',{exact:true}).waitFor();
    if(index===10)assert.equal(await scope.inputValue(),'new');
    else await report.getByText(/Showing all remaining corrections/).waitFor();
   }else{
    await report.getByText(/No corrections remain/).waitFor();
    assert.equal(await changes.count(),0);
    assert.equal(await selectedRow.count(),0);
   }
  }
  await parent.page.unroute(resultsRoute,omitWithdrawn);
  await correctPublished(17,matching.rows[53].id);
  await checkUpdates.click();
  await selectedRow.getByText('17.00 / 20.00',{exact:true}).waitFor();
  await changes.getByText(/Correction 1 of 1/).waitFor();
  journey.stage('Parent','discard the pending review when the guardian link changes before retry');
  await interruptReview();
  await f.admin(db=>db.query('UPDATE app.guardian_links SET effective_to=$2::date+30,version=version+1 WHERE id=$1',[relationship.link.id,seed.today]));
  await retryChildren.click();
  await parent.page.getByText(/Your correction review has closed/).waitFor();
  assert.equal(await print.count(),0);
  assert.equal(await report.locator('table').count(),0);
  await child.getByRole('button',{name:'View child report'}).click();
  await print.waitFor();
  assert.equal(await changes.count(),0);
  await correctPublished(19,matching.rows[53].id);
  await checkUpdates.click();
  await selectedRow.getByText('19.00 / 20.00',{exact:true}).waitFor();
  journey.stage('Parent','interrupt comparison and recheck the guardian link before showing corrected results');
  const finalLink=url=>childrenRoute(url)&&url.searchParams.get('studentId')===student.id;
  const resumeComparison=report.getByRole('button',{name:'Resume report'});
  await interruptReview();
  await parent.page.route(finalLink,route=>route.abort('failed'),{times:2});
  await retryChildren.click();
  const blockedReview=report.getByText(/Could not confirm family access/);
  await blockedReview.waitFor();
  assert.equal(await print.count(),0);
  assert.equal(await report.locator('table').count(),0);
  await resumeComparison.click();
  await blockedReview.waitFor();
  assert.equal(await print.count(),0);
  await correctPublished(14,matching.rows[53].id);
  await resumeComparison.click();
  await selectedRow.getByText('14.00 / 20.00',{exact:true}).waitFor();
  await changes.getByText(/Correction 1 of 1/).waitFor();
  await interruptReview();
  // The final comparison response was authorised before the guardian record changed.
  let headReads=0;
  const changeDuringRead=async route=>{
   if(++headReads===1)return route.continue();
   const response=await route.fetch();
   await f.admin(db=>db.query('UPDATE app.guardian_links SET effective_to=$2::date+31,version=version+1 WHERE id=$1',[relationship.link.id,seed.today]));
   await route.fulfill({response});
  };
  await parent.page.route(reportHead,changeDuringRead,{times:2});
  await retryChildren.click();
  await parent.page.getByText(/Your report has closed/).waitFor();
  assert.equal(headReads,2);
  assert.equal(await print.count(),0);
  assert.equal(await report.locator('table').count(),0);
  await child.getByRole('button',{name:'View child report'}).click();
  await print.waitFor();
  assert.equal(await changes.count(),0);
  await correctPublished(13,matching.rows[53].id);
  await checkUpdates.click();
  await selectedRow.getByText('13.00 / 20.00',{exact:true}).waitFor();
  journey.stage('Parent','reject a partial report when the guardian link changes before resume');
  await interruptReview();
  const olderPage=url=>resultsRoute(url)&&url.searchParams.has('cursor');
  await parent.page.route(olderPage,route=>route.abort('failed'),{times:1});
  await retryChildren.click();
  await report.getByText(/Loading stopped after 100 results/).waitFor();
  assert.equal(await print.count(),0);
  await f.admin(db=>db.query('UPDATE app.guardian_links SET effective_to=$2::date+32,version=version+1 WHERE id=$1',[relationship.link.id,seed.today]));
  await resumeComparison.click();
  await parent.page.getByText(/Your report has closed/).waitFor();
  assert.equal(await report.locator('table').count(),0);
  assert.equal(await print.count(),0);
  await child.getByRole('button',{name:'View child report'}).click();
  await print.waitFor();
  assert.equal(await changes.count(),0);
  await correctPublished(12,matching.rows[53].id);
  await checkUpdates.click();
  await selectedRow.getByText('12.00 / 20.00',{exact:true}).waitFor();
  journey.stage('Parent','share one version read across rapid repeat update clicks');
  const updateRoute=url=>url.pathname.endsWith('/portal/results')&&url.searchParams.get('limit')==='1';
  let updateCount=0,releaseUpdate;
  const updateGate=new Promise(resolve=>{releaseUpdate=resolve;});
  const countUpdates=async route=>{updateCount++;await updateGate;await route.continue();};
  await parent.page.route(updateRoute,countUpdates);
  const checking=parent.page.waitForRequest(request=>updateRoute(new URL(request.url())));
  try{
   await checkUpdates.evaluate(button=>{for(let i=0;i<12;i++)button.click();});
   await checking;
   await report.getByText('Checking for updates…').waitFor();
   assert.equal(await checkUpdates.getAttribute('aria-busy'),'true');
  }finally{releaseUpdate();}
  await report.getByText('Report is up to date.').waitFor();
  assert.equal(updateCount,1);
  assert.equal(await checkUpdates.getAttribute('aria-busy'),null);
  await parent.page.unroute(updateRoute,countUpdates);
  journey.stage('Parent','close and reopen while the final link check is delayed');
  for(const deny of [false,true]){
   let unblock,finished;
   const gate=new Promise(resolve=>{unblock=resolve;});
   const completed=new Promise(resolve=>{finished=resolve;});
   await parent.page.route(finalLink,async route=>{
    try{
     const response=await route.fetch();
     await gate;
     await route.fulfill(deny?{status:403,json:{error:{code:'FORBIDDEN'}}}:{response});
    }finally{finished();}
   },{times:1});
   const started=parent.page.waitForRequest(request=>finalLink(new URL(request.url())));
   try{
    await correctPublished(deny?11:10,matching.rows[53].id);
    await checkUpdates.click();
    await started;
    assert.equal(await print.count(),0);
    await child.getByRole('button',{name:'Hide child report'}).click();
    assert.equal(await report.locator('table').count(),0);
    await child.getByRole('button',{name:'View child report'}).click();
    await print.waitFor();
   }finally{unblock();}
   await completed;
   assert.ok(await print.isVisible());
   assert.equal(await changes.count(),0);
   await checkUpdates.click();
   await report.getByText('Report is up to date.').waitFor();
  }
  await correctPublished(12,matching.rows[53].id);
  await checkUpdates.click();
  await selectedRow.getByText('12.00 / 20.00',{exact:true}).waitFor();
  await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id IN (SELECT id FROM app.permissions WHERE key='portal.attendance')",[data.parentRole]));
  await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await parent.page.waitForFunction(()=>document.body.innerText.includes('View child report')&&!document.body.innerText.includes('View attendance history'));
  await child.getByRole('button',{name:'View child report'}).click();
  await print.waitFor();
  assert.equal(await attendanceTable.count(),0);
  assert.equal(await scope.count(),0);
  await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id IN (SELECT id FROM app.permissions WHERE key='portal.results')",[data.parentRole]));
  await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await parent.page.waitForFunction(()=>document.body.innerText.includes('Academic E2E Student')&&!document.body.innerText.includes('View child report'));
  await child.waitFor();
  assert.equal(await print.count(),0);
  assert.equal(await report.locator('table').count(),0);
  await f.admin(db=>db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='portal.results'",[tenantA,data.parentRole]));
  await f.admin(db=>db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='portal.attendance'",[tenantA,data.parentRole]));
  await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await child.getByRole('button',{name:'View attendance history'}).waitFor();
  journey.stage('Parent','switch accounts in another tab during a background family refresh');
  const peerTab=await parent.context.newPage();
  peerTab.setDefaultTimeout(15000);
  await peerTab.goto(origin);
  await peerTab.getByRole('heading',{name:studentName,exact:true}).waitFor();
  /** Sign out using the normal account menu and wait for the original tab to clear. */
  async function signOutPeer(){
   await peerTab.locator('#account-link').click();
   await peerTab.getByRole('button',{name:'Sign out',exact:true}).click();
   for(const tab of [peerTab,parent.page])await tab.getByRole('form',{name:'Username and password sign-in',exact:true}).waitFor();
   assert.equal(await parent.page.getByRole('heading',{name:'My children',exact:true}).count(),0);
  }
  // A suspended browser can miss every cross-tab message. Exercise navigation without focus.
  const silentTab=await parent.context.newPage();
  silentTab.setDefaultTimeout(15000);
  await silentTab.addInitScript(()=>{window.BroadcastChannel=undefined;});
  await silentTab.goto(origin);
  await silentTab.getByRole('heading',{name:studentName,exact:true}).waitFor();
  for(const tab of [silentTab,parent.page]){
   await tab.getByRole('button',{name:'View attendance history',exact:true}).click();
   await tab.waitForURL(url=>url.pathname.endsWith('/attendance'));
  }
  await silentTab.getByRole('button',{name:'View published results',exact:true}).click();
  await silentTab.waitForURL(url=>url.pathname.endsWith('/results'));
  await child.getByRole('button',{name:'View published results'}).click();
  await parent.page.waitForURL(url=>url.pathname.includes(student.id));
  // Make only the background tab offline. The other tab must still reach the login service.
  const network=await parent.context.newCDPSession(silentTab);
  await network.send('Network.enable');
  const conditions={latency:0,downloadThroughput:-1,uploadThroughput:-1};
  await network.send('Network.emulateNetworkConditions',{...conditions,offline:true});
  await silentTab.getByText(/You’re offline/).waitFor();
  assert.equal(await silentTab.getByRole('heading',{name:studentName,exact:true}).count(),0);
  let releaseReads;
  const stalled=new Promise(resolve=>{releaseReads=resolve;});
  const accessRoute=url=>url.pathname.endsWith('/access-context');
  const heldRead=async route=>{
   const response=await route.fetch();
   await stalled;
   await route.fulfill({response});
  };
  const waitingReads=[];
  for(const match of [childrenRoute,accessRoute]){
   await parent.page.route(match,heldRead,{times:1});
   waitingReads.push(parent.page.waitForRequest(request=>match(new URL(request.url()))));
  }
  try{
   await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await Promise.all(waitingReads);
   await signOutPeer();
   assert.ok(!parent.page.url().includes(student.id));
   assert.equal(await parent.page.evaluate(()=>!!history.state?.familyNotices),false);
   await connectAcademicParent({origin,admin,parent:{page:peerTab},school:seed.school,student:data.secondStudent,today:seed.today,suffix:'2'});
   await parent.page.getByRole('heading',{name:'Unlinked academic control',exact:true}).waitFor();
  }finally{releaseReads();}
  await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await parent.page.getByRole('heading',{name:'Unlinked academic control',exact:true}).waitFor();
  assert.equal(await child.count(),0);
  assert.equal((await parent.context.request.get(f.base+api+'/portal/results?studentId='+student.id)).status(),404);
  await network.send('Network.emulateNetworkConditions',{...conditions,offline:false});
  await silentTab.getByRole('heading',{name:'Unlinked academic control',exact:true}).waitFor();
  assert.ok(!silentTab.url().includes(student.id));
  assert.equal(await silentTab.getByRole('heading',{name:studentName,exact:true}).count(),0);
  await network.detach();
  journey.stage('Parent','revisit earlier family entries after an account change with and without sign-out messages');
  for(const tab of [parent.page,silentTab]){
   for(const direction of ['goBack','goForward']){
    const verified=tab.waitForResponse(response=>childrenRoute(new URL(response.url()))&&response.status()===200);
    await tab[direction]();
    await verified;
    await tab.getByRole('heading',{name:'Unlinked academic control',exact:true}).waitFor();
    assert.equal(await tab.getByRole('heading',{name:studentName,exact:true}).count(),0);
    assert.equal(await tab.getByRole('button',{name:/Hide (attendance history|published results)/}).count(),0);
    assert.ok(!tab.url().includes(student.id));
    assert.ok(!await tab.evaluate(id=>JSON.stringify(history.state||{}).includes(id),student.id));
   }
  }
  journey.stage('Parent','recover when only the beginning of sign-out reached a suspended tab');
  const stillSignedIn=silentTab.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/me')&&response.status()===200);
  await silentTab.evaluate(()=>{
   window.dispatchEvent(new StorageEvent('storage',{key:'myschool.sessionChanged',newValue:'signing-out'}));
   window.dispatchEvent(new Event('focus'));
  });
  await stillSignedIn;
  await silentTab.getByText(/Signing out in another tab/).waitFor();
  assert.equal(await silentTab.getByRole('heading',{name:'My children',exact:true}).count(),0);
  await signOutPeer();
  await relationship.signBackIn(peerTab);
  await child.waitFor();
  await silentTab.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await silentTab.getByRole('heading',{name:studentName,exact:true}).waitFor();
  assert.equal(await silentTab.getByText('Unlinked academic control',{exact:true}).count(),0);
  await silentTab.close();
  assert.equal(await parent.page.getByText('Unlinked academic control',{exact:true}).count(),0);
  await peerTab.close();
  journey.stage('Parent','recover only the latest history entry after offline navigation');
  await child.getByRole('button',{name:'View attendance history',exact:true}).click();
  await familyAttendance.waitFor();
  await child.getByRole('button',{name:'View published results',exact:true}).click();
  await familyResults.waitFor();
  try{
   await parent.context.setOffline(true);
   await parent.page.waitForFunction(()=>!navigator.onLine);
   for(const direction of ['goBack','goForward','goBack']){
    await parent.page[direction]();
    await parent.page.getByText(/You’re offline/).waitFor();
    assert.equal(await child.count(),0);
    assert.ok(await parent.page.locator('#retry').isEnabled());
   }
  }finally{await parent.context.setOffline(false);}
  await familyAttendance.waitFor();
  assert.equal(await familyResults.count(),0);
  assert.ok(parent.page.url().endsWith('/attendance'));
  journey.stage('Parent','cancel superseded account reads during rapid Forward, Back and Forward');
  const accountRoute=url=>url.pathname.endsWith('/me');
  let releaseHistory;
  const heldHistory=new Promise(resolve=>{releaseHistory=resolve;});
  const holdAccount=async route=>{
   await heldHistory;
   await route.fulfill({status:401,json:{code:'UNAUTHENTICATED'}});
  };
  const cancelled=[];
  try{
   for(const [direction,match] of [['goForward',accountRoute],['goBack',accessRoute]]){
    await parent.page.route(match,holdAccount,{times:1});
    const started=parent.page.waitForRequest(request=>match(new URL(request.url())));
    await parent.page[direction]();
    const pending=await started;
    cancelled.push(parent.page.waitForEvent('requestfailed',{predicate:request=>request===pending}));
    assert.equal(await child.count(),0);
   }
   await parent.page.goForward();
   await familyResults.waitFor();
   await Promise.all(cancelled);
  }finally{releaseHistory();}
  assert.ok(parent.page.url().endsWith('/results'));
  assert.equal(await familyAttendance.count(),0);
  await familyResults.getByText('Earlier class exam').waitFor();
  assert.equal(await parent.page.locator('#service-notice').isVisible(),false);
  journey.stage('Parent','reconnect during child lookup and results history without stale data');
  for(const match of [childrenRoute,url=>url.pathname.endsWith('/portal/results')]){
   let releaseRead;
   const gate=new Promise(resolve=>{releaseRead=resolve;});
   await parent.page.route(match,async route=>{
    const response=await route.fetch();
    await gate;
    await route.fulfill({response});
   },{times:1});
   const pending=parent.page.waitForRequest(request=>match(new URL(request.url())));
   await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await pending;
   try{
    await parent.context.setOffline(true);
    await parent.page.getByText(/You’re offline/).waitFor();
    assert.equal(await child.count(),0);
   }finally{await parent.context.setOffline(false);releaseRead();}
   await familyResults.getByText('Earlier class exam').waitFor();
   assert.equal(await familyResults.count(),1);
   assert.equal(await familyAttendance.count(),0);
  }
  journey.stage('Parent','preserve a filtered older results page on reconnect and discard it after permission loss');
  await child.getByRole('button',{name:'Load older results',exact:true}).click();
  const resultsPage=child.getByLabel('Results page',{exact:true});
  const subjectFilter=child.getByLabel('Subject',{exact:true});
  await resultsPage.waitFor();
  const shortcuts=child.getByLabel('Results date shortcuts',{exact:true});
  await shortcuts.selectOption({index:2});
  const [yearStart,yearEnd]=(await shortcuts.inputValue()).split('/');
  assert.ok(yearStart&&yearEnd);
  assert.equal(await child.getByLabel('Results from').inputValue(),yearStart);
  assert.equal(await child.getByLabel('Results to',{exact:true}).inputValue(),yearEnd);
  await shortcuts.selectOption('');
  await subjectFilter.selectOption('Mathematics');
  await child.getByLabel('Results from').fill('2000-01-01');
  await resultsPage.selectOption('5');
  const pageBefore=await familyResults.locator('tbody').innerText();
  // Publish after page one has already been read to exercise comparison and restart.
  const firstRange=url=>resultsRoute(url)&&url.searchParams.has('reportVersion');
  let publications=0;
  await parent.page.route(firstRange,async route=>{
   const response=await route.fetch();
   await publishBackdated(44,63);
   publications++;
   await route.fulfill({response});
  },{times:1});
  for(const revokeResults of [false,true]){
   try{
    await parent.context.setOffline(true);
    await parent.page.getByText(/You’re offline/).waitFor();
    assert.equal(await child.count(),0);
    if(revokeResults)await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id IN (SELECT id FROM app.permissions WHERE key='portal.results')",[data.parentRole]));
   }finally{await parent.context.setOffline(false);}
   if(!revokeResults){
    await resultsPage.waitFor();
    assert.equal(publications,1);
    assert.equal(await resultsPage.inputValue(),'6');
    await child.getByText(/Your records moved to page 7/).waitFor();
    assert.equal(await subjectFilter.inputValue(),'Mathematics');
    assert.equal(await child.getByLabel('Results from').inputValue(),'2000-01-01');
    assert.equal(await familyResults.locator('tbody').innerText(),pageBefore);
    // Simulate changing published labels and temporary withdrawal without mutating snapshots.
    const published=url=>url.pathname.endsWith('/portal/results');
    for(const name of [null,null,'Applied Mathematics','partial','split','split','published','reordered','missing','missing','returned','edit','repeat','short','shorter','restored','Mathematics']){
     if(name==='published')await publishBackdated(64,83);
     const editing=['edit','repeat','short','shorter','restored','Mathematics'].includes(name);
     const partial=['missing','edit','repeat','short','shorter'].includes(name);
     const duplicate=['published','reordered','missing','returned','edit','repeat','short','shorter','restored'].includes(name);
     const split=name==='split'||duplicate;
     const change=async route=>{
      const response=await route.fetch(),json=await response.json();
      const math=json.items.find(row=>row.subject==='Mathematics');
      if(math){assert.match(math.subject_key,/^[a-f0-9]{64}$/);assert.ok(!('subject_id' in math));}
      json.items=name?json.items.map((row,i)=>row.subject==='Mathematics'?{...row,
       subject:name==='partial'?(i%2?'Algebra':'Mathematics'):split?(i%2?'Algebra':'Geometry'):name}:row):[];
      if(partial)json.items=json.items.filter(row=>row.subject!=='Geometry');
      if(duplicate&&math&&(name==='published'?!json.next_cursor:!new URL(route.request().url()).searchParams.has('cursor')))json.items[name==='published'?'push':'unshift']({...math,subject:'Algebra',title:'Unrelated course',result_key:'z'.repeat(64),subject_key:'a'.repeat(64)});
      if(name==='short'||name==='shorter'){json.items=json.items.slice(0,name==='short'?25:13);json.next_cursor=null;}
      if(!name)json.next_cursor=null;
      await route.fulfill({response,json});
     };
     await parent.context.setOffline(true);
     await parent.page.getByText(/You’re offline/).waitFor();
     await parent.page.route(published,change);
     await parent.context.setOffline(false);
     if(name){
      if(name==='short'||name==='shorter'){
       const fallback=name==='short'?2:1;
       await child.getByText('Page 3 is unavailable. Showing page '+fallback+'.').waitFor();
       assert.equal(await child.getByLabel('Results from').inputValue(),'2001-01-01');
       assert.equal(await subjectFilter.inputValue(),'Previously selected: Algebra + Geometry');
       await parent.page.unroute(published,change);
       continue;
      }
      await resultsPage.waitFor();
      if(partial)await child.getByText(/Some selected results are unavailable/).waitFor();
      if(name==='edit'){
       await child.getByLabel('Results from').fill('2001-01-01');
       await child.getByLabel('Results to',{exact:true}).fill('2099-12-31');
       await resultsPage.selectOption('2');
       await child.getByRole('button',{name:'Reset results filters',exact:true}).click();
       await child.getByRole('button',{name:'Undo results reset',exact:true}).click();
      }
      const index=editing?'2':duplicate?'7':'6';
      if(name!=='missing')assert.equal(await resultsPage.inputValue(),index);
      if(editing)assert.equal(await child.getByLabel('Results to',{exact:true}).inputValue(),'2099-12-31');
      if(duplicate){
       assert.equal(await subjectFilter.locator('option[value="Algebra (2)"]').count(),1);
       await subjectFilter.selectOption('Algebra (2)');
       await familyResults.getByText('Unrelated course').waitFor();
       await subjectFilter.selectOption('Previously selected: Algebra + Geometry');
      }
      const expected=name==='partial'?'Previously selected: Algebra + Mathematics':split?'Previously selected: Algebra + Geometry':name;
      assert.equal(await subjectFilter.inputValue(),expected);
      if(expected!==name){
       await child.getByText(/Previously selected subjects/).waitFor();
       await subjectFilter.selectOption('Algebra');
       assert.equal(await child.getByLabel('Results from').inputValue(),editing?'2001-01-01':'2000-01-01');
       await subjectFilter.selectOption(expected);
       if(name!=='missing')assert.equal(await resultsPage.inputValue(),index);
      }
     }else{
      await child.getByRole('button',{name:'Show all subjects'}).waitFor();
      assert.equal(await subjectFilter.inputValue(),'Mathematics');
      assert.equal(await familyResults.count(),0);
     }
     assert.equal(await child.getByLabel('Results from').inputValue(),editing?'2001-01-01':'2000-01-01');
     await parent.page.unroute(published,change);
    }
    journey.stage('Parent','follow corrected academic dates in archived marks without overwriting custom dates');
    const archiveTable=child.getByRole('table',{name:'Historical marks'});
    const archivePages=child.getByRole('navigation',{name:'Historical results pages'});
    for(const day of ['01','missing','missing','02','03']){
     const simulate=async route=>{
      const response=await route.fetch(),json=await response.json();
      assert.match(json.academic_years[0].year_key,/^[a-f0-9]{64}$/);
      for(const item of json.historical||[])for(const mark of item.archive.marks){
       assert.match(mark.mark_key,/^[a-f0-9]{64}$/);assert.ok(!('id' in mark));
      }
      json.items=[];json.next_cursor=null;
      json.academic_years=['2024','2023'].map((y,i)=>({year_key:String(i).repeat(64),label:y,starts_on:y+'-09-'+day,ends_on:(Number(y)+1)+'-06-30'}));
      if(day==='missing')json.academic_years=[{label:'2024',year_key:'9'.repeat(64),starts_on:'2024-09-01',ends_on:'2025-06-30'}];
      else if(day!=='01')json.academic_years[0].label='New term';
      json.historical=json.academic_years.map(y=>({year_key:y.year_key,academic_year_label:y.label,grade_name:'Grade 5',section_name:'A',archive:{marks:Array.from({length:24},(_,i)=>({mark_key:y.year_key+'-'+i,subject:i===23?'Art':'Science',score:i+1,maximum:30}))}}));
      if(day==='02'||day==='03')json.historical[0].archive.marks.unshift(...Array.from({length:20},(_,i)=>({mark_key:'inserted-'+i,subject:'Science',score:30,maximum:30})));
      await route.fulfill({response,json});
     };
     await parent.context.setOffline(true);
     await parent.page.getByText(/You’re offline/).waitFor();
     await parent.page.route(published,simulate);
     await parent.context.setOffline(false);
     await subjectFilter.waitFor();
     if(day==='01'){
      await subjectFilter.selectOption('Science');
      await shortcuts.selectOption('2024-09-01/2025-06-30');
      await archivePages.getByRole('button',{name:'Next',exact:true}).click();
     }
     if(day==='missing'){
      await child.getByText(/School year unavailable/).waitFor();
      assert.equal(await archiveTable.count(),0);
      assert.equal(await shortcuts.inputValue(),'unavailable');
     }else if(day!=='03'){
      await archivePages.getByText(day==='01'?'Page 2 of 2':'Page 3 of 3').waitFor();
      await archiveTable.getByText('21 / 30',{exact:true}).waitFor();
      assert.equal(await archiveTable.locator('tbody tr').count(),3);
      assert.equal(await child.getByLabel('Results from').inputValue(),'2024-09-'+day);
      if(day==='02'){
       await child.getByText(/School year renamed from 2024 to New term/).waitFor();
       await child.getByText(/School year dates updated/).waitFor();
       await child.getByLabel('Results from').fill('2024-10-01');
      }
     }else{
      assert.equal(await subjectFilter.inputValue(),'Science');
      assert.equal(await child.getByLabel('Results from').inputValue(),'2024-10-01');
      await archivePages.getByText('Page 1 of 3').waitFor();
     }
     await parent.page.unroute(published,simulate);
    }
   }
  }
  await parent.page.getByText('You no longer have access to this history.').waitFor();
  assert.equal(await familyResults.count(),0);
  assert.equal(await resultsPage.count(),0);
  assert.equal(await subjectFilter.count(),0);
  assert.ok(!parent.page.url().includes(student.id));
  await child.getByRole('button',{name:'View attendance history'}).click();
  await familyAttendance.waitFor();
  await f.admin(db=>db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='portal.results'",[tenantA,data.parentRole]));
  await parent.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await child.getByRole('button',{name:'View published results'}).waitFor();
  assert.equal(await familyResults.count(),0);
  journey.stage('School Admin and Parent','revoke the relationship and verify the previous Family link is denied');
  await admin.page.goto(relationship.url);
  const revoke=admin.page.getByRole('form',{name:'Revoke Parent–Student relationship',exact:true});
  await revoke.getByLabel('Reason for revocation',{exact:true}).fill('Academic release gate relationship finished');
  await revoke.getByRole('checkbox').check();
  await child.getByRole('button',{name:'View child report'}).click();
  await print.waitFor();
  await parent.page.evaluate(()=>{window.printed=null;});
  let release;
  const hold=new Promise(resolve=>{release=resolve;});
  await parent.page.route(resultsRoute,async route=>{await hold;await route.continue();},{times:1});
  const waiting=parent.page.waitForRequest(request=>resultsRoute(new URL(request.url())));
  try{
   await print.click();
   await waiting;
   await browserWrite(admin.page,revoke.getByRole('button',{name:'Revoke relationship',exact:true}),api+'/guardian-links/'+relationship.link.id+'/admin-relationship/commands/revoke',200);
  }finally{release();}
  await parent.page.getByRole('heading',{name:'No children available',exact:true}).waitFor();
  assert.equal(await parent.page.evaluate(()=>window.printed),null);
  assert.equal(await report.count(),0);
  await parent.page.reload();
  assert.equal((await parent.context.request.get(f.base+api+'/portal/results?studentId='+student.id)).status(),404);
  await parent.page.getByRole('heading',{name:'No children available',exact:true}).waitFor();
  assert.equal(await parent.page.getByRole('heading',{name:studentName,exact:true}).count(),0);
  assert.deepEqual(journey.errors,[]);
 }catch(error){if(journey){const failure=await journey.fail(error);failure.message=error.message+' '+failure.message;throw failure;}throw error;
 }finally{await journey?.close();await browser?.close();if(web){web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));}await f.close();}
}
