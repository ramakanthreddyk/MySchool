import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture} from './helpers/auth-fixture.mjs';
import {waitForWeb} from './helpers/web-fixture.mjs';
import {prepareOnboarding} from './helpers/onboarding-fixture.mjs';
import {grantLocalIdentity} from '../database/access.mjs';
import {localAuthStore} from '../backend/auth/local-store.mjs';
import {schoolLocalAccountSql} from '../database/generate-school-local-account.mjs';
import {schoolLocalResetSql} from '../database/generate-school-local-reset.mjs';

/** Reserve an ephemeral port for the isolated fixture browser. */
async function freePort(){const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;}

test('reviewed first school administrator issues a staff login without school role',async()=>{
 assert.equal(fs.readFileSync(new URL('../database/migrations/0056_school_local_account.sql',import.meta.url),'utf8'),schoolLocalAccountSql());
 assert.equal(fs.readFileSync(new URL('../database/migrations/0057_school_local_password_reset.sql',import.meta.url),'utf8'),schoolLocalResetSql());
 const webOrigin='http://127.0.0.1:'+await freePort(),f=await fixture({strongAcrValues:['urn:fixture:strong'],webOrigin});let web,browser;try{
  const seed=await prepareOnboarding(f);f.settings.localEnabled=true;await f.admin(db=>grantLocalIdentity(db,'identity_runtime'));
  const operator=(await f.login({overrides:{acr:'urn:fixture:strong',auth_time:Math.floor(Date.now()/1000)}})).session;
  const onboard=await fetch(f.base+'/api/v1/platform/organisations/onboard',{method:'POST',headers:{Cookie:operator,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':'school-owner-review-key-001','Content-Type':'application/json'},body:JSON.stringify(seed.body)});assert.equal(onboard.status,200);const {tenant_id:tenant}=await onboard.json();
  const school=await f.admin(async db=>{await db.query("UPDATE app.organisations SET status='active' WHERE id=$1",[tenant]);return(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES($1,'Reviewed test school','REVIEWED','active','en','UTC') RETURNING id",[tenant])).rows[0].id;});
  const owner=(await f.login({overrides:{sub:'owner-subject',acr:'urn:fixture:strong',auth_time:Math.floor(Date.now()/1000)}})).session;
  const path=`/api/v1/tenants/${tenant}/schools/${school}/staff-logins`,temporary='Synthetic-staff-password-2026!',body={username:'reviewed.staff',display_name:'Synthetic Staff',temporary_password:temporary};
  const post=(cookie,payload,key='staff-login-review-key-001')=>fetch(f.base+path,{method:'POST',headers:{Cookie:cookie,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':key,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const basic=(await f.login({overrides:{sub:'owner-subject'}})).session;assert.equal((await post(basic,body)).status,403);
  assert.equal((await post(owner,body)).status,403);
  await f.admin(db=>db.query("INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,assigned_by_user_id,command_hash,request_hash) VALUES ($1,'core',$2,$3,$4)",[tenant,seed.owner,crypto.randomBytes(32),crypto.randomBytes(32)]));
  const created=await post(owner,body);assert.equal(created.status,201);const issued=await created.json();assert.equal(issued.status,'temporary_password_issued');
  assert.deepEqual(await(await post(owner,body)).json(),issued);
  assert.equal((await post(owner,{...body,display_name:'Changed'})).status,409);
  assert.equal((await post(owner,body,'staff-login-review-key-002')).status,409);
  const persisted=await f.admin(async db=>({member:(await db.query('SELECT user_id FROM app.tenant_memberships WHERE tenant_id=$1 AND id=$2',[tenant,issued.membership_id])).rows[0],roles:(await db.query('SELECT count(*)::integer AS n FROM app.role_bindings WHERE tenant_id=$1 AND membership_id=$2',[tenant,issued.membership_id])).rows[0].n,audit:(await db.query("SELECT count(*)::integer AS n FROM app.audit_records WHERE tenant_id=$1 AND action='tenant_memberships.create'",[tenant])).rows[0].n}));
  assert.equal(persisted.member.user_id,issued.user_id);assert.equal(persisted.roles,0);assert.equal(persisted.audit,1);
    const local=localAuthStore(f.pool,f.settings),first=await local.login({identifier:body.username,secret:temporary,requester:'fixture-school-staff',correlationId:crypto.randomUUID()});assert.equal(first.changeRequired,true);
    const changed=await local.change({challenge:first.token,newPassword:'Synthetic-staff-owned-password-2026!',requester:'fixture-school-staff',correlationId:crypto.randomUUID()});assert.ok((await f.store.memberships(changed.token)).some(m=>m.tenant_id===tenant));
  const resetBody={username:body.username,temporary_password:'Synthetic-reset-password-2026!'},resetPath=path+'/reset';
  const reset=(cookie,payload,key='staff-reset-review-key-001')=>fetch(f.base+resetPath,{method:'POST',headers:{Cookie:cookie,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':key,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  assert.equal((await reset(basic,resetBody)).status,403);
  const resetResponse=await reset(owner,resetBody);assert.equal(resetResponse.status,200);assert.deepEqual(await resetResponse.json(),{status:'temporary_password_reset'});
  assert.deepEqual(await(await reset(owner,resetBody)).json(),{status:'temporary_password_reset'});
  assert.equal((await reset(owner,{...resetBody,temporary_password:'Another-synthetic-reset-2026!'})).status,409);
  await assert.rejects(()=>f.store.memberships(changed.token));
  const afterReset=await local.login({identifier:body.username,secret:resetBody.temporary_password,requester:'fixture-school-reset',correlationId:crypto.randomUUID()});assert.equal(afterReset.changeRequired,true);
    const resetChanged=await local.change({challenge:afterReset.token,newPassword:'Synthetic-staff-after-reset-2026!',requester:'fixture-school-reset',correlationId:crypto.randomUUID()});assert.ok((await f.store.memberships(resetChanged.token)).some(m=>m.tenant_id===tenant));
  assert.equal((await reset(owner,resetBody)).status,409);
  const guardian=await f.admin(async db=>{
   const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES($1,'school',$2) RETURNING id",[tenant,school])).rows[0].id;
   const ceiling={schema_version:1,kind:'manifest',entries:[{key:'permission',value_type:'text',text:'portal.children'},{key:'permission',value_type:'text',text:'portal.attendance'},{key:'permission',value_type:'text',text:'portal.results'},{key:'scope_kind',value_type:'text',text:'school'}]};
   const role=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES($1,'Fixture Parent portal','guardian','active',$2) RETURNING id",[tenant,ceiling])).rows[0].id;
   await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key=ANY($3::text[])",[tenant,role,['portal.children','portal.attendance','portal.results']]);
   return(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,status,preferred_language,contact_visibility) VALUES($1,'Fixture Parent','active','en','normal') RETURNING id",[tenant])).rows[0].id;
  });
  const parentBody={guardian_id:guardian,username:'reviewed.parent',display_name:'Fixture Parent',temporary_password:'Fixture-parent-password-2026!'},parentPath=f.base+`/api/v1/tenants/${tenant}/schools/${school}/parent-logins`;
  const issueParent=(payload,key='parent-login-review-key-001')=>fetch(parentPath,{method:'POST',headers:{Cookie:owner,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':key,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const parentResponse=await issueParent(parentBody);assert.equal(parentResponse.status,201,await parentResponse.clone().text());const parent=await parentResponse.json();assert.equal(parent.status,'temporary_parent_password_issued');
  assert.deepEqual(await(await issueParent(parentBody)).json(),parent);
  assert.equal((await issueParent({...parentBody,guardian_id:crypto.randomUUID()})).status,409);
  assert.equal((await issueParent({...parentBody,guardian_id:crypto.randomUUID(),username:'reviewed.parent.denied'},'parent-login-review-key-002')).status,404);
  assert.equal((await f.admin(async db=>(await db.query("SELECT count(*)::int AS n FROM app.local_credentials WHERE username='reviewed.parent.denied'")).rows[0].n)),0);
  const roleRows=await f.admin(async db=>(await db.query("SELECT r.template_key,s.kind,s.school_id FROM app.role_bindings b JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id WHERE b.tenant_id=$1 AND b.membership_id=$2",[tenant,parent.membership_id])).rows);
  assert.equal(roleRows.length,1);assert.equal(roleRows[0].template_key,'guardian');assert.equal(roleRows[0].kind,'school');assert.equal(roleRows[0].school_id,school);
  const parentFirst=await local.login({identifier:parentBody.username,secret:parentBody.temporary_password,requester:'fixture-parent',correlationId:crypto.randomUUID()});assert.equal(parentFirst.changeRequired,true);
  const parentChanged=await local.change({challenge:parentFirst.token,newPassword:'Fixture-parent-owned-password-2026!',requester:'fixture-parent',correlationId:crypto.randomUUID()});
  const children=await fetch(f.base+`/api/v1/tenants/${tenant}/portal/children`,{headers:{Cookie:'myschool_session='+parentChanged.token}});assert.ok([200,404].includes(children.status));if(children.status===200)assert.deepEqual((await children.json()).items,[]);
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(webOrigin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,webOrigin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const browserContext=await browser.newContext();await browserContext.addCookies([{name:'myschool_session',value:owner.split('=')[1],url:f.base}]);
  const page=await browserContext.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/app.js',route=>route.abort());await page.goto(webOrigin+'/');
  await page.evaluate(async({base,tenant,school,guardian})=>{
   const [{mountParentLogin},{identityClient},{identityRoutes}]=await Promise.all([import('/parent-login.js'),import('/api/identity-client.js'),import('/api-routes.js')]);
   const root=document.createElement('main');document.body.replaceChildren(root);
   const request=async(path,options)=>{const response=await fetch(base+path,{...options,credentials:'include'}),data=await response.json();if(!response.ok)throw Object.assign(Error(data.code||'REQUEST_FAILED'),{status:response.status});return{data};};
   const client=identityClient({routes:identityRoutes,request,deadline:signal=>signal});
   mountParentLogin({root,client,tenantId:tenant,guardian:{id:guardian,legal_name:'Fixture Parent'},schools:[{id:school,name:'Reviewed test school'}],isCurrent:()=>true,onSessionEnded:()=>{},onAccessLost:()=>{}});
  },{base:f.base,tenant,school,guardian});
  await page.getByRole('heading',{name:'Parent login',exact:true}).waitFor();
  await page.locator('form select').selectOption(school);
  await page.getByLabel('Parent username',{exact:true}).fill('reviewed.parent.browser');
  await page.getByLabel('Temporary password',{exact:true}).fill('Fixture-browser-parent-password-2026!');
  await page.getByRole('button',{name:'Create Parent login',exact:true}).click();
  await page.getByText('Parent login created. Complete account binding and the verified child relationship before Family access is available.',{exact:true}).waitFor();
  assert.equal((await f.admin(async db=>(await db.query("SELECT count(*)::int AS n FROM app.local_credentials WHERE username='reviewed.parent.browser'")).rows[0].n)),1);
  assert.deepEqual(errors,[]);
  await browserContext.close();
  await f.admin(db=>db.query('UPDATE app.role_bindings SET revoked_at=now() WHERE tenant_id=$1 AND membership_id=(SELECT id FROM app.tenant_memberships WHERE tenant_id=$1 AND user_id=$2)',[tenant,seed.owner]));
  assert.equal((await post(owner,body)).status,403);
  assert.equal((await reset(owner,resetBody)).status,403);
 }finally{await browser?.close();web?.kill();if(web)await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));await f.close();}
});
