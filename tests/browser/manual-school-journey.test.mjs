import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as pause} from 'node:timers/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {localFixture} from '../helpers/local-auth-fixture.mjs';
import {seedSetup,setupBinding} from '../helpers/setup-fixture.mjs';
import {seedStudents} from '../helpers/student-fixture.mjs';
import {seedManualStaff} from '../helpers/manual-school-staff.mjs';
import {tenantA} from '../helpers/auth-fixture.mjs';
import {waitForWeb} from '../helpers/web-fixture.mjs';

function otp(secret){
 let bits=0,value=0;const bytes=[];
 for(const c of secret){value=(value<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);bits+=5;if(bits>=8)bytes.push((value>>>(bits-=8))&255);}
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const digest=crypto.createHmac('sha1',Buffer.from(bytes)).update(counter).digest(),offset=digest.at(-1)&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}

async function signIn(page,origin,username,password){
 await page.goto(origin);
 const form=page.getByRole('form',{name:'Username and password sign-in',exact:true});
 await form.getByLabel('Username',{exact:true}).fill(username);await form.getByLabel('Password',{exact:true}).fill(password);
 await form.getByRole('button',{name:'Sign in with password',exact:true}).click();
 const replacement=page.getByRole('form',{name:'Replace temporary password',exact:true});
 const next='Journey-'+crypto.randomBytes(20).toString('hex');
 await replacement.getByLabel('New password',{exact:true}).fill(next);await replacement.getByLabel('Confirm new password',{exact:true}).fill(next);
 await replacement.getByRole('button',{name:'Save new password',exact:true}).click();
 await page.getByRole('button',{name:'MySchool Demo',exact:true}).click();
 return next;
}

async function enroll(page,password){
 await page.locator('#account-link').click();await page.getByRole('button',{name:'Set up authenticator',exact:true}).click();
 const form=page.getByRole('form',{name:'Set up authenticator',exact:true});
 await form.getByLabel('Current password',{exact:true}).fill(password);await form.getByRole('button',{name:'Set up authenticator',exact:true}).click();
 const verify=page.getByRole('form',{name:'Finish authenticator setup',exact:true}),secret=await verify.locator('.mfa-secret').innerText();
 await verify.getByLabel('Six-digit authenticator code',{exact:true}).fill(otp(secret));await verify.getByRole('button',{name:'Finish authenticator setup',exact:true}).click();
 await verify.waitFor({state:'hidden'});
}

