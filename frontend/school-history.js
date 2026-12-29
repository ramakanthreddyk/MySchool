import {dom,actionButton} from './ui.js';

/** Export only the last confirmed snapshot, escaping formulas and CSV delimiters. */
function download(saved,labels){
 const {marks,attendance,balance}=saved.data;
 const rows=[['Student','Class','Year','Record','Value','Maximum or currency']];
 const prefix=[labels.student_id,labels.section_id,saved.year];
 for(const m of marks||[])rows.push([...prefix,m.subject,m.score,m.maximum]);
 if(attendance)rows.push([...prefix,'Days present',attendance.present,attendance.held]);
 if(balance)rows.push([...prefix,'Closing balance',balance.amount,balance.currency]);
 const cell=value=>'"'+String(value??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"';
 const link=dom('a',null,{download:'school-history.csv'});
 link.href=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

/** Edit a single completed placement with permission-filtered, optional figures. */
export async function mountSchoolHistory(root,request,row,labels,current){
 let saved;
 try{saved=await request();}
 catch(e){
  if(current()&&e.status!==404)root.replaceChildren(actionButton({label:'Retry loading school history',onClick:()=>mountSchoolHistory(root,request,row,labels,current)}));
  return;
 }
 if(!current())return;
 const form=dom('form',null,{class:'school-history','aria-label':'School history'});
 /** Compare raw edits in memory so incomplete numbers also count. */
 root.classList.add('history-editor');
 const snapshot=()=>JSON.stringify([...form.querySelectorAll('input')].map(input=>[input.value,input.validity.badInput]));
 /** Remember the editing route if browser Back has already changed the URL. */
 function track(target,dirty){
  target.toggleAttribute('data-unsaved-history',dirty);
  if(dirty)target.dataset.historyLocation=location.href;
  else delete target.dataset.historyLocation;
 }
 const note=dom('p','Enter only the figures you have. Marks and attendance appear separately on student reports. Saving alone does not charge families.',{class:'note'});
 const pair=dom('div',null,{class:'history-pair'}),status=dom('p','',{role:'status'});
 form.append(dom('h3','School history · '+saved.year),note,pair);
 root.replaceChildren(form);
 const data=saved.data,readers={};
 let balanceFields=[];
 /** Build labelled controls, keeping missing values distinct from zero. */
 function field(parent,title,value,attrs={}){
  const label=dom('label',title),input=dom('input',null,{type:'number',min:0,step:1,...attrs});
  input.value=value??'';label.append(input);parent.append(label);return input;
 }
 /** Group related totals together at desktop widths. */
 function group(parent,title){
  const box=dom('fieldset');box.append(dom('legend',title));parent.append(box);return box;
 }
 if('attendance' in data){
  const box=group(pair,'Attendance'),inputs=dom('div',null,{class:'history-pair'}),summary=dom('p','',{class:'note'});
  box.append(inputs,summary);
  const days=1+(Date.parse(row.effective_to)-Date.parse(row.effective_from))/86400000;
  const held=field(inputs,'School days',data.attendance?.held,{min:1,max:days});
  const present=field(inputs,'Days present',data.attendance?.present);
  const update=()=>{
   held.required=!!present.value;present.required=!!held.value;present.max=held.value;
   summary.textContent=held.value&&present.value&&present.validity.valid&&held.validity.valid?(100*present.value/held.value).toFixed(1)+'% attended · '+(held.value-present.value)+' absent':'';
  };
  inputs.addEventListener('input',update);update();
  readers.attendance=()=>held.value?{held:+held.value,present:+present.value}:null;
 }
 if('balance' in data){
  const box=group(pair,'Fees at year end'),inputs=dom('div',null,{class:'history-pair'});box.append(inputs);
  const amount=field(inputs,'Amount unpaid',data.balance?.amount,{step:'0.01',max:9999999999.99});
  const currency=field(inputs,'Currency',data.balance?.currency,{type:'text',placeholder:'INR',maxlength:3,pattern:'[A-Za-z]{3}'});
  balanceFields=[amount,currency];
  const sync=()=>{currency.required=!!amount.value;amount.required=!!currency.value;};
  inputs.addEventListener('input',sync);sync();
  box.append(dom('p','Enter 0 for paid in full. Leave both fields blank if unknown.',{class:'note'}));
  readers.balance=()=>amount.value?{amount:+amount.value,currency:currency.value.toUpperCase()}:null;
 }
 if('marks' in data){
  const box=group(form,'Marks'),list=dom('div'),rows=new Map();
  const plus=actionButton({label:'Add subject',onClick:()=>{add({},true);form.dispatchEvent(new Event('input'));}});
  box.append(list,plus);
  /** Repeat the previous maximum to reduce typing on a report card. */
  function add(m,focus){
   const line=dom('div',null,{class:'history-mark'});list.append(line);
   const subject=field(line,'Subject or exam',m.subject,{type:'text',maxlength:100,required:true,pattern:'.*\\S.*'});
   const score=field(line,'Marks',m.score,{step:'0.01',required:true});
   const maximum=field(line,'Out of',m.maximum??list.children[list.children.length-2]?.querySelectorAll('input')[2]?.value??100,{step:'0.01',min:'0.01',max:9999999999.99,required:true});
   const sync=()=>{score.max=maximum.value;};
   maximum.addEventListener('input',sync);sync();
   rows.set(line,()=>({subject:subject.value.trim(),score:+score.value,maximum:+maximum.value}));
   line.append(actionButton({label:'Remove',onClick:()=>{rows.delete(line);line.remove();form.dispatchEvent(new Event('input'));plus.disabled=false;plus.focus();}}));
   plus.disabled=rows.size>=200;
   if(focus)subject.focus();
  }
  for(const m of data.marks||[])add(m,false);
  readers.marks=()=>Array.from(rows.values(),read=>read());
 }
 const save=actionButton({label:'Save history',variant:'primary'});save.type='submit';
 const csv=actionButton({label:'Export saved CSV',onClick:()=>download(saved,labels)});
 csv.hidden=!saved.revision;
 const actions=dom('div',null,{class:'setup-form-actions'});actions.append(save,csv);form.append(actions,status);
 const posting=dom('section',null,{'aria-label':'Opening balance'});
 root.append(posting);
 let baseline=snapshot();
 /** Preview the corrected total and preserve allocations on partially paid openings. */
 function correct(carry){
  const balance=saved.data.balance;
  const editor=dom('form',null,{class:'school-history','aria-label':'Correct opening balance'});
  const paid=Number(carry.paid||0);
  editor.append(dom('p','Current charge '+balance.currency+' '+balance.amount.toFixed(2)+' · Paid '+balance.currency+' '+paid.toFixed(2)));
  editor.append(dom('p',paid?'Enter the new total including payments already made. Existing receipts stay unchanged.':'Enter the full corrected amount. Zero removes the charge.'));
  const amount=field(editor,'Corrected amount ('+balance.currency+')',balance.amount.toFixed(2),{step:'0.01',min:0,max:100000000,required:true});
  const reason=field(editor,'Correction reason','',{type:'text',maxlength:500,required:true,pattern:'.*\\S.*'});
  const status=dom('p','',{role:'status'}),confirm=actionButton({label:'Confirm correction',variant:'primary'});
  confirm.type='submit';
  const update=()=>{
   track(editor,amount.value!==balance.amount.toFixed(2)||!!reason.value);
   confirm.disabled=!amount.validity.valid||+amount.value===balance.amount||!reason.value.trim();
   if(paid&&amount.validity.valid&&Number(amount.value)<paid){
    status.textContent='New credit: '+balance.currency+' '+(paid-Number(amount.value)).toFixed(2)+'. No money is returned automatically. Finance can apply credit to another fee or record a refund in the fee statement.';
    return;
   }
   if(paid&&amount.validity.valid&&Number(amount.value)!==balance.amount){
    const cents=Math.round(Number(amount.value)*100)-Math.round(paid*100);
    status.textContent='New outstanding balance: '+balance.currency+' '+(cents/100).toFixed(2)+(cents?' · Due '+carry.due:' · Paid in full');
    return;
   }
   status.textContent=!amount.validity.valid?'Enter a valid amount.':+amount.value===balance.amount?'Enter a different amount.':+amount.value===0?'No replacement will be issued.':'Replacement charge: '+balance.currency+' '+Number(amount.value).toFixed(2)+' · Due '+carry.due;
  };
  editor.addEventListener('input',update);update();
  editor.append(status,confirm,actionButton({label:'Cancel',onClick:showPosting}));
  form.inert=true;posting.replaceChildren(editor);amount.focus();
  editor.addEventListener('submit',async event=>{
   event.preventDefault();
   if(confirm.disabled||editor.inert)return;
   editor.inert=form.inert=true;
   try{
    saved=await request({action:'correct',charge:carry.charge,revision:saved.revision,paid:carry.paid,amount:+amount.value,reason:reason.value.trim()});
    balanceFields[0].value=saved.data.balance.amount.toFixed(2);baseline=snapshot();
    showPosting();
    posting.prepend(dom('p','Opening balance corrected.',{role:'status'}));
   }catch(error){
    if(error.status===412){
     status.textContent='The balance or payments changed. Reopen the record to review the new totals.';
     confirm.disabled=true;
     return;
    }
    status.textContent=error.status===409?'Check payments, matching charges and the current billable enrolment. Reopen this record before retrying.':'Could not confirm the correction. Reopen the record to check the latest balance.';
   }finally{editor.inert=false;form.inert=editor.isConnected;}
  });
 }
 /** Only offer posting from the last saved revision, never unsaved amounts. */
 function showPosting(){
  form.inert=false;
  posting.replaceChildren();
  const {carry}=saved;
  if(!carry)return;
  if(carry.posted){
   for(const input of balanceFields)input.readOnly=true;
   const note=carry.removed?'Opening balance corrected to zero. No replacement charge was created.':carry.cancelled?'Opening charge cancelled. Review the balance before making a correction.':'Balance already carried forward. Review the charge in Fees and payments.';
   posting.append(dom('p',note,{role:'status'}));
   if(carry.paid){
    const currency=saved.data.balance.currency;
    const remaining=Number(carry.total)-Number(carry.paid);
    posting.append(dom('p','Paid '+currency+' '+carry.paid+(remaining<0?' · Credit ':' · Outstanding ')+currency+' '+Math.abs(remaining).toFixed(2),{class:'note'}));
   }
   if(carry.charge)posting.append(actionButton({label:'Correct opening balance',onClick:()=>correct(carry)}));
   return;
  }
  if(carry.reason){posting.append(dom('p',carry.reason,{class:'note'}));return;}
  const balance=saved.data.balance,total=balance.currency+' '+balance.amount.toFixed(2);
  const review=actionButton({label:'Carry forward '+total,onClick:()=>{
   const confirm=dom('form',null,{class:'school-history','aria-label':'Confirm opening charge'});
   confirm.append(dom('p','Create one charge of '+total+' for '+(labels.student_id||'this student')+' in '+carry.label+'? Check that this amount has not already been billed.'));
   const due=field(confirm,'Due date',carry.today,{type:'date',min:carry.today,max:carry.end,required:true});
   confirm.addEventListener('input',()=>track(confirm,due.value!==carry.today));
   const submit=actionButton({label:'Confirm opening charge',variant:'primary'});submit.type='submit';
   const message=dom('p','',{role:'status'});
   confirm.append(submit,actionButton({label:'Cancel',onClick:showPosting}),message);
   form.inert=true;posting.replaceChildren(confirm);due.focus();
   confirm.addEventListener('submit',async event=>{
    event.preventDefault();
    if(confirm.inert)return;
    confirm.inert=form.inert=true;
    try{
     saved=await request({action:'carry',revision:saved.revision,target:carry.target,due_on:due.value});
     showPosting();
    }catch{
     message.textContent='Could not confirm the charge. Reopen this record to check the current balance before retrying.';
    }finally{confirm.inert=false;form.inert=confirm.isConnected;}
   });
  }});
  posting.append(review);
 }
 showPosting();
 form.addEventListener('input',()=>{
  const dirty=snapshot()!==baseline;
  track(form,dirty);
  if(dirty){posting.replaceChildren();status.textContent='Unsaved changes';}
  else{status.textContent='';showPosting();}
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const values=Object.fromEntries(Object.entries(readers).map(([key,read])=>[key,read()]));
  if(new Set(values.marks?.map(m=>m.subject.toLowerCase())).size<(values.marks?.length||0)){status.textContent='Use distinct subject or exam names for each row.';return;}
  if(!saved.revision&&!values.marks?.length&&!values.attendance&&!values.balance){status.textContent='Enter at least one record first.';return;}
  form.inert=true;status.textContent='Saving…';
  try{
   saved=await request({revision:saved.revision,data:values});
   baseline=snapshot();track(form,false);csv.hidden=false;status.textContent='School history saved.';showPosting();
  }catch(error){
   status.textContent=error.status===412?'This record changed. Reopen the enrolment to review the latest figures.':'Could not confirm the save. Check the figures and try again.';
  }finally{form.inert=false;}
 });
}

/** Leave a dirty history editor only by explicit choice. Session disposal always wins. */
export function canLeaveHistory(root){
 const draft=root.querySelector('[data-unsaved-history]');
 if(!draft)return true;
 if(!window.confirm('Discard unsaved school history changes? Cancel to stay and save your work.'))return false;
 draft.removeAttribute('data-unsaved-history');
 return true;
}
