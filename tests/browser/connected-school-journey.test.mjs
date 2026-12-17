import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {localFixture} from '../helpers/local-auth-fixture.mjs';
import {prepareOnboarding} from '../helpers/onboarding-fixture.mjs';
import {enableTenantSetupPrerequisites} from '../helpers/connected-journey-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';
import {seedSchoolCoreCatalogue} from '../helpers/setup-fixture.mjs';
import {setupPath} from '../../frontend/setup-routing.js';

function otp(secret){
 let bits=0,value=0;const bytes=[];
 for(const c of secret){value=(value<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);bits+=5;if(bits>=8)bytes.push((value>>>(bits-=8))&255);}
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const digest=crypto.createHmac('sha1',Buffer.from(bytes)).update(counter).digest(),offset=digest.at(-1)&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}


async function localSignInAndEnrollMfa(page,origin,username,temporaryPassword){
 await page.goto(origin+'/platform/onboarding');
 const login=page.getByRole('form',{name:'Username and password sign-in'});
 await login.waitFor();
 await login.getByLabel('Username',{exact:true}).fill(username);
 await login.getByLabel('Password',{exact:true}).fill(temporaryPassword);
 await login.getByRole('button',{name:'Sign in with password',exact:true}).click();

 const replacement=page.getByRole('form',{name:'Replace temporary password',exact:true});
 const nextPassword='Connected-'+crypto.randomBytes(20).toString('hex');
 await replacement.getByLabel('New password',{exact:true}).fill(nextPassword);
 await replacement.getByLabel('Confirm new password',{exact:true}).fill(nextPassword);
 await replacement.getByRole('button',{name:'Save new password',exact:true}).click();
 await page.locator('#account-link').waitFor();

 await page.locator('#account-link').click();
 await page.getByRole('button',{name:'Set up authenticator',exact:true}).click();
 const setup=page.getByRole('form',{name:'Set up authenticator',exact:true});
 await setup.getByLabel('Current password',{exact:true}).fill(nextPassword);
 await setup.getByRole('button',{name:'Set up authenticator',exact:true}).click();
 const verify=page.getByRole('form',{name:'Finish authenticator setup',exact:true});
 const secret=await verify.locator('.mfa-secret').innerText();
 await verify.getByLabel('Six-digit authenticator code',{exact:true}).fill(otp(secret));
 await verify.getByRole('button',{name:'Finish authenticator setup',exact:true}).click();
 await verify.waitFor({state:'hidden'});
}

async function oidcSignIn(page,origin){
 await page.goto(origin+'/platform/onboarding');
 await page.getByRole('button',{name:'Sign in with your organisation',exact:true}).click();
 await page.locator('#tenants button').first().waitFor();
}

function isoDate(offsetDays=0){
 const date=new Date();
 date.setUTCDate(date.getUTCDate()+offsetDays);
 return date.toISOString().slice(0,10);
}

