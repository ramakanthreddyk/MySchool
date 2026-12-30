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
export async function mountSchoolHistory(root,request,row,labels,current,confirmed,draft,pending){
 let saved;
 try{saved=confirmed??await request();}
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
 const data=draft??saved.data,readers={};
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
   const id=m.id??crypto.randomUUID();
   rows.set(line,()=>({id,subject:subject.value.trim(),score:+score.value,maximum:+maximum.value}));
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
 let baseline=draft?null:snapshot();
 /** A failed financial write may have committed. Re-read authority and totals without replaying it. */
 async function checkOpening(attempt){
  if(!current())return;
  const notice=dom('p','Checking the current balance and your access…',{role:'status'});
  root.replaceChildren(notice);
  try{
   const latest=await request(undefined,attempt?attempt.revision+1:undefined);
   if(!current())return;
   await mountSchoolHistory(root,request,row,labels,current,latest);
   if(!current())return;
   const proof=latest.verified_correction,balance=latest.data.balance;
   const confirmed=attempt&&balance&&proof?.id===attempt.id&&proof.revision===attempt.revision+1&&
    proof.amount===attempt.amount&&proof.currency===balance.currency;
   if(confirmed){
    const original=proof.currency+' '+proof.amount.toFixed(2);
    const currentAmount=balance.currency+' '+balance.amount.toFixed(2);
    if(latest.carry?.cancelled){
     notice.textContent='Your correction to '+original+' was saved. The opening charge is now cancelled and does not count towards the amount due.';
    }else if(latest.carry?.removed){
     notice.textContent='Your correction to '+original+' was saved. There is no active opening charge.';
    }else if(!latest.carry?.charge){
     notice.textContent='Your correction to '+original+' was saved. Check the current charge status with a finance administrator.';
    }else notice.textContent=balance.amount===proof.amount?
     'Correction confirmed. The saved opening balance is '+currentAmount+'. No further action is needed.':
     'Your correction to '+original+' was saved. A later correction changed the opening balance to '+currentAmount+'. Review the current figures below.';
   }else notice.textContent=Object.hasOwn(latest.data,'balance')?
    'The previous request could not be confirmed. Review the latest balance and available actions before continuing.':
    'You no longer have access to opening balances. Other permitted history remains available.';
   notice.tabIndex=-1;root.prepend(notice);notice.focus();
  }catch(problem){
   if(accessLost(problem))return;
   notice.textContent='Could not verify the latest balance. Check it before making another change.';
   const retry=actionButton({label:'Retry balance check',onClick:()=>checkOpening(attempt)});
   root.append(retry);retry.focus();
  }
 }
 /** Preview the corrected total and preserve allocations on partially paid openings. */
 function correct(carry){
  const balance=saved.data.balance;
  const editor=dom('form',null,{class:'school-history','aria-label':'Correct opening balance'});
  const paid=Number(carry.paid||0);
  editor.append(dom('p',(carry.cancelled?'Cancelled charge ':'Current charge ')+balance.currency+' '+balance.amount.toFixed(2)+' · Paid '+balance.currency+' '+paid.toFixed(2)));
  editor.append(dom('p',carry.cancelled?'A new non-zero amount creates a replacement charge. Enter zero to close the balance.':paid?'Enter the new total including payments already made. Existing receipts stay unchanged.':'Enter the full corrected amount. Zero removes the charge.'));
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
   const attempt={id:crypto.randomUUID(),revision:saved.revision,amount:+amount.value};
   editor.inert=form.inert=true;
   try{
    saved=await request({action:'correct',correction_id:attempt.id,charge:carry.charge,revision:attempt.revision,paid:carry.paid,amount:attempt.amount,reason:reason.value.trim()});
    if(!current())return;
    await mountSchoolHistory(root,request,row,labels,current,saved);
    if(!current())return;
    const posting=root.querySelector('[aria-label="Opening balance"]');
    posting.prepend(dom('p','Opening balance corrected.',{role:'status'}));
   }catch(error){
    if(!accessLost(error))await checkOpening(attempt);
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
   confirm.append(submit,actionButton({label:'Cancel',onClick:showPosting}));
   form.inert=true;posting.replaceChildren(confirm);due.focus();
   confirm.addEventListener('submit',async event=>{
    event.preventDefault();
    if(confirm.inert)return;
    confirm.inert=form.inert=true;
    try{
     saved=await request({action:'carry',revision:saved.revision,target:carry.target,due_on:due.value});
     if(current())await mountSchoolHistory(root,request,row,labels,current,saved);
    }catch(error){
     if(!accessLost(error))await checkOpening();
    }finally{confirm.inert=false;form.inert=confirm.isConnected;}
   });
  }});
  posting.append(review);
 }
 showPosting();
 if(draft){
  posting.replaceChildren();track(form,true);status.textContent='Reviewed corrections retained. Save to compare with the latest history.';save.focus();
 }
 form.addEventListener('input',()=>{
  const dirty=snapshot()!==baseline;
  track(form,dirty);
  if(dirty){posting.replaceChildren();status.textContent='Unsaved changes';}
  else{status.textContent='';showPosting();}
 });
 /** Compare independent subjects and paired figures against the revision the admin saw. */
 function review(latest,mine,previous=saved){
  const panel=dom('form',null,{'aria-label':'Review history changes',class:'school-history'});
  const heading=dom('h3',previous===saved?'Another admin changed this history':'History changed again. Review your retained corrections.',{tabindex:'-1'});
  panel.append(heading,dom('p','Independent edits are combined below. Choose which figures to save where both edits differ.'));
  const choices=[];
  /** Resolve a single change only after an explicit review. */
  function compare(label,base,local,remote,format,locked=false){
   const removal=label==='Marks'&&base&&(local==null||remote==null);
   const show=value=>value==null?(removal?'Removed':'Blank'):format(value);
   const [before,a,b]=[base,local,remote].map(show);
   if(a===b)return ()=>remote;
   if(locked||a===before||b===before){
    const useLatest=locked||a===before;
    if(removal)label+=' · '+before;
    panel.append(dom('p',label+' · '+(useLatest?'Latest '+b:'Yours '+a)+(locked?' · Already posted. Use balance correction to change it.':'')));
    return ()=>useLatest?remote:local;
   }
   const field=dom('label',label+' · Previously '+before);
   const select=dom('select',null,{required:''});
   if(removal){
    field.append(dom('p',local?'Another admin removed this result while you edited it.':'You removed this result while another admin edited it.'));
    select.append(new Option('Choose what to keep',''),new Option('Keep edited result · '+(local?a:b),local?'mine':'latest'),
     new Option('Remove result · '+base.subject,local?'latest':'mine'));
   }else select.append(new Option('Choose figures',''),new Option('Mine · '+a,'mine'),new Option('Latest · '+b,'latest'));
   field.append(select);panel.append(field);
   return ()=>select.value==='mine'?local:remote;
  }
  for(const key of Object.keys(latest.data)){
   if(!(key in mine))continue;
   const versions=[previous.data[key],mine[key],latest.data[key]];
   if(key==='marks'){
    // Match by result identity even when several subjects swap names or disappear.
    const sets=versions.map(list=>new Map((list||[]).map(m=>[m.id,m])));
    const ids=new Set((previous===saved?sets:[sets[1],sets[0],sets[2]]).flatMap(set=>[...set.keys()]));
    const format=m=>m.subject+' '+m.score+'/'+m.maximum;
    const rows=Array.from(ids,id=>{
     const [base,local,remote]=sets.map(set=>set.get(id));
     // A name correction and an independent score change can coexist. Keep score and maximum paired.
     if(base&&local&&remote){
      const sameScore=m=>m.score===base.score&&m.maximum===base.maximum;
      const nameOnly=m=>m.subject!==base.subject&&sameScore(m);
      const scoreOnly=m=>m.subject===base.subject&&!sameScore(m);
      if((nameOnly(local)&&scoreOnly(remote))||(nameOnly(remote)&&scoreOnly(local))){
       const combined=nameOnly(local)?{...remote,subject:local.subject}:{...local,subject:remote.subject};
       panel.append(dom('p','Combined result · '+format(combined)));
       return ()=>combined;
      }
     }
     return compare('Marks',base,local,remote,format);
    });
    choices.push(()=>[key,rows.map(read=>read()).filter(Boolean)]);
   }else{
    const read=key==='attendance'?compare('Attendance',...versions,a=>a.present+'/'+a.held):
     compare('Closing balance',...versions,b=>b.currency+' '+b.amount,latest.carry?.posted);
    choices.push(()=>[key,read()]);
   }
  }
  const apply=actionButton({label:'Save reviewed changes',variant:'primary'});apply.type='submit';
  let interruptedDraft=null;
  const cancel=actionButton({label:'Return to editing',onClick:()=>{
   if(interruptedDraft)return mountSchoolHistory(root,request,row,labels,current,latest,interruptedDraft);
   if(previous!==saved)return mountSchoolHistory(root,request,row,labels,current,previous,mine);
   panel.remove();form.inert=false;status.textContent='Unsaved changes';save.focus();
  }});
  const result=dom('p','',{role:'status'});
  const conflicts=dom('div'),fixes=new Map();
  panel.append(conflicts,apply,cancel,result);
  /** Preserve corrections by row while the admin resolves other duplicate names. */
  function resolveNames(marks){
   const resolved=marks.flatMap(mark=>{
    const fix=fixes.get(mark.id);
    if(!fix)return [mark];
    return fix.action.value==='remove'?[]:[{...mark,subject:fix.input.value.trim()}];
   });
   const names=resolved.map(m=>m.subject.toLowerCase());
   const duplicates=resolved.filter((m,i)=>names.indexOf(names[i])!==names.lastIndexOf(names[i]));
   if(!duplicates.length)return resolved;
   result.textContent='Each result needs a distinct subject name. Rename one or remove a duplicate.';
   for(const mark of duplicates){
    if(fixes.has(mark.id))continue;
    const original=previous.data.marks?.find(m=>m.id===mark.id);
    const source=original?'Previously '+original.subject:mine.marks.some(m=>m.id===mark.id)?'Your new result':'Other admin’s new result';
    const box=group(conflicts,source+' · '+mark.score+'/'+mark.maximum);
    const label=dom('label','Duplicate result'),action=dom('select');
    action.append(new Option('Keep and review name','keep'),new Option('Remove this result','remove'));
    label.append(action);box.append(label);
    const input=field(box,'Subject name',mark.subject,{type:'text',maxlength:100,required:true,pattern:'.*\\S.*'});
    action.addEventListener('change',()=>{input.disabled=action.value==='remove';});
    fixes.set(mark.id,{input,action,box,source:marks.find(row=>row.id===mark.id)});
   }
   fixes.get(duplicates[0].id).input.focus();
   return null;
  }
  // Changing the chosen version invalidates any name or removal tied to that version.
  panel.addEventListener('change',event=>{
   if(event.target.tagName==='SELECT'&&!conflicts.contains(event.target)){
    const selected=Object.fromEntries(choices.map(read=>read())).marks||[];
    for(const [id,fix] of fixes)if(!selected.includes(fix.source)){
     fix.box.remove();fixes.delete(id);
    }
   }
  });
  panel.addEventListener('submit',async event=>{
   event.preventDefault();
   if(panel.inert)return;
   const data=Object.fromEntries(choices.map(read=>read()));
   if(data.marks){
    data.marks=resolveNames(data.marks);
    if(!data.marks)return;
   }
   panel.inert=true;
   try{
    if(data.marks?.length>200){
     result.textContent='The combined report has '+data.marks.length+' subjects. Return to editing and reduce it to 200 or fewer before saving.';return;
    }
    if(interruptedDraft){
     interruptedDraft=data;
     await refreshReview(data,latest);return;
    }
    const updated=await request({revision:latest.revision,data});
    if(!current())return;
    await mountSchoolHistory(root,request,row,labels,current,updated);
    const message=root.querySelector('[role=status]');
    if(message){message.textContent='School history saved.';message.tabIndex=-1;message.focus();}
   }catch(error){
    if(accessLost(error))return;
    if(error.status===422&&!interruptedDraft){await checkRejected(data,latest);return;}
    if(!interruptedDraft&&[409,412].includes(error.status)){
     interruptedDraft=data;
     try{await refreshReview(data,latest);return;}
     catch(problem){if(accessLost(problem))return;}
    }
    if(interruptedDraft){
     result.textContent='Could not load the newest history. Your corrections are still here.';
     apply.querySelector('span').textContent='Retry comparison';
    }else result.textContent='Could not confirm the save. Check your figures and try again.';
   }finally{panel.inert=false;}
  });
  posting.replaceChildren(panel);heading.focus();
 }
 /** Reconcile the submitted draft against the revision it was reviewed against. Never auto-save. */
 async function refreshReview(values,previous,rejected=false){
  const latest=await request();
  if(!current())return;
  if(Object.keys(values).some(key=>!(key in latest.data))){
   // Rebuild the entire editor, including the hidden form and saved CSV, from permitted fields only.
   const permitted=record=>Object.fromEntries(Object.entries(record).filter(([key])=>Object.hasOwn(latest.data,key)));
   const remaining=permitted(values);
   if(!Object.keys(remaining).length){
    await mountSchoolHistory(root,request,row,labels,current,latest);
   }else{
    const base={year:latest.year,revision:previous.revision,data:permitted(previous.data),
     carry:Object.hasOwn(remaining,'balance')?previous.carry:null};
    await mountSchoolHistory(root,request,row,labels,current,base,remaining,latest);
   }
   if(current())root.prepend(dom('p','Permissions changed. Restricted figures were removed. Review the remaining fields.',{role:'alert'}));
   return;
  }
  if(rejected){
   const compareAgain=latest.revision!==previous.revision;
   await mountSchoolHistory(root,request,row,labels,current,previous,values,compareAgain?latest:null);
   if(current()&&!compareAgain)root.prepend(dom('p','Check the figures before saving again.',{role:'alert'}));
   return;
  }
  track(form,true);status.textContent='Review changes before saving.';
  review(latest,values,previous);
 }
 /** A rejected field can mean the school revoked one permission. Hide stale figures until verified. */
 async function checkRejected(values,previous){
  if(!current())return;
  const message=dom('p','Checking history access…',{role:'status'});
  track(message,true);root.replaceChildren(message);
  try{await refreshReview(values,previous,true);}
  catch(error){
   if(accessLost(error))return;
   message.textContent='Could not verify access to this history.';
   const retry=actionButton({label:'Retry access check',onClick:()=>checkRejected(values,previous)});
   root.append(retry);retry.focus();
  }
 }
 /** Remove stale private figures if access is withdrawn. */
 function accessLost(error){
  if(!current())return true;
  if(![401,403,404].includes(error.status))return false;
  root.replaceChildren(dom('p','This history is no longer available.',{role:'alert'}));return true;
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const values=Object.fromEntries(Object.entries(readers).map(([key,read])=>[key,read()]));
  const names=values.marks?.map(m=>m.subject.toLowerCase())||[];
  const duplicate=names.findIndex((name,i)=>names.indexOf(name)!==i);
  if(duplicate!==-1){
   status.textContent='This subject appears twice. Use distinct names for each subject or exam.';
   form.querySelectorAll('.history-mark input[type=text]')[duplicate].focus();return;
  }
  if(!saved.revision&&!values.marks?.length&&!values.attendance&&!values.balance){status.textContent='Enter at least one record first.';return;}
  form.inert=true;status.textContent='Saving…';
  try{
   saved=await request({revision:saved.revision,data:values});
   baseline=snapshot();track(form,false);csv.hidden=false;status.textContent='School history saved.';showPosting();
  }catch(error){
   if(accessLost(error))return;
   if(error.status===422){await checkRejected(values,saved);return;}
   if([409,412].includes(error.status)){
    try{
     await refreshReview(values,saved);return;
    }catch(problem){if(accessLost(problem))return;}
   }
   status.textContent='Could not confirm the save. Check the figures and try again.';
  }finally{form.inert=!!posting.querySelector('[aria-label="Review history changes"]');}
 });
 if(pending){
  form.inert=true;
  status.textContent='Review changes before saving.';
  review(pending,draft);
 }
}

/** Leave a dirty history editor only by explicit choice. Session disposal always wins. */
export function canLeaveHistory(root){
 const draft=root.querySelector('[data-unsaved-history]');
 if(!draft)return true;
 if(!window.confirm('Discard unsaved school history changes? Cancel to stay and save your work.'))return false;
 draft.removeAttribute('data-unsaved-history');
 return true;
}
