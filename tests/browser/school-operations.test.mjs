import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {prepareEnrolment} from '../helpers/enrolment-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';
import {setupBinding} from '../helpers/setup-fixture.mjs';
import {phase1Actions,capabilityKey} from '../../backend/setup/catalogue.mjs';
import {waitForWeb} from '../helpers/web-fixture.mjs';
import {encodeReceipt} from '../../backend/commands/receipts.mjs';

async function freePort(){const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));return port;}

/** Select the fixture's school explicitly when the account can see several schools. */
async function openFixtureSchool(page,origin,school){
 const path=await page.evaluate(async({tenant,school})=>(await import('/workspace-routing.js')).workspacePath(tenant,{view:'staff',schoolId:school}),{tenant:tenantA,school});
 await page.goto(origin+path);
 await page.getByRole('region',{name:'School operations for Placement school',exact:true}).waitFor();
}

/** Establish one verified Parent link only inside the disposable browser fixture. */
async function linkedParentFixture(f,school,student,item){
 const parent=await f.admin(async db=>{
  const user=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Teacher journey parent','active','en',1) RETURNING id")).rows[0].id;
  await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES ($1,$2,$3,now())',[user,f.settings.issuer,'teacher-journey-parent']);
  const member=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now()-interval '2 days',1) RETURNING id",[tenantA,user])).rows[0].id;
  const guardian=(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility) VALUES ($1,'Teacher journey guardian','en','normal') RETURNING id",[tenantA])).rows[0].id;
  await db.exec("BEGIN;SET LOCAL session_replication_role='replica'");
  try{
   const evidence=(await db.query("INSERT INTO app.objects(tenant_id,storage_key,storage_version,content_type,byte_size,checksum,classification,status,retention_category) VALUES ($1,'teacher-journey-proof','fixture-v1','application/pdf',10,$2,'restricted','clean','school_records') RETURNING id",[tenantA,crypto.randomBytes(32)])).rows[0].id;
   await db.query("INSERT INTO app.object_scan_results(tenant_id,object_id,scanner,scanned_at,result) VALUES ($1,$2,'fixture/1',now(),'clean')",[tenantA,evidence]);
   const link=(await db.query("INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,status,effective_from,authority_evidence_id,verified_by_user_id) VALUES ($1,$2,$3,'parent','active','2020-01-01',$4,$5) RETURNING id",[tenantA,student,guardian,evidence,f.user])).rows[0].id;
   const binding=(await db.query("INSERT INTO app.guardian_user_bindings(tenant_id,guardian_id,membership_id,verified_at,status) VALUES ($1,$2,$3,now()-interval '1 day','active') RETURNING id",[tenantA,guardian,member])).rows[0].id;
   const command=(await db.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,safe_result,claimed_at,completed_at) VALUES ($1,$2,'guardians.bind-account',$3,$4,'completed','guardian_user_bindings',$5,$6,now(),now()) RETURNING id",[tenantA,f.user,crypto.randomUUID(),crypto.randomBytes(32),binding,encodeReceipt('guardian_user_bindings',{id:binding,version:1})])).rows[0].id;
   await db.query('INSERT INTO app.guardian_binding_proofs(tenant_id,guardian_user_binding_id,invitation_id,invitation_version,guardian_version,membership_version,user_version,user_security_version,evidence_object_id,verified_by_user_id,command_id) VALUES ($1,$2,$3,1,1,1,1,1,$4,$5,$6)',[tenantA,binding,crypto.randomUUID(),evidence,f.user,command]);
   await db.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,safe_result,claimed_at,completed_at) VALUES ($1,$2,'guardian_links.activate',$3,$4,'completed','guardian_links',$5,$6,now(),now())",[tenantA,f.user,crypto.randomUUID(),crypto.randomBytes(32),link,encodeReceipt('guardian_links',{id:link,version:1})]);
   const purposes={schema_version:1,kind:'manifest',entries:['academic','attendance'].map(key=>({key,value_type:'boolean',boolean:true}))},restrictions={schema_version:1,kind:'manifest',entries:[{key:'review_on',value_type:'date',date:'2099-01-01'}]};
   const grant=(await db.query("INSERT INTO app.guardian_access_grants(tenant_id,guardian_link_id,membership_id,allowed_purposes,restrictions,access_version,effective_from) VALUES ($1,$2,$3,$4,$5,1,now()) RETURNING id",[tenantA,link,member,purposes,restrictions])).rows[0].id;
   await db.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,safe_result,claimed_at,completed_at) VALUES ($1,$2,'guardian_access_grants.grant',$3,$4,'completed','guardian_access_grants',$5,$6,now(),now())",[tenantA,f.user,crypto.randomUUID(),crypto.randomBytes(32),grant,encodeReceipt('guardian_access_grants',{id:grant,version:1})]);
   await db.exec('COMMIT');return{member,link};
  }catch(error){await db.exec('ROLLBACK');throw error;}
 });
 const role=await setupBinding(f,{template:'guardian',keys:['portal.children','portal.attendance','portal.results'],kind:'school',school});
 await f.admin(db=>db.query('UPDATE app.role_bindings SET membership_id=$2 WHERE id=$1',[role.binding,parent.member]));
 await f.admin(async db=>{
  const capability=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ('students.students.view','F03','view',false,$1) ON CONFLICT (key) DO UPDATE SET module=EXCLUDED.module RETURNING id",[{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
  await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,$3,now()-interval '1 day','active',$4,1 WHERE NOT EXISTS (SELECT 1 FROM app.entitlement_grants WHERE tenant_id=$1 AND capability_id=$3)",[tenantA,item,capability,{schema_version:1,kind:'manifest',entries:[]}]);
 });
 return parent;
}

