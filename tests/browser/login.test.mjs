import {routeFixtureLogin} from '../helpers/auth-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {chromium} from 'playwright-core';
import {fixture} from '../helpers/auth-fixture.mjs';
import {assignModuleProfile} from '../helpers/setup-fixture.mjs';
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
   await routeFixtureLogin(page,f);
   await page.route('https://fixture.example.test/issuer/logout*',route=>route.fulfill({status:302,headers:{Location:origin+'/'},body:''}));
   let attempts=0,overlap=false;
   const authStarted=page.waitForRequest('**/auth/status');
   await page.route('**/health/ready',async route=>{
    if(++attempts===1)overlap=await Promise.race([authStarted.then(()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),2000))]);
    await route.fulfill({status:503,body:'{}'});
   });
   await page.goto(origin+'/select-tenant');await page.locator('#retry').waitFor({state:'visible'});
   assert.ok(overlap);assert.equal(attempts,2);
   const recovered=await page.evaluate(async()=>{
    const {apiClient}=await import('/api-client.js');
    const {readSession}=await import('/api/session-client.js');
    const original=window.fetch;
    let calls=0;
    try{
     window.fetch=async()=>new Response(++calls===1?'{"items":':'{"items":[]}');
     const api=apiClient(location.origin);
     const data=await readSession(signal=>api.memberships({signal}),{current:()=>true});
     return {calls,data};
    }finally{window.fetch=original;}
   });
   assert.deepEqual(recovered,{calls:2,data:{items:[]}});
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
   const schoolBreadcrumb=page.getByRole('navigation',{name:'Breadcrumb'}).getByText('Scope school A',{exact:true});
   await schoolBreadcrumb.waitFor();
   let checks=0;
   await page.route('**/access-context',route=>{
    if(route.request().method()!=='GET')return route.continue();
    if(++checks<=2)return route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true'},json:{}});
    return route.continue();
   });
   const control=page.locator('#selection').locator('button:visible,a:visible').last();
   await control.focus();
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   const resume=page.getByRole('button',{name:'Check access again'});
   await resume.waitFor({timeout:8000});
   assert.equal(checks,2);
   const menu=page.locator('.masthead .workspace-menu-button');
   assert.ok(await menu.isDisabled());
   assert.equal(await schoolBreadcrumb.isVisible(),false);
   await resume.click();
   await schoolBreadcrumb.waitFor();
   assert.equal(checks,3);
   assert.ok(await menu.isEnabled());
   assert.ok(await control.evaluate(el=>document.activeElement===el));
   await page.unroute('**/access-context');
   if(label!=='desktop'){
    await page.evaluate(async()=>{
     const {pagination}=await import('/ui.js');
     const pager=pagination({label:'Large history',page:1,pages:25000,onPage:value=>pager.dataset.selected=String(value)});
     document.body.append(pager);
    });
    const pager=page.getByRole('navigation',{name:'Large history pages'});
    const jump=pager.getByLabel('Go to page for Large history',{exact:true});
    assert.equal(await jump.getAttribute('inputmode'),'numeric');
    assert.equal(await pager.locator('option').count(),0);
    await jump.fill('0');await jump.press('Enter');
    assert.equal(await jump.getAttribute('aria-invalid'),'true');
    await jump.fill('25000');
    await pager.getByRole('button',{name:'Go to entered page for Large history'}).click();
    assert.equal(await pager.getAttribute('data-selected'),'25000');
    assert.ok(await pager.evaluate(el=>el.scrollWidth<=el.clientWidth));
    await pager.evaluate(el=>el.remove());
    const visible=await page.evaluate(async()=>{
     const {tabBar}=await import('/ui.js');
     const {element,buttons,select}=tabBar({items:['Overview','Attendance','Payments','Results'].map(value=>({value,label:value})),selected:'Results'});
     element.style.width='260px';
     document.body.append(element);
     const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     const inside=button=>{
      const bounds=element.getBoundingClientRect(),tab=button.getBoundingClientRect();
      return tab.left>=bounds.left-1&&tab.right<=bounds.right+1;
     };
     await frame();
     const mounted=inside(buttons[3]);
     element.style.width='180px';
     await frame();
     const resized=inside(buttons[3]);
     select('Overview');
     const switched=inside(buttons[0]);
     element.remove();
     return [mounted,resized,switched];
    });
    assert.deepEqual(visible,[true,true,true]);
   }
   assert.equal(await page.getByText('Scope school B',{exact:true}).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(await page.evaluate(()=>document.cookie.includes('myschool_session')),false);assert.equal(await page.evaluate(()=>localStorage.length),0);
   await page.screenshot({path:'planning/brain/evidence/login-'+label+'.png',fullPage:true});
   await page.goto(origin+'/tenants/10000000-0000-0000-0000-000000000001/select-school');await schoolBreadcrumb.waitFor();
   await page.goto(origin+'/tenants/10000000-0000-0000-0000-000000000002/select-school');
   await page.getByText('No current access to this organisation.',{exact:true}).waitFor();
   assert.equal(await schoolBreadcrumb.count(),0);
   await page.goto(origin+'/select-tenant');await page.locator('#account-link').click();await page.locator('#logout').waitFor({state:'visible'});
   if(label==='desktop'){
    await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='suspended' WHERE id=$1",[f.member]));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(()=>document.querySelector('#account').textContent.includes('No current school membership'));
    assert.equal(await page.locator('#tenants button').count(),0);
    await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='active' WHERE id=$1",[f.member]));
   }
   if(!await page.locator('#account-menu').evaluate(el=>el.open))await page.locator('#account-link').click();await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#tenants button').count(),0);
   await context.close();
   assert.deepEqual(errors,[]);
  }
 }finally{if(browser)await browser.close();web.kill();await new Promise(resolve=>{if(web.exitCode!==null)resolve();else web.once('exit',resolve);});await f.close();}
});
