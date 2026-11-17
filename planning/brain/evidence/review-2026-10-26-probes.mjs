// Read-only product review probes. All synthetic identities/data stay in PGlite.
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import net from 'node:net';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture,tenantA} from '../../../tests/helpers/auth-fixture.mjs';
import {preparePurposeFixture,purposeFixtureServices} from '../../../tests/helpers/purpose-fixture.mjs';
import {setupBinding} from '../../../tests/helpers/setup-fixture.mjs';
import {waitForWeb} from '../../../tests/helpers/web-fixture.mjs';
import {authHttp} from '../../../backend/auth/http.mjs';
import {createApp} from '../../../backend/app.mjs';

const evidence=new URL('./',import.meta.url);
const portProbe=net.createServer();await new Promise(resolve=>portProbe.listen(0,'127.0.0.1',resolve));
const webPort=portProbe.address().port;await new Promise(resolve=>portProbe.close(resolve));
const origin='http://127.0.0.1:'+webPort;
const f=await fixture({webOrigin:origin});let browser,web,api;
try{
 const seed=await preparePurposeFixture(f),owner=purposeFixtureServices(f);
 const request={tenant:tenantA,token:seed.session.split('=')[1],correlationId:crypto.randomUUID()};
 await owner.command(request,'grant',undefined,{reason:'Isolated review probe',guardian_link_id:seed.link,membership_id:seed.member,purposes:['academic','attendance'],guardian_link_version:1,guardian_binding_version:1},{key:crypto.randomUUID()});
 const role=await setupBinding(f,{keys:['portal.children','portal.attendance','portal.results'],template:'guardian',kind:'school',school:seed.schools[tenantA][0]});
 await f.admin(async db=>{
  await db.query('UPDATE app.role_bindings SET membership_id=$2 WHERE id=$1',[role.binding,seed.member]);
  await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,$2,$3,now())',[seed.user,f.settings.issuer,'isolated-review-family']);
 });
 const family=await f.login({overrides:{sub:'isolated-review-family'}});
 assert.equal(family.response.status,302);
 const token=family.session.split('=')[1],familyRequest={tenant:tenantA,token,studentId:seed.student_id,limit:50};
 assert.equal((await owner.portal.children(familyRequest)).items.length,1);
 console.log(JSON.stringify({probe:'signed-family-login-and-authorized-child',pass:true}));
 for(const kind of ['attendance','results']){
  try{
   const result=await owner.portal[kind](familyRequest);
   console.log(JSON.stringify({probe:kind+'-service',status:'success',items:result.items.length}));
  }catch(error){
   console.log(JSON.stringify({probe:kind+'-service',status:'error',code:error.code,message:error.message}));
  }
 }
 api=createApp({pool:f.pool,webOrigin:f.settings.webOrigin,auth:authHttp({settings:f.settings,store:f.store,provider:f.provider,evidence:{portal:owner.portal}})});
 await new Promise(resolve=>api.listen(0,'127.0.0.1',resolve));
 const apiBase='http://127.0.0.1:'+api.address().port;
 for(const kind of ['attendance','results']){
  const response=await fetch(apiBase+'/api/v1/tenants/'+tenantA+'/portal/'+kind+'?studentId='+seed.student_id,{headers:{Cookie:family.session}});
  console.log(JSON.stringify({probe:kind+'-http',status:response.status,code:(await response.json()).code}));
 }
 web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:String(webPort),WEB_HOST:'127.0.0.1',BACKEND_URL:apiBase},stdio:['ignore','pipe','pipe']});
 await waitForWeb(web,origin,apiBase);
 browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
 for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
  const context=await browser.newContext({viewport});
  await context.addCookies([{name:'myschool_session',value:token,url:apiBase}]);
  const page=await context.newPage();
  await page.goto(origin);await page.getByRole('button',{name:'Tenant A',exact:true}).click();
  await page.getByRole('heading',{name:'Link fixture student',exact:true}).waitFor();
  console.log(JSON.stringify({probe:label+'-signed-family-ui',children:1,noHorizontalOverflow:await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)}));
  for(const [kind,button] of [['attendance','View attendance history'],['results','View published results']]){
   await page.getByRole('button',{name:button,exact:true}).click();
   await page.getByText(kind==='attendance'?'Attendance could not be loaded. Close and reopen this view to try again.':'Results could not be loaded. Close and reopen this view to try again.',{exact:true}).waitFor();
   const directPath='/family/children/'+seed.student_id+'/'+kind;
   await page.goto(origin+directPath);await page.getByRole('button',{name:'Tenant A',exact:true}).waitFor();
   console.log(JSON.stringify({probe:label+'-'+kind+'-deep-link',familyRegions:await page.getByRole('region',{name:'Family portal',exact:true}).count(),accountText:await page.locator('#account').innerText()}));
   await page.screenshot({path:fileURLToPath(new URL('review-2026-10-26-'+label+'-'+kind+'-deep-link.png',evidence)),fullPage:true});
   await page.getByRole('button',{name:'Tenant A',exact:true}).click();
   await page.getByRole('heading',{name:'Link fixture student',exact:true}).waitFor();
  }
  await context.close();
 }
 for(const [label,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:360,height:800}]]){
  const context=await browser.newContext({viewport});const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://localhost:5173/');await page.getByText('Sign-in is not available yet. Please contact your administrator.',{exact:true}).waitFor();
  console.log(JSON.stringify({probe:label+'-live-local-shell',loginAvailable:await page.locator('#login').isVisible(),pageErrors:errors,noHorizontalOverflow:await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)}));
  await page.screenshot({path:fileURLToPath(new URL('review-2026-10-26-'+label+'-live-shell.png',evidence)),fullPage:true});
  await context.close();
 }
}finally{
 await browser?.close();
 if(web){web.kill();if(web.exitCode===null)await new Promise(resolve=>web.once('exit',resolve));}
 if(api)await new Promise(resolve=>api.close(resolve));await f.close();
}
