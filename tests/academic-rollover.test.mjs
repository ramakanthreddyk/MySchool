import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {prepareEnrolment} from './helpers/enrolment-fixture.mjs';
import {setupBinding} from './helpers/setup-fixture.mjs';
import {browserSetupPrerequisites} from './helpers/browser-setup-prerequisites.mjs';
import {freePort,waitForWeb} from './helpers/web-fixture.mjs';
import {capabilityKey} from '../backend/setup/catalogue.mjs';

/** Send a rollover request through the signed HTTP route. */
async function request(f,cookie,school,tail,body=null,key=null,tenant=tenantA){const response=await fetch(`${f.base}/api/v1/tenants/${tenant}/schools/${school}/rollovers${tail}`,{method:body?'POST':'GET',headers:{Cookie:cookie,...(body?{Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:response.status,data:await response.json()};}

/** Build multiple current classes and future sections within the disposable authenticated fixture. */
async function seedRollover(f){const seed=await prepareEnrolment(f),keys=['students.view','academic_years.view','academic_years.list','sections.view'];await setupBinding(f,{keys,kind:'school',school:seed.school,template:'owner'});
 return f.admin(async db=>{for(const key of keys){const [table,action]=key.split('.'),cap=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES($1,$2,$3,false,$4) ON CONFLICT(key) DO UPDATE SET module=EXCLUDED.module RETURNING id",[capabilityKey(table,action),table==='students'?'F03':'F04',action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,seed.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);}
  const campus=(await db.query('SELECT campus_id FROM app.sections WHERE tenant_id=$1 AND id=$2',[tenantA,seed.section])).rows[0].campus_id;
  const grade1=(await db.query('SELECT grade_id FROM app.sections WHERE tenant_id=$1 AND id=$2',[tenantA,seed.section])).rows[0].grade_id;
  const source1=(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES($1,$2,$3,$4,$5,'A',10,'active') RETURNING id",[tenantA,seed.year,grade1,seed.programme,campus])).rows[0].id;
  const grade2=(await db.query("INSERT INTO app.grades(tenant_id,school_id,programme_id,code,name,progression_sequence,status) VALUES($1,$2,$3,'G2','Class 7',2,'active') RETURNING id",[tenantA,seed.school,seed.programme])).rows[0].id;
  const grade3=(await db.query("INSERT INTO app.grades(tenant_id,school_id,programme_id,code,name,progression_sequence,status) VALUES($1,$2,$3,'G3','Class 8',3,'active') RETURNING id",[tenantA,seed.school,seed.programme])).rows[0].id;
  const source2=(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES($1,$2,$3,$4,$5,'B',100,'active') RETURNING id",[tenantA,seed.year,grade2,seed.programme,campus])).rows[0].id;
  const targetYear=(await db.query("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES($1,$2,'Next fixture',current_date+301,current_date+665,'active') RETURNING id",[tenantA,seed.school])).rows[0].id;
  const targetSections={};for(const [name,grade,capacity] of [['promote',grade2,1],['transfer',grade2,10],['repeat',grade1,10],['upper',grade3,100]])targetSections[name]=(await db.query('INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES($1,$2,$3,$4,$5,$6,$7,\'active\') RETURNING id',[tenantA,targetYear,grade,seed.programme,campus,name,capacity])).rows[0].id;
  const students={};for(const [name,section] of [['promote',source1],['repeat',source1],['transfer',source1],['leave',source1],['graduate',source2],['upper',source2],['hold',source2]]){const student=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES($1,$2,$3,$4,'active') RETURNING id",[tenantA,seed.school,'ROLLOVER-'+name,name])).rows[0].id;students[name]=student;await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,status,billable) VALUES($1,$2,$3,$4,$5,$6,current_date-20,'active',true)",[tenantA,student,seed.school,seed.programme,seed.year,section]);}
  const guardian=(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility) VALUES($1,'Rollover guardian','en','normal') RETURNING id",[tenantA])).rows[0].id;
  const link=(await db.query("INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,status,effective_from,verified_by_user_id) VALUES($1,$2,$3,'parent','verified',current_date-30,$4) RETURNING id",[tenantA,students.promote,guardian,f.user])).rows[0].id;
  return{...seed,section:source1,source2,targetYear,targetSections,students,link};});}

/** Verify preview, atomic apply, replay, isolation and untouched historical modules. */
test('Academic rollover previews multiple classes and applies each exception once',async()=>{const f=await fixture();try{const seed=await seedRollover(f),cookie=(await f.login()).session;const body={source_year_id:seed.year,target_year_id:seed.targetYear,mappings:[],exceptions:[]};
  const missing=await request(f,cookie,seed.school,'/preview',body);assert.equal(missing.status,200,JSON.stringify(missing.data));assert.equal(missing.data.ready,false);assert.equal(missing.data.total,7);assert.ok(missing.data.rows.some(r=>r.errors.includes('Missing class mapping')));
  body.mappings=[{source_section_id:seed.section,target_section_id:seed.targetSections.promote},{source_section_id:seed.source2,target_section_id:seed.targetSections.upper}];
  const capacity=await request(f,cookie,seed.school,'/preview',body);assert.equal(capacity.status,200,JSON.stringify(capacity.data));assert.ok(capacity.data.rows.some(r=>r.errors.includes('Target class capacity exceeded')));
  body.exceptions=[{student_id:seed.students.repeat,decision:'repeat',target_section_id:seed.targetSections.repeat},{student_id:seed.students.transfer,decision:'transfer',target_section_id:seed.targetSections.transfer},{student_id:seed.students.leave,decision:'leave'},{student_id:seed.students.graduate,decision:'graduate'},{student_id:seed.students.hold,decision:'hold'}];
  const before=await f.admin(async db=>(await db.query("SELECT (SELECT count(*) FROM app.attendance_sessions) AS attendance,(SELECT count(*) FROM app.assessments) AS assessments,(SELECT count(*) FROM app.student_charges) AS charges,(SELECT count(*) FROM app.fee_payments) AS payments,(SELECT to_jsonb(l) FROM app.guardian_links l WHERE id=$1) AS link",[seed.link])).rows[0]);
  const ready=await request(f,cookie,seed.school,'/preview',body);assert.equal(ready.status,200,JSON.stringify(ready.data));assert.equal(ready.data.ready,true);assert.equal(ready.data.target_sections.find(s=>s.id===seed.targetSections.promote).proposed,1);
  const key=crypto.randomUUID(),payload={...body,digest:ready.data.digest,confirm:true},applied=await request(f,cookie,seed.school,'/commands/apply',payload,key);assert.equal(applied.status,201,JSON.stringify(applied.data));assert.equal(applied.data.placed,4);assert.equal(applied.data.repeated,1);assert.equal(applied.data.transferred,1);
  const replay=await request(f,cookie,seed.school,'/commands/apply',payload,key);assert.equal(replay.status,201,JSON.stringify(replay.data));assert.equal(replay.data.id,applied.data.id);assert.equal(replay.data.replayed,true);
  const detail=await request(f,cookie,seed.school,'/'+applied.data.id);assert.equal(detail.status,200,JSON.stringify(detail.data));assert.equal(detail.data.items.length,7);
  assert.equal((await request(f,cookie,seed.school,'/preview',body,undefined,tenantB)).status,404);
  const after=await f.admin(async db=>(await db.query("SELECT (SELECT count(*) FROM app.attendance_sessions) AS attendance,(SELECT count(*) FROM app.assessments) AS assessments,(SELECT count(*) FROM app.student_charges) AS charges,(SELECT count(*) FROM app.fee_payments) AS payments,(SELECT to_jsonb(l) FROM app.guardian_links l WHERE id=$1) AS link",[seed.link])).rows[0]);assert.deepEqual(after,before);
  const placements=await f.admin(async db=>(await db.query("SELECT student_id,section_id,status FROM app.enrolments WHERE tenant_id=$1 AND academic_year_id=$2 ORDER BY student_id",[tenantA,seed.targetYear])).rows);assert.equal(placements.length,4);assert.equal(placements.find(p=>p.student_id===seed.students.repeat).section_id,seed.targetSections.repeat);assert.equal(placements.find(p=>p.student_id===seed.students.transfer).section_id,seed.targetSections.transfer);
 }finally{await f.close();}});

/** Prove the Admin can map, override, preview, confirm and reload through the actual setup UI. */
for(const schoolName of ['North','South'])test('Organisation Admin browser completes year rollover and reloads the saved result '+schoolName,async()=>{const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin});let web,browser;try{const seed=await seedRollover(f);await browserSetupPrerequisites(f);
  const extra=schoolName==='South'?51:0;
  await f.admin(async db=>{
   await db.query('UPDATE app.schools SET name=$1 WHERE id=$2',[schoolName,seed.school]);
   if(!extra)return;
   await db.query(`WITH roster AS (
    INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status)
    SELECT $1,$2,'EX-'||n,'Additional '||n,'active' FROM generate_series(1,$3::int) n RETURNING id)
    INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,status,billable)
    SELECT $1,id,$2,$4,$5,$6,current_date-20,'active',true FROM roster`,[tenantA,seed.school,extra,seed.programme,seed.year,seed.source2]);
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  const signedIn=await f.login();
  await page.context().addCookies([{name:'myschool_session',value:signedIn.session.split('=')[1],url:origin}]);
  await page.goto(`${origin}/tenants/${tenantA}/schools/${seed.school}/academic-years`);
  await page.getByRole('button',{name:'Promote students from Current fixture'}).click();await page.getByRole('heading',{name:'Promote students to the next year',exact:true}).waitFor();
  const targetYear=page.getByRole('combobox',{name:'Target academic year'});
  await targetYear.getByRole('option',{name:'Next fixture',exact:true}).waitFor({state:'attached'});
  assert.equal(await targetYear.getByRole('option',{name:'Current fixture',exact:true}).count(),0);
  await page.getByRole('button',{name:'Load classes'}).click();const mappings=page.getByRole('table',{name:'Class mappings'});await mappings.waitFor();
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await mappings.getByRole('combobox',{name:'New year class for Grade / Section A',exact:true}).selectOption(seed.targetSections.promote);
  await mappings.getByRole('combobox',{name:'New year class for Class 7 / Section B',exact:true}).selectOption(seed.targetSections.upper);
  await page.getByRole('button',{name:'Preview placements'}).click();
  await page.getByText('3 over capacity',{exact:true}).waitFor({timeout:5000});
  await page.getByLabel('Review status',{exact:true}).selectOption('issues');
  const visible=page.getByRole('table',{name:'Student rollover decisions'}).locator('tbody tr');
  assert.equal(await visible.count(),4);
  await page.getByLabel('Filter by current class',{exact:true}).selectOption(seed.source2);
  assert.equal(await visible.count(),0);
  await page.getByRole('button',{name:'Clear filters'}).click();
  if(extra){
   const nav=page.getByRole('navigation',{name:'Rollover students pages'});
   await nav.getByRole('button',{name:'Next'}).click();
   await nav.getByText('Page 2 of 3').waitFor({timeout:3000});
  }
  /** Select an exception through the same accessible names that identify its student. */
  const decision=async(name,value,targetId=null)=>{await page.getByLabel('Find a student',{exact:true}).fill(name);const table=page.getByRole('table',{name:'Student rollover decisions'});await table.getByRole('combobox',{name:new RegExp('^Decision for '+name+' \\(')}).selectOption(value);if(targetId)await table.getByRole('combobox',{name:new RegExp('^Override class for '+name+' \\(')}).selectOption(targetId);};
  await decision('repeat','repeat');
  assert.equal(await page.getByRole('button',{name:'Preview placements'}).isDisabled(),true);
  await page.getByText('Choose a target class for every student marked Repeat or Transfer.').waitFor();
  await decision('repeat','repeat',seed.targetSections.repeat);await decision('transfer','transfer',seed.targetSections.transfer);await decision('leave','leave');await decision('graduate','graduate');await decision('hold','hold');
  await page.getByRole('button',{name:'Preview placements'}).click();try{await page.getByText((7+extra)+' students checked. Ready to apply after confirmation.').waitFor({timeout:7000});}catch(error){const info=await page.evaluate(()=>({mappings:[...document.querySelectorAll('table[aria-label="Class mappings"] tbody select')].map(s=>s.value),students:[...document.querySelectorAll('table[aria-label="Student rollover decisions"] tbody tr')].map(r=>({name:r.cells[0].textContent,decision:r.querySelectorAll('select')[0].value,target:r.querySelectorAll('select')[1].value,error:r.cells[4].textContent}))}));throw new Error(JSON.stringify(info),{cause:error});}await page.getByLabel('I have reviewed the proposed placements and exceptions').check();await page.getByRole('button',{name:'Confirm and apply rollover'}).click();await page.getByRole('heading',{name:'Rollover results'}).waitFor();await page.reload();await page.getByText('Saved rollover reloaded.').waitFor();assert.equal(await page.getByRole('table',{name:'Rollover summary'}).getByText(String(4+extra),{exact:true}).count()>0,true);assert.deepEqual(errors,[]);
 }finally{await browser?.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();}});
