import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {localFixture} from '../helpers/local-auth-fixture.mjs';
import {prepareOnboarding} from '../helpers/onboarding-fixture.mjs';
import {seedSchoolCoreCatalogue} from '../helpers/setup-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';


for(const width of [1280,360])test(`Platform signup creates one administrator and organisation at ${width}px`,async()=>{
 const port=await freePort(),origin=`http://127.0.0.1:${port}`,f=await localFixture({webOrigin:origin,oidc:true,strongAcrValues:['urn:fixture:strong']});
 let browser,web;
 try{
  const {body}=await prepareOnboarding(f,{reference:`browser-signup-${width}`});
  await seedSchoolCoreCatalogue(f);
  const orgName=`Browser signup ${width}`,username=`signup.admin.${width}`,temporary=`Temporary-${randomUUID()}`,password=`Changed-${randomUUID()}`,operatorPassword=`Operator-${randomUUID()}`;
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const viewport={width,height:900},operator=await browser.newPage({viewport}),errors=[];
  operator.setDefaultTimeout(10000);
  operator.on('pageerror',error=>errors.push(error.message));
  /** Use the normal Platform navigation at the current viewport. */
  async function openPlatformSection(key,label){
   if(width===360)await operator.getByLabel('Platform section',{exact:true}).selectOption(key);
   else await operator.getByRole('navigation',{name:'Platform sections'}).getByRole('button',{name:label,exact:true}).click();
  }
  let strong=false;
  // Keep the mock provider on loopback while exercising the real login redirect, cookie and callback.
  await operator.route(url=>url.origin===f.base&&url.pathname==='/auth/login',async route=>{
   const response=await route.fetch({maxRedirects:0});
   assert.equal(response.status(),302);
   const headers=response.headers(),authorization=new URL(headers.location);
   assert.equal(authorization.origin,'https://fixture.example.test');
   assert.equal(authorization.pathname,'/issuer/authorize');
   const location=f.callbackUrl({authorization},{overrides:{acr:strong?'urn:fixture:strong':'urn:fixture:basic',auth_time:Math.floor(Date.now()/1000)}});
   await route.fulfill({response,headers:{...headers,location}});
  });
  await operator.goto(origin+'/platform/onboarding#create');
  // An issued operator password is eligible for later confirmation only after first-use replacement.
  const operatorLogin=operator.getByRole('form',{name:'Username and password sign-in',exact:true});
  await operatorLogin.getByLabel('Username',{exact:true}).fill(f.login);await operatorLogin.getByLabel('Password',{exact:true}).fill(f.temporary);
  await operatorLogin.getByRole('button',{name:'Sign in with password',exact:true}).click();
  const operatorChange=operator.getByRole('form',{name:'Replace temporary password',exact:true});
  await operatorChange.getByLabel('New password',{exact:true}).fill(operatorPassword);await operatorChange.getByLabel('Confirm new password',{exact:true}).fill(operatorPassword);
  await operatorChange.getByRole('button',{name:'Save new password',exact:true}).click();
  await operator.locator('#account-link').click();await operator.getByRole('button',{name:'Sign out',exact:true}).click();await operatorLogin.waitFor();
  await operator.getByRole('button',{name:'Sign in with your organisation',exact:true}).click();
  await operator.locator('#account-link').waitFor({state:'visible'});
  assert.equal(operator.url(),origin+'/platform/onboarding#create');
  await operator.getByRole('form',{name:'School onboarding',exact:true}).waitFor();
  await f.admin(db=>db.query('UPDATE app.sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[f.user]));
  strong=true;
  await operator.goto(origin+'/platform/onboarding#create');
  await operator.getByRole('button',{name:'Sign in with your organisation',exact:true}).click();
  await operator.locator('#account-link').waitFor({state:'visible'});
  assert.equal(operator.url(),origin+'/platform/onboarding#create');

  const form=operator.getByRole('form',{name:'School onboarding',exact:true});
  await form.getByLabel('Organisation name',{exact:true}).fill(orgName);
  const profilePath=f.base+'/api/v1/platform/access-profiles';
  await operator.route(profilePath,route=>route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true'},json:{code:'UNAVAILABLE'}}));
  await operator.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const retryAccess=operator.getByRole('button',{name:'Retry access check',exact:true});
  await retryAccess.waitFor();
  assert.equal(await form.getByLabel('Organisation name',{exact:true}).inputValue(),orgName);
  await operator.unroute(profilePath);await retryAccess.click();await retryAccess.waitFor({state:'hidden'});
  assert.equal(await form.getByLabel('Organisation name',{exact:true}).inputValue(),orgName);
  await form.getByText('Regional and internal settings',{exact:true}).click();
  for(const [label,value] of [['Region',body.region],['Organisation timezone',body.timezone],['Data residency region',body.data_residency_region],['Currency',body.currency],['Internal reference',body.ownership_review_reference]])await form.getByLabel(label,{exact:true}).fill(value);
  await form.getByText('Regional and internal settings',{exact:true}).click();
  const useExisting=operator.getByText('Use an existing administrator account',{exact:true});
  await useExisting.click();await operator.getByLabel('Existing administrator account ID',{exact:true}).fill('invalid');await useExisting.click();
  await form.getByRole('button',{name:'Create organisation and administrator',exact:true}).click();
  await operator.getByText('Enter a valid existing administrator account ID.',{exact:true}).waitFor({timeout:4000});
  assert.equal(await operator.getByLabel('Existing administrator account ID',{exact:true}).isVisible(),true);
  await operator.getByLabel('Existing administrator account ID',{exact:true}).fill('');await useExisting.click();

  const account=operator.getByRole('form',{name:'Organisation administrator details',exact:true});
  await account.getByLabel('Administrator name',{exact:true}).fill('Browser administrator');
  await account.getByLabel('Administrator username',{exact:true}).fill(username);
  await account.getByLabel('Temporary password',{exact:true}).fill(temporary);
  await f.admin(db=>db.query("UPDATE app.sessions SET issued_at=now()-interval '11 minutes' WHERE user_id=$1 AND revoked_at IS NULL",[f.user]));

  let loseResponse=width===1280;const keys=[];
  await operator.route(f.base+'/api/v1/platform/organisations/onboard',async route=>{
   if(route.request().method()!=='POST')return route.continue();
   keys.push(route.request().headers()['idempotency-key']);
   if(!loseResponse)return route.continue();
   loseResponse=false;const response=await route.fetch();
   if(!response.ok())return route.fulfill({response});
   return route.abort('failed');
  });
  await form.getByRole('button',{name:'Create organisation and administrator',exact:true}).click();
  const confirm=operator.getByRole('form',{name:'Confirm Platform Admin access',exact:true});
  await confirm.waitFor();
  await confirm.getByLabel('Password',{exact:true}).fill(operatorPassword);
  await confirm.getByRole('button',{name:'Confirm and save',exact:true}).click();
  await confirm.waitFor({state:'detached'});
  if(width===1280){
   await operator.getByRole('button',{name:'Retry organisation creation',exact:true}).waitFor({timeout:15000});
   assert.equal(await form.getByLabel('Organisation name',{exact:true}).isDisabled(),true);
   await operator.getByRole('button',{name:'Retry organisation creation',exact:true}).click();
  }
  const features=operator.getByRole('table',{name:'Organisation feature access',exact:true});
  await features.getByText(orgName,{exact:true}).waitFor();
  assert.equal(await operator.locator('form[aria-label="Organisation administrator details"] [name="temporary_password"]').inputValue(),'');
  if(width===1280){assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);}
  const created=await f.admin(db=>db.query('SELECT m.user_id FROM app.organisations o JOIN app.tenant_memberships m ON m.tenant_id=o.id WHERE o.onboarding_review_reference=$1',[body.ownership_review_reference]));
  assert.equal(created.rows.length,1);
  assert.match(created.rows[0].user_id,/^[0-9a-f-]{36}$/);
  const owner=created.rows[0].user_id;
  const organisationId=(await f.admin(db=>db.query('SELECT id FROM app.organisations WHERE onboarding_review_reference=$1',[body.ownership_review_reference]))).rows[0].id;

  await features.getByLabel(`Application features for ${orgName}`,{exact:true}).selectOption('complete');
  await features.getByRole('button',{name:'Save',exact:true}).click();
  const plans=operator.getByRole('table',{name:'Organisation plans and school limits',exact:true});
  await plans.getByText(orgName,{exact:true}).waitFor();
  await plans.getByLabel(`Organisation plan for ${orgName}`,{exact:true}).selectOption({label:'School Core'});
  await plans.getByLabel(`School limit for ${orgName}`,{exact:true}).fill('1');
  const planSaved=operator.waitForResponse(response=>response.url().endsWith('/school-plan')&&response.request().method()==='POST');
  await plans.getByRole('button',{name:'Save',exact:true}).click();
  const planResponse=await planSaved;
  assert.equal(planResponse.status(),200,JSON.stringify({request:planResponse.request().postDataJSON(),ifMatch:planResponse.request().headers()['if-match'],response:await planResponse.text()}));
  await operator.getByRole('heading',{name:orgName,exact:true}).waitFor();
  const noDelete=await operator.context().request.delete(f.base+'/api/v1/platform/organisations/'+organisationId,{headers:{'X-Requested-With':'MySchool','Origin':origin}});
  assert.equal(noDelete.status(),405);
  const platformSetup=await f.admin(db=>db.query("SELECT p.profile_key,i.quantity::integer AS school_limit,v.key AS plan_key FROM app.tenant_access_profiles p JOIN app.subscription_items i ON i.tenant_id=p.tenant_id AND i.school_id IS NULL JOIN app.plan_versions v ON v.id=i.plan_version_id JOIN app.entitlement_grants g ON g.tenant_id=i.tenant_id AND g.subscription_item_id=i.id JOIN app.capability_definitions d ON d.id=g.capability_id AND d.key='tenancy.schools.create' WHERE p.tenant_id=$1",[organisationId]));
  assert.equal(platformSetup.rows.length,1);
  assert.equal(platformSetup.rows[0].profile_key,'complete');
  assert.equal(platformSetup.rows[0].school_limit,1);
  assert.equal(platformSetup.rows[0].plan_key,'school-core');

  await openPlatformSection('overview','Overview');
  const review=operator.getByRole('button',{name:`Review organisation for ${orgName}`,exact:true});
  await review.click();
  const details=operator.getByRole('form',{name:`Organisation details for ${orgName}`,exact:true}),name=details.getByLabel('Organisation name',{exact:true}),legalName=details.getByLabel('Legal name',{exact:true});
  await name.fill('   ');await legalName.fill('Draft legal name');
  let detailWrites=0;
  const detailsPath=f.base+`/api/v1/platform/organisations/${organisationId}/details`;
  await operator.route(detailsPath,route=>{
   detailWrites++;
   return route.fulfill({status:422,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true'},json:{code:'VALIDATION_FAILED'}});
  });
  const saveDetails=details.getByRole('button',{name:'Save details',exact:true});
  await saveDetails.click();
  await operator.getByText('Enter an organisation name and a legal name.',{exact:true}).waitFor();
  assert.equal(detailWrites,0);
  await name.fill('Draft organisation name');await saveDetails.click();
  await operator.getByText('The organisation change was rejected. Check the details and try again.',{exact:true}).waitFor();
  assert.equal(detailWrites,1);
  assert.equal(await name.inputValue(),'Draft organisation name');assert.equal(await legalName.inputValue(),'Draft legal name');
  await operator.unroute(detailsPath);

  await operator.getByRole('tab',{name:'Administrators',exact:true}).click();
  await operator.getByText('Reset an administrator password',{exact:true}).click();
  const reset=operator.getByRole('form',{name:'Reset administrator password',exact:true});
  const passwordInput=reset.getByLabel('New temporary password',{exact:true});
  await passwordInput.fill('passwordpassword');
  await reset.getByRole('button',{name:'Reset password',exact:true}).click();
  await operator.getByText('Choose a different temporary password of 15 to 128 characters.',{exact:true}).waitFor();
  assert.equal(await reset.isVisible(),true);assert.equal(await passwordInput.inputValue(),'');

  await operator.getByRole('tab',{name:'Details',exact:true}).click();
  await operator.getByRole('button',{name:'Activate organisation',exact:true}).click();
  await operator.getByText('Organisation updated.',{exact:true}).first().waitFor();
  await openPlatformSection('overview','Overview');
  await review.waitFor({state:'detached'});
  assert.equal((await f.admin(db=>db.query('SELECT status FROM app.organisations WHERE id=$1',[organisationId]))).rows[0].status,'active');

  const admin=await browser.newPage({viewport});admin.setDefaultTimeout(10000);admin.on('pageerror',error=>errors.push(error.message));
  await admin.goto(origin);
  const login=admin.getByRole('form',{name:'Username and password sign-in',exact:true});
  await login.getByLabel('Username',{exact:true}).fill(username);await login.getByLabel('Password',{exact:true}).fill(temporary);
  await login.getByRole('button',{name:'Sign in with password',exact:true}).click();
  const change=admin.getByRole('form',{name:'Replace temporary password',exact:true});
  await change.getByLabel('New password',{exact:true}).fill(password);await change.getByLabel('Confirm new password',{exact:true}).fill(password);
  await change.getByRole('button',{name:'Save new password',exact:true}).click();
  const organisation=admin.getByRole('button',{name:orgName,exact:true}),dashboard=admin.getByRole('heading',{name:'Dashboard',exact:true});
  await organisation.click();await dashboard.waitFor();
  await admin.reload();await organisation.or(dashboard).first().waitFor();
  if(!await dashboard.isVisible())await organisation.click();
  await dashboard.waitFor();
  await operator.bringToFront();
  await openPlatformSection('create','Add organisation');
  await form.getByLabel('Organisation name',{exact:true}).fill('Private draft before access loss');
  await f.admin(db=>db.query("UPDATE app.platform_operator_bindings SET effective_to=now()-interval '1 second' WHERE user_id=$1",[f.user]));
  await operator.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await form.waitFor({state:'detached'});
  for(const page of [operator,admin])assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
 }finally{
  await browser?.close();if(web){web.kill();if(web.exitCode===null&&web.signalCode===null)await new Promise(resolve=>web.once('exit',resolve));}await f.close();
 }
});
