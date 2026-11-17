import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import {chromium} from 'playwright-core';
import {localFixture} from './helpers/local-auth-fixture.mjs';
import {seedSetup} from './helpers/setup-fixture.mjs';
import {waitForWeb} from './helpers/web-fixture.mjs';

function otp(secret){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,value=0;const bytes=[];
 for(const c of secret){value=(value<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8)bytes.push((value>>>(bits-=8))&255);}
 const input=Buffer.alloc(8);input.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const digest=crypto.createHmac('sha1',Buffer.from(bytes)).update(input).digest(),offset=digest.at(-1)&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}

test('isolated local owner journey to school setup',async()=>{
 await mkdir('planning/brain/ui-owner-journey-2026-10-28',{recursive:true});
 for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
  const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
  const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
  const origin='http://127.0.0.1:'+port,f=await localFixture({webOrigin:origin});let browser;
  const seed=await seedSetup(f);
  // Isolated, synthetic prerequisites only: an assigned profile and the
  // already-created fixture policy bound to the fixture owner's scope.
  await f.admin(async db=>{
   await db.query("INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,assigned_by_user_id,command_hash,request_hash) VALUES ($1,'core',$2,$3,$4)",[ '10000000-0000-0000-0000-000000000001',f.user,crypto.randomBytes(32),crypto.randomBytes(32)]);
   await db.query("INSERT INTO app.policy_bindings(tenant_id,policy_version_id,scope_id,effective_from) VALUES ($1,$2,$3,now()-interval '1 day')",['10000000-0000-0000-0000-000000000001',seed.policy,seed.scope]);
  });
  const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  try{
   await waitForWeb(web,origin,f.base);
   browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
   const page=await browser.newPage({viewport}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin);const login=page.getByRole('form',{name:'Username and password sign-in'});await login.waitFor();
   const visibility=login.getByRole('button',{name:'Show password',exact:true});await visibility.click();assert.equal(await login.getByLabel('Password',{exact:true}).getAttribute('type'),'text');await login.getByRole('button',{name:'Hide password',exact:true}).click();
   await page.screenshot({path:`planning/brain/ui-owner-journey-2026-10-28/login-${label}.png`,fullPage:true});
   await login.getByLabel('Username',{exact:true}).fill(f.login);await login.getByLabel('Password',{exact:true}).fill(f.temporary);await login.getByRole('button',{name:'Sign in with password'}).click();
   const replace=page.getByRole('form',{name:'Replace temporary password'});await replace.waitFor();
   await replace.getByRole('heading',{name:'Set your password',exact:true}).waitFor();assert.equal(await replace.getByRole('button',{name:'Show new password',exact:true}).count(),1);assert.equal(await replace.getByRole('button',{name:'Show confirm new password',exact:true}).count(),1);
   await page.screenshot({path:`planning/brain/ui-owner-journey-2026-10-28/replace-${label}.png`,fullPage:true});
   const next='Synthetic-owner-'+crypto.randomBytes(20).toString('hex');await replace.getByLabel('New password',{exact:true}).fill(next);await replace.getByLabel('Confirm new password',{exact:true}).fill(next);await replace.getByRole('button',{name:'Save new password'}).click();
   await page.getByRole('button',{name:'Tenant A',exact:true}).click();await page.locator('#account-link').click();await page.getByRole('button',{name:'Set up authenticator'}).click();
   const setup=page.getByRole('form',{name:'Set up authenticator'});await setup.getByLabel('Current password',{exact:true}).fill(next);await setup.getByRole('button',{name:'Start setup'}).click();
   const verify=page.getByRole('form',{name:'Verify authenticator'});await verify.waitFor();const secret=await verify.locator('output.mfa-secret').innerText();await verify.getByLabel('Six-digit code').fill(otp(secret));await verify.getByRole('button',{name:'Finish setup'}).click();
   await page.getByRole('button',{name:'School setup',exact:true}).click();await page.getByRole('button',{name:'Schools',exact:true}).waitFor();
   await page.getByRole('button',{name:'Create school',exact:true}).waitFor();
   await page.screenshot({path:`planning/brain/ui-owner-journey-2026-10-28/setup-${label}.png`,fullPage:true});
   await page.getByRole('button',{name:'Create school',exact:true}).click();
   await page.getByRole('form',{name:'Create school'}).waitFor();
   assert.match(await page.getByRole('form',{name:'Create school'}).innerText(),/Name \(required\)/);
   await page.screenshot({path:`planning/brain/ui-owner-journey-2026-10-28/create-school-${label}.png`,fullPage:true});
   await page.getByLabel('Name',{exact:true}).fill('Synthetic School '+label);
   await page.getByLabel('Code',{exact:true}).fill(label.toUpperCase());
   await page.getByLabel('Primary language',{exact:true}).fill('en');
   await page.getByLabel('Calendar timezone',{exact:true}).fill('Asia/Kolkata');
   await page.getByRole('button',{name:'Save',exact:true}).click();
   await page.getByRole('button',{name:'View Synthetic School '+label,exact:true}).waitFor();
   const schoolCard=page.getByRole('article',{name:'Synthetic School '+label});
   assert.equal(await schoolCard.getByRole('button',{name:'Campuses',exact:true}).count(),1);
   for(const name of ['Students','Enrolments','Guardians'])assert.equal(await schoolCard.getByRole('button',{name,exact:true}).count(),0);
   await page.screenshot({path:`planning/brain/ui-owner-journey-2026-10-28/schools-${label}.png`,fullPage:true});
   await schoolCard.getByRole('button',{name:'Campuses',exact:true}).click();
   await page.getByRole('button',{name:'Create campus',exact:true}).click();
   const campusForm=page.getByRole('form',{name:'Create campus'});await campusForm.waitFor();
   await campusForm.getByLabel('Name',{exact:true}).fill('Synthetic Campus '+label);
   await campusForm.getByLabel('Code',{exact:true}).fill('C'+label.toUpperCase());
   await campusForm.getByLabel('Address',{exact:true}).fill('Synthetic address');
   await campusForm.getByLabel('Timezone',{exact:true}).fill('Asia/Kolkata');
   await campusForm.getByRole('button',{name:'Save',exact:true}).click();
   await page.getByRole('button',{name:'View Synthetic Campus '+label,exact:true}).waitFor();
   await page.screenshot({path:`planning/brain/ui-owner-journey-2026-10-28/campuses-${label}.png`,fullPage:true});
   console.log(label,JSON.stringify({setup:await page.locator('#setup').innerText(),path:new URL(page.url()).pathname,errors}));
   assert.equal(await page.locator('output.mfa-secret').count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
  }finally{await browser?.close();web.kill();if(web.exitCode===null)await new Promise(resolve=>web.once('exit',resolve));await f.close();}
 }
});
