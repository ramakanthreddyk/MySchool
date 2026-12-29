import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import crypto from 'node:crypto';
import {chromium} from 'playwright-core';
import {localFixture} from '../helpers/local-auth-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';
test('Desktop/phone password login forces replacement, rotates sessions and clears secrets on logout',async()=>{
 for(const [label,viewport]of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
  const desktop=label==='desktop',port=await freePort(),origin='http://127.0.0.1:'+port,f=await localFixture({webOrigin:origin,oidc:desktop});let browser;
  const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  try{
   await waitForWeb(web,origin,f.base);browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
   const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto(origin);const login=page.getByRole('form',{name:'Username and password sign-in',exact:true});await login.waitFor();
   assert.equal(await page.locator('#login').isVisible(),desktop);
   const submit=login.getByRole('button',{name:'Sign in with password',exact:true});
   assert.ok(await submit.evaluate(el=>{
    const style=getComputedStyle(el),probe=document.createElement('span');
    probe.style.color='var(--ui-accent)';el.append(probe);
    const accent=getComputedStyle(probe).color;probe.remove();
    return style.backgroundColor===accent&&style.borderRadius==='8px'&&el.offsetHeight>=44;
   }));
   assert.ok(await login.getByLabel('Password',{exact:true}).evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16));
   const secretField=login.getByLabel('Password',{exact:true});
   await login.getByRole('button',{name:'Show password',exact:true}).click();
   assert.equal(await secretField.getAttribute('type'),'text');
   await login.getByLabel('Username',{exact:true}).focus();
   assert.equal(await secretField.getAttribute('type'),'password');
   // A different session must never count as the result of this sign-in.
   if(!desktop){
    await page.evaluate(()=>{
     const send=window.fetch;
     window.fetch=async(...args)=>{
      const path=new URL(args[0],location.href).pathname;
      if(path==='/auth/password/login')throw new DOMException('Timeout','TimeoutError');
      if(path==='/api/v1/me'){
       window.fetch=send;
       return Response.json({username:'different-account'});
      }
      return send(...args);
     };
    });
    await login.getByLabel('Username',{exact:true}).fill(f.login);
    await login.getByLabel('Password',{exact:true}).fill('synthetic');
    await submit.click();
    await login.getByText(/could not confirm sign-in/).waitFor();
    assert.equal(await login.getByLabel('Password',{exact:true}).inputValue(),'');
    assert.equal(await page.locator('.workspace-shell').count(),0);
   }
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
    const retry=page.getByRole('button',{name:'Try again',exact:true});
    assert.equal(await retry.getAttribute('aria-describedby'),'status');
    assert.ok(await retry.evaluate(el=>document.activeElement===el));
    await page.unroute('**/api/v1/me/memberships');await page.keyboard.press('Enter');
   }
   await page.getByRole('button',{name:'Tenant A',exact:true}).waitFor();assert.equal(await page.locator('#local-identity input[type=password]').evaluateAll(fields=>fields.every(field=>field.value==='')),true);
   await page.locator('#account-link').click();await page.getByRole('button',{name:'Change password',exact:true}).click();const own=page.getByRole('form',{name:'Change your password',exact:true});await own.waitFor();
   const newest=crypto.randomBytes(24).toString('base64url');await own.getByLabel('Current password',{exact:true}).fill(next);await own.getByLabel('New password',{exact:true}).fill(newest);await own.getByLabel('Confirm new password',{exact:true}).fill(newest);await own.getByRole('button',{name:'Save new password',exact:true}).click();
   await own.waitFor({state:'hidden'});await page.getByRole('button',{name:'Tenant A',exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(await page.evaluate(()=>localStorage.length),0);assert.equal(await page.evaluate(()=>document.cookie.includes('myschool_')),false);
   if(desktop){
    const other=await context.newPage(),otherLogin=other.getByRole('form',{name:'Username and password sign-in',exact:true});
    await other.goto(origin+'/select-tenant');await other.getByRole('button',{name:'Tenant A',exact:true}).waitFor();
    await page.evaluate(()=>history.pushState({familyNotices:{membershipId:'previous'},activeSchoolId:'keep'},'','/select-tenant'));
    await page.route('**/api/v1/me/logout',route=>route.abort());
    await page.locator('#account-link').click();await page.locator('#logout').click();
    const retryLogout=page.getByRole('button',{name:'Retry sign out',exact:true});await retryLogout.waitFor();
    assert.deepEqual(await page.evaluate(()=>history.state),{activeSchoolId:'keep'});
    await other.getByText(/Signing out in another tab/).waitFor();
    assert.equal(await other.locator('#tenants button').count(),0);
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
   let configs=0,logins=0,reads=0,ready=0,overlap=false;
   page.on('request',req=>{
    const path=new URL(req.url()).pathname;
    if(path==='/config.json')configs++;
    if(path==='/auth/password/login'&&req.method()==='POST')logins++;
   });
   await page.route('**/health/ready',route=>{
    ready++;
    if(ready!==1)return route.continue();
    return route.fulfill({status:503,body:'{}'});
   });
   await page.goto(origin);await login.waitFor();
   assert.equal(ready,2);assert.equal(configs,1);
   // Drop only the response, after the real password endpoint has set the cookie.
   if(desktop)await page.evaluate(()=>{
    const send=window.fetch;
    window.fetch=async(...args)=>{
     const response=await send(...args);
     if(response.url.endsWith('/auth/password/login')&&response.ok){
      window.fetch=send;window.lostResponse=true;
      throw new TypeError('Synthetic interrupted response');
     }
     return response;
    };
   });
   let confirmations=0;
   const membershipStarted=page.waitForRequest(req=>req.method()==='GET'&&req.url().endsWith('/api/v1/me/memberships'));
   await page.route('**/api/v1/me',async route=>{
    if(route.request().method()!=='GET')return route.continue();
    if(desktop&&confirmations<2){
     // Lose the first confirmation read after the successful password response was lost.
     if(++confirmations===1)return route.abort();
     return route.continue();
    }
    if(!overlap)overlap=await Promise.race([membershipStarted.then(()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),2000))]);
    await route.continue();
   });
   await page.route('**/api/v1/me/memberships',route=>{
    if(route.request().method()!=='GET')return route.continue();
    reads++;
    if(desktop&&reads===1)return; // Simulate a connection that never responds.
    if(!desktop&&reads<=2)return route.fulfill({status:503,body:'{}'});
    return route.continue();
   });
   await login.getByLabel('Username',{exact:true}).fill('  '+f.login+'  ');await login.getByLabel('Password',{exact:true}).fill(newest);await login.getByRole('button',{name:'Sign in with password',exact:true}).click();
   let recoveryProbes=0;
   if(!desktop){
    await page.getByRole('button',{name:'Try again',exact:true}).waitFor();
    page.on('request',request=>{
     if(['/auth/status','/health/ready'].includes(new URL(request.url()).pathname))recoveryProbes++;
    });
    await page.getByRole('button',{name:'Try again',exact:true}).click();
    assert.equal(await login.isVisible(),false);
   }
   await page.locator('.header-organisation strong').filter({hasText:'Tenant A'}).waitFor({state:'attached'});
   assert.equal(await page.locator('#tenants .tenant-tile').count(),0);
   if(desktop)assert.equal(await page.evaluate(()=>window.lostResponse),true);
   assert.equal(confirmations,desktop?2:0);assert.ok(overlap);assert.equal(logins,1);assert.equal(reads,desktop?2:3);
   assert.equal(configs,desktop?2:3);assert.equal(recoveryProbes,0);
   assert.deepEqual(errors,[]);await context.close();
  }finally{await browser?.close();web.kill();if(web.exitCode===null)await new Promise(resolve=>web.once('exit',resolve));await f.close();}
 }
});
