import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';
import crypto from 'node:crypto';
import {chromium} from 'playwright-core';
import {localFixture} from '../helpers/local-auth-fixture.mjs';
import {waitForWeb} from '../helpers/web-fixture.mjs';
async function freePort(){const s=net.createServer();await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));const p=s.address().port;await new Promise(resolve=>s.close(resolve));return p;}
test('Desktop/phone password login forces replacement, rotates sessions and clears secrets on logout',async()=>{
 for(const [label,viewport]of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
  const desktop=label==='desktop',port=await freePort(),origin='http://127.0.0.1:'+port,f=await localFixture({webOrigin:origin,oidc:desktop});let browser;
  const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  try{
   await waitForWeb(web,origin,f.base);browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
   const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto(origin);const login=page.getByRole('form',{name:'Username and password sign-in',exact:true});await login.waitFor();
   assert.equal(await page.locator('#login').isVisible(),desktop);
   await login.getByLabel('Username',{exact:true}).fill('  '+f.login+'  ');await login.getByLabel('Password',{exact:true}).fill('wrong');await login.getByRole('button',{name:'Sign in with password',exact:true}).click();
   await login.getByText('Sign-in details could not be verified.',{exact:true}).waitFor();assert.equal(await login.getByLabel('Password',{exact:true}).inputValue(),'');
   await login.getByLabel('Password',{exact:true}).fill(f.temporary);await login.getByRole('button',{name:'Sign in with password',exact:true}).click();
   const replace=page.getByRole('form',{name:'Replace temporary password',exact:true});await replace.waitFor();assert.equal(await page.locator('#tenants button').count(),0);
   if(desktop){
    await f.admin(db=>db.query("UPDATE app.local_password_changes SET created_at=clock_timestamp()-interval '20 minutes',expires_at=clock_timestamp()-interval '1 minute'"));
    const expiredAttempt=crypto.randomBytes(24).toString('base64url');
    await replace.getByLabel('New password',{exact:true}).fill(expiredAttempt);await replace.getByLabel('Confirm new password',{exact:true}).fill(expiredAttempt);
    await replace.getByRole('button',{name:'Save new password',exact:true}).click();
    await login.getByText(/Your password change session ended/).waitFor();
    assert.equal((await context.cookies(f.base)).some(cookie=>cookie.name==='myschool_password_change'),false);
    assert.equal(await login.getByLabel('Password',{exact:true}).inputValue(),'');
    await login.getByLabel('Username',{exact:true}).fill(f.login);await login.getByLabel('Password',{exact:true}).fill(f.temporary);
    await login.getByRole('button',{name:'Sign in with password',exact:true}).click();await replace.waitFor();
    await page.route('**/api/v1/me/memberships',route=>route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true'},json:{code:'UNAVAILABLE'}}));
   }
   const next=crypto.randomBytes(24).toString('base64url');await replace.getByLabel('New password',{exact:true}).fill(next);await replace.getByLabel('Confirm new password',{exact:true}).fill(next);await replace.getByRole('button',{name:'Save new password',exact:true}).click();
   if(desktop){
    await page.getByText('Your account could not be loaded. Please try again shortly.',{exact:true}).waitFor();assert.equal(await login.isVisible(),false);
    await page.unroute('**/api/v1/me/memberships');await page.getByRole('button',{name:'Try again',exact:true}).click();
   }
   await page.getByRole('button',{name:'Tenant A',exact:true}).waitFor();assert.equal(await page.locator('#local-identity input[type=password]').evaluateAll(fields=>fields.every(field=>field.value==='')),true);
   await page.locator('#account-link').click();await page.getByRole('button',{name:'Change password',exact:true}).click();const own=page.getByRole('form',{name:'Change your password',exact:true});await own.waitFor();
   const newest=crypto.randomBytes(24).toString('base64url');await own.getByLabel('Current password',{exact:true}).fill(next);await own.getByLabel('New password',{exact:true}).fill(newest);await own.getByLabel('Confirm new password',{exact:true}).fill(newest);await own.getByRole('button',{name:'Save new password',exact:true}).click();
   await own.waitFor({state:'hidden'});await page.getByRole('button',{name:'Tenant A',exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(await page.evaluate(()=>localStorage.length),0);assert.equal(await page.evaluate(()=>document.cookie.includes('myschool_')),false);
   if(desktop){
    const other=await context.newPage(),otherLogin=other.getByRole('form',{name:'Username and password sign-in',exact:true});
    await other.goto(origin+'/select-tenant');await other.getByRole('button',{name:'Tenant A',exact:true}).waitFor();
    await page.evaluate(()=>history.pushState({},'','/select-tenant'));
    await page.route('**/api/v1/me/logout',route=>route.abort());
    await page.locator('#account-link').click();await page.locator('#logout').click();
    const retryLogout=page.getByRole('button',{name:'Retry sign out',exact:true});await retryLogout.waitFor();
    await page.goBack();await retryLogout.waitFor();assert.equal(await page.locator('#tenants button').count(),0);
    await page.goForward();await retryLogout.waitFor();assert.equal(await login.isVisible(),false);
    await page.reload();await retryLogout.waitFor();assert.equal(await page.locator('#tenants button').count(),0);
    await page.unroute('**/api/v1/me/logout');
    const reply=page.waitForResponse(response=>response.url().endsWith('/api/v1/me/logout'));
    await retryLogout.click();assert.equal((await reply).headers()['x-provider-logout-url'],undefined);
    await otherLogin.waitFor();assert.equal(await other.locator('#tenants button').count(),0);
    await other.close();
   }else{
    if(!await page.locator('#account-menu').evaluate(el=>el.open))await page.locator('#account-link').click();await page.locator('#logout').click();
   }
   await login.waitFor();assert.equal(await page.locator('#tenants button').count(),0);assert.equal(await login.getByLabel('Username',{exact:true}).inputValue(),'');
   await login.getByLabel('Username',{exact:true}).fill('  '+f.login+'  ');await login.getByLabel('Password',{exact:true}).fill(newest);await login.getByRole('button',{name:'Sign in with password',exact:true}).click();
   try{await page.getByRole('button',{name:'Tenant A',exact:true}).waitFor();}catch(error){throw new Error('Local re-login UI: '+(await page.locator('body').innerText()),{cause:error});}
   assert.deepEqual(errors,[]);await context.close();
  }finally{await browser?.close();web.kill();if(web.exitCode===null)await new Promise(resolve=>web.once('exit',resolve));await f.close();}
 }
});
