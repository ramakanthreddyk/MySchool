import {waitForWeb} from '../helpers/web-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {seedSetup} from '../helpers/setup-fixture.mjs';
import {prepareOnboarding} from '../helpers/onboarding-fixture.mjs';
import {browserSetupPrerequisites} from '../helpers/browser-setup-prerequisites.mjs';

async function freePort(){const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;}

test('Platform operator assigns two-school plan limit and school setup blocks third school',async()=>{
 const port=await freePort(),origin='http://127.0.0.1:'+port;
 const f=await fixture({webOrigin:origin,strongAcrValues:['fixture-strong'],mfaAcrValues:['fixture-mfa']});
 await seedSetup(f);
 await browserSetupPrerequisites(f);
 await prepareOnboarding(f,{reference:'browser-plan-review',subject:'browser-owner-subject'});
 const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
 let browser;
 try{
  await waitForWeb(web,origin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())},{overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}})},body:''}));

  await page.goto(origin+'/platform/onboarding');
  await page.getByRole('button',{name:'Sign in with your organisation',exact:true}).click();
    await page.locator('#account-link').waitFor({state:'visible'});
    await page.goto(origin+'/platform/onboarding');
  await page.getByRole('form',{name:'Reviewed school onboarding'}).waitFor();

  const planTable=page.getByRole('table',{name:'Organisation school plans and limits'});
  const tenantRow=planTable.getByRole('row',{name:/Tenant A/i});
  await tenantRow.getByRole('combobox',{name:/School plan for Tenant A/i}).selectOption({label:'School Core (school-core)'});
  await tenantRow.getByRole('spinbutton',{name:/School limit for Tenant A/i}).fill('2');
  await tenantRow.getByRole('button',{name:'Assign plan',exact:true}).click();
  await page.getByText('School plan assignment saved.',{exact:true}).waitFor();

  await page.goto(origin+'/tenants/'+tenantA+'/admin/schools');
  if(await page.locator('#tenants button').count())await page.locator('#tenants button').first().click();
  await page.getByRole('button',{name:'School setup',exact:true}).click();
  await page.getByRole('button',{name:'Schools',exact:true}).click();
  await page.getByRole('button',{name:'Create school',exact:true}).waitFor();

  async function createSchool(name,code){
   await page.getByRole('button',{name:'Create school',exact:true}).click();
   await page.getByLabel('Name',{exact:true}).fill(name);
   await page.getByLabel('Code',{exact:true}).fill(code);
   await page.getByLabel('Primary language').fill('en');
   await page.getByLabel('Calendar timezone').fill('UTC');
   await page.getByRole('button',{name:'Save',exact:true}).click();
  }

  await createSchool('Plan School A','PLA');
  await page.getByRole('button',{name:'Edit Plan School A',exact:true}).waitFor();
  await createSchool('Plan School B','PLB');
  await page.getByRole('button',{name:'Edit Plan School B',exact:true}).waitFor();
  await createSchool('Plan School C','PLC');
  await page.getByText('The school limit for this organisation has been reached. Ask a platform administrator to review the assigned plan.',{exact:true}).waitFor();

  assert.deepEqual(errors,[]);
  await context.close();
 }finally{
  await browser?.close();
  web.kill();
  await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));
  await f.close();
 }
});