test('School operations browser journey: attendance, reviewed results, fees, receipt and reversal on desktop/phone',async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin,mfaAcrValues:['fixture:mfa']});let web,browser;
 try{
  const seed=await prepareEnrolment(f),roleKeys={
   attendance_admin:phase1Actions.attendance_sessions.map(a=>'attendance_sessions.'+a),
  academic_head:[...phase1Actions.assessments.map(a=>'assessments.'+a),'sections.list','sections.view'],
   finance_admin:[...['fee_items','fee_assignments','student_charges','fee_payments'].flatMap(t=>phase1Actions[t].map(a=>t+'.'+a))]
  },roles={};
  await browserSetupPrerequisites(f,{profile:'complete'});
  await f.admin(db=>db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES ($1,$2,'MATH','Mathematics','active')",[tenantA,seed.school]));
  for(const [template,keys]of Object.entries(roleKeys))roles[template]=await setupBinding(f,{template,keys,kind:'school',school:seed.school});
  // Generated by GitHub Copilot - Nov-05-2026
  await setupBinding(f,{template:'teacher',keys:['assessments.list','assessments.view','assessments.create','assessments.enter-results','attendance_sessions.list','attendance_sessions.view','attendance_sessions.generate'],kind:'school',school:seed.school});
  await setupBinding(f,{template:'registrar',keys:['students.list','students.view','students.view.personal'],kind:'school',school:seed.school});
  await f.admin(async db=>{
   await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES ($1,$2,$3,$4,$5,$6,current_date-10,true,'active')",[tenantA,seed.student,seed.school,seed.programme,seed.year,seed.section]);
   const keys=Object.entries(phase1Actions).flatMap(([table,actions])=>actions.map(action=>capabilityKey(table,action)));
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,now()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},keys]);
   const member=(await db.query('SELECT id FROM app.tenant_memberships WHERE tenant_id=$1 AND user_id=$2',[tenantA,seed.reviewer])).rows[0].id;
   for(const role of Object.values(roles))await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantA,member,role.role,role.scope,f.user]);
  for(const [resource,action]of [['students','list'],['students','view'],['sections','list'],['sections','view']]){
   const key=capabilityKey(resource,action);
   let capability=(await db.query('SELECT id FROM app.capability_definitions WHERE key=$1',[key])).rows[0]?.id;
  if(!capability)capability=(await db.query('INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,$2,$3,false,$4) RETURNING id',[key,resource==='students'?'F03':'F04',action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,seed.item,capability,{schema_version:1,kind:'manifest',entries:[]}]);
  }
  const financeUser=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Finance-only reviewer','active','en',1) RETURNING id")).rows[0].id;
  await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES ($1,$2,$3,now())',[financeUser,f.settings.issuer,'finance-only']);
  const financeMember=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,financeUser])).rows[0].id;
  await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantA,financeMember,roles.finance_admin.role,roles.finance_admin.scope,f.user]);
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const errors=[];
  async function signedPage(subject,viewport){
   const mobile=viewport.width<=680,context=await browser.newContext({viewport:mobile?desktop:viewport}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   const responses=[];page.on('response',response=>{if(new URL(response.url()).pathname.includes('/assessments'))responses.push({status:response.status(),path:new URL(response.url()).pathname});});
   await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())},{overrides:{sub:subject}})},body:''}));
   await page.goto(origin);await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();await page.locator('#tenants button').waitFor();await page.getByRole('button',{name:'Tenant A',exact:true}).click();
   await openFixtureSchool(page,origin,seed.school);
   if(mobile)await page.setViewportSize(viewport);
   return{context,page,responses,root:page.getByRole('region',{name:'School operations for Placement school',exact:true})};
  }
  const desktop={width:1280,height:900},phone={width:360,height:800},staff=await signedPage('subject-one',desktop),reviewer=await signedPage('placement-reviewer',desktop);
  const attendanceArea=staff.root.getByRole('button',{name:/^Attendance/});
  const registerRoute=f.base+'/api/v1/tenants/'+tenantA+'/attendance-sessions**';
  await staff.page.route(registerRoute,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'UNAVAILABLE',message:'Unavailable'})}));
  await attendanceArea.click();
  await staff.root.getByRole('status').getByText('The service could not be reached. Please try again shortly.',{exact:true}).waitFor();
  assert.equal(await staff.root.getByRole('button',{name:/Open daily register$/}).count(),0);
  await staff.page.unroute(registerRoute);await staff.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();
  await staff.page.route(registerRoute,route=>route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({code:'FORBIDDEN',message:'Unavailable'})}));
  await staff.root.getByRole('button',{name:/^Attendance/}).click();
  await staff.root.getByText('Your access for this area changed. Private details have been cleared.',{exact:true}).waitFor();
  assert.equal(await staff.root.getByLabel('Class / section',{exact:true}).count(),0);
  await staff.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();await staff.page.unroute(registerRoute);
  await staff.root.getByRole('button',{name:/^Attendance/}).click();
  await staff.root.getByRole('button',{name:'Take attendance for Grade / Section Section',exact:true}).click();
  await staff.root.getByLabel('Attendance for Placement fixture',{exact:true}).selectOption('present');await staff.root.getByRole('button',{name:/Save attendance$/}).click();
  await staff.root.getByRole('button',{name:/Submit register$/}).click();await staff.root.getByText('Submitted. This register is read-only.',{exact:true}).waitFor();

  await staff.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();
  await staff.root.getByRole('button',{name:/^Assessments and results/}).click();
  await staff.root.getByRole('button',{name:'Create assessment',exact:true}).click();
  const assessment=staff.root.getByRole('form',{name:'Create an assessment',exact:true});
  const assessmentSection=assessment.getByLabel('Section',{exact:true});if(await assessmentSection.evaluate(element=>element.tagName==='SELECT'))await assessmentSection.selectOption(seed.section);else await assessmentSection.fill(seed.section);
  await assessment.getByLabel('Subject',{exact:true}).selectOption({label:'Mathematics'});
  await assessment.getByLabel('Assessment title (optional)',{exact:true}).fill('Unit test 1');await assessment.getByLabel('Date',{exact:true}).fill(seed.today);assert.deepEqual(await assessment.evaluate(form=>[...form.elements].filter(input=>!input.validity.valid).map(input=>({name:input.getAttribute('aria-label')||input.name||input.type,value:input.value,message:input.validationMessage}))),[]);await assessment.getByRole('button',{name:'Create assessment',exact:true}).click();
  try{await staff.root.getByLabel(/Mark for Placement fixture/).waitFor({timeout:5000});}catch(error){throw new Error('Assessment create UI: '+await staff.root.getByRole('status').innerText()+'; view: '+(await staff.root.innerText()).slice(-1200),{cause:error});}
  await staff.root.getByLabel(/Grade\/GPA for Placement fixture/).selectOption('A');
    const refreshedAssessment=staff.page.waitForResponse(response=>response.request().method()==='GET'&&/\/assessments\/[0-9a-f-]{36}$/.test(new URL(response.url()).pathname)&&response.status()===200);
    await staff.root.getByRole('button',{name:'Save results',exact:true}).click();
    await staff.page.getByRole('region',{name:'Notifications',exact:true}).getByText('Results saved.',{exact:true}).waitFor();
    await refreshedAssessment;
    try{await staff.root.getByRole('button',{name:'Back to assessments',exact:true}).waitFor({timeout:10000});}
    catch(error){const buttons=staff.page.locator('button').filter({hasText:'Back to assessments'});throw new Error('Post-save detail unavailable: '+(await staff.root.innerText()).slice(-2000)+'; buttons: '+JSON.stringify(await buttons.evaluateAll(es=>es.map(e=>({html:e.outerHTML,ariaAncestor:e.closest('[aria-hidden]')?.outerHTML.slice(0,200),hiddenAncestor:e.closest('[hidden]')?.outerHTML.slice(0,200)}))))+'; aria: '+(await buttons.count()?await buttons.first().ariaSnapshot():'none'),{cause:error});}
    await staff.root.getByRole('status').getByText('Assessment is current.',{exact:true}).waitFor();
  const assessmentId=await f.admin(async db=>(await db.query("SELECT id FROM app.assessments WHERE title='Unit test 1'")).rows[0]?.id);
  const saved=(await f.admin(db=>db.query('SELECT mark,grade_label FROM app.assessment_results WHERE assessment_id=$1',[assessmentId]))).rows;
  if(!saved.length||saved[0].mark!==null||saved[0].grade_label!=='A')throw new Error('Results entry UI did not persist grade-only input. '+await staff.root.getByRole('status').innerText()+' · '+(await staff.root.innerText()).slice(-1000));
  await reviewer.root.getByRole('button',{name:/^Assessments and results/}).click();
  await reviewer.root.getByRole('button',{name:/Open Unit test 1 for /}).click();await reviewer.root.getByRole('button',{name:'Mark as reviewed',exact:true}).click();
  await reviewer.root.getByRole('button',{name:'Publish results to families',exact:true}).click();await reviewer.root.getByText('Published',{exact:true}).last().waitFor();
  // Generated by GitHub Copilot - Oct-31-2026
  const backToAssessments=staff.root.getByRole('button',{name:'Back to assessments',exact:true});
  const openAssessment=staff.root.getByRole('button',{name:/Open Unit test 1 for /});
  try{await Promise.any([backToAssessments.waitFor({timeout:15000}),openAssessment.waitFor({timeout:15000})]);}
  catch(error){throw new Error('Assessment return state unavailable; URL: '+staff.page.url()+'; responses: '+JSON.stringify(staff.responses)+'; back controls: '+JSON.stringify(await staff.page.locator('button').filter({hasText:'Back to assessments'}).evaluateAll(es=>es.map(e=>({html:e.outerHTML,rect:e.getBoundingClientRect().toJSON(),display:getComputedStyle(e).display,visibility:getComputedStyle(e).visibility,hidden:e.closest('[hidden]')?.outerHTML.slice(0,300)}))))+'; view: '+(await staff.root.innerText()).slice(-4000),{cause:error});}
  if(await backToAssessments.isVisible())await backToAssessments.click();
  try{await staff.root.getByRole('button',{name:/Open Unit test 1 for /}).click({timeout:10000});}
  catch(error){throw new Error('Assessment return failed: '+error.message+'; URL: '+staff.page.url()+'; responses: '+JSON.stringify(staff.responses)+'; view: '+(await staff.root.innerText()).slice(-4000));}
  const correction=staff.root.getByRole('form',{name:'Correct a published result',exact:true});
  await correction.getByLabel('Student',{exact:true}).selectOption({index:1});
  await correction.getByLabel('Grade / GPA',{exact:true}).selectOption('B');
  await correction.getByLabel('Reason',{exact:true}).fill('Corrected grade after moderation');
  await correction.getByRole('button',{name:'Record correction',exact:true}).click();
  await staff.page.getByRole('region',{name:'Notifications'}).getByText('Correction recorded.',{exact:true}).waitFor({timeout:5000});
  const correctionTable=staff.root.getByRole('table',{name:'Correction history',exact:true});
  await correctionTable.getByText('A',{exact:true}).waitFor();
  await correctionTable.getByText('B',{exact:true}).waitFor();
  const corrections=(await f.admin(db=>db.query('SELECT previous_mark,previous_grade_label,new_mark,new_grade_label FROM app.assessment_result_corrections WHERE tenant_id=$1 AND result_id IN (SELECT id FROM app.assessment_results WHERE assessment_id=$2) ORDER BY created_at DESC LIMIT 1',[tenantA,assessmentId]))).rows;
  assert.equal(corrections[0]?.previous_mark,null);
  assert.equal(corrections[0]?.previous_grade_label,'A');
  assert.equal(corrections[0]?.new_mark,null);
  assert.equal(corrections[0]?.new_grade_label,'B');

  await staff.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();await staff.root.getByRole('button',{name:/^Fees and dues/}).click();
  await staff.root.getByRole('tab',{name:'Assign fees',exact:true}).click();await staff.root.getByText('Map a fee item to students',{exact:true}).waitFor();
  await staff.root.getByRole('tab',{name:'Fee structure',exact:true}).click();await staff.root.getByText('Add a fee item',{exact:true}).click();const fee=staff.root.getByRole('form',{name:'Add a fee item',exact:true});
  const feeCurrency=fee.getByLabel('Currency (3-letter code)',{exact:true});
  assert.equal(await feeCurrency.inputValue(),'');
  await fee.getByLabel('Name',{exact:true}).fill('Bus term 1');await fee.getByLabel('Category',{exact:true}).selectOption('bus');
  let lostFeeResponse=true;
  await staff.page.route(f.base+'/api/v1/tenants/'+tenantA+'/fee-items',async route=>{if(route.request().method()==='POST'&&lostFeeResponse){lostFeeResponse=false;await route.fetch();return route.abort('failed');}return route.continue();});
  await feeCurrency.fill('USD');await fee.getByLabel('Amount',{exact:true}).fill('100.00');await fee.getByRole('button',{name:'Add fee item',exact:true}).click();
  await staff.root.getByRole('button',{name:'Retry the same request',exact:true}).click();
  await staff.page.getByRole('region',{name:'Notifications'}).getByText('Fee item added.',{exact:true}).waitFor({timeout:7000});
  await staff.root.getByRole('table',{name:'Fee items',exact:true}).getByText('Bus term 1',{exact:true}).waitFor();
  await staff.root.getByText('Add a fee item',{exact:true}).click();
  await fee.getByLabel('Name',{exact:true}).fill('Bus-term 1');await fee.getByLabel('Category',{exact:true}).selectOption('bus');
  await feeCurrency.fill('USD');await fee.getByLabel('Amount',{exact:true}).fill('100.00');
  await fee.getByRole('button',{name:'Add fee item',exact:true}).click();
  await staff.root.getByRole('table',{name:'Fee items',exact:true}).getByText('Bus-term 1',{exact:true}).waitFor();
  const savedFees=(await f.admin(db=>db.query("SELECT id,name,code FROM app.fee_items WHERE tenant_id=$1 AND name IN ('Bus term 1','Bus-term 1')",[tenantA]))).rows;
  assert.equal(savedFees.length,2);
  assert.equal(new Set(savedFees.map(row=>row.code)).size,2);
  const busFee=savedFees.find(row=>row.name==='Bus term 1').id;
  await staff.root.getByRole('tab',{name:'Assign fees',exact:true}).click();await staff.root.getByText('Map a fee item to students',{exact:true}).click();const mapping=staff.root.getByRole('form',{name:'Map a fee item to students',exact:true});await mapping.getByLabel('Fee item',{exact:true}).selectOption(busFee);
  const mappingYear=mapping.getByLabel('Academic year',{exact:true});if(await mappingYear.evaluate(element=>element.tagName==='SELECT'))await mappingYear.selectOption(seed.year);else await mappingYear.fill(seed.year);await mapping.getByLabel('Period',{exact:true}).fill('Term 1');await mapping.getByLabel('Due date',{exact:true}).fill(seed.today);
  await mapping.getByRole('button',{name:'Preview students',exact:true}).click();await staff.root.getByText(/1 students will be charged/).waitFor();
  await mapping.getByRole('button',{name:'Create mapping and charges',exact:true}).click();await staff.page.getByRole('region',{name:'Notifications'}).getByText('Fee mapped; charges created for placed students.',{exact:true}).waitFor({timeout:7000});await staff.root.getByRole('table',{name:'Fee mappings',exact:true}).getByText('Bus term 1',{exact:true}).waitFor();

  await f.admin(async db=>{
   await db.query(`INSERT INTO app.fee_items (tenant_id,school_id,code,name,category,currency,amount,status,retired_reason)
    SELECT $1,$2,'RETIRED-'||n,'Retired item '||n,'activity','USD',1,'retired','Fixture archive' FROM generate_series(1,51) n`,[tenantA,seed.school]);
   await db.query(`INSERT INTO app.fee_items (tenant_id,school_id,code,name,category,currency,amount)
    SELECT $1,$2,'PAGED-'||lpad(n::text,3,'0'),'Paged item '||n,'other','USD',1 FROM generate_series(1,51) n`,[tenantA,seed.school]);
   await db.query(`INSERT INTO app.fee_assignments (tenant_id,school_id,fee_item_id,academic_year_id,target_kind,period_label,due_on,currency,amount)
    SELECT $1,$2,$3,$4,'academic_year','Paged mapping '||lpad(n::text,3,'0'),$5,'USD',100 FROM generate_series(1,51) n`,[tenantA,seed.school,busFee,seed.year,seed.today]);
  });
  await staff.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();
  await staff.root.getByRole('button',{name:/^Fees and dues/}).click();
  const catalogue=staff.root.getByRole('table',{name:'Fee items',exact:true});
  await catalogue.waitFor();
  const feeItemsPager=staff.root.getByRole('navigation',{name:'Fee catalogue pages',exact:true});
  await feeItemsPager.getByRole('button',{name:'Next',exact:true}).click();
  await catalogue.getByText('Bus term 1',{exact:true}).waitFor();
  await feeItemsPager.getByRole('button',{name:'Previous',exact:true}).click();
  await feeItemsPager.getByText('Page 1',{exact:true}).waitFor();
  await staff.root.getByRole('tab',{name:'Assign fees',exact:true}).click();
  const feeMappingsPager=staff.root.getByRole('navigation',{name:'Fee assignments pages',exact:true});
  await feeMappingsPager.getByRole('button',{name:'Next',exact:true}).click();
  await staff.root.getByRole('table',{name:'Fee mappings',exact:true}).getByText('Paged mapping 051',{exact:true}).waitFor();
  await staff.root.getByText('Map a fee item to students',{exact:true}).click();
  const feeOptions=mapping.getByLabel('Fee item',{exact:true});
  await feeOptions.selectOption({label:'Paged item 51 — USD 1.00'});
  assert.equal(await feeOptions.locator('option').filter({hasText:/^Retired item /}).count(),0);

  await staff.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();await staff.root.getByRole('button',{name:/^Payments and receipts/}).click();await staff.root.getByRole('tab',{name:'Statement and reports',exact:true}).click();const payment=staff.root.getByRole('form',{name:'Find a student statement',exact:true});
  const paymentStudent=payment.getByLabel('Student',{exact:true});if(await paymentStudent.evaluate(element=>element.tagName==='SELECT'))await paymentStudent.selectOption(seed.student);else await paymentStudent.fill(seed.student);
  await payment.getByRole('button',{name:'Show fee statement',exact:true}).click();
  await staff.root.getByText('Record a payment',{exact:true}).click();
  const paymentForm=staff.root.getByRole('form',{name:'Record a payment',exact:true});
  await staff.root.getByRole('textbox',{name:'Amount to pay for Bus term 1',exact:true}).fill('1e2');
  await paymentForm.getByRole('button',{name:'Record payment and issue receipt',exact:true}).click();
  await paymentForm.getByRole('alert').getByText(/Enter a valid amount for Bus term 1/).waitFor();
  assert.equal((await f.admin(db=>db.query('SELECT count(*)::int AS total FROM app.fee_payments WHERE tenant_id=$1',[tenantA]))).rows[0].total,0);
  const paymentAttempts=[];
  await staff.page.route(f.base+'/api/v1/tenants/'+tenantA+'/fee-payments',async route=>{
   if(route.request().method()!=='POST')return route.continue();
   paymentAttempts.push({key:route.request().headers()['idempotency-key'],body:route.request().postDataJSON()});
   if(paymentAttempts.length!==1)return route.continue();
   const committed=await route.fetch();
   assert.equal(committed.status(),201);
   return route.fulfill({response:committed,body:''});
  });
  await staff.root.getByRole('textbox',{name:'Amount to pay for Bus term 1',exact:true}).fill('25.00');
  await paymentForm.getByRole('button',{name:'Record payment and issue receipt',exact:true}).click();
  const retryPayment=staff.root.getByRole('button',{name:'Retry the same request',exact:true});
  await retryPayment.waitFor();
  const unresolvedPaymentUrl=staff.page.url();
  await staff.page.locator('.workspace-sidebar').getByRole('button',{name:'Dashboard',exact:true}).click();
  await staff.root.getByText('Confirm the unconfirmed change before leaving this work area.',{exact:true}).waitFor();
  assert.equal(staff.page.url(),unresolvedPaymentUrl);
  await retryPayment.click();
  const receipt=staff.root.getByRole('region',{name:'Receipt',exact:true});await receipt.getByRole('heading',{name:/Receipt /}).waitFor();
  assert.equal(paymentAttempts.length,2);
  assert.ok(paymentAttempts[0].key);
  assert.deepEqual(paymentAttempts[1],paymentAttempts[0]);
  const recordedPayments=(await f.admin(db=>db.query('SELECT amount::text FROM app.fee_payments WHERE tenant_id=$1',[tenantA]))).rows;
  assert.deepEqual(recordedPayments,[{amount:'25.00'}]);
  await reviewer.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();await reviewer.root.getByRole('button',{name:/^Payments and receipts/}).click();await reviewer.root.getByRole('tab',{name:'Statement and reports',exact:true}).click();
  const reviewerPick=reviewer.root.getByRole('form',{name:'Find a student statement',exact:true}),reviewerStudent=reviewerPick.getByLabel('Student',{exact:true});if(await reviewerStudent.evaluate(element=>element.tagName==='SELECT'))await reviewerStudent.selectOption(seed.student);else await reviewerStudent.fill(seed.student);
  await reviewerPick.getByRole('button',{name:'Show fee statement',exact:true}).click();
  await reviewer.root.getByRole('button',{name:/View receipt /}).first().click();const reverse=reviewer.root.getByRole('form',{name:/Reverse payment /});
  await reverse.getByLabel('Reversal reason',{exact:true}).fill('Independent review approved');await reverse.getByRole('button',{name:'Reverse payment',exact:true}).click();
  await reviewer.root.getByRole('heading',{name:/reversed/}).waitFor();

  const reporting=await f.admin(async db=>{
   const secondSection=(await db.query(`INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status)
    SELECT $1,$2,grade_id,programme_id,campus_id,'Section B',1000,'active' FROM app.sections WHERE tenant_id=$1 AND id=$3 RETURNING id`,[tenantA,seed.year,seed.section])).rows[0].id;
   const previousPlacement=(await db.query(`INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,effective_to,billable,status)
    VALUES ($1,$2,$3,$4,$5,$6,current_date-20,current_date-11,true,'ended') RETURNING id`,[tenantA,seed.student,seed.school,seed.programme,seed.year,secondSection])).rows[0].id;
   const previousRegister=(await db.query(`INSERT INTO app.attendance_sessions(tenant_id,section_id,local_date,kind,status,roster_version)
    VALUES ($1,$2,current_date-15,'daily','open',1) RETURNING id,local_date::text AS date`,[tenantA,secondSection])).rows[0];
   const rosterItem=(await db.query(`INSERT INTO app.attendance_roster_items(tenant_id,session_id,student_id,enrolment_id,source_version)
    VALUES ($1,$2,$3,$4,1) RETURNING id`,[tenantA,previousRegister.id,seed.student,previousPlacement])).rows[0].id;
   await db.query(`INSERT INTO app.attendance_entries(tenant_id,roster_item_id,code,recorded_by_user_id,recorded_at)
    VALUES ($1,$2,'absent',$3,now())`,[tenantA,rosterItem,f.user]);
   await db.query("UPDATE app.attendance_sessions SET status='submitted' WHERE tenant_id=$1 AND id=$2",[tenantA,previousRegister.id]);
   const previousAssessment=(await db.query(`INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,title,assessed_on,max_mark,last_entered_by_user_id)
    VALUES ($1,$2,$3,$4,'Assessment before transfer',current_date-15,20,$5) RETURNING id`,[tenantA,seed.school,seed.year,secondSection,f.user])).rows[0].id;
   await db.query(`INSERT INTO app.assessment_results(tenant_id,assessment_id,student_id,enrolment_id,mark,entered_by_user_id,entered_at)
    VALUES ($1,$2,$3,$4,12,$5,now())`,[tenantA,previousAssessment,seed.student,previousPlacement,f.user]);
   await db.query("UPDATE app.assessments SET status='reviewed',reviewed_by_user_id=$3,reviewed_at=now() WHERE tenant_id=$1 AND id=$2",[tenantA,previousAssessment,seed.reviewer]);
   await db.query("UPDATE app.assessments SET status='published',published_by_user_id=$3,published_at=now() WHERE tenant_id=$1 AND id=$2",[tenantA,previousAssessment,seed.reviewer]);
   await db.query(`WITH generated AS (
    INSERT INTO app.students(id,tenant_id,school_id,local_reference,legal_name,status)
    SELECT ('30000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,$1,$2,'RPT-'||lpad(n::text,4,'0'),'Report Student '||lpad(n::text,4,'0'),'active'
    FROM generate_series(2,12) AS n RETURNING id
   ) INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status)
    SELECT $1,id,$2,$3,$4,$5,current_date-10,true,'active' FROM generated`,[tenantA,seed.school,seed.programme,seed.year,secondSection]);
   const otherSchool='40000000-0000-0000-0000-000000000001',otherStudent='40000000-0000-0000-0000-000000000002';
   await db.query("INSERT INTO app.schools(id,tenant_id,name,code,status,primary_language,calendar_timezone) VALUES($1,$2,'Reporting isolation school','REPORT-OTHER','active','en','UTC')",[otherSchool,tenantA]);
   await db.query("INSERT INTO app.students(id,tenant_id,school_id,local_reference,legal_name,status) VALUES($1,$2,$3,'OTHER-1','Other school sentinel','active')",[otherStudent,tenantA,otherSchool]);
   return{secondSection,previousDate:previousRegister.date};
  });
  await staff.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();
  await staff.root.getByRole('button',{name:/^Payments and receipts/}).click();
  const reportRoster=staff.root.getByRole('region',{name:'Students by class for payments and reports',exact:true});
  try{await reportRoster.getByRole('table',{name:'Students',exact:true}).waitFor({timeout:5000});}
  catch(error){throw new Error('Class report roster failed to render: '+await staff.root.getByRole('status').innerText(),{cause:error});}
  assert.equal(await reportRoster.getByText('Other school sentinel',{exact:true}).count(),0);
  const reportFilter=staff.root.getByRole('form',{name:'Filter students by class',exact:true});
  await reportFilter.getByLabel('Class / section',{exact:true}).selectOption(seed.section);
  await reportFilter.getByLabel('Search',{exact:true}).fill('Placement');
  const reportTable=reportRoster.getByRole('table',{name:'Students',exact:true});
  await reportTable.getByText('Placement fixture',{exact:true}).waitFor();
  assert.equal(await reportTable.getByRole('row').count(),2);
  const seedRow=reportTable.getByRole('row').filter({hasText:'Placement fixture'});
  await seedRow.getByRole('checkbox').check();
  await reportFilter.getByLabel('Report from',{exact:true}).fill(reporting.previousDate);
  await reportFilter.getByLabel('Report to',{exact:true}).fill(seed.today);
  await seedRow.getByRole('button',{name:'Attendance report',exact:true}).click();
  const reportBox=staff.root.getByRole('region',{name:'Student attendance and progress report',exact:true});
  const attendanceHistory=reportBox.getByRole('table',{name:'Attendance history',exact:true});
  await attendanceHistory.getByText(reporting.previousDate,{exact:true}).waitFor();
  await attendanceHistory.getByText(seed.today,{exact:true}).waitFor();
  assert.match(await reportBox.innerText(),/Present 1 · Late 0 · Absent 1/);
  await staff.page.emulateMedia({media:'print'});
  assert.equal(await reportBox.getByRole('table',{name:'Attendance history',exact:true}).isVisible(),true);
  assert.equal(await reportBox.getByRole('button',{name:'Print attendance report',exact:true}).isVisible(),false);
  await staff.page.emulateMedia({media:'screen'});
  await staff.root.getByRole('tab',{name:'Students',exact:true}).click();
  await seedRow.getByRole('button',{name:'Progress report',exact:true}).click();
  const progressTable=reportBox.getByRole('table',{name:'Assessment results',exact:true});
  try{await progressTable.getByText('Unit test 1',{exact:true}).waitFor({timeout:7000});}catch(error){throw new Error('Progress report did not include published assessment: '+await reportBox.innerText()+'; status: '+await staff.root.getByRole('status').innerText(),{cause:error});}
  await progressTable.getByText('B',{exact:true}).waitFor();
  await progressTable.getByText('Assessment before transfer',{exact:true}).waitFor();
  await staff.root.getByRole('tab',{name:'Students',exact:true}).click();
  await seedRow.getByRole('button',{name:'Open statement',exact:true}).click();
  const statementBox=staff.root.getByRole('region',{name:'Student fee statement',exact:true});
  await statementBox.getByRole('table',{name:'Individual charges',exact:true}).getByText('Bus term 1',{exact:true}).waitFor();
  await staff.page.emulateMedia({media:'print'});
  assert.equal(await statementBox.getByRole('table',{name:'Individual charges',exact:true}).isVisible(),true);
  assert.equal(await statementBox.getByRole('button',{name:'Print fee statement',exact:true}).isVisible(),false);
  await staff.page.emulateMedia({media:'screen'});
  await staff.root.getByRole('tab',{name:'Students',exact:true}).click();
  await staff.root.getByRole('button',{name:'Build class packet',exact:true}).click();
  const packetBox=staff.root.getByRole('region',{name:'Class packet summary',exact:true});
  const packetRow=packetBox.getByRole('table',{name:'Class packet summary',exact:true}).getByRole('row').filter({hasText:'Placement fixture'});
  await packetRow.waitFor();
  assert.equal(await packetRow.getByRole('cell').nth(3).innerText(),'1/0/1');
  assert.equal(await packetRow.getByRole('cell').nth(4).innerText(),'2');
  await staff.page.emulateMedia({media:'print'});
  assert.equal(await packetBox.getByRole('table',{name:'Class packet summary',exact:true}).isVisible(),true);
  await staff.page.emulateMedia({media:'screen'});
  const bundleDownload=staff.page.waitForEvent('download',{timeout:10000});
  await staff.root.getByRole('button',{name:'Generate all outputs',exact:true}).click();
  const bundlePath=await(await bundleDownload).path(),bundle=await readFile(bundlePath,'utf8');
  assert.match(bundle,/Roster \(selected students\)/);
  assert.match(bundle,/Attendance P\/L\/A/);
  assert.match(bundle,/'?Placement fixture'?/);

  const classSelect=reportFilter.getByLabel('Class / section',{exact:true});
  await classSelect.selectOption(reporting.secondSection);
  const search=reportFilter.getByLabel('Search',{exact:true});
  await search.fill('RPT-0012');
  await reportTable.getByText('Report Student 0012',{exact:true}).waitFor();
  assert.equal(await reportTable.getByRole('row').count(),2);
  await search.fill('');
  await reportTable.getByText('Report Student 0002',{exact:true}).waitFor();
  assert.equal(await reportTable.locator('tbody tr:not(.table-no-match-row)').count(),11);
  const rosterDownload=staff.page.waitForEvent('download',{timeout:10000});
  await staff.root.getByRole('button',{name:'Export CSV',exact:true}).click();
  const rosterPath=await(await rosterDownload).path(),csv=await readFile(rosterPath,'utf8');
  assert.equal(csv.split('\n')[0],'"Student","Reference","Class/section","Outstanding dues","Selected"');
  assert.equal(csv.split('\n').length,12);
  assert.match(csv,/RPT-0012/);
  await reportTable.getByRole('row').nth(1).getByRole('checkbox').check();
  await reportTable.getByRole('row').nth(2).getByRole('checkbox').check();
  await staff.root.getByRole('button',{name:'Build class packet',exact:true}).click();
  await packetBox.getByRole('table',{name:'Class packet summary',exact:true}).getByText('Report Student 0002',{exact:true}).waitFor();
  assert.equal(await packetBox.getByRole('table',{name:'Class packet summary',exact:true}).getByRole('row').count(),3);

  const financeOnly=await signedPage('finance-only',desktop);
  await financeOnly.root.getByRole('button',{name:/^Payments and receipts/}).click();
  const financeRoster=financeOnly.root.getByRole('region',{name:'Students by class for payments and reports',exact:true});
  await financeRoster.getByRole('table',{name:'Students',exact:true}).waitFor();
  assert.equal(await financeRoster.getByRole('button',{name:'Attendance report',exact:true}).count(),0);
  assert.equal(await financeRoster.getByRole('button',{name:'Progress report',exact:true}).count(),0);
  assert.equal(await financeOnly.root.getByRole('button',{name:'Build class packet',exact:true}).count(),0);
  assert.equal(await financeOnly.root.getByRole('button',{name:'Generate all outputs',exact:true}).count(),0);

  const mobile=staff;await mobile.page.setViewportSize(phone);await mobile.root.waitFor();
  const mobileFilter=mobile.root.getByRole('form',{name:'Filter students by class',exact:true});
  await mobileFilter.getByLabel('Class / section',{exact:true}).selectOption(reporting.secondSection);
  await mobile.root.getByRole('region',{name:'Students by class for payments and reports',exact:true}).getByRole('table',{name:'Students',exact:true}).getByText('Report Student 0002',{exact:true}).waitFor();
  for(const width of [360,390,768,1280]){
    await mobile.page.setViewportSize({width,height:800});
    const layout=await mobile.page.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth,tables:[...document.querySelectorAll('.table-scroll:has(>table.ui-table--responsive)')].filter(el=>el.getClientRects().length).map(el=>({client:el.clientWidth,scroll:el.scrollWidth,overflow:getComputedStyle(el).overflowX}))}));
    console.log('Payments responsive layout: '+JSON.stringify(layout));
    assert.ok(layout.document<=width,JSON.stringify(layout));
    assert.ok(layout.tables.every(table=>table.scroll<=table.client||['auto','scroll'].includes(table.overflow)),JSON.stringify(layout));
  }
  await mobile.page.setViewportSize(phone);
  for(const entry of [staff,reviewer,mobile]){
    const overflow=await entry.page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,url:location.href,offenders:[...document.querySelectorAll('body *')].filter(element=>element.getBoundingClientRect().right>innerWidth+1).map(element=>({tag:element.tagName,className:typeof element.className==='string'?element.className:'',right:Math.round(element.getBoundingClientRect().right),width:Math.round(element.getBoundingClientRect().width),parent:element.parentElement?.className,overflow:getComputedStyle(element).overflowX,text:element.textContent?.trim().slice(0,80)})).sort((a,b)=>b.right-a.right).slice(0,25)}));
    assert.ok(overflow.scrollWidth<=overflow.width,JSON.stringify(overflow));
  }
  assert.deepEqual(errors,[]);await staff.context.close();await reviewer.context.close();await financeOnly.context.close();
 }finally{await browser?.close();if(web){web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));}await f.close();}
});