test('Connected school journey from platform onboarding to school setup', {timeout: 180000}, async()=>{
 const origin='http://127.0.0.1:'+await freePort();
 const f=await localFixture({webOrigin:origin,oidc:true,mfaAcrValues:['fixture:mfa'],strongAcrValues:['fixture:strong']});
 const prep=await prepareOnboarding(f,{reference:'connected-journey-review',subject:'connected-owner-subject'});
 let web,browser;
 try{
  await seedSchoolCoreCatalogue(f);
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(origin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base},stdio:['ignore','pipe','pipe']});
  await waitForWeb(web,origin,f.base);

  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const platformContext=await browser.newContext({viewport:{width:1280,height:900}});
  const platform=await platformContext.newPage();
  const ownerContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  const owner=await ownerContext.newPage();
  const errors=[];
  for(const page of [platform,owner])page.on('pageerror',error=>errors.push(error.message));

  await owner.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())},{overrides:{sub:'connected-owner-subject',acr:'fixture:mfa',auth_time:Math.floor(Date.now()/1000)}})},body:''}));

  await localSignInAndEnrollMfa(platform,origin,f.login,f.temporary);

  await platform.goto(origin+'/platform/onboarding#create');
  const onboarding=platform.getByRole('form',{name:'School onboarding',exact:true});
  await onboarding.waitFor();
  await onboarding.getByLabel('Organisation name',{exact:true}).fill(prep.body.name);
  await onboarding.getByText('Regional and internal settings',{exact:true}).click();
  for(const [name,label] of [['region','Region'],['timezone','Organisation timezone'],['data_residency_region','Data residency region'],['currency','Currency'],['ownership_review_reference','Internal reference']])await onboarding.getByLabel(label,{exact:true}).fill(prep.body[name]);
  await platform.getByText('Use an existing administrator account',{exact:true}).click();
  await platform.getByLabel('Existing administrator account ID',{exact:true}).fill(prep.body.owner_user_id);
  const onboardResponse=platform.waitForResponse(response=>response.url().endsWith('/api/v1/platform/organisations/onboard')&&response.request().method()==='POST');
  await onboarding.getByRole('button',{name:'Create organisation and administrator',exact:true}).click();
  const onboardJson=await (await onboardResponse).json();
  const tenantId=onboardJson.tenant_id;
  assert.match(tenantId,/^[0-9a-f-]{36}$/);

  const profileList=await platformContext.request.get(f.base+'/api/v1/platform/access-profiles',{headers:{'X-Requested-With':'MySchool'}});
  assert.equal(profileList.status(),200,await profileList.text());
  const profileJson=await profileList.json();
  const targetOrg=profileJson.organisations.find(org=>org.tenant_id===tenantId);
  assert.ok(targetOrg,'Onboarded organisation must appear in platform profile list');
  const assignProfile=await platformContext.request.post(f.base+'/api/v1/platform/organisations/'+tenantId+'/access-profile',{
   headers:{'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':'connected-profile-key','If-Match':'"'+(targetOrg.profile_version??0)+'"','Origin':origin},
   data:{profile_key:'complete'}
  });
  assert.equal(assignProfile.status(),200,await assignProfile.text());

  const plans=await platformContext.request.get(f.base+'/api/v1/platform/school-plans',{headers:{'X-Requested-With':'MySchool'}});
  assert.equal(plans.status(),200,await plans.text());
  const planJson=await plans.json();
  const core=planJson.plans.find(plan=>plan.key==='school-core');
  assert.ok(core,'school-core plan must exist');
  const planOrg=planJson.organisations.find(org=>org.tenant_id===tenantId);
  assert.ok(planOrg,'Onboarded organisation must appear in school-plan list');
  const assignPlan=await platformContext.request.post(f.base+'/api/v1/platform/organisations/'+tenantId+'/school-plan',{
   headers:{'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':crypto.randomUUID(),'If-Match':'"'+(planOrg.assignment_version??0)+'"','Origin':origin},
   data:{plan_version_id:core.id,school_limit:2}
  });
  assert.equal(assignPlan.status(),200,await assignPlan.text());

    const prerequisites=await enableTenantSetupPrerequisites(f,tenantId,prep.owner);

  await oidcSignIn(owner,origin);
  await owner.getByRole('button',{name:prep.body.name,exact:true}).click();
  await owner.goto(origin+'/tenants/'+tenantId+'/admin/schools');
  await owner.getByRole('button',{name:'Create school',exact:true}).click();
  await owner.getByLabel('Name',{exact:true}).fill('Connected Journey School');
  await owner.getByLabel('Code',{exact:true}).fill('CJS');
  await owner.getByLabel('Primary language',{exact:true}).fill('en');
  await owner.getByLabel('Calendar timezone',{exact:true}).fill('UTC');
  await owner.getByRole('button',{name:'Save',exact:true}).click();
  await owner.getByRole('button',{name:'View Connected Journey School',exact:true}).waitFor();
    await owner.getByRole('button',{name:'View Connected Journey School',exact:true}).click();
    await owner.waitForURL('**/admin/schools/*');
    const schoolId=new URL(owner.url()).pathname.split('/').at(-1);

    await owner.goto(origin+setupPath('academic_years',tenantId,{schoolId}));
    await owner.getByRole('button',{name:'Create academic year',exact:true}).click();
    await owner.getByLabel('Academic year',{exact:true}).fill('AY Connected');
    await owner.getByLabel('Starts on',{exact:true}).fill(isoDate(-30));
    await owner.getByLabel('Ends on',{exact:true}).fill(isoDate(330));
    await owner.getByRole('button',{name:'Save',exact:true}).click();
    await owner.getByRole('button',{name:'View AY Connected',exact:true}).waitFor();

    await owner.goto(origin+setupPath('programmes',tenantId,{schoolId}));
    await owner.getByRole('button',{name:'Create programme',exact:true}).click();
    await owner.getByLabel('Name',{exact:true}).fill('Connected Programme');
    await owner.getByRole('button',{name:'Save',exact:true}).click();
    await owner.getByRole('button',{name:'View Connected Programme',exact:true}).waitFor();

    await owner.goto(origin+setupPath('grades',tenantId,{schoolId}));
    await owner.getByRole('button',{name:'Create class / grade',exact:true}).click();
    await owner.getByLabel('Programme',{exact:true}).selectOption({label:'Connected Programme'});
    await owner.getByLabel('Name',{exact:true}).fill('Grade 6');
    await owner.getByRole('button',{name:'Save',exact:true}).click();
    await owner.getByRole('button',{name:'View Grade 6',exact:true}).waitFor();

    await owner.goto(origin+setupPath('campuses',tenantId,{schoolId}));
    await owner.getByRole('button',{name:'Create campus',exact:true}).click();
    await owner.getByLabel('Name',{exact:true}).fill('Connected Campus');
    await owner.getByLabel('Address',{exact:true}).fill('Fixture Address');
    await owner.getByLabel('Timezone',{exact:true}).fill('UTC');
    await owner.getByRole('button',{name:'Save',exact:true}).click();
    await owner.getByRole('button',{name:'View Connected Campus',exact:true}).waitFor();

    await owner.goto(origin+setupPath('sections',tenantId,{schoolId}));
    await owner.getByRole('button',{name:'Create section',exact:true}).click();
    await owner.getByLabel('Programme',{exact:true}).selectOption({label:'Connected Programme'});
    await owner.getByLabel('Class / grade',{exact:true}).selectOption({label:'Grade 6'});
    await owner.getByLabel('Academic year',{exact:true}).selectOption({label:'AY Connected'});
    await owner.getByLabel('Campus',{exact:true}).selectOption({label:'Connected Campus'});
    await owner.getByLabel('Section name',{exact:true}).fill('Class 6-A');
    await owner.getByLabel('Maximum students',{exact:true}).fill('40');
    await owner.getByRole('button',{name:'Save',exact:true}).click();
    await owner.getByRole('button',{name:/^View .*Class 6-A/}).waitFor();

    const persisted=await f.admin(async db=>{
     const school=(await db.query("SELECT id FROM app.schools WHERE tenant_id=$1 AND code='CJS'",[tenantId])).rows[0];
     const year=(await db.query("SELECT id,school_id FROM app.academic_years WHERE tenant_id=$1 AND label='AY Connected'",[tenantId])).rows[0];
     const programme=(await db.query("SELECT id,school_id FROM app.programmes WHERE tenant_id=$1 AND name='Connected Programme'",[tenantId])).rows[0];
     const grade=(await db.query("SELECT id,school_id,programme_id FROM app.grades WHERE tenant_id=$1 AND name='Grade 6'",[tenantId])).rows[0];
     const section=(await db.query("SELECT s.id,p.school_id,s.programme_id,s.grade_id,s.academic_year_id,s.campus_id FROM app.sections s JOIN app.programmes p ON p.tenant_id=s.tenant_id AND p.id=s.programme_id WHERE s.tenant_id=$1 AND s.name='Class 6-A'",[tenantId])).rows[0];
     return{school,year,programme,grade,section};
    });
    assert.ok(persisted.school,'Created school must persist');
    assert.ok(persisted.year,'Created academic year must persist');
    assert.ok(persisted.programme,'Created programme must persist');
    assert.ok(persisted.grade,'Created grade must persist');
    assert.ok(persisted.section,'Created section must persist');
    assert.equal(persisted.year.school_id,persisted.school.id,'Academic year must be scoped to created school');
    assert.equal(persisted.programme.school_id,persisted.school.id,'Programme must be scoped to created school');
    assert.equal(persisted.grade.school_id,persisted.school.id,'Grade must be scoped to created school');
    assert.equal(persisted.grade.programme_id,persisted.programme.id,'Grade must reference created programme');
    assert.equal(persisted.section.school_id,persisted.school.id,'Section must be scoped to created school via programme');
    assert.equal(persisted.section.programme_id,persisted.programme.id,'Section must reference created programme');
    assert.equal(persisted.section.grade_id,persisted.grade.id,'Section must reference created grade');
    assert.equal(persisted.section.academic_year_id,persisted.year.id,'Section must reference created academic year');

    // A populated school needs class-specific paging, even when section names recur across years.
    await f.admin(async db=>{
     const anotherGrade=(await db.query("INSERT INTO app.grades(tenant_id,school_id,programme_id,code,name,status) VALUES ($1,$2,$3,'G7','Grade 7','active') RETURNING id",[tenantId,schoolId,persisted.programme.id])).rows[0].id;
     const earlierYear=(await db.query("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES ($1,$2,'Earlier year',current_date-430,current_date-65,'closed') RETURNING id",[tenantId,schoolId])).rows[0].id;
     const sectionParams=[tenantId,persisted.year.id,persisted.grade.id,persisted.programme.id,persisted.section.campus_id];
     await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) SELECT $1,$2,$3,$4,$5,'Group '||lpad(n::text,2,'0'),40,'draft' FROM generate_series(1,12) n",sectionParams);
     await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES ($1,$2,$3,$4,$5,'Class 6-A',40,'closed')",[tenantId,earlierYear,persisted.grade.id,persisted.programme.id,persisted.section.campus_id]);
     await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES ($1,$2,$3,$4,$5,'West',40,'draft')",[tenantId,persisted.year.id,anotherGrade,persisted.programme.id,persisted.section.campus_id]);
    });
    await owner.goto(origin+setupPath('grades',tenantId,{schoolId}));
    await owner.getByRole('button',{name:'View sections for Grade 6',exact:true}).click();
    const sectionRows=owner.getByRole('table',{name:'Sections records'}).locator('tbody tr');
    await sectionRows.first().waitFor();
    assert.equal(await sectionRows.count(),14);
    assert.equal(new URL(owner.url()).searchParams.get('grade_id'),persisted.grade.id);
    assert.doesNotMatch(await owner.getByRole('table',{name:'Sections records'}).innerText(),/Grade 7|West/);
    assert.equal(await sectionRows.filter({hasText:'Class 6-A'}).count(),2);
    await sectionRows.filter({hasText:'Earlier year'}).getByRole('button',{name:/^View .*Class 6-A/}).click();
    await owner.getByRole('button',{name:'Back to sections',exact:true}).click();
    await sectionRows.first().waitFor();
    assert.equal(new URL(owner.url()).searchParams.get('grade_id'),persisted.grade.id);
    await owner.reload();
    await owner.getByText('Sections for Grade 6',{exact:true}).waitFor();
    assert.equal(await sectionRows.count(),14);
    const listOptions=owner.getByRole('button',{name:'Sort and rows per page',exact:true});
    if(await listOptions.isVisible())await listOptions.click();
    await owner.getByLabel('Rows per page',{exact:true}).selectOption('10');
    const sectionPages=owner.getByRole('navigation',{name:'Sections pages'});
    await sectionPages.getByRole('button',{name:'Next',exact:true}).click();
    await sectionPages.getByText('Page 2',{exact:true}).waitFor();
    assert.equal(await sectionRows.count(),4);
    await owner.setViewportSize({width:1280,height:620});
    const rail=owner.getByRole('navigation',{name:'Workspace sections'});
    assert.equal(await rail.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight>el.clientHeight),true);
    await owner.setViewportSize({width:360,height:800});
    assert.equal(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await owner.getByRole('button',{name:'Back to classes',exact:true}).click();
    await owner.getByRole('button',{name:'View sections for Grade 7',exact:true}).click();
    await owner.getByText('Sections for Grade 7',{exact:true}).waitFor();
    assert.equal(await sectionRows.count(),1);
    await owner.getByRole('button',{name:'Show all sections',exact:true}).click();
    await owner.getByRole('button',{name:/^View .*Grade 7.*West/}).waitFor();
    assert.equal(await sectionRows.count(),15);

    const unauthorizedContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
    const unauthorized=await unauthorizedContext.newPage();
    unauthorized.on('pageerror',error=>errors.push(error.message));
    await unauthorized.route('https://fixture.example.test/issuer/authorize*',route=>route.fulfill({status:302,headers:{Location:f.callbackUrl({authorization:new URL(route.request().url())},{overrides:{sub:prerequisites.reviewerSubject,acr:'fixture:mfa',auth_time:Math.floor(Date.now()/1000)}})},body:''}));
    await oidcSignIn(unauthorized,origin);
    await unauthorized.getByRole('button',{name:prep.body.name,exact:true}).click();
    assert.equal(await unauthorized.getByRole('button',{name:'School setup',exact:true}).count(),0,'Unauthorized reviewer must not get school setup navigation');
    const deniedCreate=await unauthorizedContext.request.post(f.base+'/api/v1/tenants/'+tenantId+'/academic-years',{
     headers:{'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':'connected-denied-academic-year-key','Origin':origin},
     data:{school_id:persisted.school.id,label:'Denied AY',starts_on:isoDate(-10),ends_on:isoDate(100)}
    });
    assert.ok(deniedCreate.status()!==200&&deniedCreate.status()!==201,'Unauthorized reviewer must not create academic years');
    await unauthorizedContext.close();

  assert.deepEqual(errors,[]);
 }finally{
  await browser?.close();
  if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}
  await f.close();
 }
});
