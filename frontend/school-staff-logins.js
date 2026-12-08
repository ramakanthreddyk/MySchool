import {notify} from './ui-feedback.js';
import {dom as make,pageHeader,formField,passwordField,configureUsernameField} from './ui.js';
/** Generate a strong temporary password using browser cryptographic randomness. */
function temporaryPassword(){
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789_-!';
 const bytes=crypto.getRandomValues(new Uint8Array(24));
 return 'Aa1!'+Array.from(bytes,byte=>alphabet[byte%alphabet.length]).join('');
}
/** Staff login issuance stays separate from reviewed school-role assignment. */
export function mountSchoolStaffLogins({root,client,tenantId,school,canResetPassword=false,isCurrent,onSessionEnded,onAccessLost}){
 let disposed=false,busy=false,attempt=null,resetBusy=false,resetAttempt=null,successUsername=null;const controller=new AbortController(),fields={},resetFields={};
 const form=make('form',null,{'aria-label':'Create staff login for '+school.name}),status=make('p','',{role:'status','aria-live':'polite'});
 root.classList.add('staff-login-workspace');
 root.append(pageHeader({title:'Staff logins · '+school.name,description:'Issue a temporary login or reset a password for a person already managed by this school. School roles remain explicit and are assigned separately.',level:3}));
 
 // Add collapsible workflow step indicator
 const details=make('details',null);
 const summary=make('summary','Workflow steps');
 const stepIndicator=make('div',null,{class:'workflow-step-indicator'});
 const step1=make('div',null,{class:'workflow-step complete'});step1.append(make('span','✓',{class:'badge badge--success'}),make('span','Step 1: Create staff login',{class:'workflow-label'}));
 const step2=make('div',null,{class:'workflow-step pending'});step2.append(make('span','2',{class:'badge badge--info'}),make('span','Step 2: Assign teacher role',{class:'workflow-label'}));
 const step3=make('div',null,{class:'workflow-step pending'});step3.append(make('span','3',{class:'badge badge--info'}),make('span','Step 3: Assign to classes',{class:'workflow-label'}));
 stepIndicator.append(step1,step2,step3);
 details.append(summary,stepIndicator);
 root.append(details);
 
 for(const [name,label,type,max]of [['display_name','Staff name','text',200],['username','Username','text',64],['temporary_password','Temporary password','password',128]]){
  if(type==='password'){const control=passwordField(label,{name,autocomplete:'new-password',maxLength:max,minLength:15,hint:'Generated securely. Show it when sharing it with the staff member.'});fields[name]=control.input;fields[name].value=temporaryPassword();form.append(control.field);}else{const input=make('input',null,{name,type,maxLength:String(max),required:'required',autocomplete:'off'});fields[name]=input;form.append(formField(label,input));}
 }
 fields.display_name.addEventListener('input',()=>{if(fields.username.dataset.edited==='true')return;const base=fields.display_name.value.trim().toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'.').replace(/^\\.|\\.$/g,'').slice(0,50);const suffix=crypto.getRandomValues(new Uint32Array(1))[0].toString(36).slice(0,4);fields.username.value=base?base+'.'+suffix:'';});
 fields.username.addEventListener('input',()=>{fields.username.dataset.edited='true';});
 const submit=make('button','Create staff login',{type:'submit'}),retry=make('button','Retry the same staff login',{type:'button'});retry.hidden=true;form.append(submit,status);
 const cards=make('div',null,{class:'staff-login-cards'}),createCard=make('section',null,{class:'staff-login-card','aria-labelledby':'staff-login-create-title'}),resetCard=make('section',null,{class:'staff-login-card','aria-labelledby':'staff-login-reset-title'});
 const createTitle=make('h4','Create a staff login',{id:'staff-login-create-title'});
 createCard.append(createTitle,make('p','Generate a temporary account. Share the temporary password securely; the person will replace it on first sign-in.',{class:'note'}),form,retry);
 cards.append(createCard,resetCard);root.append(cards);
 const resetForm=make('form',null,{'aria-label':'Reset staff password for '+school.name}),resetStatus=make('p','',{role:'status','aria-live':'polite'});
 for(const [name,label,type,max]of [['username','Staff username','text',64],['temporary_password','New temporary password','password',128]]){
  if(type==='password'){const control=passwordField(label,{name,autocomplete:'new-password',maxLength:max,minLength:15,hint:'Generated securely. Show it when sharing it with the staff member.'});resetFields[name]=control.input;resetFields[name].value=temporaryPassword();resetForm.append(control.field);}else{const input=make('input',null,{name,type,maxLength:String(max),required:'required',autocomplete:'username'});resetFields[name]=input;resetForm.append(formField(label,input));}
 }
 configureUsernameField(fields.username);configureUsernameField(resetFields.username);
 const resetSubmit=make('button','Reset staff password',{type:'submit'}),resetRetry=make('button','Retry the same password reset',{type:'button'});resetRetry.hidden=true;resetForm.append(resetSubmit,resetStatus);
 if(canResetPassword)resetCard.append(make('h4','Reset a staff password',{id:'staff-login-reset-title'}),make('p','Only a school-issued login that is still limited to this school can be reset. The new temporary password is required on first sign-in.',{class:'note'}),resetForm,resetRetry);
 else resetCard.append(make('h4','Password reset requires MFA',{id:'staff-login-reset-title'}),make('p','Staff password resets require a recently confirmed authenticator. Open Account settings, confirm your authenticator, then return here to reset a password.',{class:'note note--info'}));
 const current=()=>!disposed&&isCurrent();
 /** Keep displayed inputs consistent with any immutable unconfirmed request. */
 function lock(){for(const input of Object.values(fields))input.disabled=busy||!!attempt;submit.disabled=busy||!!attempt;for(const input of Object.values(resetFields))input.disabled=resetBusy||!!resetAttempt;resetSubmit.disabled=resetBusy||!!resetAttempt;}
 function clear(){disposed=true;controller.abort();for(const input of [...Object.values(fields),...Object.values(resetFields)])input.value='';for(const pending of [attempt,resetAttempt])if(pending)for(const key of Object.keys(pending.body))pending.body[key]='';attempt=null;resetAttempt=null;root.replaceChildren();}
 async function run(){if(!current()||busy||!attempt)return;busy=true;lock();retry.hidden=true;status.textContent='';
  try{const result=await client.issueSchoolLocalAccount(tenantId,school.id,attempt.body,{key:attempt.key,signal:controller.signal});if(!current())return;
   successUsername=attempt.body.username;const displayName=attempt.body.display_name;
   for(const key of Object.keys(attempt.body))attempt.body[key]='';attempt=null;for(const input of Object.values(fields))input.value='';
   
   // Show enhanced success confirmation
   const confirmPanel=make('div',null,{class:'success-confirmation'});
   // Build each panel before appending: dom(...).append() returns undefined, so nesting it inline drops the panel.
   const warning=make('div',null,{class:'warning-panel'});
   warning.append(
    make('h4','⚠ Important – No school access yet'),
    make('p','This login gives access to change the temporary password, but NO school permissions yet.'),
    make('p','The staff member must change the temporary password on first login.')
   );
   const steps=make('ol');
   steps.append(make('li','Wait for the staff member to replace the temporary password'),make('li','Open the Staff & roles tab'),make('li','Select the staff login and assign the intended role'));
   const nextStep=make('div',null,{class:'note-panel'});
   nextStep.append(make('h4','Next step: assign school access'),make('p','A login alone does not grant access. After password replacement:'),steps);
   confirmPanel.append(
    make('h3','✓ Staff login created',{class:'confirmation-title'}),
    make('p','Username: '+displayName+' ('+successUsername+')',{class:'confirmation-detail'}),
    warning,
    nextStep
   );
   createCard.insertBefore(confirmPanel,form.nextSibling);
   notify('Staff login created — assign a role after password replacement');status.textContent='Staff login created. Assign school access from the Staff & roles tab after the temporary password is replaced.';
  }catch(error){if(!current())return;if(error.status===401){clear();onSessionEnded();return;}if(error.status===403){clear();onAccessLost();return;}
   if(error.status===404){if(attempt)for(const key of Object.keys(attempt.body))attempt.body[key]='';attempt=null;fields.temporary_password.value='';status.textContent='The staff login could not be created for this school. Check that the school is active and your school access is current.';return;}
   if([409,422].includes(error.status)){if(attempt)for(const key of Object.keys(attempt.body))attempt.body[key]='';attempt=null;fields.temporary_password.value='';status.textContent='The staff login could not be created. Check the username and details before trying again.';return;}
   retry.hidden=false;status.textContent='Account creation could not be confirmed. Retry the same request to confirm its outcome.';
  }finally{if(current()){busy=false;lock();}}
 }
 form.addEventListener('submit',event=>{event.preventDefault();if(!current()||busy||attempt||!form.reportValidity())return;attempt={key:crypto.randomUUID(),body:Object.fromEntries(Object.entries(fields).map(([name,input])=>[name,input.value]))};run();});
 retry.addEventListener('click',run);
 async function runReset(){if(!current()||resetBusy||!resetAttempt)return;resetBusy=true;lock();resetRetry.hidden=true;resetStatus.textContent='';
  try{await client.resetSchoolLocalPassword(tenantId,school.id,resetAttempt.body,{key:resetAttempt.key,signal:controller.signal});if(!current())return;
   for(const key of Object.keys(resetAttempt.body))resetAttempt.body[key]='';resetAttempt=null;for(const input of Object.values(resetFields))input.value='';
   resetStatus.textContent='Password reset. Give the new temporary password privately. The staff member must change it on first sign-in.';
  }catch(error){if(!current())return;if(error.status===401){clear();onSessionEnded();return;}if(error.status===403){clear();onAccessLost();return;}
   if([404,409,422].includes(error.status)){if(resetAttempt)for(const key of Object.keys(resetAttempt.body))resetAttempt.body[key]='';resetAttempt=null;resetFields.temporary_password.value='';resetStatus.textContent='Reset was not accepted. Check the staff username, school and current access before trying again.';return;}
   resetRetry.hidden=false;resetStatus.textContent='Password reset could not be confirmed. Retry the same request to confirm its outcome.';
  }finally{if(current()){resetBusy=false;lock();}}
 }
 resetForm.addEventListener('submit',event=>{event.preventDefault();if(!current()||resetBusy||resetAttempt||!resetForm.reportValidity())return;resetAttempt={key:crypto.randomUUID(),body:Object.fromEntries(Object.entries(resetFields).map(([name,input])=>[name,input.value]))};runReset();});
 resetRetry.addEventListener('click',runReset);
 return clear;
}