test('Connected manual school: owner MFA, student, reviewed staff handoff, revocation and logout recovery',{timeout:180000},async()=>{
 const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
 const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
 const origin='http://127.0.0.1:'+port;
 let fixture,web,browser;
 try{
  fixture=await localFixture({webOrigin:origin});
  const setup=await seedSetup(fixture),registry=await seedStudents(fixture,{setup});
  const staffFixture=await seedManualStaff(fixture,{setup,registry});
  await setupBinding(fixture,{keys:['tenant_memberships.create','tenant_memberships.view']});
  await fixture.admin(async db=>{
   await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('INR','Indian rupee',2,true)");
   await db.query("UPDATE app.organisations SET name='MySchool Demo',region='IN',timezone='Asia/Kolkata',data_residency_region='IN',default_currency='INR' WHERE id=$1",[tenantA]);
   await db.query("INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,assigned_by_user_id,command_hash,request_hash) VALUES ($1,'core',$2,$3,$4) ON CONFLICT (tenant_id) DO UPDATE SET profile_key='core',assigned_by_user_id=EXCLUDED.assigned_by_user_id,command_hash=EXCLUDED.command_hash,request_hash=EXCLUDED.request_hash",[tenantA,fixture.user,crypto.randomBytes(32),crypto.randomBytes(32)]);
   await db.query("INSERT INTO app.policy_bindings(tenant_id,policy_version_id,scope_id,effective_from) VALUES ($1,$2,$3,now()-interval '1 day')",[tenantA,setup.policy,setup.scope]);
   await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,birth_date) VALUES ($1,$2,'DEMO-001','Demo Student','2014-01-02')",[tenantA,registry.schools[tenantA][0]]);
  });
  const backend=fixture.base;let temporary=fixture.temporary,reviewedTemporary=staffFixture.temporary;
  const webEnvironment={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:backend};
  web=spawn(process.execPath,['frontend/server.mjs'],{env:webEnvironment,stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,backend);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const ownerContext=await browser.newContext({viewport:{width:1280,height:900}}),staffContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  const owner=await ownerContext.newPage(),staff=await staffContext.newPage(),errors=[];
  for(const page of [owner,staff]){page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));}
  const password=await signIn(owner,origin,'synthetic.local',temporary);temporary='';await enroll(owner,password);
  await owner.goto(origin+'/tenants/'+tenantA+'/schools/'+registry.schools[tenantA][0]+'/students');
  await owner.getByRole('button',{name:'Create student',exact:true}).click();
  await owner.getByLabel('Roll / student number',{exact:true}).fill('E2E-001');await owner.getByLabel('Full name',{exact:true}).fill('Journey Student');
  await owner.getByLabel('Birth date',{exact:true}).fill('2014-01-02');await owner.getByRole('button',{name:'Save',exact:true}).click();
  await owner.getByRole('button',{name:'View Journey Student',exact:true}).click();
  await owner.getByRole('button',{name:'Edit student',exact:true}).waitFor();const studentPath=new URL(owner.url()).pathname;
  const evidence='planning/brain/evidence/end-to-end-review';await fs.mkdir(evidence,{recursive:true});
  await owner.screenshot({path:evidence+'/student.png',fullPage:true});
  await owner.goto(origin);await owner.getByRole('button',{name:'MySchool Demo',exact:true}).click();
  await owner.getByRole('button',{name:'School tools',exact:true}).click();
  await owner.getByRole('button',{name:'Registry school',exact:true}).click();
  await owner.getByRole('button',{name:'Manage staff',exact:true}).click();
  await owner.getByRole('tab',{name:'Add or reset login',exact:true}).click();
  const issue=owner.getByRole('form',{name:'Create staff login for Registry school',exact:true}),staffPassword='Issued-'+crypto.randomBytes(20).toString('hex');
  await issue.getByLabel('Staff name',{exact:true}).fill('Journey Employee');await issue.getByLabel('Username',{exact:true}).fill('journey.employee');
  await issue.getByLabel('Temporary password',{exact:true}).fill(staffPassword);await issue.getByRole('button',{name:'Create staff login',exact:true}).click();
  await issue.getByText(/Staff login created/).waitFor();
  const staffOwnPassword=await signIn(staff,origin,'journey.employee',staffPassword);await enroll(staff,staffOwnPassword);
  // This is the real preview boundary: issuance does not create a staff association or role.
  const ownInvitations=staff.getByRole('region',{name:'Your staff invitations'});
  await ownInvitations.getByRole('button',{name:'My staff invitations',exact:true}).click();
  await ownInvitations.getByText('No pending staff invitations',{exact:true}).waitFor();
  assert.equal(await staff.getByRole('button',{name:'School setup',exact:true}).count(),0);
  await staff.goto(origin+studentPath);
  await staff.getByText('This school is outside your current access.',{exact:true}).waitFor();
  assert.equal((await staff.locator('body').innerText()).includes('Journey Student'),false);
  assert.equal(await staff.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await staff.screenshot({path:evidence+'/staff-access-boundary.png',fullPage:true});
  // The explicitly reviewed fixture account follows the actual invitation and
  // separate assignment UI; the arbitrary issued account remains unapproved.
  const reviewedContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true}),reviewed=await reviewedContext.newPage();
  reviewed.setDefaultTimeout(15000);reviewed.on('pageerror',error=>errors.push(error.message));
  const reviewedPassword=await signIn(reviewed,origin,'synthetic.staff',reviewedTemporary);reviewedTemporary='';await enroll(reviewed,reviewedPassword);
  const invites=owner.getByRole('region',{name:'School staff invitations'});
  await owner.getByRole('tab',{name:'Reviewed access & invitations',exact:true}).click();
  const invite=invites.getByRole('form',{name:'Invite staff account',exact:true});
  await invite.getByLabel('Invited staff account',{exact:true}).selectOption({label:'Preview Staff'});
  await invite.getByLabel('Suggested school role',{exact:true}).selectOption({label:'School registrar'});
  await invite.getByLabel('Staff legal name',{exact:true}).fill('Preview Staff');await invite.getByLabel('Staff reference',{exact:true}).fill('PREVIEW-STAFF');
  await invite.getByLabel('Invitation reason',{exact:true}).fill('Isolated reviewed staff association');await invite.getByRole('button',{name:'Invite reviewed staff account',exact:true}).click();
  await invites.getByText('Staff invitation updated.',{exact:true}).waitFor();
  const reviewedOwn=reviewed.getByRole('region',{name:'Your staff invitations'});await reviewedOwn.getByRole('button',{name:'My staff invitations',exact:true}).click();
  const accept=reviewedOwn.getByRole('form',{name:'Accept staff invitation PREVIEW-STAFF',exact:true});
  await accept.getByLabel('Acceptance reason',{exact:true}).fill('This isolated staff record belongs to my test account');
  await accept.getByLabel('I confirm this staff record belongs to my signed-in account',{exact:true}).check();await accept.getByRole('button',{name:'Accept staff invitation',exact:true}).click();
  await reviewedOwn.getByText('Staff association accepted. School permissions require a separate administrator role assignment.',{exact:true}).waitFor();
  assert.equal(await reviewed.getByRole('button',{name:'School setup',exact:true}).count(),0);
  const access=owner.getByRole('region',{name:'Reviewed school staff access'});
  await access.getByRole('button',{name:'Reload reviewed school access',exact:true}).click();
  const grant=access.getByRole('form',{name:'Assign school role',exact:true});await grant.getByLabel('Staff account',{exact:true}).selectOption({label:'Preview Staff'});
  await grant.getByLabel('School role',{exact:true}).selectOption({label:'School registrar'});await grant.getByLabel('Assignment reason',{exact:true}).fill('Separate exact reviewed assignment');
  await grant.getByRole('button',{name:'Assign school role',exact:true}).click();await access.getByText('School access updated.',{exact:true}).waitFor();
  await reviewed.goto(origin+studentPath);
  try{await reviewed.getByRole('region',{name:'Student overview',exact:true}).getByText('Journey Student',{exact:true}).waitFor({timeout:5000});}
  catch(error){throw Error('Assigned staff could not open the student: '+await reviewed.locator('#setup').innerText(),{cause:error});}
  assert.equal(await reviewed.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await reviewed.screenshot({path:evidence+'/reviewed-staff.png',fullPage:true});
  const revoke=access.getByRole('form',{name:'Revoke School registrar for Preview Staff',exact:true});await revoke.getByLabel('Revocation reason',{exact:true}).fill('Test the reviewed withdrawal boundary');
  await revoke.getByRole('button',{name:'Revoke school role',exact:true}).click();await access.getByText('No reviewed staff roles',{exact:true}).waitFor();
  await reviewed.reload();await reviewed.getByText('This school is outside your current access.',{exact:true}).waitFor();assert.equal((await reviewed.locator('body').innerText()).includes('Journey Student'),false);
  const attempts=[];let lost=true;
  await owner.route(backend+'/api/v1/me/logout',async route=>{
   attempts.push(route.request().headers()['idempotency-key']);
   if(lost){lost=false;const result=await route.fetch();assert.equal(result.status(),200);await route.abort('failed');}else await route.continue();
  });
  await owner.locator('#account-link').click();await owner.locator('#logout').click();
  await owner.getByRole('button',{name:'Retry sign out',exact:true}).waitFor();
  assert.equal((await owner.locator('#selection').innerText()).includes('Registry school'),false);
  await owner.reload();await owner.getByRole('button',{name:'Retry sign out',exact:true}).click();
  await owner.getByRole('form',{name:'Username and password sign-in',exact:true}).waitFor();
  assert.equal(attempts.length,2);assert.equal(attempts[0],attempts[1]);assert.equal(await owner.evaluate(()=>sessionStorage.getItem('myschool.pendingLogout')),null);
  assert.equal((await ownerContext.request.get(backend+'/api/v1/me')).status(),401);
  assert.deepEqual(errors,[]);
 }finally{
  await browser?.close();
  if(web&&web.exitCode===null){web.kill();await Promise.race([new Promise(resolve=>web.once('exit',resolve)),pause(5000)]);if(web.exitCode===null)web.kill('SIGKILL');}
  await fixture?.close();
 }
});
