import {notify} from './ui-feedback.js';
import {dom as make,pageHeader,formField,passwordField,configureUsernameField} from './ui.js';

/** Issue a school-scoped Parent login for the viewed guardian without granting child data. */
export function mountParentLogin({root,client,tenantId,guardian,schools,isCurrent,onSessionEnded,onAccessLost}){
 let disposed=false,busy=false,attempt=null;
 const controller=new AbortController(),form=make('form',null,{'aria-label':'Create Parent login'}),status=make('p',null,{role:'status','aria-live':'polite'});
 const school=make('select',null,{required:'required'}),username=make('input',null,{required:'required',maxLength:'64',autocomplete:'off'}),temporary=passwordField('Temporary password',{name:'temporary_password',autocomplete:'new-password',minLength:15,maxLength:128});
 school.append(make('option','Choose school',{value:''}));for(const item of schools)school.append(make('option',item.name,{value:item.id}));
 configureUsernameField(username);
 const submit=make('button','Create Parent login',{type:'submit'}),retry=make('button','Retry the same Parent login',{type:'button'});retry.hidden=true;
 form.append(formField('School',school),formField('Parent username',username),temporary.field,submit,status);
 root.append(pageHeader({title:'Parent login',description:'Create a temporary login for this guardian. The Parent changes the password on first sign-in. Family access starts only after the guardian account and child relationship are verified.',level:4}),form,retry);
 /** Keep an uncertain request immutable until its original result is known. */
 function lock(){school.disabled=busy||!!attempt;username.disabled=busy||!!attempt;temporary.input.disabled=busy||!!attempt;submit.disabled=busy||!!attempt;retry.disabled=busy;}
 /** Clear password and private request state when this view closes. */
 function clear(){disposed=true;controller.abort();temporary.input.value='';if(attempt)attempt.body.temporary_password='';attempt=null;root.replaceChildren();}
 /** Issue through the generated client; child visibility still needs verified source authority. */
 async function run(){if(disposed||!isCurrent()||busy||!attempt)return;busy=true;lock();retry.hidden=true;
  try{await client.issueParentLocalAccount(tenantId,attempt.schoolId,attempt.body,{key:attempt.key,signal:controller.signal});if(disposed||!isCurrent())return;
   attempt.body.temporary_password='';attempt=null;temporary.input.value='';username.value='';status.textContent='Parent login created. Complete account binding and the verified child relationship before Family access is available.';notify('Parent login created.');
  }catch(error){if(disposed||!isCurrent())return;
   if(error.status===401){clear();onSessionEnded();return;}if(error.status===403){clear();onAccessLost();return;}
   if([404,409,422].includes(error.status)){attempt.body.temporary_password='';attempt=null;temporary.input.value='';status.textContent='The Parent login could not be created. Check the school, guardian and username.';}
   else{retry.hidden=false;status.textContent='Account creation could not be confirmed. Retry the same request.';}
  }finally{if(!disposed&&isCurrent()){busy=false;lock();}}
 }
 form.addEventListener('submit',event=>{event.preventDefault();if(disposed||!isCurrent()||attempt||!form.reportValidity())return;attempt={key:crypto.randomUUID(),schoolId:school.value,body:{guardian_id:guardian.id,username:username.value,display_name:guardian.legal_name||guardian.name||'Parent',temporary_password:temporary.input.value}};run();});
 retry.addEventListener('click',run);return clear;
}
