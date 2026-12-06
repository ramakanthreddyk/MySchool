import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {fixture,tenantA,tenantB} from '../helpers/auth-fixture.mjs';
import {assignModuleProfile,setupBinding} from '../helpers/setup-fixture.mjs';
import {waitForWeb} from '../helpers/web-fixture.mjs';

/** Reserve a loopback origin for an isolated browser and its same-session API calls. */
async function fixtureOrigin(){
 const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const {port}=server.address();await new Promise(resolve=>server.close(resolve));return 'http://127.0.0.1:'+port;
}

/** Seed separate identities, sibling schools and a teacher with access to two organisations. */
async function seedHierarchy(f){
 await setupBinding(f);await assignModuleProfile(f,'core');
 return f.admin(async db=>{
  /** Give each fixture actor a separate signed identity. */
  async function identity(name,subject){
   const {id}= (await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ($1,'active','en',1) RETURNING id",[name])).rows[0];
   await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES ($1,$2,$3,now())',[id,f.settings.issuer,subject]);
   return id;
  }
  /** Keep account access distinct from the role assignments it gates. */
  async function membership(user,tenant=tenantA){
   return (await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenant,user])).rows[0].id;
  }
  const schools=[],scopes=[];
  for(const suffix of ['A','B']){
   const school=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,$2,$3,'active','en','UTC') RETURNING id",[tenantA,'Hierarchy school '+suffix,'HA-'+suffix])).rows[0].id;
   schools.push(school);
   scopes.push((await db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES ($1,'school',$2) RETURNING id",[tenantA,school])).rows[0].id);
  }
  const roleIds={};
  for(const [key,label] of [['school_admin','School Admin'],['teacher','Teacher'],['guardian','Parent']]){
   const ceiling={schema_version:1,kind:'manifest',entries:[{key:'permission',value_type:'text',text:'schools.view'},{key:'scope_kind',value_type:'text',text:'school'}]};
   const {id}=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES ($1,$2,$3,'active',$4) RETURNING id",[tenantA,label,key,ceiling])).rows[0];
   roleIds[key]=id;
   await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='schools.view'",[tenantA,id]);
  }
  const actors={};
  for(const [key,name,role,scopeIndices] of [
   ['school-admin','Local School Admin','school_admin',[0]],['peer','Peer School Admin','school_admin',[0]],
   ['teacher','Local Teacher','teacher',[0]],['parent','Local Parent','guardian',[0]],
   ['shared','Shared Teacher','teacher',[0,1]],['sibling','Sibling Teacher','teacher',[1]]
  ]){
   const user=await identity(name,key),member=await membership(user);
   for(const index of scopeIndices)await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantA,member,roleIds[role],scopes[index],f.user]);
   actors[key]={user,member,name};
  }
  await membership(actors.teacher.user,tenantB);
  const platform=await identity('Platform fixture','platform');
  await db.query("INSERT INTO app.platform_operator_bindings(user_id,role,effective_from,granted_by_user_id) VALUES ($1,'operations',now()-interval '1 day',$2)",[platform,f.user]);
  return{schools,actors};
 });
}