test('School operations filters realistic student rosters by class first',async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin}),roles={
  academic_head:['sections.list','sections.view'],
  registrar:['students.list','students.view','students.view.personal'],
  finance_admin:['student_charges.list','student_charges.view','fee_payments.list','fee_payments.view']
 };let web,browser;
 try{
  const seed=await prepareEnrolment(f);await browserSetupPrerequisites(f,{profile:'complete'});
  for(const [template,keys]of Object.entries(roles))await setupBinding(f,{template,keys,kind:'school',school:seed.school});
  const reporting=await f.admin(async db=>{
   const section=(await db.query(`INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status)
    SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'Section B',1000,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id`,[tenantA,seed.section])).rows[0].id;
   const overflowSection=(await db.query(`INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status)
    SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'Section C',1,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id`,[tenantA,seed.section])).rows[0].id;
   await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES ($1,$2,$3,$4,$5,$6,current_date-10,true,'active')",[tenantA,seed.student,seed.school,seed.programme,seed.year,seed.section]);
   await db.query(`WITH generated AS (
    INSERT INTO app.students(id,tenant_id,school_id,local_reference,legal_name,status)
    SELECT ('30000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,$1,$2,'RPT-'||lpad(n::text,4,'0'),'Report Student '||lpad(n::text,4,'0'),'active'
   FROM generate_series(2,1002) AS n RETURNING id,local_reference
   ) INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status)
    SELECT $1,id,$2,$3,$4,CASE WHEN local_reference='RPT-1002' THEN $6::uuid ELSE $5::uuid END,current_date-10,true,'active'
    FROM generated`,[tenantA,seed.school,seed.programme,seed.year,section,overflowSection]);
   const otherSchool='40000000-0000-0000-0000-000000000001',otherStudent='40000000-0000-0000-0000-000000000002';
   await db.query("INSERT INTO app.schools(id,tenant_id,name,code,status,primary_language,calendar_timezone) VALUES($1,$2,'Reporting isolation school','REPORT-OTHER','active','en','UTC')",[otherSchool,tenantA]);
   await db.query("INSERT INTO app.students(id,tenant_id,school_id,local_reference,legal_name,status) VALUES($1,$2,$3,'OTHER-1','Other school sentinel','active')",[otherStudent,tenantA,otherSchool]);
   const keys=Object.entries(phase1Actions).flatMap(([table,actions])=>actions.map(action=>capabilityKey(table,action)));
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,now()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},keys]);
   for(const [resource,action]of [['students','list'],['students','view'],['sections','list'],['sections','view']]){
    const key=capabilityKey(resource,action);let capability=(await db.query('SELECT id FROM app.capability_definitions WHERE key=$1',[key])).rows[0]?.id;
    if(!capability)capability=(await db.query('INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,$2,$3,false,$4) RETURNING id',[key,resource==='students'?'F03':'F04',action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
    await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,seed.item,capability,{schema_version:1,kind:'manifest',entries:[]}]);
   }
   return{section,overflowSection};
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage();
  await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())}),},body:''}));
  await page.goto(origin);await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();await page.locator('#tenants button').waitFor();await page.getByRole('button',{name:'Tenant A',exact:true}).click();
  await openFixtureSchool(page,origin,seed.school);
  const root=page.getByRole('region',{name:'School operations for Placement school',exact:true});
  try{await root.getByRole('button',{name:/^Payments and receipts/}).click({timeout:5000});}catch(error){throw new Error('Payments fixture area missing: '+await root.innerText(),{cause:error});}
  const roster=root.getByRole('region',{name:'Students by class for payments and reports',exact:true});await roster.getByRole('table',{name:'Students',exact:true}).waitFor();
  assert.equal(await roster.getByText('Other school sentinel',{exact:true}).count(),0);
  const filter=root.getByRole('form',{name:'Filter students by class',exact:true}),classSelect=filter.getByLabel('Class / section',{exact:true}),search=filter.getByLabel('Search',{exact:true}),table=roster.getByRole('table',{name:'Students',exact:true});
  await classSelect.selectOption(seed.section);await search.fill('Placement');
  await table.getByText('Placement fixture',{exact:true}).waitFor();assert.equal(await table.getByRole('row').count(),2);
  await classSelect.selectOption(reporting.overflowSection);await search.fill('RPT-1002');
  await table.getByText('Report Student 1002',{exact:true}).waitFor();assert.equal(await table.getByRole('row').count(),2);
  await classSelect.selectOption(reporting.section);await search.fill('');await table.getByText('Report Student 0002',{exact:true}).waitFor();assert.equal(await table.locator('tbody tr:not(.table-no-match-row)').count(),300);assert.equal(await table.getByRole('row').count(),11);
  await roster.getByRole('navigation',{name:'Student roster pages',exact:true}).getByRole('button',{name:'Next',exact:true}).click();await table.getByText('Report Student 0601',{exact:true}).waitFor({state:'attached'});assert.equal(await table.locator('tbody tr:not(.table-no-match-row)').count(),600);assert.equal(await table.getByRole('row').count(),11);
  await roster.getByRole('navigation',{name:'Student roster pages',exact:true}).getByRole('button',{name:'Next',exact:true}).click();await table.getByText('Report Student 0901',{exact:true}).waitFor({state:'attached'});assert.equal(await table.locator('tbody tr:not(.table-no-match-row)').count(),900);assert.equal(await table.getByRole('row').count(),11);
  await roster.getByRole('navigation',{name:'Student roster pages',exact:true}).getByRole('button',{name:'Next',exact:true}).click();await table.getByText('Report Student 1001',{exact:true}).waitFor({state:'attached'});assert.equal(await table.locator('tbody tr:not(.table-no-match-row)').count(),1000);assert.equal(await table.getByRole('row').count(),11);
  await root.getByRole('tab',{name:'Statement and reports',exact:true}).click();
  const statementForm=root.getByRole('form',{name:'Find a student statement',exact:true});
  await statementForm.getByLabel('Student',{exact:true}).selectOption({label:'Report Student 1002 (RPT-1002)'});
  await statementForm.getByRole('button',{name:'Show fee statement',exact:true}).click();
  await root.getByRole('region',{name:'Student fee statement',exact:true}).getByText('No charges on the current balance.',{exact:true}).waitFor();
  await context.close();
 }finally{await browser?.close();if(web){web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));}await f.close();}
});

