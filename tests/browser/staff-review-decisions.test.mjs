import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

test('Staff review requires an explicit decision and keeps the reason on Enter',async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
 try{
  const page=await browser.newPage();
  await page.route('**/*',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/components.css"><main class="app-shell"><section id="review"></section></main>'});
   if(!['/employee-access.js','/ui.js','/style.css','/components.css'].includes(path))return route.abort();
   return route.fulfill({path:'frontend'+path});
  });
  for(const [width,school,decision,expected] of [[1280,'North','Reject request','rejected'],[360,'South','Approve policy','approved']]){
   await page.setViewportSize({width,height:800});
   await page.goto('http://localhost/');
   await page.evaluate(async name=>{
    const {mountStaffReviews}=await import('/employee-access.js');
    window.saved=[];
    const pending={id:'policy',status:'pending',can_decide:true,reason:'New school year',proposal:{members:[{label:'Teacher'}],roles:[{label:'Teacher',permissions:['attendance_sessions.list']}]}};
    mountStaffReviews({root:document.querySelector('#review'),school:{id:name,name},tenantId:'test',verified:true,isCurrent:()=>true,client:{
     staffReviews:async()=>({items:window.saved.length?[]:[pending]}),
     saveStaffReview:async(tenant,school,body)=>window.saved.push([school,body.action,body.note])
    }});
   },school);
   const form=page.getByRole('form',{name:'Review decision'});
   const note=form.getByRole('textbox',{name:'Reason'});
   await note.fill('Checked roles');await note.press('Enter');
   assert.deepEqual(await page.evaluate(()=>window.saved),[]);
   assert.ok(await form.getByRole('button',{name:'Reject request'}).evaluate(el=>el.classList.contains('ui-action--danger')));
   assert.ok(await form.getByRole('button',{name:'Approve policy'}).evaluate(el=>el.classList.contains('ui-action--primary')));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await form.getByRole('button',{name:decision}).click();
   assert.deepEqual(await page.evaluate(()=>window.saved),[[school,expected,'Checked roles']]);
  }
 }finally{await browser.close();}
});
