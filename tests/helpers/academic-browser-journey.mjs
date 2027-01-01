import {routeFixtureLogin} from './auth-fixture.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {tenantA} from './auth-fixture.mjs';
import {setupPath} from '../../frontend/setup-routing.js';

/** Keep each person's session in its own context and retain diagnostics only for a failed synthetic journey. */
export function academicBrowserJourney({browser,fixture,origin}){
 const sessions=[],errors=[];
 let step='Initialise fixture',role='Fixture';
 return {
  errors,
  /** Attribute a failure to the user and handoff that was active. */
  stage(nextRole,nextStep){role=nextRole;step=nextStep;},
  /** Track status and route without recording credentials, query values or response payloads in console diagnostics. */
  async open(name,viewport){
   const context=await browser.newContext({viewport});
   await context.tracing.start({screenshots:true,snapshots:true});
   const page=await context.newPage(),responses=[];
   page.setDefaultTimeout(15000);
   page.on('pageerror',error=>errors.push({role:name,error:error.message}));
   page.on('console',message=>{
    if(message.type()==='error'&&!message.text().startsWith('Failed to load resource:'))errors.push({role:name,error:message.text()});
   });
   page.on('response',response=>{
    const pathname=new URL(response.url()).pathname;
    if(!pathname.startsWith('/api/v1/'))return;
    const entry={method:response.request().method(),status:response.status(),path:pathname.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,':id')};
    responses.push(entry);
    if(entry.status>=500)errors.push({role:name,error:entry});
    if(responses.length>15)responses.shift();
   });
   const session={context,page,responses,name};sessions.push(session);return session;
  },
  /** Sign in through the fixture identity provider once and keep that tab for all subsequent handoffs. */
  async signIn(session,subject,destination='/'){
   const {page}=session;
   await routeFixtureLogin(page,fixture,()=>({overrides:{sub:subject,acr:'fixture:mfa',auth_time:Math.floor(Date.now()/1000)}}));
   await page.goto(origin+destination);
   await page.getByRole('button',{name:'Sign in with your organisation',exact:true}).click();
   if(!destination.startsWith('/platform/'))await page.getByRole('button',{name:'Tenant A',exact:true}).click();
   return session;
  },
  /** Save local traces and screenshots with the role, step and recent HTTP statuses for investigation. */
  async fail(error){
   const directory=await mkdtemp(join(tmpdir(),'myschool-academic-e2e-'));
   await Promise.allSettled(sessions.flatMap(session=>[
    session.page.screenshot({path:join(directory,session.name+'.png'),timeout:5000}),
    session.context.tracing.stop({path:join(directory,session.name+'.zip')})
   ]));
   const recent=sessions.map(({name,responses})=>({role:name,responses}));
   return Object.assign(new Error(`${role} · ${step}. Artifacts: ${directory}. Recent HTTP: ${JSON.stringify(recent)}`,{cause:error}),{artifactDirectory:directory});
  },
  /** Dispose each identity even when a role fails before it can sign out. */
  async close(){await Promise.allSettled(sessions.map(session=>session.context.close()));}
 };
}

/** Capture the actual owner result produced by the visible control, including its record identifier. */
export async function browserWrite(page,locator,pathname,status=201){
 const [response]=await Promise.all([
  page.waitForResponse(item=>item.request().method()==='POST'&&new URL(item.url()).pathname===pathname,{timeout:15000}),
  locator.click()
 ]);
 const result=await response.json();
 assert.equal(response.status(),status,result.code||pathname);
 return result.record??result;
}

/** Make an authenticated negative-path request when the UI correctly hides the write. */
export async function academicCommand(session,{base,origin,path,version,data={},key=crypto.randomUUID()}){
 return session.context.request.post(base+path,{headers:{Origin:origin,'X-Requested-With':'MySchool','Idempotency-Key':key,...(version?{'If-Match':'"'+version+'"'}:{})},data});
}

/** Register a Prospect and apply the independently reviewed placement before the Teacher opens the class. */
export async function registerAcademicStudent({origin,admin,reviewer,school,year,section,today,name,reference}){
 const page=admin.page,api=`/api/v1/tenants/${tenantA}`;
 const students=setupPath('students',tenantA,{schoolId:school});
 await page.goto(origin+students+'/new');
 const form=page.getByRole('form',{name:'Create student',exact:true});
 await form.getByLabel('Roll / student number',{exact:true}).fill(reference);
 await form.getByLabel('Full name',{exact:true}).fill(name);
 const student=await browserWrite(page,form.getByRole('button',{name:'Save',exact:true}),api+'/students');
 assert.ok(student.id);
 const row=page.getByRole('row',{name:new RegExp(name)});
 await row.getByText('Prospect',{exact:true}).waitFor();
 await row.getByRole('button',{name:'Enrol '+name,exact:true}).click();
 const placement=page.getByRole('form',{name:'Create enrolment',exact:true});
 await placement.getByLabel('Academic year',{exact:true}).selectOption(year);
 await placement.getByLabel('Section',{exact:true}).selectOption(section);
 await placement.getByLabel('Starts on',{exact:true}).fill(today);
 const enrolment=await browserWrite(page,placement.getByRole('button',{name:'Save',exact:true}),api+'/enrolments');
 assert.equal(enrolment.student_id,student.id);
 assert.equal(enrolment.section_id,section);
 const url=origin+setupPath('enrolments',tenantA,{schoolId:school,recordId:enrolment.id});
 await reviewer.page.goto(url);
 const approval=reviewer.page.getByRole('form',{name:'Approve enrolment',exact:true});
 await approval.getByLabel('Approve enrolment reason',{exact:true}).fill('Academic release gate placement review');
 await browserWrite(reviewer.page,approval.getByRole('button',{name:'Approve enrolment',exact:true}),api+'/enrolments/'+enrolment.id+'/commands/approve',200);
 await page.goto(url);
 const apply=page.getByRole('form',{name:'Apply enrolment',exact:true});
 await apply.getByLabel('Apply enrolment reason',{exact:true}).fill('Activate reviewed release gate placement');
 await browserWrite(page,apply.getByRole('button',{name:'Apply enrolment',exact:true}),api+'/enrolments/'+enrolment.id+'/commands/apply',200);
 await page.reload();
 await page.getByRole('form',{name:'End enrolment',exact:true}).waitFor();
 await page.goto(origin+students);
 await page.getByRole('row',{name:new RegExp(name)}).getByText('Active',{exact:true}).waitFor();
 return {student,enrolment};
}

