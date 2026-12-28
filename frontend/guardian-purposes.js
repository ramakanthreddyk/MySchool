import {notify} from './ui-feedback.js';
import {dom as make,pageHeader,formField,emptyState} from './ui.js';
const labels={academic:'Academic information',attendance:'Attendance',communication:'School communications',documents:'Published documents',care_summary:'Approved care summaries'};
export function mountGuardianPurposes({root,client,tenantId,linkId,isCurrent,onSessionEnded,onAccessLost}){
 let disposed=false,busy=false,context=null,attempt=null;
 const controller=new AbortController(),current=()=>!disposed&&isCurrent();
 const status=make('p',null,{role:'status','aria-live':'polite'}),refresh=make('button','Reload family access',{type:'button'}),form=make('form',null,{'aria-label':'Grant family access'}),account=make('select',null,{required:'required','aria-label':'Verified family account'}),choices=make('fieldset'),reason=make('textarea',null,{required:'required',maxLength:'1000','aria-label':'Family access reason'}),submit=make('button','Grant selected access',{type:'submit'}),retry=make('button','Retry the same access request',{type:'button'}),list=make('div');
 retry.hidden=true;
 let hasSelectedAccount=false;
 // A draft for one family member must not preselect another member's access.
 account.addEventListener('change',()=>{
  if(hasSelectedAccount){
   for(const input of choices.querySelectorAll('input'))input.checked=false;
   reason.value='';
  }
  hasSelectedAccount=!!account.value;
 });
 form.append(formField('Verified family account',account),choices,formField('Reason',reason),submit);root.append(pageHeader({title:'Family access',level:4}),make('p','Access applies only to this child and the selected purposes. Consent and payment authority are managed separately.',{class:'note'}),refresh,form,retry,status,list);
 const observer=new MutationObserver(()=>{if(!root.isConnected||!isCurrent())dispose();});observer.observe(document.body,{subtree:true,childList:true});
 function dispose(){if(disposed)return;disposed=true;controller.abort();observer.disconnect();attempt=context=null;reason.value='';account.replaceChildren();choices.replaceChildren();list.replaceChildren();status.textContent='';root.replaceChildren();}
 function lock(value){for(const el of root.querySelectorAll('input,select,textarea,button'))el.disabled=value;retry.disabled=false;}
 function failure(error){
  if(!current())return;
  if(error.status===401){dispose();onSessionEnded();return;}
  if([403,404].includes(error.status)||error.code==='SOURCE_CHANGED'){dispose();onAccessLost();return;}
  if([400,409,412,422].includes(error.status)&&error.code!=='RETRY_REQUIRED'){attempt=null;lock(true);refresh.disabled=false;status.textContent=error.status===412?'This access record changed. Reload family access before continuing.':'The request was not applied. Reload family access and review your choices.';return;}
  lock(true);retry.hidden=false;status.textContent='The result could not be confirmed. Retry the same request to confirm it.';
 }
 async function load(){
  if(busy||attempt||!current())return;busy=true;lock(true);status.textContent='';list.replaceChildren();
  const selected=[...choices.querySelectorAll('input:checked')].map(x=>x.value),chosen=account.value;
  try{
   const result=await client.guardianPurposeContext(tenantId,linkId,{signal:controller.signal});if(!current())return;context=result;
   account.replaceChildren(make('option','Choose a verified account',{value:''}));
   for(const a of result.accounts)account.append(make('option',a.account_label||'Verified account',{value:a.binding_id}));
   const sameAccount=!!chosen&&result.can_grant&&result.accounts.some(a=>a.binding_id===chosen);
   if(sameAccount)account.value=chosen;
   else if(chosen)reason.value='';
   hasSelectedAccount=!!account.value;
   choices.replaceChildren(make('legend','Allowed purposes'));
   for(const purpose of result.allowed_purposes){const label=make('label',labels[purpose]||'Approved purpose'),input=make('input',null,{type:'checkbox',value:purpose});input.checked=sameAccount&&selected.includes(purpose);label.prepend(input);choices.append(label);}
   for(const grant of result.grants){const item=make('section',null,{'aria-label':'Family access grant'});item.append(make('p',grant.account_label||'Verified account'),make('p',grant.purposes.map(p=>labels[p]||'Approved purpose').join(', ')),make('p',grant.revoked?'Revoked':grant.effective_to?'Access ends '+new Date(grant.effective_to).toLocaleString():'Access is subject to review'));
    if(!grant.revoked&&result.can_revoke){const revoke=make('button','Revoke this family access',{type:'button',class:'ui-action--danger'});revoke.addEventListener('click',()=>{if(busy||attempt||!current()||!reason.reportValidity())return;attempt={kind:'revoke',id:grant.id,body:{reason:reason.value},etag:'"'+grant.version+'"',key:crypto.randomUUID()};run();});item.append(revoke);}list.append(item);
   }
   if(!result.grants.length)list.append(emptyState({title:'No family access grants',description:'Approved purpose grants for this child will appear here.',level:5}));
   lock(false);submit.disabled=!result.can_grant||!result.accounts.length;account.disabled=!result.can_grant;for(const input of choices.querySelectorAll('input'))input.disabled=!result.can_grant;
   status.textContent=result.accounts.length?'':'No currently verified accounts are eligible for a new grant.';
  }catch(e){if(current()){context=null;account.replaceChildren();choices.replaceChildren();list.replaceChildren();if([401,403,404].includes(e.status))failure(e);else{lock(true);refresh.disabled=false;status.textContent='Family access could not be loaded. Please reload.';}}}
  finally{if(current())busy=false;}
 }
 async function run(){
  if(busy||!attempt||!current())return;busy=true;lock(true);retry.hidden=true;status.textContent='';
  try{
   const a=attempt;
   if(a.kind==='grant')await client.grantGuardianPurposes(tenantId,a.body,{key:a.key,signal:controller.signal});
   else await client.revokeGuardianPurposes(tenantId,a.id,a.body,{key:a.key,etag:a.etag,signal:controller.signal});
   if(!current())return;
   attempt=null;reason.value='';account.value='';busy=false;
   await load();if(current())notify('Family access updated.');
  }
  catch(e){failure(e);}finally{if(current())busy=false;}
 }
 form.addEventListener('submit',e=>{e.preventDefault();if(busy||attempt||!context?.can_grant||!current()||!form.reportValidity())return;
  const target=context.accounts.find(a=>a.binding_id===account.value),purposes=[...choices.querySelectorAll('input:checked')].map(el=>el.value);
  if(!target||!purposes.length){status.textContent='Choose a verified account and at least one purpose.';return;}
  attempt={kind:'grant',body:{reason:reason.value,guardian_link_id:linkId,guardian_binding_id:target.binding_id,guardian_binding_version:target.version,guardian_link_version:context.guardian_link_version,purposes},key:crypto.randomUUID()};run();
 });
 refresh.addEventListener('click',load);retry.addEventListener('click',run);load();return dispose;
}
