import {encodeReceipt} from '../../backend/commands/receipts.mjs';
import {checkListActions} from './list-actions.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fixture,tenantA,tenantB} from '../helpers/auth-fixture.mjs';
import {preparePurposeFixture,purposeFixtureServices} from '../helpers/purpose-fixture.mjs';
import {setupBinding,assignModuleProfile} from '../helpers/setup-fixture.mjs';
import {freePort,waitForWeb} from '../helpers/web-fixture.mjs';
import {devAccessRelaxed} from '../../backend/access/policy.mjs';


/** Seed a charge and an allocated receipt in the isolated database without changing school records. */
async function financeRecords(db,{student,school,amount,paid,code,recordedBy}){
 const year=(await db.query("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES($1,$2,$3,current_date-30,current_date+330,'active') RETURNING id",[tenantA,school,code+' year'])).rows[0].id;
 const item=(await db.query("INSERT INTO app.fee_items(tenant_id,school_id,code,name,category,currency,amount) VALUES($1,$2,$3,'Tuition','tuition','USD',$4) RETURNING id",[tenantA,school,code,amount])).rows[0].id;
 const assignment=(await db.query("INSERT INTO app.fee_assignments(tenant_id,school_id,fee_item_id,academic_year_id,target_kind,student_id,period_label,due_on,currency,amount) VALUES($1,$2,$3,$4,'student',$5,'Term 1',current_date,'USD',$6) RETURNING id",[tenantA,school,item,year,student,amount])).rows[0].id;
 const charge=(await db.query("INSERT INTO app.student_charges(tenant_id,school_id,student_id,fee_item_id,assignment_id,category,description,period_label,currency,amount,due_on) VALUES($1,$2,$3,$4,$5,'tuition','Tuition','Term 1','USD',$6,current_date) RETURNING id",[tenantA,school,student,item,assignment,amount])).rows[0].id;
 await db.exec('BEGIN');let payment;
 try{
  payment=(await db.query("INSERT INTO app.fee_payments(tenant_id,school_id,student_id,receipt_number,method,currency,amount,received_on,reference,note,recorded_by_user_id) VALUES($1,$2,$3,$4,'cash','USD',$5,current_date,'private reference','private staff note',$6) RETURNING id",[tenantA,school,student,'R-'+code,paid,recordedBy])).rows[0].id;
  await db.query('INSERT INTO app.fee_payment_allocations(tenant_id,payment_id,charge_id,amount) VALUES($1,$2,$3,$4)',[tenantA,payment,charge,paid]);
  await db.exec('COMMIT');
 }catch(error){await db.exec('ROLLBACK');throw error;}
 return{charge,payment};
}

