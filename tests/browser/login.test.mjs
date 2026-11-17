import {waitForWeb} from '../helpers/web-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import {chromium} from 'playwright-core';
import {fixture} from '../helpers/auth-fixture.mjs';
import {assignModuleProfile} from '../helpers/setup-fixture.mjs';
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;await new Promise(r=>s.close(r));return port;}
test('Desktop and phone browser: managed login, tenant display, revocation and logout',async()=>{
 const port=await freePort(),origin='http://127.0.0.1:'+port,f=await fixture({webOrigin:origin});
 const web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(port),WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});let browser;
 try{
  await f.admin(async db=>{
   const schools=[];for(const code of ['A','B'])schools.push((await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,$2,$3,'active','en','UTC') RETURNING id",['10000000-0000-0000-0000-000000000001','Scope school '+code,code])).rows[0].id);
   const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES ($1,'school',$2) RETURNING id",['10000000-0000-0000-0000-000000000001',schools[0]])).rows[0].id;
   const ceiling={schema_version:1,kind:'manifest',entries:[{key:'permission',value_type:'text',text:'schools.view'},{key:'scope_kind',value_type:'text',text:'school'}]};
   const role=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES ($1,'Fixture reader','school_admin','active',$2) RETURNING id",['10000000-0000-0000-0000-000000000001',ceiling])).rows[0].id;
   await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='schools.view'",['10000000-0000-0000-0000-000000000001',role]);
   await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5)",['10000000-0000-0000-0000-000000000001',f.member,role,scope,f.user]);
  });
  await assignModuleProfile(f,'core');
  await waitForWeb(web,origin,f.base);
  const executablePath=process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  browser=await chromium.launch({executablePath,headless:true});
  fs.mkdirSync('planning/brain/evidence',{recursive:true});
  for(const [label,viewport,hasTouch] of [['desktop',{width:1280,height:900},false],['phone',{width:360,height:800},true]]){
   const context=await browser.newContext({viewport,hasTouch});const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())})},body:''}));
   await page.route('https://fixture.example.test/issuer/logout*',route=>route.fulfill({status:302,headers:{Location:origin+'/'},body:''}));
   await page.route('**/health/ready',route=>route.fulfill({status:503,body:'{}'}));
   await page.goto(origin+'/select-tenant');await page.locator('#retry').waitFor({state:'visible'});
   assert.match(await page.locator('#status').textContent(),/workspace is temporarily unavailable/);
   assert.equal(await page.locator('#retry').textContent(),'Try again');
   await page.unroute('**/health/ready');await page.locator('#retry').click();
   await page.locator('#login').waitFor({state:'visible'});
   assert.equal(await page.locator('#service-notice').isVisible(),false);
   assert.equal((await page.locator('body').textContent()).includes('Check connection'),false);
   assert.equal((await page.locator('body').textContent()).includes('Backend connection'),false);
   await page.locator('#login').click();
   await page.locator('#tenants button').waitFor({state:'visible'});assert.equal(await page.locator('#tenants button').textContent(),'Tenant A');assert.equal(await page.locator('body').textContent().then(t=>t.includes('Tenant B')),false);
   await page.locator('#tenants button').click();
   await page.getByRole('heading',{name:'School workspace',exact:true}).waitFor();
   await page.getByRole('heading',{name:/Scope school A/}).waitFor();
   assert.equal(await page.getByRole('heading',{name:/Scope school B/}).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(await page.evaluate(()=>document.cookie.includes('myschool_session')),false);assert.equal(await page.evaluate(()=>localStorage.length),0);
   await page.screenshot({path:'planning/brain/evidence/login-'+label+'.png',fullPage:true});
   await page.goto(origin+'/tenants/10000000-0000-0000-0000-000000000001/select-school');await page.getByRole('heading',{name:/Scope school A/}).waitFor();
   await page.goto(origin+'/tenants/10000000-0000-0000-0000-000000000002/select-school');
   await page.getByText('No current access to this organisation.',{exact:true}).waitFor();
   assert.equal(await page.getByRole('heading',{name:'Scope school A',exact:true}).count(),0);
   await page.goto(origin+'/select-tenant');await page.locator('#account-link').click();await page.locator('#logout').waitFor({state:'visible'});
   if(label==='desktop'){
    await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='suspended' WHERE id=$1",[f.member]));
    await page.reload();await page.waitForFunction(()=>document.querySelector('#account').textContent.includes('No current school membership'));
    assert.equal(await page.locator('#tenants button').count(),0);
    await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='active' WHERE id=$1",[f.member]));
   }
   if(!await page.locator('#account-menu').evaluate(el=>el.open))await page.locator('#account-link').click();await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#tenants button').count(),0);
   await context.close();
   assert.deepEqual(errors,[]);
  }
 }finally{if(browser)await browser.close();web.kill();await new Promise(resolve=>{if(web.exitCode!==null)resolve();else web.once('exit',resolve);});await f.close();}
});
