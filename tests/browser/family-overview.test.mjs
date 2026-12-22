import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {preparePurposeFixture,purposeFixtureServices} from '../helpers/purpose-fixture.mjs';
import {setupBinding} from '../helpers/setup-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';


test('Family overview and report use only current linked-child access',async()=>{
 const portalSwitch=process.env.MYSCHOOL_DEV_FAMILY_PORTAL;
 process.env.MYSCHOOL_DEV_FAMILY_PORTAL='0';
 const webOrigin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin});let web,browser;
 try{
  const seed=await preparePurposeFixture(f),owner=purposeFixtureServices(f);
  await f.admin(async db=>{
   const rights=await db.query("SELECT has_column_privilege('purpose_runtime','app.tenant_access_profiles','profile_key','SELECT') AS can_read, has_column_privilege('purpose_runtime','app.tenant_access_profiles','request_hash','SELECT') AS can_read_receipt, has_table_privilege('purpose_runtime','app.tenant_access_profiles','UPDATE') AS can_update");
   assert.deepEqual(rights.rows[0],{can_read:true,can_read_receipt:false,can_update:false});
   // Isolated fixture prerequisite: a module profile is separate from role,
   // capability and policy approval and is never created by the portal.
   await db.query("INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,assigned_by_user_id,command_hash,request_hash) VALUES($1,'complete',$2,$3,$4) ON CONFLICT (tenant_id) DO UPDATE SET profile_key=EXCLUDED.profile_key, assigned_by_user_id=EXCLUDED.assigned_by_user_id, command_hash=EXCLUDED.command_hash",[tenantA,f.user,crypto.randomBytes(32),crypto.randomBytes(32)]);
   await db.exec('BEGIN; SET LOCAL ROLE purpose_runtime');
   try{
    await db.query("SELECT set_config('app.tenant_id',$1,true)",['20000000-0000-0000-0000-000000000002']);
    assert.equal((await db.query('SELECT tenant_id,profile_key FROM app.tenant_access_profiles WHERE tenant_id=$1',[tenantA])).rows.length,0);
   }finally{await db.exec('ROLLBACK');}
  });
    const portalRole=await setupBinding(f,{keys:['portal.children','portal.attendance','portal.results'],template:'guardian',kind:'school',school:seed.schools[tenantA][0]});
  await f.admin(db=>db.query('UPDATE app.role_bindings SET membership_id=$2 WHERE id=$1',[portalRole.binding,seed.member]));
    const request={tenant:tenantA,token:seed.session.split('=')[1],correlationId:crypto.randomUUID()},body={reason:'Reviewed family access',guardian_link_id:seed.link,membership_id:seed.member,purposes:['academic','attendance'],guardian_link_version:1,guardian_binding_version:1};
  const grant=await owner.command(request,'grant',undefined,body,{key:'family-overview-grant-request'});
  const privateStudent=await f.admin(async db=>(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES($1,$2,'PRIVATE-ONLY','Unlinked private student') RETURNING id",[tenantA,seed.schools[tenantA][0]])).rows[0].id);
  const otherSchoolStudent=await f.admin(async db=>(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES($1,$2,'OTHER-SCHOOL','Other school student') RETURNING id",[tenantA,seed.schools[tenantA][1]])).rows[0].id);
  await f.admin(db=>db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,$2,$3,now())',[seed.user,f.settings.issuer,'family-overview-subject']));
  const family=await f.login({overrides:{sub:'family-overview-subject'}}),token=family.session.split('=')[1];
  const apiOrigin=f.base;
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(webOrigin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:apiOrigin},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,webOrigin,apiOrigin);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const errors=[];
  await setupBinding(f,{keys:['notices.create']});
  const adminContext=await browser.newContext({viewport:{width:1280,height:900}});
  const signedAdmin=await f.login();
  await adminContext.addCookies([{name:'myschool_session',value:signedAdmin.session.split('=')[1],url:apiOrigin}]);
  const admin=await adminContext.newPage(),noticeTitle='Fixture academic notice';
  admin.on('pageerror',error=>errors.push(error.message));
  await admin.goto(webOrigin+`/tenants/${tenantA}/schools/${seed.schools[tenantA][0]}/students/${seed.student_id}`);
  const notice=admin.getByRole('form',{name:'Send notice to parents',exact:true});
  await notice.getByLabel('Notice type',{exact:true}).selectOption('academic');
  await notice.getByLabel('Title',{exact:true}).fill(noticeTitle);
  await notice.getByLabel('Message',{exact:true}).fill('A school update for the linked family.');
  await notice.getByRole('button',{name:'Send notice',exact:true}).click();
  await notice.getByText('Notice sent to 1 linked guardian.',{exact:true}).waitFor();
  await adminContext.close();
  for(const viewport of [{width:1280,height:900},{width:360,height:800}]){
   const context=await browser.newContext({viewport});await context.addCookies([{name:'myschool_session',value:token,url:apiOrigin}]);
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(webOrigin+`/tenants/${tenantA}/family`);
   await page.getByRole('heading',{name:'Link fixture student',exact:true}).waitFor();
   await page.reload();
   await page.getByRole('heading',{name:'Link fixture student',exact:true}).waitFor();
   if(viewport.width<600){
    const opener=page.getByRole('button',{name:'Open navigation',exact:true});
    await opener.press('Enter');
    const navigation=page.getByRole('dialog',{name:'Workspace navigation',exact:true});
    const familyLink=navigation.getByRole('button',{name:'Family',exact:true});
    await familyLink.waitFor();
    assert.equal(await familyLink.evaluate(button=>button===document.activeElement),true);
    await familyLink.press('Escape');
    await navigation.waitFor({state:'hidden'});
    assert.equal(await opener.evaluate(button=>button===document.activeElement),true);
   }
   await page.getByRole('region',{name:'School notices',exact:true}).getByText(noticeTitle,{exact:true}).waitFor();
   const notices=page.getByRole('button',{name:'View school notices',exact:true});
   await notices.first().click();
   await page.getByRole('button',{name:'Hide school notices',exact:true}).waitFor();
   await page.locator('[id^="family-notices-"]').getByText(noticeTitle,{exact:true}).waitFor();
   if(await page.locator('[aria-label^="My Child: "]').count()===1)assert.equal(await page.getByText(noticeTitle,{exact:true}).filter({visible:true}).count(),1);
   await page.getByRole('button',{name:'Hide school notices',exact:true}).click();
   await page.getByRole('region',{name:'School notices',exact:true}).getByText(noticeTitle,{exact:true}).waitFor();
   const statuses=await page.evaluate(async({base,tenant,student})=>{
    const [children,attendance,results,overview]=await Promise.all([
     fetch(base+`/api/v1/tenants/${tenant}/portal/children`,{credentials:'include'}),
     fetch(base+`/api/v1/tenants/${tenant}/portal/attendance?studentId=${student}`,{credentials:'include'}),
     fetch(base+`/api/v1/tenants/${tenant}/portal/results?studentId=${student}`,{credentials:'include'}),
     fetch(base+`/api/v1/tenants/${tenant}/portal/child-overview?studentId=${student}`,{credentials:'include'})
    ]);
    return{children:children.status,attendance:attendance.status,results:results.status,overview:overview.status};
   },{base:apiOrigin,tenant:tenantA,student:seed.student_id});
     assert.deepEqual(statuses,{children:200,attendance:200,results:200,overview:200});
   await page.getByRole('button',{name:'View child report'}).click();
   await page.getByRole('heading',{name:'Report for Link fixture student'}).waitFor();
   for(const deniedStudent of [privateStudent,otherSchoolStudent]){
    const denied=await page.evaluate(async({base,tenant,id})=>{const response=await fetch(base+`/api/v1/tenants/${tenant}/portal/child-overview?studentId=${id}`,{credentials:'include'});return response.status;},{base:apiOrigin,tenant:tenantA,id:deniedStudent});
    assert.equal(denied,404);
   }
   assert.equal(await page.getByText('Link fixture student',{exact:true}).count()>0,true);
   assert.equal(await page.getByText('Unlinked private student',{exact:true}).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await context.close();
  }
  await owner.command(request,'revoke',grant.id,{reason:'Family access withdrawn'},{key:'family-overview-revoke-request',version:grant.version});
  // Repeat after revocation; no child data remains available.
  for(const viewport of [{width:1280,height:900},{width:360,height:800}]){
   const context=await browser.newContext({viewport});await context.addCookies([{name:'myschool_session',value:token,url:apiOrigin}]);
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(webOrigin+`/tenants/${tenantA}/family`);
   await page.getByRole('heading',{name:'No children available'}).waitFor();
   const statuses=await page.evaluate(async({base,tenant,student})=>{
    const [children,attendance,results,overview]=await Promise.all([
     fetch(base+`/api/v1/tenants/${tenant}/portal/children`,{credentials:'include'}),
     fetch(base+`/api/v1/tenants/${tenant}/portal/attendance?studentId=${student}`,{credentials:'include'}),
     fetch(base+`/api/v1/tenants/${tenant}/portal/results?studentId=${student}`,{credentials:'include'}),
     fetch(base+`/api/v1/tenants/${tenant}/portal/child-overview?studentId=${student}`,{credentials:'include'})
    ]);
    return{children:children.status,attendance:attendance.status,results:results.status,overview:overview.status};
   },{base:apiOrigin,tenant:tenantA,student:seed.student_id});
     assert.deepEqual(statuses,{children:200,attendance:404,results:404,overview:404});
   assert.equal(await page.getByText('Link fixture student',{exact:true}).count(),0);
   assert.equal(await page.getByText(noticeTitle,{exact:true}).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await context.close();
  }
  assert.deepEqual(errors,[]);
 }finally{
  if(portalSwitch===undefined)delete process.env.MYSCHOOL_DEV_FAMILY_PORTAL;else process.env.MYSCHOOL_DEV_FAMILY_PORTAL=portalSwitch;
  await browser?.close();web?.kill();if(web)await new Promise(r=>web.exitCode!==null?r():web.once('exit',r));
  await f.close();
 }
});
