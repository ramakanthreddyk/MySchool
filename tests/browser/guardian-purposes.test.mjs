import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../helpers/auth-fixture.mjs';
import {preparePurposeFixture,purposeFixtureServices} from '../helpers/purpose-fixture.mjs';
import {waitForWeb} from '../helpers/web-fixture.mjs';
import {createApp} from '../../backend/app.mjs';
import {authHttp} from '../../backend/auth/http.mjs';
async function freePort(){const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));return port;}
test('Desktop/phone staff family access uses real owner commands, stable retry, version reload and access-loss clearing',async()=>{
 const port=await freePort(),origin='http://127.0.0.1:'+port,f=await fixture({webOrigin:origin});let browser,web,api;
 try{
  const s=await preparePurposeFixture(f),owner=purposeFixtureServices(f),evidence={purposeCommand:owner.command,purposeContext:owner.context,portal:owner.portal};
  api=createApp({pool:f.pool,webOrigin:origin,auth:authHttp({store:f.store,provider:f.provider,settings:f.settings,evidence})});await new Promise(r=>api.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+api.address().port;
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:base},stdio:['ignore','pipe','pipe']});await waitForWeb(web,origin,base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  for(const [label,viewport]of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
   const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())})},body:''}));
   const path='/tenants/'+tenantA+'/schools/'+s.schools[tenantA][0]+'/guardian-links/'+s.link;
   await page.goto(origin+path);await page.locator('#login').waitFor({state:'visible'});await page.locator('#login').click();await page.locator('#tenants button').waitFor();
   await f.admin(db=>db.query("UPDATE app.sessions SET auth_level='mfa' WHERE user_id=$1",[f.user]));await page.goto(origin+path);
   const controls=page.getByRole('region',{name:'Guardian family access',exact:true});await controls.getByLabel('Verified family account',{exact:true}).waitFor();
   await controls.getByLabel('Verified family account',{exact:true}).selectOption(s.account);await controls.getByLabel('Academic information',{exact:true}).check();await controls.getByLabel('Family access reason',{exact:true}).fill('Synthetic '+label+' access review');
   if(label==='desktop'){
    let lost=true;const keys=[];await page.route(base+'/api/v1/tenants/'+tenantA+'/guardian-access-grants/commands/grant',async route=>{keys.push(route.request().headers()['idempotency-key']);if(lost){lost=false;await route.fetch();return route.abort('failed');}return route.continue();});
    await controls.getByRole('button',{name:'Grant selected access',exact:true}).click();await controls.getByRole('button',{name:'Retry the same access request',exact:true}).waitFor({state:'visible'});assert.equal(await controls.getByLabel('Family access reason',{exact:true}).inputValue(),'Synthetic desktop access review');
    await controls.getByRole('button',{name:'Retry the same access request',exact:true}).click();await controls.getByRole('button',{name:'Revoke this family access',exact:true}).waitFor();assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
   }else{await controls.getByRole('button',{name:'Grant selected access',exact:true}).click();await controls.getByRole('button',{name:'Revoke this family access',exact:true}).waitFor();}
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal((await controls.textContent()).includes(s.member),false);
   await f.admin(db=>db.query('UPDATE app.guardian_access_grants SET version=version+1 WHERE guardian_link_id=$1 AND revoked_at IS NULL',[s.link]));
   await controls.getByLabel('Family access reason',{exact:true}).fill('Synthetic '+label+' withdrawal');await controls.getByRole('button',{name:'Revoke this family access',exact:true}).click();await controls.getByText('This access record changed. Reload family access before continuing.',{exact:true}).waitFor();
   await controls.getByRole('button',{name:'Reload family access',exact:true}).click();await controls.getByRole('button',{name:'Revoke this family access',exact:true}).waitFor({state:'visible'});assert.equal(await controls.getByLabel('Family access reason',{exact:true}).inputValue(),'Synthetic '+label+' withdrawal');
   await controls.getByRole('button',{name:'Revoke this family access',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('[aria-label="Guardian family access"] button')].every(b=>b.textContent!=='Revoke this family access'));
   await f.admin(async db=>assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_access_grants WHERE guardian_link_id=$1 AND revoked_at IS NULL',[s.link])).rows[0].n,0));
   await f.admin(db=>db.query("DELETE FROM app.role_permissions WHERE role_id=$1 AND permission_id=(SELECT id FROM app.permissions WHERE key='guardian_access_grants.view')",[s.binding.role]));
   await controls.getByRole('button',{name:'Reload family access',exact:true}).click();await page.getByText('Current family access authority changed. Reopen this record to continue.',{exact:true}).waitFor();assert.equal(await page.getByLabel('Family access reason',{exact:true}).count(),0);
   await f.admin(db=>db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='guardian_access_grants.view'",[tenantA,s.binding.role]));
   assert.deepEqual(errors,[]);await context.close();
  }
 }finally{await browser?.close();web?.kill();if(api)await new Promise(r=>api.close(r));await f.close();}
});
