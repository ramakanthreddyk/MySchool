import {dom as element,pageHeader,formField} from './ui.js';

/** Render the scoped Parent account choice and explicit Admin decision. */
export function mountAdminParentRelationship({root,client,tenantId,link,isCurrent,onChanged,onSessionEnded,onAccessLost}){
 const controller=new AbortController();let disposed=false;
 const current=()=>!disposed&&isCurrent();
 /** Stop pending reads and remove private account choices. */
 function dispose(){disposed=true;controller.abort();root.replaceChildren();}
 /** Show a safe form error without exposing account identifiers. */
 function failed(error,status){
  if(!current())return;
  if(error.status===401){dispose();onSessionEnded();return;}
  if([403,404].includes(error.status)){dispose();onAccessLost();return;}
  status.textContent=error.status===412?'This relationship changed. Reopen it before deciding.':error.status===409?'This relationship is already approved or has changed. Reopen it.':'The relationship details could not be loaded. Reopen the record to try again.';
 }
 /** Keep the visible decision fixed while its outcome is uncertain so retry sends the same request. */
 function bindDecision(form,{decision,version,body,submit,status}){
  const fields=[...form.elements].filter(control=>control!==submit),label=submit.textContent;
  let attempt=null;
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(!current()||submit.disabled||!form.reportValidity())return;
   attempt??={body:body(),key:crypto.randomUUID()};
   for(const field of fields)field.disabled=true;
   submit.disabled=true;status.textContent='Submitting decision…';
   try{
    await client.decideAdminParent(tenantId,link.id,decision,attempt.body,{etag:'"'+version+'"',key:attempt.key,signal:controller.signal});
   }catch(error){
    if(!current())return;
    if([400,422].includes(error.status)){
     attempt=null;
     for(const field of fields)field.disabled=false;
     submit.disabled=false;submit.textContent=label;
     status.textContent='Check the reason and the other details before resubmitting.';
    }else if([401,403,404,409,412].includes(error.status)){
     failed(error,status);
    }else{
     submit.disabled=false;submit.textContent='Retry the same decision';
     status.textContent='The outcome could not be confirmed. Retry to check the original decision.';
    }
    return;
   }
   if(current())onChanged();
  });
 }
 /** Build the decision form after server-side candidate filtering. */
 function render(context){
  if(!current())return;root.replaceChildren();
  root.append(pageHeader({title:'Parent–Student relationship',level:4}));
  const approval=context.approval;
  if(approval?.status==='active'){
   root.append(element('p','Confirmed by an Organisation Admin. Parent access is active.',{role:'status'}));
   const form=element('form',null,{'aria-label':'Revoke Parent–Student relationship'}),reason=element('input',null,{type:'text',required:'required',maxLength:'1000','aria-label':'Reason for revocation'}),confirm=element('input',null,{type:'checkbox',required:'required'}),status=element('p',null,{role:'status'}),submit=element('button','Revoke relationship',{type:'submit',class:'ui-action--danger'});
   const confirmation=element('label','I confirm this Parent must no longer see this Student');confirmation.prepend(confirm);
   form.append(formField('Reason for revocation',reason),confirmation,submit,status);root.append(form);
   bindDecision(form,{decision:'revoke',version:approval.version,body:()=>({confirm:true,reason:reason.value.trim()}),submit,status});
   return;
  }
  if(link.status!=='pending'){root.append(element('p','This relationship uses the independent review workflow.'));return;}
  if(!context.candidates?.length){root.append(element('p','Create a Parent login for this guardian and school before confirming the relationship.',{role:'status'}));return;}
  const form=element('form',null,{'aria-label':'Confirm Parent–Student relationship'}),select=element('select',null,{required:'required','aria-label':'Parent account'}),reason=element('input',null,{type:'text',required:'required',maxLength:'1000','aria-label':'Reason'}),confirm=element('input',null,{type:'checkbox',required:'required'}),status=element('p',null,{role:'status'}),submit=element('button','Confirm Parent–Student Relationship',{type:'submit'});
  select.append(element('option','Select Parent account',{value:''}));for(const candidate of context.candidates)select.append(element('option',candidate.account_label,{value:candidate.membership_id}));
  const confirmation=element('label','I confirm this Parent account belongs to this Student’s '+link.relationship);confirmation.prepend(confirm);
  form.append(formField('Parent account',select),element('p','Relationship: '+link.relationship+'. Review the Student and guardian above before confirming.'),formField('Reason',reason),confirmation,submit,status);root.append(form);
  bindDecision(form,{decision:'confirm',version:link.version,body:()=>({parent_membership_id:select.value,confirm:true,reason:reason.value.trim()}),submit,status});
 }
 client.adminParentContext(tenantId,link.id,{signal:controller.signal}).then(render).catch(error=>{if(!current())return;const status=element('p',null,{role:'status'});root.append(status);failed(error,status);});
 return dispose;
}