/** Verify the minimum school-admin-to-teacher workflow with isolated synthetic school records. */
// Generated by GitHub Copilot - Oct-31-2026
test('School admin assigns a teacher to 6-A for timetable, attendance and published marks',async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin});let web,browser;
 try{
  const seed=await prepareEnrolment(f);await browserSetupPrerequisites(f,{profile:'complete'});
  const academicManagerKeys=[...phase1Actions.assessments.map(action=>'assessments.'+action),'sections.list','sections.view','academic_years.view'];
  await setupBinding(f,{template:'academic_head',keys:academicManagerKeys,kind:'school',school:seed.school});
  await setupBinding(f,{template:'attendance_admin',keys:phase1Actions.attendance_sessions.map(action=>'attendance_sessions.'+action),kind:'school',school:seed.school});
  const data=await f.admin(async db=>{
   const sectionA=(await db.query(`INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status)
    SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'6-A',100,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id`,[tenantA,seed.section])).rows[0].id;
   const sectionB=(await db.query(`INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status)
    SELECT $1,academic_year_id,grade_id,programme_id,campus_id,'7-B',100,'active' FROM app.sections WHERE tenant_id=$1 AND id=$2 RETURNING id`,[tenantA,seed.section])).rows[0].id;
   const mathematics=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'MATH','Mathematics','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
   const english=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'ENG','English','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
  await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES($1,$2,$3,$4,$5,$6,current_date-10,true,'active')",[tenantA,seed.student,seed.school,seed.programme,seed.year,sectionA]);
   const secondStudent=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES($1,$2,'STUDENT-B','7-B fixture student','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
   await db.query("INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,billable,status) VALUES($1,$2,$3,$4,$5,$6,current_date-10,true,'active')",[tenantA,secondStudent,seed.school,seed.programme,seed.year,sectionB]);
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
   await bindRole(reviewerMember,'academic_head',['assessments.list','assessments.view','assessments.review','assessments.publish']);
   const replacementUser=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Replacement teacher','active','en',1) RETURNING id")).rows[0].id;
   const replacementMember=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,replacementUser])).rows[0].id;
   const replacementProfile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Replacement teacher','TEACHER-NEXT','active') RETURNING id",[tenantA])).rows[0].id;
   const replacementBinding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,now(),'active') RETURNING id",[tenantA,replacementProfile,replacementMember])).rows[0].id;
   await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantA,replacementMember,teacherRole.role,teacherRole.scope,f.user]);
   for(const action of ['list','view']){
    const key=capabilityKey('sections',action),capability=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES($1,'F04',$2,false,$3) ON CONFLICT(key) DO UPDATE SET module=EXCLUDED.module,action=EXCLUDED.action RETURNING id",[key,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
    await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES($1,$2,$3,clock_timestamp()-interval '1 day','active',$4,1)",[tenantA,seed.item,capability,{schema_version:1,kind:'manifest',entries:[]}]);
   }
  const yearViewKey=capabilityKey('academic_years','view'),yearView=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES($1,'F04','view',false,$2) ON CONFLICT(key) DO UPDATE SET module=EXCLUDED.module,action=EXCLUDED.action RETURNING id",[yearViewKey,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
  await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES($1,$2,$3,clock_timestamp()-interval '1 day','active',$4,1)",[tenantA,seed.item,yearView,{schema_version:1,kind:'manifest',entries:[]}]);
   const capabilityKeys=Object.entries(phase1Actions).flatMap(([table,actions])=>actions.map(action=>capabilityKey(table,action)));
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,clock_timestamp()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},capabilityKeys]);
   const otherAssessment=(await db.query(`INSERT INTO app.assessments(tenant_id,school_id,academic_year_id,section_id,subject_id,subject_name,title,assessed_on,max_mark)
    VALUES($1,$2,$3,$4,$5,'Mathematics','7-B restricted exam',current_date,100) RETURNING id`,[tenantA,seed.school,seed.year,sectionB,mathematics])).rows[0].id;
  return{sectionA,sectionB,secondStudent,mathematics,english,teacherBinding,replacementBinding,otherAssessment};
  });
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const errors=[];
  /** Sign in one synthetic fixture principal and open its school operations region. */
  async function signedPage(subject){
    const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage(),phaseResponses=[];page.on('pageerror',error=>errors.push(error.message));
    page.on('response',async response=>{
     if(!/\/(teaching-assignments|timetable-slots|attendance-sessions|assessments)(?:\/|\?|$)/.test(new URL(response.url()).pathname))return;
     let body='';if(response.status()>=400)try{body=(await response.text()).slice(0,180);}catch{}
     phaseResponses.push({path:new URL(response.url()).pathname,status:response.status(),body});
    });
   await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())},{overrides:{sub:subject}})},body:''}));
   await page.goto(origin);await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();await page.locator('#tenants button').waitFor();await page.getByRole('button',{name:'Tenant A',exact:true}).click();
   await openFixtureSchool(page,origin,seed.school);
  return{context,page,root:page.getByRole('region',{name:'School operations for Placement school',exact:true}),phaseResponses};
  }
  const admin=await signedPage('subject-one');await admin.root.getByRole('button',{name:/^Schedule and workload/}).click();
  await admin.root.getByRole('tab',{name:'Teachers & subjects',exact:true}).click();
  const assignmentForm=admin.root.getByRole('form',{name:'Assign a teacher',exact:true});
  try{await assignmentForm.getByLabel('Teacher',{exact:true}).waitFor({timeout:5000});}catch(error){
   const headers={Origin:origin,'X-Requested-With':'MySchool'},base=f.base+'/api/v1/tenants/'+tenantA+'/';
   const diagnostics={};for(const resource of ['teaching-assignments?schoolId='+seed.school,'teacher-candidates?schoolId='+seed.school,'teacher-subjects?schoolId='+seed.school]){const response=await admin.context.request.get(base+resource,{headers});diagnostics[resource]={status:response.status(),body:(await response.text()).slice(0,500)};}
   throw new Error('Assignment form unavailable. Status: '+(await admin.root.getByRole('status').allTextContents()).join(' / ')+'; endpoints: '+JSON.stringify(diagnostics)+'; content: '+(await admin.root.innerText()).slice(-1200),{cause:error});
  }
  for(const [subjectId,subjectName]of [[data.mathematics,'Mathematics'],[data.english,'English']]){
   await assignmentForm.getByLabel('Teacher',{exact:true}).selectOption(data.teacherBinding);
   await assignmentForm.getByLabel('Class / section',{exact:true}).selectOption(data.sectionA);
   await assignmentForm.getByLabel('Subject',{exact:true}).selectOption(subjectId);
   await assignmentForm.getByLabel('Starts on',{exact:true}).fill(seed.today);
   const response=admin.page.waitForResponse(res=>res.request().method()==='POST'&&new URL(res.url()).pathname.endsWith('/teaching-assignments'));
   await assignmentForm.getByRole('button',{name:'Assign teacher',exact:true}).click();
   assert.equal((await response).status(),201);
   await admin.root.getByRole('table',{name:'Teaching assignments',exact:true}).getByText(subjectName,{exact:true}).waitFor();
  }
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
  await timetable.getByText('Add a single lesson',{exact:true}).click();
  const conflictForm=admin.root.getByRole('form',{name:'Add a weekly timetable slot',exact:true});
  await conflictForm.getByLabel('Teacher, class and subject',{exact:true}).selectOption(assignmentIds[data.english]);await conflictForm.getByLabel('Day',{exact:true}).selectOption('1');
  await conflictForm.getByLabel('Starts',{exact:true}).fill('09:30');await conflictForm.getByLabel('Ends',{exact:true}).fill('10:00');
  const conflictResponse=admin.page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname.endsWith('/timetable-slots'));
  await conflictForm.getByRole('button',{name:'Add lesson',exact:true}).click();
  assert.equal((await conflictResponse).status(),409);
  await admin.root.getByText('The lesson could not be added. Check for overlapping lessons or a changed teaching assignment, then try again.',{exact:true}).waitFor();
  const activeSlots=(await f.admin(db=>db.query("SELECT id FROM app.teacher_timetable_slots WHERE tenant_id=$1 AND status='active'",[tenantA]))).rows;
  assert.equal(activeSlots.length,1);

  const teacher=await signedPage('teacher-workflow');await teacher.root.getByRole('button',{name:/^Schedule and workload/}).click();
  await teacher.root.getByRole('tab',{name:'Teachers & subjects',exact:true}).click();
  const assignedTable=teacher.root.getByRole('table',{name:'Teaching assignments',exact:true});
  try{await assignedTable.getByText(/6-A/).first().waitFor({timeout:5000});}catch(error){throw new Error('Teacher assignment view: '+(await teacher.root.innerText()).slice(-1500)+'; responses: '+JSON.stringify(teacher.phaseResponses),{cause:error});}assert.equal(await assignedTable.getByText(/7-B/).count(),0);
  const teacherAssignments=await teacher.context.request.get(f.base+'/api/v1/tenants/'+tenantA+'/teaching-assignments?schoolId='+seed.school);
  assert.equal(teacherAssignments.status(),200);
  assert.deepEqual((await teacherAssignments.json()).items.map(row=>row.starts_on),[seed.today,seed.today],'Assignment dates must match the PostgreSQL DATE-only API contract');
  await teacher.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();
  await teacher.root.getByRole('button',{name:/^Attendance/}).click();
  await teacher.root.getByRole('button',{name:/Take attendance for .*6-A/}).click();
  await teacher.root.getByRole('button',{name:'Mark all present',exact:true}).click();
  await teacher.root.getByLabel('Attendance for Placement fixture',{exact:true}).selectOption('absent');
  await teacher.root.getByLabel('Attendance for Placement fixture',{exact:true}).selectOption('present');
  await teacher.root.getByRole('button',{name:/Save attendance$/}).click();
  await teacher.root.getByRole('button',{name:/Submit register$/}).click();
  try{await teacher.root.getByText('Submitted. This register is read-only.',{exact:true}).waitFor({timeout:5000});}catch(error){throw new Error('Teacher submit UI: '+(await teacher.root.innerText()).slice(-1200)+'; responses: '+JSON.stringify(teacher.phaseResponses),{cause:error});}
  const submitted=await f.admin(async db=>(await db.query("SELECT id,status FROM app.attendance_sessions WHERE tenant_id=$1 AND section_id=$2 AND local_date=$3 AND kind='daily'",[tenantA,data.sectionA,seed.today])).rows);
  assert.equal(submitted.length,1);assert.equal(submitted[0].status,'submitted');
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
  await teacher.root.getByRole('button',{name:'Back to all work areas',exact:true}).click();
  await teacher.root.getByRole('button',{name:/^Assessments and results/}).click();
  assert.equal(await teacher.root.getByRole('button',{name:'Open 7-B restricted exam',exact:true}).count(),0);
  await teacher.root.getByRole('button',{name:'Create assessment',exact:true}).click();
  const examForm=teacher.root.getByRole('form',{name:'Create an assessment',exact:true});
  await examForm.getByLabel('Class / section',{exact:true}).selectOption(data.sectionA);
  await examForm.getByLabel('Subject',{exact:true}).selectOption({label:'English'});
  await examForm.getByLabel('Assessment name',{exact:true}).fill('6-A English unit test');await examForm.getByLabel('Date',{exact:true}).fill(seed.today);
  await examForm.getByRole('button',{name:'Create assessment',exact:true}).evaluate(button=>{button.click();button.click();});
  try{await teacher.root.getByLabel(/Mark for Placement fixture/).waitFor({timeout:5000});}catch(error){throw new Error('Assessment creation view: '+(await teacher.root.innerText()).slice(-1800)+'; responses: '+JSON.stringify(teacher.phaseResponses),{cause:error});}await teacher.root.getByLabel(/Mark for Placement fixture/).fill('101');await teacher.root.getByRole('button',{name:'Save results',exact:true}).click();await teacher.root.getByText(/mark must be between 0 and 100/).waitFor();await teacher.root.getByLabel(/Mark for Placement fixture/).fill('18');
  await teacher.root.getByRole('button',{name:'Save results',exact:true}).click();await teacher.page.getByRole('region',{name:'Notifications',exact:true}).getByText('Results saved.',{exact:true}).waitFor();await teacher.root.getByRole('status').getByText('Assessment is current.',{exact:true}).waitFor();
  const reviewer=await signedPage('placement-reviewer'),reviewRequestsStart=reviewer.phaseResponses.length;await reviewer.root.getByRole('button',{name:/^Assessments and results/}).click();
  const reviewedExam=reviewer.root.getByRole('button',{name:/Open 6-A English unit test/});
  try{await reviewedExam.waitFor({timeout:5000});}catch(error){throw new Error('Review-only assessment view failed: '+await reviewer.root.innerText()+'; responses: '+JSON.stringify(reviewer.phaseResponses),{cause:error});}
  assert.equal(await reviewer.root.getByRole('form',{name:'Create an assessment',exact:true}).count(),0);
  assert.equal(reviewer.phaseResponses.slice(reviewRequestsStart).some(response=>response.path.endsWith('/teaching-assignments')),false,'Review-only reads must not depend on teaching-assignment authority');
  await reviewedExam.click();
  await reviewer.root.getByRole('button',{name:'Mark as reviewed',exact:true}).click();await reviewer.root.getByRole('button',{name:'Publish results to families',exact:true}).click();
  await reviewer.root.locator('.assessment-detail-head .ui-status').getByText('Published',{exact:true}).waitFor();
  const completed=(await f.admin(db=>db.query("SELECT a.status,r.mark FROM app.assessments a JOIN app.assessment_results r ON r.tenant_id=a.tenant_id AND r.assessment_id=a.id WHERE a.tenant_id=$1 AND a.title='6-A English unit test'",[tenantA]))).rows[0];
  assert.equal(completed.status,'published');assert.equal(String(completed.mark),'18.00');assert.deepEqual(errors,[]);
  const replacementStart=await f.admin(async db=>{
   const outgoing=(await db.query(`UPDATE app.teacher_assignments SET status='ended',ends_on=current_date,version=version+1
    WHERE tenant_id=$1 AND staff_binding_id=$2 AND section_id=$3 AND subject_id=$4 RETURNING assigned_by_membership_id`,[tenantA,data.teacherBinding,data.sectionA,data.english])).rows[0];
   const replacement=(await db.query(`INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id)
    VALUES ($1,$2,$3,$4,$5,$6,current_date+1,$7) RETURNING starts_on::text AS date`,[tenantA,seed.school,data.replacementBinding,seed.year,data.sectionA,data.english,outgoing.assigned_by_membership_id])).rows[0];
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
  const englishRow=subjectReport.getByRole('row').filter({hasText:'Synthetic 6-A teacher'}).filter({hasText:'English'});
  const reportCells=englishRow.getByRole('cell');assert.equal(await reportCells.nth(3).innerText(),'1');assert.equal(await reportCells.nth(4).innerText(),'1');assert.equal(await reportCells.nth(6).innerText(),'18.0%');
  assert.equal((await f.admin(db=>db.query("SELECT count(*)::int AS n FROM app.assessments WHERE tenant_id=$1 AND title='6-A English unit test'",[tenantA]))).rows[0].n,1);
  const linkedParent=await linkedParentFixture(f,seed.school,seed.student,seed.item);
  const parentSources=await f.admin(async db=>{await db.exec('BEGIN');try{await db.query("SELECT set_config('app.tenant_id',$1,true)",[tenantA]);return(await db.query("SELECT app.guardian_purpose_source($1::uuid,$2::uuid,$3::uuid,'academic') IS NOT NULL AS purpose,app.guardian_purpose_account_source($1::uuid,$2::uuid,$4::uuid,1,1) IS NOT NULL AS account,jsonb_array_length(app.guardian_portal_children_source($1::uuid,$2::uuid,$3::uuid)) AS children",[tenantA,linkedParent.member,seed.student,linkedParent.link])).rows[0];}finally{await db.exec('ROLLBACK');}});
  assert.deepEqual(parentSources,{purpose:true,account:true,children:1});
  const familySession=await f.login({overrides:{sub:'teacher-journey-parent'}}),familyContext=await browser.newContext({viewport:{width:360,height:800}});
  await familyContext.addCookies([{name:'myschool_session',value:familySession.session.split('=')[1],url:f.base}]);
  const familyPage=await familyContext.newPage();familyPage.on('pageerror',error=>errors.push(error.message));
  await familyPage.goto(origin+'/tenants/'+tenantA+'/family');
  try{await familyPage.getByRole('heading',{name:'Placement fixture',exact:true}).waitFor({timeout:5000});}catch(error){throw new Error('Linked Parent child list: '+(await familyPage.locator('body').innerText()).slice(-1200),{cause:error});}
  assert.equal(await familyPage.getByText('7-B fixture student',{exact:true}).count(),0);
  await familyPage.getByRole('button',{name:'View attendance history',exact:true}).click();
  const familyAttendance=familyPage.getByRole('table',{name:'Attendance for Placement fixture',exact:true});await familyAttendance.getByText(seed.today,{exact:true}).waitFor();await familyAttendance.getByText('present',{exact:true}).waitFor();
  await familyPage.getByRole('button',{name:'View published results',exact:true}).click();
  const familyResults=familyPage.getByRole('table',{name:'Published results for Placement fixture',exact:true});await familyResults.getByText('6-A English unit test',{exact:true}).waitFor();await familyResults.getByText('18.00 / 100.00',{exact:true}).waitFor();
  await familyPage.getByRole('button',{name:'View child report',exact:true}).click();
  const familyReport=familyPage.getByRole('table',{name:'Published results for Placement fixture',exact:true}).last();
  await familyReport.getByText('6-A English unit test',{exact:true}).waitFor();
  await familyReport.getByText('18.00 / 100.00',{exact:true}).waitFor();
  const hiddenAttendance=await familyContext.request.get(f.base+'/api/v1/tenants/'+tenantA+'/portal/attendance?studentId='+data.secondStudent);
  assert.equal(hiddenAttendance.status(),404);
  assert.equal(await familyPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);await familyContext.close();
  await teacher.page.setViewportSize({width:360,height:800});assert.equal(await teacher.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,JSON.stringify(await teacher.page.evaluate(()=>[...document.querySelectorAll('body *')].filter(element=>element.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(element=>({tag:element.tagName,className:element.className,right:element.getBoundingClientRect().right,width:element.getBoundingClientRect().width})))));
  await admin.context.close();await teacher.context.close();await reviewer.context.close();
 }finally{await browser?.close();if(web){web.kill();await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));}await f.close();}
});