/** Create the guardian and its local login through normal Admin screens, then approve the exact link. */
export async function connectAcademicParent({origin,admin,parent,school,student,today,suffix=''}){
 const page=admin.page,api=`/api/v1/tenants/${tenantA}`,guardianName='Academic E2E Parent'+suffix;
 const guardians=setupPath('guardians',tenantA);
 await page.goto(origin+guardians+'/new?school='+school);
 const create=page.getByRole('form',{name:'Create guardian',exact:true});
 await create.getByLabel('Full name',{exact:true}).fill(guardianName);
 const guardian=await browserWrite(page,create.getByRole('button',{name:'Save',exact:true}),api+'/guardians');
 await page.goto(origin+guardians+'/'+guardian.id+'?school='+school);
 const issue=page.getByRole('form',{name:'Create Parent login',exact:true});
 const username='academic.e2e.parent'+suffix,temporary='Academic-'+crypto.randomBytes(20).toString('hex');
 await issue.getByRole('combobox').selectOption(school);
 await issue.getByLabel('Parent username',{exact:true}).fill(username);
 await issue.getByLabel('Temporary password',{exact:true}).fill(temporary);
 const issued=await browserWrite(page,issue.getByRole('button',{name:'Create Parent login',exact:true}),api+'/schools/'+school+'/parent-logins');
 const links=setupPath('guardian_links',tenantA,{schoolId:school});
 await page.goto(origin+links+'/new?student_id='+student);
 const linkForm=page.getByRole('form',{name:'Create guardian link',exact:true});
 await linkForm.getByLabel('Guardian',{exact:true}).selectOption(guardian.id);
 await linkForm.getByLabel('Relationship',{exact:true}).selectOption('parent');
 await linkForm.getByLabel('Starts on',{exact:true}).fill(today);
 const link=await browserWrite(page,linkForm.getByRole('button',{name:'Save',exact:true}),api+'/guardian-links');
 await page.goto(origin+links+'/'+link.id);
 const confirm=page.getByRole('form',{name:'Confirm Parent–Student relationship',exact:true});
 await confirm.getByLabel('Parent account',{exact:true}).selectOption(issued.membership_id);
 await confirm.getByRole('checkbox').check();
 await confirm.getByLabel('Reason',{exact:true}).fill('Academic release gate verified Parent and Student');
 const approval=await browserWrite(page,confirm.getByRole('button',{name:'Confirm Parent–Student Relationship',exact:true}),api+'/guardian-links/'+link.id+'/admin-relationship/commands/confirm',200);
 assert.equal(approval.student_id,student);
 assert.equal(approval.parent_membership_id,issued.membership_id);
 await page.getByText('Confirmed by an Organisation Admin. Parent access is active.',{exact:true}).waitFor();
 const signBackIn=await signInIssuedParent(parent.page,origin,username,temporary);
 return {link,approval,signBackIn,url:origin+links+'/'+link.id};
}

/** Complete the locally issued account's required first sign-in without sharing its Admin session. */
export async function signInIssuedParent(page,origin,username,temporaryPassword){
 await page.goto(origin);
 const login=page.getByRole('form',{name:'Username and password sign-in',exact:true});
 await login.getByLabel('Username',{exact:true}).fill(username);
 await login.getByLabel('Password',{exact:true}).fill(temporaryPassword);
 await login.getByRole('button',{name:'Sign in with password',exact:true}).click();
 const replace=page.getByRole('form',{name:'Replace temporary password',exact:true});
 const next='Academic-'+crypto.randomBytes(20).toString('hex');
 await replace.getByLabel('New password',{exact:true}).fill(next);
 await replace.getByLabel('Confirm new password',{exact:true}).fill(next);
 await replace.getByRole('button',{name:'Save new password',exact:true}).click();
 await page.getByRole('heading',{name:'My children',exact:true}).waitFor();
 /** Reuse the fixture login in another tab without exposing the password in diagnostics. */
 return async function signBackIn(tab){
  const form=tab.getByRole('form',{name:'Username and password sign-in',exact:true});
  await form.getByLabel('Username',{exact:true}).fill(username);
  await form.getByLabel('Password',{exact:true}).fill(next);
  await form.getByRole('button',{name:'Sign in with password',exact:true}).click();
  await tab.getByRole('heading',{name:'My children',exact:true}).waitFor();
 };
}
