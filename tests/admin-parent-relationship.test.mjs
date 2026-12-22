import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {seedGuardianLinks,linkParents} from './helpers/guardian-link-fixture.mjs';
import {browserSetupPrerequisites} from './helpers/browser-setup-prerequisites.mjs';
import {setupBinding,assignModuleProfile} from './helpers/setup-fixture.mjs';
import {freePort,waitForWeb} from './helpers/web-fixture.mjs';

/** Exercise Admin confirmation, scoped Parent reads and immediate revocation in an isolated tenant. */
test('Organisation Admin confirms one issued Parent relationship and revocation closes child access',async()=>{
 const origin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin:origin});let web,browser;
 try{
  const seed=await seedGuardianLinks(f),parents=await linkParents(f,seed,{name:'MVP relationship'}),unlinked=await linkParents(f,seed,{name:'Unlinked same school'}),otherSchool=await linkParents(f,seed,{name:'Unlinked other school',school:seed.schools[tenantA][1]});
  await browserSetupPrerequisites(f);
  await assignModuleProfile(f,'complete');
  await f.admin(async db=>{
   await db.query("UPDATE app.roles SET template_key='owner' WHERE tenant_id=$1 AND id=$2",[tenantA,seed.linkBinding.role]);
   const studentView=(await db.query("SELECT id FROM app.capability_definitions WHERE key='students.students.view'")).rows[0];
   if(studentView)await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES($1,$2,$3,now()-interval '1 day','active',$4,1) ON CONFLICT DO NOTHING",[tenantA,seed.item,studentView.id,{schema_version:1,kind:'manifest',entries:[]}]);
  });
  await setupBinding(f,{keys:['notices.create']});
  const admin=(await f.login()).session;
  const create=await fetch(f.base+`/api/v1/tenants/${tenantA}/guardian-links`,{method:'POST',headers:{Cookie:admin,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':'mvp-link-create-key-001'},body:JSON.stringify(parents)});
  assert.equal(create.status,201,await create.clone().text());const created=await create.json(),link=created.record?.id||created.id;
  await f.admin(async db=>{const parentUser=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('MVP Parent','active','en',1) RETURNING id")).rows[0].id;await db.query("INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,'https://fixture.example.test/issuer','mvp-parent-subject',now())",[parentUser]);});
  const parentLogin=await f.login({overrides:{sub:'mvp-parent-subject'}});
  const member=await f.admin(async db=>{
   const user=(await db.query("SELECT user_id FROM app.external_identities WHERE subject='mvp-parent-subject'")).rows[0].user_id;
   const member=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,user])).rows[0].id;
   const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES($1,'school',$2) RETURNING id",[tenantA,seed.schools[tenantA][0]])).rows[0].id;
   const keys=['portal.children','portal.attendance','portal.results','portal.balances'];const ceiling={schema_version:1,kind:'manifest',entries:[...keys.map(k=>({key:'permission',value_type:'text',text:k})),{key:'scope_kind',value_type:'text',text:'school'}]};
   const role=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES($1,'MVP Parent','guardian','active',$2) RETURNING id",[tenantA,ceiling])).rows[0].id;
   await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key=ANY($3::text[])",[tenantA,role,keys]);
   const binding=(await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES($1,$2,$3,$4,now()-interval '1 day',$5) RETURNING id",[tenantA,member,role,scope,f.user])).rows[0].id;
   await db.query('INSERT INTO app.parent_local_account_issues(tenant_id,school_id,guardian_id,membership_id,user_id,issuer_membership_id,role_binding_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[tenantA,seed.schools[tenantA][0],parents.guardian_id,member,user,f.member,binding]);return member;
  });
  const path=f.base+`/api/v1/tenants/${tenantA}/guardian-links/${link}/admin-relationship`;
  const context=await fetch(path,{headers:{Cookie:admin}});assert.equal(context.status,200,await context.clone().text());const options=await context.json();assert.equal(options.candidates.length,1);assert.equal(options.candidates[0].membership_id,member);assert.equal(options.approval,null);
  const children=f.base+`/api/v1/tenants/${tenantA}/portal/children`;
  const before=await fetch(children,{headers:{Cookie:parentLogin.session}});assert.ok([200,404].includes(before.status));if(before.status===200)assert.equal((await before.json()).items.length,0);
  const linkView=await fetch(f.base+`/api/v1/tenants/${tenantA}/guardian-links/${link}`,{headers:{Cookie:admin}});const etag=linkView.headers.get('etag');
  const confirmBody={parent_membership_id:member,confirm:true,reason:'School Admin checked this Parent and Student relationship'};
  const post=(decision,body,version,key,cookie=admin,tenant=tenantA)=>fetch(f.base+`/api/v1/tenants/${tenant}/guardian-links/${link}/admin-relationship/commands/${decision}`,{method:'POST',headers:{Cookie:cookie,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':key,'If-Match':version},body:JSON.stringify(body)});
  assert.equal((await post('confirm',{...confirmBody,confirm:false},etag,'mvp-invalid-confirm-001')).status,422);
  assert.equal((await post('confirm',confirmBody,etag,'mvp-parent-denied-001',parentLogin.session)).status,404);
  assert.equal((await post('confirm',confirmBody,etag,'mvp-cross-tenant-001',admin,tenantB)).status,404);
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.context().addCookies([{name:'myschool_session',value:admin.split('=')[1],url:origin}]);
  await page.goto(`${origin}/tenants/${tenantA}/schools/${seed.schools[tenantA][0]}/guardian-links/${link}`);

  const confirm=page.getByRole('form',{name:'Confirm Parent–Student relationship',exact:true});
  const account=confirm.getByLabel('Parent account',{exact:true}),reason=confirm.getByLabel('Reason',{exact:true});
  const checkbox=confirm.getByRole('checkbox'),submit=confirm.getByRole('button',{name:'Confirm Parent–Student Relationship',exact:true});
  await account.selectOption(member);await checkbox.check();await reason.fill('   ');await submit.click();
  await confirm.getByRole('status').getByText('Check the reason and the other details before resubmitting.').waitFor();
  assert.equal(await reason.isEnabled(),true);

  const attempts=[];let originalApproval;
  await page.route(path+'/commands/confirm',async route=>{
   const request=route.request();
   if(request.method()!=='POST')return route.continue();
   attempts.push({key:request.headers()['idempotency-key'],etag:request.headers()['if-match'],body:request.postDataJSON()});
   if(attempts.length!==1)return route.continue();
   const response=await route.fetch();
   if(!response.ok())return route.fulfill({response});
   originalApproval=await response.json();
   return route.abort('failed');
  });
  await reason.fill(confirmBody.reason);await submit.click();
  const retry=confirm.getByRole('button',{name:'Retry the same decision',exact:true});await retry.waitFor();
  assert.equal(await account.isDisabled(),true);assert.equal(await reason.isDisabled(),true);assert.equal(await checkbox.isDisabled(),true);
  assert.equal(await reason.inputValue(),confirmBody.reason);
  const confirmation=page.waitForResponse(response=>response.url()===path+'/commands/confirm'&&response.request().method()==='POST');
  await retry.click();const confirmed=await confirmation;
  const revoke=page.getByRole('form',{name:'Revoke Parent–Student relationship',exact:true});await revoke.waitFor();
  assert.equal(attempts.length,2);assert.deepEqual(attempts[0],attempts[1]);assert.deepEqual(attempts[0].body,confirmBody);
  assert.equal(confirmed.status(),200,await confirmed.text());const approval=await confirmed.json();
  assert.equal(approval.status,'active');assert.equal(approval.id,originalApproval.id);assert.equal(approval.parent_membership_id,member);
  assert.equal(originalApproval.student_id,parents.student_id);assert.equal(originalApproval.guardian_id,parents.guardian_id);
  assert.equal((await post('confirm',confirmBody,etag,'mvp-parent-confirm-002')).status,409);
  const notice=await fetch(f.base+`/api/v1/tenants/${tenantA}/schools/${seed.schools[tenantA][0]}/student-notices`,{
   method:'POST',headers:{Cookie:admin,Origin:origin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':'parent-notice-approved-001'},
   body:JSON.stringify({student_id:parents.student_id,purpose:'academic',title:'Test update',body:'Test report ready'})
  });
  assert.equal(notice.status,201,await notice.clone().text());
  assert.equal((await notice.json()).recipient_count,1);
  const visible=await fetch(children,{headers:{Cookie:parentLogin.session}});assert.equal(visible.status,200,await visible.clone().text());assert.deepEqual((await visible.json()).items.map(x=>x.id),[parents.student_id]);
  const portalPath=id=>f.base+`/api/v1/tenants/${tenantA}/portal/child-overview?studentId=${id}`;
  assert.equal((await fetch(portalPath(parents.student_id),{headers:{Cookie:parentLogin.session}})).status,200);
  assert.equal((await fetch(f.base+`/api/v1/tenants/${tenantA}/portal/attendance?studentId=${parents.student_id}`,{headers:{Cookie:parentLogin.session}})).status,200);
  assert.equal((await fetch(f.base+`/api/v1/tenants/${tenantA}/portal/results?studentId=${parents.student_id}`,{headers:{Cookie:parentLogin.session}})).status,200);
  assert.equal((await fetch(portalPath(unlinked.student_id),{headers:{Cookie:parentLogin.session}})).status,404);
  assert.equal((await fetch(portalPath(otherSchool.student_id),{headers:{Cookie:parentLogin.session}})).status,404);
  assert.equal((await fetch(f.base+`/api/v1/tenants/${tenantA}/fee-statements/${unlinked.student_id}`,{headers:{Cookie:parentLogin.session}})).status,404);
  await revoke.getByLabel('Reason for revocation',{exact:true}).fill('Relationship withdrawn');await revoke.getByRole('checkbox').check();
  const revocation=page.waitForResponse(response=>response.url()===path+'/commands/revoke'&&response.request().method()==='POST');
  await revoke.getByRole('button',{name:'Revoke relationship',exact:true}).click();const revoked=await revocation;
  assert.equal(revoked.status(),200,await revoked.text());assert.equal((await revoked.json()).status,'revoked');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
  const after=await fetch(children,{headers:{Cookie:parentLogin.session}});assert.equal(after.status,200);assert.equal((await after.json()).items.length,0);
  assert.equal((await fetch(portalPath(parents.student_id),{headers:{Cookie:parentLogin.session}})).status,404);
  const audit=await f.admin(async db=>(await db.query("SELECT action FROM app.audit_records WHERE tenant_id=$1 AND action IN ('guardian_admin_approvals.confirm','guardian_admin_approvals.revoke') ORDER BY audit_sequence",[tenantA])).rows.map(r=>r.action));assert.deepEqual(audit,['guardian_admin_approvals.confirm','guardian_admin_approvals.revoke']);
 }finally{await browser?.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();}
});