test('Admin hierarchy enforces school boundaries, versioned changes and higher-tier suspensions',async()=>{
 const origin=await fixtureOrigin(),f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong']});
 let browser,web;
 try{
  const {schools:[localSchool,siblingSchool],actors}=await seedHierarchy(f);
  const tenantPath=`/api/v1/tenants/${tenantA}/user-access`,platformPath=`/api/v1/platform/organisations/${tenantA}/user-access`;
  const schoolCookie=(await f.login({overrides:{sub:'school-admin'}})).session,orgCookie=(await f.login()).session,teacherCookie=(await f.login({overrides:{sub:'teacher'}})).session;
  const atSchool='?school_id='+localSchool;
  const errors=[];
  /** Exercise the guarded HTTP owner using the fixture's authenticated sessions. */
  async function request(path,cookie,{action,version}={}){
   return fetch(f.base+path,{method:action?'PUT':'GET',headers:{Cookie:cookie,...(action?{Origin:origin,'X-Requested-With':'MySchool','Content-Type':'application/json','If-Match':'"'+version+'"'}:{})},...(action?{body:JSON.stringify({action})}:{})});
  }
  /** Assert an expected denial or access result without printing fixture identifiers. */
  async function expectStatus(expected,path,cookie,decision){const response=await request(path,cookie,decision);assert.equal(response.status,expected,await response.text());}
  /** Verify tenant access with the target's original signed session. */
  async function expectTeacherAccess(allowed){
   await expectStatus(allowed?200:404,`/api/v1/tenants/${tenantA}/access-context`,teacherCookie);
   await expectStatus(200,`/api/v1/tenants/${tenantB}/access-context`,teacherCookie);
  }
  await expectStatus(403,tenantPath,schoolCookie);
  await expectStatus(403,tenantPath+'?school_id='+siblingSchool,schoolCookie);
  await expectStatus(403,platformPath,orgCookie);
  await expectStatus(403,tenantPath+atSchool,teacherCookie);
  await expectStatus(404,`/api/v1/tenants/${tenantB}/user-access`,schoolCookie);
  await expectStatus(404,tenantPath+'/'+actors.sibling.member+atSchool,schoolCookie,{action:'suspend',version:1});
  for(const key of ['shared','peer','school-admin'])await expectStatus(403,tenantPath+'/'+actors[key].member+atSchool,schoolCookie,{action:'suspend',version:1});
  await expectStatus(403,tenantPath+'/'+f.member,orgCookie,{action:'suspend',version:1});
  await expectTeacherAccess(true);

  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  /** Sign in through the standard browser entry point with the selected fixture identity. */
  async function signIn(subject,path,width){
   const page=await browser.newPage({viewport:{width,height:900}});page.on('pageerror',error=>errors.push(error.message));
   await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())},{overrides:{sub:subject,acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}})},body:''}));
   await page.goto(origin+path);await page.locator('#login').click();
   await page.locator('#account-link').waitFor({state:'visible'});
   return page;
  }
  /** Perform a real UI write and wait for the committed version to return to the directory. */
  async function change(page,name,action){
   const label=action==='suspend'?'Suspend access':'Restore access';
   page.once('dialog',dialog=>dialog.accept());
   const decision=page.waitForResponse(response=>response.url().includes('/user-access/')&&response.request().method()==='PUT');
   await page.getByRole('button',{name:label+' for '+name,exact:true}).click();
   const response=await decision;assert.equal(response.status(),200,await response.text());
   await page.getByText(action==='suspend'?'Access suspended.':'Access restored.',{exact:true}).waitFor();
   await page.getByRole('table',{name:'Users',exact:true}).waitFor();
  }
  const workspace=`/tenants/${tenantA}/workspace/user-access`;
  const schoolPage=await signIn('school-admin',workspace,390);
  await schoolPage.getByRole('heading',{name:'User access',exact:true}).waitFor();
  const directory=schoolPage.getByRole('table',{name:'Users',exact:true});await directory.waitFor();
  assert.equal(await directory.getByText(actors.sibling.name,{exact:true}).count(),0);
  assert.equal(await directory.getByRole('button',{name:'Suspend access for '+actors.shared.name,exact:true}).count(),0);
  assert.equal(await schoolPage.evaluate(()=>document.documentElement.scrollWidth),390);
  const teacherPath=`/tenants/${tenantA}/workspace?school=${localSchool}`;
  const teacherPage=await signIn('teacher',teacherPath,390);
  await teacherPage.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
  assert.equal(await teacherPage.locator('.workspace-nav').getByRole('button',{name:'User access',exact:true}).count(),0);
  await teacherPage.goto(origin+workspace);
  await teacherPage.getByRole('heading',{name:'User access unavailable',exact:true}).waitFor();
  await change(schoolPage,actors.teacher.name,'suspend');await expectTeacherAccess(false);
  await teacherPage.goto(origin+teacherPath);
  await teacherPage.getByText('No current access to this organisation.',{exact:true}).waitFor();
  await expectStatus(412,tenantPath+'/'+actors.teacher.member+atSchool,schoolCookie,{action:'restore',version:1});
  await change(schoolPage,actors.teacher.name,'restore');await expectTeacherAccess(true);
  await teacherPage.goto(origin+teacherPath);
  await teacherPage.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
  await change(schoolPage,actors.parent.name,'suspend');
  await change(schoolPage,actors.parent.name,'restore');

  const ownerPage=await signIn('subject-one',workspace,1280);
  await ownerPage.getByRole('table',{name:'Users',exact:true}).getByText(actors.sibling.name,{exact:true}).waitFor();
  await change(ownerPage,actors.peer.name,'suspend');await change(ownerPage,actors.peer.name,'restore');
  await change(ownerPage,actors.teacher.name,'suspend');await expectTeacherAccess(false);
  await expectStatus(403,tenantPath+'/'+actors.teacher.member+atSchool,schoolCookie,{action:'restore',version:4});
  await change(ownerPage,actors.teacher.name,'restore');await expectTeacherAccess(true);

  const platform=await signIn('platform','/platform/onboarding#organisations',1280);
  await platform.getByRole('button',{name:'Organisations',exact:true}).click();
  await platform.getByRole('button',{name:'Manage Tenant A',exact:true}).click();
  await platform.getByRole('tab',{name:'User access',exact:true}).click();
  await change(platform,actors.teacher.name,'suspend');await expectTeacherAccess(false);
  await expectStatus(403,tenantPath+'/'+actors.teacher.member,orgCookie,{action:'restore',version:6});
  await change(platform,actors.teacher.name,'restore');await expectTeacherAccess(true);
  assert.deepEqual(errors,[]);

  const history=await f.admin(async db=>({
   audit:(await db.query("SELECT action FROM app.audit_records WHERE tenant_id=$1 AND resource_id=$2 AND action IN ('tenant_memberships.suspend','tenant_memberships.restore') ORDER BY audit_sequence",[tenantA,actors.teacher.member])).rows.map(row=>row.action),
   events:(await db.query("SELECT aggregate_sequence::int AS sequence FROM app.outbox_events WHERE tenant_id=$1 AND aggregate_id=$2 AND type IN ('F02.tenant_memberships.suspend.v1','F02.tenant_memberships.restore.v1') ORDER BY aggregate_sequence",[tenantA,actors.teacher.member])).rows.map(row=>row.sequence),
   platformAudit:(await db.query("SELECT action FROM app.platform_audit_records WHERE resource_id=$1 AND action IN ('platform.user_access.suspend','platform.user_access.restore') ORDER BY audit_sequence",[actors.teacher.member])).rows.map(row=>row.action)
  }));
  assert.deepEqual(history.audit,Array.from({length:3},()=>['tenant_memberships.suspend','tenant_memberships.restore']).flat());
  assert.deepEqual(history.events,[2,3,4,5,6,7]);
  assert.deepEqual(history.platformAudit,['platform.user_access.suspend','platform.user_access.restore']);
 }finally{
  await browser?.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();
 }
});