/** Send a signed Parent request through the existing Phase 1 HTTP owner. */
async function parentRequest(f,cookie,tenant,path,body,version){
 const response=await fetch(f.base+`/api/v1/tenants/${tenant}/`+path,{method:body?'POST':'GET',headers:{Cookie:cookie,...(body?{Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()}:{}),...(version?{'If-Match':'"'+version+'"'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return{status:response.status,data:await response.json()};
}

test('Parent finances use current verified links for statement, receipt and read-only Family UI',async()=>{
 const previous={fees:process.env.MYSCHOOL_TEST_PARENT_FEES,portal:process.env.MYSCHOOL_DEV_FAMILY_PORTAL};
 process.env.MYSCHOOL_TEST_PARENT_FEES='0';process.env.MYSCHOOL_DEV_FAMILY_PORTAL='0';
 assert.equal(devAccessRelaxed(),false);
 const webOrigin='http://127.0.0.1:'+await freePort(),f=await fixture({webOrigin});let web,browser,context;
 try{
  const seed=await preparePurposeFixture(f),owner=purposeFixtureServices(f),school=seed.schools[tenantA][0];
  await assignModuleProfile(f,'complete');
  const role=await setupBinding(f,{keys:['portal.children','portal.attendance'],template:'guardian',kind:'school',school});
  await f.admin(db=>db.query('UPDATE app.role_bindings SET membership_id=$2 WHERE id=$1',[role.binding,seed.member]));
  const grant=await owner.command({tenant:tenantA,token:seed.session.split('=')[1],correlationId:crypto.randomUUID()},'grant',undefined,{reason:'Verified Parent finance access',guardian_link_id:seed.link,membership_id:seed.member,purposes:['academic','attendance'],guardian_link_version:1,guardian_binding_version:1},{key:crypto.randomUUID()});
  const records=await f.admin(async db=>{
   const linked=await financeRecords(db,{student:seed.student_id,school,amount:'100.00',paid:'40.00',code:'LINKED',recordedBy:f.user});
   const unrelated=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES($1,$2,'UNRELATED-FINANCE','Unrelated child') RETURNING id",[tenantA,school])).rows[0].id;
   const other=await financeRecords(db,{student:unrelated,school,amount:'70.00',paid:'20.00',code:'OTHER',recordedBy:f.user});
   const otherSchool=seed.schools[tenantA][1];
   const schoolChild=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES($1,$2,'OTHER-SCHOOL-FINANCE','Other school child') RETURNING id",[tenantA,otherSchool])).rows[0].id;
   const schoolRecords=await financeRecords(db,{student:schoolChild,school:otherSchool,amount:'30.00',paid:'10.00',code:'SCHOOL2',recordedBy:f.user});
   return{linked,unrelated,other,schoolChild,schoolRecords};
  });
  await f.admin(db=>db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,$2,$3,now())',[seed.user,f.settings.issuer,'parent-finance-fixture']));
  const cookie=(await f.login({overrides:{sub:'parent-finance-fixture'}})).session;
  assert.ok(cookie);
  const children=await parentRequest(f,cookie,tenantA,'portal/children');
  assert.equal(children.status,200,JSON.stringify(children.data));assert.ok(children.data.items.some(child=>child.id===seed.student_id));
  const statement=await parentRequest(f,cookie,tenantA,'fee-statements/'+seed.student_id);
  assert.equal(statement.status,200,JSON.stringify(statement.data));
  assert.deepEqual(statement.data.totals,{amount:'100.00',paid:'40.00',outstanding:'60.00'});
  assert.equal(statement.data.payments.length,1);assert.equal(statement.data.allowed_actions.record_payment,false);assert.equal(statement.data.allowed_actions.cancel_charge,false);
  const receipt=await parentRequest(f,cookie,tenantA,'fee-payments/'+records.linked.payment);
  assert.equal(receipt.status,200,JSON.stringify(receipt.data));assert.equal(receipt.data.amount,'40.00');assert.equal(receipt.data.allocations[0].amount,'40.00');
  assert.equal(receipt.data.reference,null);assert.equal(receipt.data.note,null);assert.equal(receipt.data.allowed_actions.reverse,false);
  for(const path of ['fee-statements/'+records.unrelated,'fee-payments/'+records.other.payment,'fee-statements/'+records.schoolChild,'fee-payments/'+records.schoolRecords.payment])assert.equal((await parentRequest(f,cookie,tenantA,path)).status,404,path);
  assert.equal((await parentRequest(f,cookie,tenantB,'fee-statements/'+seed.student_id)).status,404);
  const beforeWrites=await f.admin(async db=>({charges:(await db.query('SELECT count(*)::int AS n FROM app.student_charges')).rows[0].n,payments:(await db.query('SELECT count(*)::int AS n FROM app.fee_payments')).rows[0].n}));
  for(const [path,body,version] of [['fee-payments',{student_id:seed.student_id,method:'cash',amount:'1.00',received_on:new Date().toISOString().slice(0,10),reference:null,note:null,allocations:[{charge_id:records.linked.charge,amount:'1.00'}]},null],['student-charges/'+records.linked.charge+'/commands/cancel',{reason:'Denied'},1],['fee-payments/'+records.linked.payment+'/commands/reverse',{reason:'Denied'},1]])assert.equal((await parentRequest(f,cookie,tenantA,path,body,version)).status,404,path);
  const afterWrites=await f.admin(async db=>({charges:(await db.query('SELECT count(*)::int AS n FROM app.student_charges')).rows[0].n,payments:(await db.query('SELECT count(*)::int AS n FROM app.fee_payments')).rows[0].n}));assert.deepEqual(afterWrites,beforeWrites);
  web=spawn(process.execPath,['frontend/server.mjs'],{env:{...process.env,WEB_PORT:new URL(webOrigin).port,WEB_HOST:'127.0.0.1',BACKEND_URL:f.base,MYSCHOOL_TEST_PARENT_FEES:'0',MYSCHOOL_DEV_FAMILY_PORTAL:'0'},stdio:['ignore','pipe','pipe']});await waitForWeb(web,webOrigin,f.base);
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  context=await browser.newContext({viewport:{width:1280,height:900}});await context.addCookies([{name:'myschool_session',value:cookie.split('=')[1],url:f.base}]);
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(webOrigin+`/tenants/${tenantA}/family`);
  await page.getByRole('button',{name:'View fees and payments'}).click();
  await page.getByText('USD 100.00 assigned · USD 40.00 paid · USD 60.00 outstanding').waitFor();
  await page.getByRole('button',{name:'View receipt R-LINKED'}).click();
  await page.getByRole('heading',{name:'Receipt R-LINKED'}).waitFor();
  const receiptPanel=page.getByRole('region',{name:'Family payment receipt'});
  await receiptPanel.getByText('Payment status: recorded').waitFor();
  const verified=page.waitForResponse(response=>response.url().includes('/fee-payments/')&&response.ok());
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await verified;
  await receiptPanel.getByText('Payment status: recorded').waitFor();
  await page.evaluate(()=>{window.print=()=>{
   document.title=document.querySelector('[data-print-scope]')?.getAttribute('aria-label');
   window.dispatchEvent(new Event('afterprint'));
  };});
  await page.route('**/fee-payments/*',route=>route.fulfill({status:503,json:{}}),{times:1});
  await receiptPanel.getByRole('button',{name:'Print or save as PDF'}).click();
  await receiptPanel.getByText(/Could not verify or print/).waitFor({timeout:6000});
  assert.equal(await page.locator('[data-print-scope]').count(),0);
  assert.notEqual(await page.title(),'Family payment receipt');
  await receiptPanel.getByRole('button',{name:'Print or save as PDF'}).click();
  await page.waitForFunction(()=>document.title==='Family payment receipt',null,{timeout:6000});
  assert.equal(await page.title(),'Family payment receipt');
  assert.equal(await page.locator('[data-print-scope]').count(),0);
  await page.setViewportSize({width:360,height:850});
  await page.reload();
  await page.route('**/fee-statements/*',route=>route.fulfill({status:503,json:{}}),{times:1});
  await page.getByRole('button',{name:'View fees and payments'}).click();
  await page.getByRole('button',{name:'Retry fees and receipts'}).press('Enter',{timeout:6000});
  await page.getByRole('button',{name:'Refresh balance and receipts'}).waitFor({timeout:6000});
  await page.getByRole('button',{name:'Jump to payments and receipts'}).click();
  assert.ok(await page.getByRole('button',{name:'View receipt R-LINKED'}).evaluate(el=>document.activeElement===el));
  await page.getByRole('button',{name:'View receipt R-LINKED'}).click();
  await page.getByRole('heading',{name:'Receipt R-LINKED'}).waitFor();
  await page.getByText('Total received: USD 40.00',{exact:true}).waitFor();
  assert.ok(await receiptPanel.evaluate(el=>document.activeElement===el));
  await checkListActions(receiptPanel,'Receipt actions');
  await receiptPanel.getByRole('button',{name:'Back to payments'}).click();
  const linked=page.getByRole('button',{name:'View receipt R-LINKED'});
  assert.ok(await linked.evaluate(el=>document.activeElement===el));
  await page.route('**/fee-payments/*',route=>route.fulfill({status:503,json:{}}),{times:1});
  await linked.click();
  await receiptPanel.getByRole('button',{name:'Retry receipt'}).waitFor();
  await receiptPanel.getByRole('button',{name:'Back to payments'}).click();
  assert.ok(await linked.evaluate(el=>document.activeElement===el));
  await page.route('**/fee-payments/*',route=>route.fulfill({status:503,json:{}}),{times:1});
  await linked.click();
  await receiptPanel.getByRole('button',{name:'Retry receipt'}).click();
  await receiptPanel.getByText('Total received: USD 40.00',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await page.getByText('Unrelated child').count(),0);assert.deepEqual(errors,[]);
  // A new batch pushes the open receipt past the 200-row statement boundary.
  const staff=await context.newPage();
  await staff.bringToFront();
  await f.admin(async db=>{
   await db.exec('BEGIN');
   try{
    await db.query(`WITH added AS (
     INSERT INTO app.fee_payments(tenant_id,school_id,student_id,receipt_number,method,currency,amount,received_on,recorded_by_user_id)
     SELECT $1,$2,$3,'R-NEW-'||n,'cash','USD',0.10,current_date,$4 FROM generate_series(1,200) n RETURNING id
    ) INSERT INTO app.fee_payment_allocations(tenant_id,payment_id,charge_id,amount)
      SELECT $1,id,$5,0.10 FROM added`,[tenantA,school,seed.student_id,f.user,records.linked.charge]);
    await db.exec('COMMIT');
   }catch(error){await db.exec('ROLLBACK');throw error;}
  });
  await page.bringToFront();
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.getByText('USD 100.00 assigned · USD 60.00 paid · USD 40.00 outstanding').waitFor({timeout:8000});
  await page.getByText('Your selected receipt moved to another page.').waitFor({timeout:8000});
  assert.equal(await page.getByLabel('Choose added receipt').locator('option').count(),200);
  await page.route('**/fee-payments/*',route=>route.abort(),{times:1});
  await page.getByRole('button',{name:'Refresh balance and receipts'}).click();
  await receiptPanel.getByRole('button',{name:'Retry receipt'}).click({timeout:8000});
  await receiptPanel.getByText('Total received: USD 40.00',{exact:true}).waitFor({timeout:8000});
  await staff.bringToFront();
  const reviewer=await f.admin(async db=>(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Independent review fixture','active','en',1) RETURNING id")).rows[0].id);
  await f.admin(db=>db.query("UPDATE app.fee_payments SET status='reversed',reversed_by_user_id=$2,reversed_at=clock_timestamp(),reversal_reason='Fixture correction',version=version+1,updated_at=clock_timestamp() WHERE id=$1",[records.linked.payment,reviewer]));
  await page.bringToFront();
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await receiptPanel.getByRole('heading',{name:'Receipt R-LINKED (reversed)'}).waitFor({timeout:8000});
  await page.getByText('USD 100.00 assigned · USD 20.00 paid · USD 80.00 outstanding').waitFor({timeout:8000});
  assert.equal(await page.getByText('Total received: USD 40.00',{exact:true}).count(),0);
  await receiptPanel.getByText(/no longer valid as proof/).waitFor();
  await page.getByRole('button',{name:'Refresh balance and receipts'}).click();
  await receiptPanel.getByText('Reversed amount: USD 40.00',{exact:true}).waitFor({timeout:8000});
  await receiptPanel.getByRole('button',{name:'Back to payments'}).click();
  // Simulate cancelled preview with focus returning on either side of afterprint.
  const deepRow=page.getByRole('button',{name:/^View receipt R-NEW-/}).nth(149);
  for(const order of ['before','after','double','retry','children']){
   await deepRow.focus();await deepRow.press('Enter');
   await receiptPanel.getByText('Total received: USD 0.10',{exact:true}).waitFor({timeout:8000});
   await page.evaluate(order=>{
    window.previewClosed=false;
    window.print=()=>{
     window.previewClosed=true;
     window.scrollTo(0,0);
     if(order==='before')window.dispatchEvent(new Event('focus'));
     window.dispatchEvent(new Event('afterprint'));
     if(order!=='before'&&order!=='children')window.dispatchEvent(new Event('focus'));
     if(order==='double'||order==='retry')window.dispatchEvent(new Event('focus'));
    };
   },order);
   const print=receiptPanel.getByRole('button',{name:'Print or save as PDF'});
   if(order==='children')await page.route('**/portal/children?*',route=>route.abort(),{times:2});
   if(order==='retry')await page.route('**/access-context',route=>route.abort(),{times:2});
   await print.press('Enter');
   if(order==='children'){
    await page.waitForFunction(()=>document.activeElement.innerText==='Retry loading children',null,{timeout:8000});
    assert.equal(await page.locator('.family-fee-receipt,[id^="family-fees-"]').count(),0);
    await page.keyboard.press('Enter');
   }
   if(order==='retry'){
    const retry=page.getByRole('button',{name:'Check access again'});
    await retry.waitFor({timeout:8000});
    assert.ok(await receiptPanel.isHidden());
    await retry.press('Enter');
   }
   await page.waitForFunction(()=>window.previewClosed&&!document.body.classList.contains('printing-report')&&!document.querySelector('[data-print-scope]')&&document.activeElement?.innerText==='Print or save as PDF'&&!document.activeElement.disabled,null,{timeout:10000});
   await page.keyboard.press('Tab');
   assert.ok(await receiptPanel.getByRole('button',{name:'Back to payments'}).evaluate(el=>el===document.activeElement));
   await page.keyboard.press('Enter');
   assert.ok(await deepRow.evaluate(el=>el===document.activeElement&&el.getBoundingClientRect().top>=0&&el.getBoundingClientRect().bottom<=innerHeight));
  }
  await page.getByRole('button',{name:/^View receipt R-NEW-/}).first().click();
  await receiptPanel.getByText('Total received: USD 0.10',{exact:true}).waitFor({timeout:8000});
  await page.getByRole('button',{name:'Refresh balance and receipts'}).click();
  await receiptPanel.getByText('Total received: USD 0.10',{exact:true}).waitFor({timeout:8000});
  await page.getByRole('button',{name:'Older receipts',exact:true}).click();
  await page.getByRole('button',{name:'View receipt R-LINKED',exact:true}).click({timeout:8000});
  await receiptPanel.getByText('Reversed amount: USD 40.00',{exact:true}).waitFor({timeout:8000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  // Insert between existing rows without changing the page's first payment.
  async function addBackdated(number,days){
   await f.admin(db=>db.query(`WITH added AS (
    INSERT INTO app.fee_payments(tenant_id,school_id,student_id,receipt_number,method,currency,amount,received_on,recorded_by_user_id)
    VALUES($1,$2,$3,$4,'cash','USD',1,current_date-$5::integer,$6) RETURNING id
   ) INSERT INTO app.fee_payment_allocations(tenant_id,payment_id,charge_id,amount)
     SELECT $1,id,$7,1 FROM added`,[tenantA,school,seed.student_id,number,days,f.user,records.linked.charge]));
  }
  await addBackdated('R-EARLY',10);
  const refresh=page.getByRole('button',{name:'Refresh balance and receipts'});
  await refresh.click();
  await page.getByRole('button',{name:'View receipt R-EARLY',exact:true}).click({timeout:6000});
  await receiptPanel.getByRole('heading',{name:'Receipt R-EARLY'}).waitFor();
  await addBackdated('R-MIDDLE',5);
  await page.route('**/fee-statements/*',route=>route.abort(),{times:1});
  await page.route('**/fee-payments/*',route=>route.abort(),{times:1});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.getByRole('button',{name:'Retry fees and receipts'}).click({timeout:8000});
  await receiptPanel.getByRole('button',{name:'Retry receipt'}).click({timeout:8000});
  await receiptPanel.getByRole('heading',{name:'Receipt R-EARLY'}).waitFor({timeout:6000});
  await page.getByText('Receipt page 2',{exact:true}).waitFor();
  await page.getByText('USD 100.00 assigned · USD 22.00 paid · USD 78.00 outstanding').waitFor({timeout:6000});
  const pair=page.getByLabel('Choose added receipt');
  assert.equal(await pair.locator('option').count(),2);
  assert.equal(await pair.evaluate(el=>el.selectedIndex),1);
  await page.getByRole('button',{name:'Previous added receipt'}).click({timeout:6000});
  await receiptPanel.getByRole('heading',{name:'Receipt R-MIDDLE'}).waitFor({timeout:6000});
  await receiptPanel.getByText('Total received: USD 1.00',{exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  await page.getByRole('button',{name:'Dismiss new receipts'}).click();
  for(const [number,days] of [['R-A',2],['R-B',3],['R-C',4]])await addBackdated(number,days);
  await refresh.click();
  const picker=page.getByRole('combobox',{name:'Choose added receipt'});
  await picker.waitFor({timeout:7000});
  assert.equal(await picker.locator('option').count(),3);
  await picker.selectOption({index:1});
  await page.getByRole('button',{name:'View selected receipt'}).press('Enter');
  const heading=number=>receiptPanel.getByRole('heading',{name:'Receipt '+number,exact:true});
  await heading('R-B').waitFor({timeout:6000});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await heading('R-B').waitFor({timeout:6000});
  assert.equal(await picker.evaluate(el=>el.selectedIndex),1);
  const next=page.getByRole('button',{name:'Next added receipt'}),prev=page.getByRole('button',{name:'Previous added receipt'});
  await page.route('**/fee-payments/*',route=>route.abort(),{times:1});
  await next.click();
  await receiptPanel.getByRole('button',{name:'Retry receipt'}).click({timeout:6000});
  await heading('R-C').waitFor({timeout:6000});
  assert.ok(await next.isDisabled());
  await prev.click();await heading('R-B').waitFor({timeout:6000});
  await prev.click();await heading('R-A').waitFor({timeout:6000});
  assert.ok(await prev.isDisabled());
  await page.evaluate(()=>{window.previewClosed=false;});
  await receiptPanel.getByRole('button',{name:'Print or save as PDF'}).press('Enter');
  await page.waitForFunction(()=>window.previewClosed&&document.activeElement?.innerText==='Print or save as PDF'&&!document.activeElement.disabled,null,{timeout:10000});
  await page.keyboard.press('Tab');
  assert.ok(await receiptPanel.getByRole('button',{name:'Back to payments'}).evaluate(el=>el===document.activeElement));
  await receiptPanel.getByRole('button',{name:'Back to payments'}).click();
  assert.ok(await picker.evaluate(el=>el===document.activeElement));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  /** Use a separate reviewer, leaving the original payment and allocations intact. */
  async function reverseFixture(number){
   await f.admin(db=>db.query("UPDATE app.fee_payments SET status='reversed',reversed_by_user_id=$3,reversed_at=clock_timestamp(),reversal_reason='Independent correction',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND receipt_number=$2",[tenantA,number,reviewer]));
  }
  await picker.selectOption({index:1});
  await page.getByRole('button',{name:'View selected receipt'}).click();
  await heading('R-B').waitFor({timeout:6000});
  await addBackdated('R-D',1);
  await reverseFixture('R-A');
  await refresh.click();
  await heading('R-B').waitFor({timeout:6000});
  assert.equal(await picker.evaluate(el=>el.selectedIndex),2);
  assert.match(await picker.locator('option').first().innerText(),/^New · R-D/);
  await page.getByText(/Payment R-A was reversed/).waitFor({timeout:6000});
  await page.getByText('USD 100.00 assigned · USD 25.00 paid · USD 75.00 outstanding').waitFor({timeout:6000});
  // A reversal between opening a receipt and printing must stop stale output.
  await page.evaluate(()=>{window.printCount=0;window.print=()=>window.printCount++;});
  await addBackdated('R-E',6);
  await reverseFixture('R-B');
  await receiptPanel.getByRole('button',{name:'Print or save as PDF'}).click();
  await heading('R-B (reversed)').waitFor({timeout:7000});
  assert.equal(await page.evaluate(()=>window.printCount),0);
  assert.equal(await picker.locator('option').count(),5);
  assert.match(await picker.locator('option').nth(2).innerText(),/R-B.*reversed/);
  await next.click();await heading('R-C').waitFor({timeout:6000});
  await next.click();await heading('R-E').waitFor({timeout:6000});
  assert.ok(await next.isDisabled());
  await page.getByRole('button',{name:'Dismiss new receipts'}).click();
  await refresh.click();
  await page.getByText('Receipt page 2',{exact:true}).waitFor();
  assert.equal(await picker.count(),0);
  assert.deepEqual(errors,[]);
  // Page two keeps R-D but loses the selected R-E to page three.
  await f.admin(db=>db.query(`WITH added AS (
   INSERT INTO app.fee_payments(tenant_id,school_id,student_id,receipt_number,method,currency,amount,received_on,recorded_by_user_id)
   SELECT $1,$2,$3,'R-SHIFT-'||n,'cash','USD',0.10,current_date-2,$4 FROM generate_series(1,197) n RETURNING id
  ) INSERT INTO app.fee_payment_allocations(tenant_id,payment_id,charge_id,amount)
    SELECT $1,id,$5,0.10 FROM added`,[tenantA,school,seed.student_id,f.user,records.linked.charge]));
  // Commit both reversals after the statement response but before the displaced receipt read.
  await page.route('**/fee-payments/*',async route=>{
   const result=await f.admin(db=>db.query("UPDATE app.fee_payments SET status='reversed',reversed_by_user_id=$2,reversed_at=clock_timestamp(),reversal_reason='Cross-page correction',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND receipt_number IN ('R-E','R-D') RETURNING id",[tenantA,reviewer]));
   assert.equal(result.rows.length,2);
   await page.route('**/fee-statements/*',request=>request.abort(),{times:1});
   await route.continue();
  },{times:1});
  await refresh.click();
  const retryBalance=page.getByRole('button',{name:'Retry fees and receipts'});
  await retryBalance.waitFor({timeout:10000});
  assert.equal(await page.getByText(/USD 44.70 paid/).count(),0);
  assert.equal(await receiptPanel.count(),0);
  await retryBalance.press('Enter');
  await heading('R-E (reversed)').waitFor({timeout:10000});
  await page.getByText(/2 payments were reversed, including your selected receipt/).waitFor({timeout:5000});
  await page.getByText('USD 100.00 assigned · USD 42.70 paid · USD 57.30 outstanding').waitFor({timeout:5000});
  assert.equal(await picker.locator('option').count(),197);
  await page.getByText('Receipt page 2',{exact:true}).waitFor();
  await refresh.click();
  await heading('R-E (reversed)').waitFor({timeout:8000});
  assert.equal(await page.getByText(/2 payments were reversed/).count(),0);
  await page.getByRole('button',{name:'View receipt R-D',exact:true}).click({timeout:6000});
  await heading('R-D (reversed)').waitFor({timeout:6000});
  await page.getByRole('button',{name:'Older receipts',exact:true}).click();
  await page.getByText('Receipt page 3',{exact:true}).waitFor({timeout:6000});
  await page.getByRole('button',{name:'View receipt R-E',exact:true}).click({timeout:6000});
  await heading('R-E (reversed)').waitFor({timeout:6000});
  assert.equal(await page.evaluate(()=>window.printCount),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  await staff.close();
  // Close preview without emitting focus. The access change must take effect immediately.
  await page.evaluate(()=>history.pushState(history.state,'',location.pathname+'?history=receipt'));
  await page.evaluate(()=>{window.print=()=>{window.previewOpen=true;};});
  await receiptPanel.getByRole('button',{name:'Print or save as PDF'}).click();
  await page.waitForFunction(()=>window.previewOpen);
  // A second tab keeps preview open while page three fails to reload in the first.
  const other=await context.newPage();
  await other.goto(webOrigin+`/tenants/${tenantA}/family`);
  await other.getByRole('button',{name:'View fees and payments'}).click();
  await other.getByRole('button',{name:/^View receipt /}).first().click();
  await other.evaluate(()=>{window.print=()=>{window.previewOpen=true;};});
  await other.getByRole('button',{name:'Print or save as PDF'}).click();
  await other.waitForFunction(()=>window.previewOpen);
  // Link the previously excluded second fixture child before withdrawing the first grant.
  const siblingLink=await f.admin(async db=>{
   await db.exec('BEGIN');
   try{
    const link=(await db.query(`INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,status,effective_from,authority_evidence_id,verified_by_user_id)
     SELECT tenant_id,$1,guardian_id,relationship,status,effective_from,authority_evidence_id,verified_by_user_id FROM app.guardian_links WHERE id=$2 RETURNING id`,[records.unrelated,seed.link])).rows[0].id;
    await db.query(`INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,safe_result,claimed_at,completed_at)
     VALUES($1,$2,'guardian_links.activate',$3,$4,'completed','guardian_links',$5,$6,now(),now())`,[tenantA,seed.reviewer,crypto.randomUUID(),crypto.randomBytes(32),link,encodeReceipt('guardian_links',{id:link,version:1})]);
    await db.exec('COMMIT');return link;
   }catch(error){await db.exec('ROLLBACK');throw error;}
  });
  let siblingGrant=await owner.command({tenant:tenantA,token:seed.session.split('=')[1],correlationId:crypto.randomUUID()},'grant',undefined,{reason:'Verified sibling finance access',guardian_link_id:siblingLink,membership_id:seed.member,purposes:['academic','attendance'],guardian_link_version:1,guardian_binding_version:1},{key:crypto.randomUUID()});
  assert.equal((await parentRequest(f,cookie,tenantA,'portal/children')).data.items.length,2);
  // Detect schedule changes while another sibling is selected. Dismiss only the current schedule.
  const familyTab=await context.newPage();
  await familyTab.setViewportSize({width:390,height:810});
  await familyTab.goto(webOrigin+`/tenants/${tenantA}/family`);
  const primary=seed.student_id,secondary=records.unrelated;
  const feeBoxFor=id=>familyTab.locator('#family-fees-'+id);
  const updateFor=id=>feeBoxFor(id).getByText(/The fee list changed/);
  async function openFeesFor(id){
   await familyTab.locator('[aria-controls="family-fees-'+id+'"]').click({timeout:7000});
   await feeBoxFor(id).getByRole('button',{name:'Refresh balance and receipts'}).waitFor({timeout:6000});
  }
  await openFeesFor(primary);
  await openFeesFor(secondary);
  await feeBoxFor(secondary).getByRole('button',{name:'View receipt R-OTHER'}).click();
  await feeBoxFor(secondary).getByText('Total received: USD 20.00').waitFor({timeout:5000});
  /** Interrupt the initial lookup and a manual retry, including their automatic retries. */
  async function recoverSiblings(){
   await familyTab.route('**/portal/children?*',route=>route.abort(),{times:4});
   await familyTab.evaluate(()=>window.dispatchEvent(new Event('focus')));
   const retry=familyTab.getByRole('button',{name:'Retry loading children'});
   for(let attempt=0;attempt<2;attempt++){
    await retry.waitFor({timeout:7000});
    assert.equal(await familyTab.locator('[id^="family-fees-"]').count(),0);
    assert.equal(await familyTab.getByText(/The fee list changed/).count(),0);
    await retry.click();
   }
   await feeBoxFor(secondary).getByRole('button',{name:'Refresh balance and receipts'}).waitFor({timeout:7000});
   assert.equal(await updateFor(secondary).count(),0);
  }
  for(const code of ['SIBLING-A','SIBLING-B']){
   await f.admin(db=>financeRecords(db,{student:primary,school,amount:'15.00',paid:'2.00',code,recordedBy:f.user}));
   await recoverSiblings();
   if(code==='SIBLING-A')await feeBoxFor(secondary).getByText('Total received: USD 20.00').waitFor({timeout:6000});
   await openFeesFor(primary);
   await updateFor(primary).waitFor({timeout:5000});
   assert.equal(await feeBoxFor(secondary).innerText(),'');
   assert.equal(await familyTab.getByText('Total received: USD 20.00').count(),0);
   assert.equal(await familyTab.locator('.family-fee-receipt').innerText(),'');
   await openFeesFor(secondary);
   assert.equal(await familyTab.getByText(/The fee list changed/).count(),0);
   await recoverSiblings();
   await openFeesFor(primary);
   await feeBoxFor(primary).getByRole('button',{name:'Dismiss fee update'}).click({timeout:5000});
   await openFeesFor(secondary);
   await openFeesFor(primary);
   assert.equal(await updateFor(primary).count(),0);
   await openFeesFor(secondary);
  }
  // Revoke and renew the same child's grant entirely between successful list reads.
  await feeBoxFor(secondary).getByRole('button',{name:'View receipt R-OTHER'}).click();
  await feeBoxFor(secondary).getByText('Total received: USD 20.00').waitFor({timeout:5000});
  await familyTab.route('**/portal/children?*',route=>route.abort(),{times:2});
  await familyTab.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const retryLinks=familyTab.getByRole('button',{name:'Retry loading children'});
  await retryLinks.waitFor({timeout:7000});
  const ownerRequest={tenant:tenantA,token:seed.session.split('=')[1],correlationId:crypto.randomUUID()};
  await owner.command(ownerRequest,'revoke',siblingGrant.id,{reason:'Interrupted access'},{key:crypto.randomUUID(),version:siblingGrant.version});
  assert.equal((await parentRequest(f,cookie,tenantA,'fee-payments/'+records.other.payment)).status,404);
  siblingGrant=await owner.command(ownerRequest,'grant',undefined,{reason:'Reapproved access',guardian_link_id:siblingLink,membership_id:seed.member,purposes:['academic','attendance'],guardian_link_version:1,guardian_binding_version:1},{key:crypto.randomUUID()});
  let replayed=0;
  familyTab.on('request',req=>{if(/\/fee-(payments|statements)\//.test(req.url()))replayed++;});
  await retryLinks.click();
  await familyTab.getByText(/Family access changed. Open fees again/).waitFor({timeout:6000});
  assert.equal(replayed,0);
  assert.equal(await familyTab.locator('.family-fee-receipt').count(),0);
  await openFeesFor(secondary);
  assert.equal(await updateFor(secondary).count(),0);
  await feeBoxFor(secondary).getByRole('button',{name:'View receipt R-OTHER'}).click();
  await feeBoxFor(secondary).getByText('Total received: USD 20.00').waitFor({timeout:5000});
  await familyTab.close();
  const follow=await context.newPage(),roll=await context.newPage();
  for(const tab of [follow,roll]){
   await tab.setViewportSize({width:390,height:800});
   await tab.goto(webOrigin+`/tenants/${tenantA}/family`);
   await tab.getByLabel('Jump to child').waitFor();
  }
  const noticeToggle=(tab,id)=>tab.locator('[aria-controls="family-notices-'+id+'"]');
  const attendanceToggle=(tab,id)=>tab.locator('[aria-controls="family-attendance-'+id+'"]');
  await noticeToggle(follow,seed.student_id).click();
  const refreshNotices=follow.locator('#family-notices-'+seed.student_id).getByRole('button',{name:'Refresh notices'});
  await refreshNotices.waitFor({timeout:6000});
  await noticeToggle(roll,seed.student_id).click();
  await roll.locator('#family-notices-'+seed.student_id+' select').waitFor({timeout:6000});
  const direct=await context.newPage();
  await direct.goto(webOrigin+`/tenants/${tenantA}/family`);
  await direct.locator('[aria-controls="family-fees-'+seed.student_id+'"]').click();
  const staleReceipt=direct.getByRole('button',{name:/^View receipt /}).first();
  await staleReceipt.waitFor();
  await page.route('**/portal/children?*',r=>r.abort(),{times:2});
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  const retryChildren=page.getByRole('button',{name:'Retry loading children'});
  await retryChildren.waitFor({timeout:8000});
  assert.equal(await receiptPanel.count(),0);
  let financeReads=0;
  page.on('request',req=>{if(/\/fee-(payments|statements)\//.test(req.url()))financeReads++;});
  const revoked=await owner.command({tenant:tenantA,token:seed.session.split('=')[1],correlationId:crypto.randomUUID()},'revoke',grant.id,{reason:'Fixture access ended'},{key:crypto.randomUUID(),version:grant.version});assert.equal(revoked.version,grant.version+1);
  assert.equal((await parentRequest(f,cookie,tenantA,'fee-statements/'+seed.student_id)).status,404);
  assert.equal((await parentRequest(f,cookie,tenantA,'fee-payments/'+records.linked.payment)).status,404);
  const old=await f.admin(db=>db.query("SELECT id FROM app.fee_payments WHERE tenant_id=$1 AND receipt_number='R-E'",[tenantA]));
  assert.equal((await parentRequest(f,cookie,tenantA,'fee-payments/'+old.rows[0].id)).status,404);
  await other.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  const siblingSelector='#family-fees-'+records.unrelated;
  await refreshNotices.click();
  await attendanceToggle(roll,seed.student_id).click();
  for(const tab of [follow,roll]){
   await tab.getByText('Your family access changed. Your linked children have been refreshed.').waitFor({timeout:8000});
   assert.equal(await tab.locator('[aria-controls*="'+seed.student_id+'"]').count(),0);
   assert.ok(!tab.url().includes(seed.student_id));
   assert.equal(await tab.evaluate(id=>JSON.stringify(history.state).includes(id),seed.student_id),false);
   await noticeToggle(tab,records.unrelated).click();
   await tab.locator('#family-notices-'+records.unrelated+' select').waitFor({timeout:6000});
   await attendanceToggle(tab,records.unrelated).click();
   await tab.locator('#family-attendance-'+records.unrelated).getByRole('heading',{name:'Daily attendance',exact:true}).waitFor({timeout:6000});
   await tab.close();
  }
  await staleReceipt.click();
  await direct.getByText('Fees or receipt unavailable. Your linked children have been refreshed.').waitFor({timeout:8000});
  assert.equal(await direct.locator('[id^="family-fees-"]').count(),1);
  assert.equal(await direct.locator(siblingSelector).count(),1);
  assert.equal(await direct.locator('.family-fee-receipt').count(),0);
  await other.locator(siblingSelector).waitFor({state:'attached',timeout:8000});
  assert.equal(await other.locator('#family-fees-'+seed.student_id).count(),0);
  await retryChildren.press('Enter');
  await page.getByText('This receipt is no longer available with your current family access.').waitFor({timeout:8000});
  const sibling=page.locator(siblingSelector);
  await sibling.waitFor({state:'attached',timeout:8000});
  assert.equal(await page.locator('[data-print-scope],.family-fee-receipt').count(),0);
  for(const action of ['goBack','goForward']){
   await page[action]();
   await sibling.waitFor({state:'attached',timeout:8000});
   assert.equal(await page.locator('[id^="family-fees-"]').count(),1);
   assert.ok(!page.url().includes(seed.student_id));
  }
  assert.equal(financeReads,0);
  assert.equal((await parentRequest(f,cookie,tenantA,'fee-payments/'+records.other.payment)).status,200);
  // Every charge page must remain scoped to this child, including records after 500.
  await f.admin(db=>db.query(`WITH additions AS (
   INSERT INTO app.fee_assignments(tenant_id,school_id,fee_item_id,academic_year_id,target_kind,student_id,period_label,due_on,currency,amount)
   SELECT a.tenant_id,a.school_id,a.fee_item_id,a.academic_year_id,'student',a.student_id,'Period '||n,current_date+greatest(1,n-299),'USD',a.amount
   FROM app.fee_assignments a CROSS JOIN generate_series(1,526) n WHERE a.student_id=$1 RETURNING *
  ) INSERT INTO app.student_charges(tenant_id,school_id,student_id,fee_item_id,assignment_id,category,description,period_label,currency,amount,due_on)
  SELECT tenant_id,school_id,student_id,fee_item_id,id,'tuition','Tuition',period_label,currency,amount,due_on FROM additions`,[records.unrelated]));
  const path='fee-statements/'+records.unrelated+'?chargePage=';
  assert.equal((await parentRequest(f,cookie,tenantA,path+'0')).status,422);
  assert.equal((await parentRequest(f,cookie,tenantA,path+'1&chargePage=2')).status,422);
  assert.equal((await parentRequest(f,cookie,tenantA,'fee-statements/'+seed.student_id+'?chargePage=21')).status,404);
  const ids=new Set();
  for(let number=1;number<=22;number++){
   const part=await parentRequest(f,cookie,tenantA,path+number);
   assert.equal(part.status,200);
   assert.equal(part.data.charge_count,527);
   assert.equal(part.data.charges.length,number===22?2:25);
   assert.equal(part.data.currency_totals[0].outstanding,'36870.00');
   for(const charge of part.data.charges)ids.add(charge.id);
  }
  assert.equal(ids.size,527);
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'View fees and payments'}).click();
  const feePager=page.getByRole('navigation',{name:'Fee charges pages'});
  await feePager.getByLabel('Go to page for Fee charges').selectOption('22');
  await sibling.getByText('Period 526',{exact:true}).waitFor();
  await sibling.getByText('USD 36890.00 assigned · USD 20.00 paid · USD 36870.00 outstanding').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await feePager.getByRole('button',{name:'Previous'}).click();
  await sibling.getByText('Period 500',{exact:true}).waitFor();
  await feePager.getByRole('button',{name:'Next'}).click();
  await sibling.getByText('Period 526',{exact:true}).waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await sibling.getByText('Period 526',{exact:true}).waitFor();
  await page.getByRole('button',{name:'View receipt R-OTHER',exact:true}).click();
  await sibling.getByText('Total received: USD 20.00',{exact:true}).waitFor();
  // Settling the first charge must not displace either final-page row.
  await f.admin(db=>db.query(`WITH added AS (
   INSERT INTO app.fee_payments(tenant_id,school_id,student_id,receipt_number,method,currency,amount,received_on,recorded_by_user_id)
   VALUES($1,$2,$3,'R-SETTLED','cash','USD',50,current_date,$4) RETURNING id
  ) INSERT INTO app.fee_payment_allocations(tenant_id,payment_id,charge_id,amount)
    SELECT $1,id,$5,50 FROM added`,[tenantA,school,records.unrelated,f.user,records.other.charge]));
  await refresh.click();
  await sibling.getByText('USD 36890.00 assigned · USD 70.00 paid · USD 36820.00 outstanding').waitFor({timeout:6000});
  assert.equal(await sibling.getByText(/The fee list changed/).count(),0);
  for(const period of ['Period 525','Period 526'])assert.ok(await sibling.getByText(period,{exact:true}).isVisible());
  await feePager.getByLabel('Go to page for Fee charges').selectOption('1');
  await sibling.getByRole('table',{name:/^Fees for /}).getByText('Term 1',{exact:true}).waitFor({timeout:6000});
  await sibling.getByText('Total received: USD 20.00',{exact:true}).waitFor({timeout:6000});
  assert.ok(await feePager.evaluate(nav=>nav.contains(document.activeElement)));
  // An older due date inserted between page reads should be discoverable without losing the receipt.
  await feePager.getByLabel('Go to page for Fee charges').selectOption('21');
  await sibling.getByText('Period 500',{exact:true}).waitFor();
  await f.admin(db=>db.query(`WITH added AS (
   INSERT INTO app.fee_assignments(tenant_id,school_id,fee_item_id,academic_year_id,target_kind,student_id,period_label,due_on,currency,amount)
   SELECT tenant_id,school_id,fee_item_id,academic_year_id,'student',student_id,'Late entry',current_date-7,currency,amount
   FROM app.fee_assignments WHERE student_id=$1 AND period_label='Term 1' RETURNING *
  ) INSERT INTO app.student_charges(tenant_id,school_id,student_id,fee_item_id,assignment_id,category,description,period_label,currency,amount,due_on)
  SELECT tenant_id,school_id,student_id,fee_item_id,id,'tuition','Tuition',period_label,currency,amount,due_on FROM added`,[records.unrelated]));
  /** Retry twice without losing the authorised page or exposing a stale receipt. */
  async function interruptFees(trigger){
   await page.route('**/fee-statements/*',r=>r.abort(),{times:2});
   await trigger();
   for(let attempt=0;attempt<2;attempt++){
    await retryBalance.waitFor({timeout:7000});
    assert.equal(await sibling.locator('.family-fee-receipt').count(),0);
    assert.equal(await page.getByRole('button',{name:'Hide fees and payments'}).count(),1);
    await retryBalance.click({timeout:5000});
   }
   await refresh.waitFor({timeout:6500});
  }
  await interruptFees(()=>feePager.getByRole('button',{name:'Next'}).click());
  await sibling.getByText('USD 36960.00 assigned · USD 70.00 paid · USD 36890.00 outstanding').waitFor({timeout:6500});
  await sibling.getByRole('button',{name:'Review from first charge'}).click({timeout:5000});
  await sibling.getByText('Late entry',{exact:true}).waitFor({timeout:5000});
  await interruptFees(()=>refresh.click());
  await sibling.getByText('Late entry',{exact:true}).waitFor({timeout:5000});
  await sibling.getByRole('button',{name:'Return to fee page 22'}).click();
  for(const period of ['Period 524','Period 525','Period 526'])await sibling.getByText(period,{exact:true}).waitFor({timeout:5000});
  await sibling.getByText('Total received: USD 20.00',{exact:true}).waitFor({timeout:6000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Issued charges are immutable. Exercise a real cancellation without changing the count.
  const beforeCancel=(await parentRequest(f,cookie,tenantA,path+'22')).data;
  assert.ok(beforeCancel.charge_schedule);
  await f.admin(db=>db.query("UPDATE app.student_charges SET status='cancelled',cancelled_reason='Test',cancelled_by_user_id=$2,cancelled_at=now(),version=version+1,updated_at=now() WHERE student_id=$1 AND period_label='Period 2'",[records.unrelated,f.user]));
  const afterCancel=(await parentRequest(f,cookie,tenantA,path+'22')).data;
  assert.equal(afterCancel.charge_count,beforeCancel.charge_count);
  assert.notEqual(afterCancel.charge_schedule,beforeCancel.charge_schedule);
  await interruptFees(()=>feePager.getByLabel('Go to page for Fee charges').selectOption('1'));
  const noticeText=sibling.getByText(/The fee list changed/);
  await noticeText.waitFor({timeout:6000});
  await interruptFees(()=>refresh.click());
  await noticeText.waitFor({timeout:6000});
  await sibling.getByRole('button',{name:'Dismiss fee update'}).click();
  await interruptFees(()=>refresh.click());
  assert.equal(await noticeText.count(),0);
  await feePager.getByLabel('Go to page for Fee charges').selectOption('22');
  await sibling.getByText('Period 526',{exact:true}).waitFor({timeout:5000});
  await sibling.getByText('Total received: USD 20.00',{exact:true}).waitFor({timeout:6000});
  // Simulate a rescheduled response across the pages visited, without modifying protected rows.
  const moved={...afterCancel.charges.at(-1),due_on:'2000-01-01',state:'overdue'};
  const prior=(await parentRequest(f,cookie,tenantA,path+'21')).data.charges.at(-1);
  await page.route('**/fee-statements/*',async route=>{
   const response=await route.fetch(),json=await response.json();
   json.charge_schedule='rescheduled';
   if(json.charges[0].id===afterCancel.charges[0].id)json.charges=[prior,...json.charges.slice(0,-1)];
   else json.charges=[moved,...json.charges.slice(0,-1)];
   await route.fulfill({response,json});
  },{times:3});
  await refresh.click();
  await sibling.getByRole('button',{name:'Review from first charge'}).click({timeout:6000});
  await sibling.getByText('Period 526',{exact:true}).waitFor({timeout:5000});
  await sibling.getByText('USD 36890.00 assigned · USD 70.00 paid · USD 36820.00 outstanding').waitFor({timeout:5000});
  await sibling.getByRole('button',{name:'Return to fee page 22'}).click();
  await sibling.getByText('Period 523',{exact:true}).waitFor({timeout:5000});
  assert.equal(await sibling.getByText('Period 526',{exact:true}).count(),0);
  await sibling.getByText('Total received: USD 20.00',{exact:true}).waitFor({timeout:6000});
  assert.equal(await sibling.getByText(/The fee list changed/).count(),0);
  // Withdrawal during verification must block printing and refresh the remaining links.
  await owner.command({tenant:tenantA,token:seed.session.split('=')[1],correlationId:crypto.randomUUID()},'revoke',siblingGrant.id,{reason:'Sibling access ended'},{key:crypto.randomUUID(),version:siblingGrant.version});
  await page.evaluate(()=>{window.previewOpen=false;});
  await sibling.getByRole('button',{name:'Print or save as PDF'}).click();
  await page.getByRole('heading',{name:'No children available'}).waitFor({timeout:8000});
  assert.equal(await page.evaluate(()=>window.previewOpen),false);
  assert.equal(await page.locator('.family-fee-receipt').count(),0);
  assert.equal(await page.getByRole('heading',{name:'Receipt R-LINKED'}).count(),0);
 }finally{await context?.close();await browser?.close();if(web){web.kill();await new Promise(resolve=>web.exitCode!==null?resolve():web.once('exit',resolve));}await f.close();for(const [name,value] of [['MYSCHOOL_TEST_PARENT_FEES',previous.fees],['MYSCHOOL_DEV_FAMILY_PORTAL',previous.portal]]){if(value===undefined)delete process.env[name];else process.env[name]=value;}}
});
