import {dom as element,pageHeader,formField} from './ui.js';

/** Render the scoped Parent account choice and explicit Admin decision. */
export function mountAdminParentRelationship({root,client,tenantId,link,isCurrent,onChanged,onSessionEnded,onAccessLost}){
 const controller=new AbortController();let disposed=false,attempt=null;
 const current=()=>!disposed&&isCurrent();
 /** Stop pending reads and remove private account choices. */
 function dispose(){disposed=true;controller.abort();root.replaceChildren();}
 /** Show a safe form error without exposing account identifiers. */
 function failed(error,status){
  if(!current())return;
  if(error.status===401){dispose();onSessionEnded();return;}
  if([403,404].includes(error.status)){dispose();onAccessLost();return;}
  status.textContent=error.status===412?'This relationship changed. Reopen it before deciding.':error.status===409?'This relationship is already approved or has changed. Reopen it.':'The relationship decision could not be completed. Retry the same decision.';
 }
 /** Build the decision form after server-side candidate filtering. */
 function render(context){
  if(!current())return;root.replaceChildren();
  root.append(pageHeader({title:'Parent–Student relationship',level:4}));
  const approval=context.approval;
  if(approval?.status==='active'){
   root.append(element('p','Confirmed by an Organisation Admin. Parent access is active.',{role:'status'}));
   const form=element('form',null,{'aria-label':'Revoke Parent–Student relationship'}),reason=element('input',null,{type:'text',required:'required',maxLength:'1000','aria-label':'Reason for revocation'}),confirm=element('input',null,{type:'checkbox',required:'required'}),status=element('p',null,{role:'status'}),submit=element('button','Revoke relationship',{type:'submit'});
   const confirmation=element('label','I confirm this Parent must no longer see this Student');confirmation.prepend(confirm);
   form.append(formField('Reason for revocation',reason),confirmation,submit,status);root.append(form);
   form.addEventListener('submit',async event=>{event.preventDefault();if(!form.reportValidity()||!current())return;attempt||={decision:'revoke',body:{confirm:true,reason:reason.value.trim()},key:crypto.randomUUID()};submit.disabled=true;try{await client.decideAdminParent(tenantId,link.id,attempt.decision,attempt.body,{etag:'"'+approval.version+'"',key:attempt.key,signal:controller.signal});if(current())onChanged();}catch(error){failed(error,status);if(current())submit.disabled=false;}});
   return;
  }
  if(link.status!=='pending'){root.append(element('p','This relationship uses the independent review workflow.'));return;}
  if(!context.candidates?.length){root.append(element('p','Create a Parent login for this guardian and school before confirming the relationship.',{role:'status'}));return;}
  const form=element('form',null,{'aria-label':'Confirm Parent–Student relationship'}),select=element('select',null,{required:'required','aria-label':'Parent account'}),reason=element('input',null,{type:'text',required:'required',maxLength:'1000','aria-label':'Reason'}),confirm=element('input',null,{type:'checkbox',required:'required'}),status=element('p',null,{role:'status'}),submit=element('button','Confirm Parent–Student Relationship',{type:'submit'});
  select.append(element('option','Select Parent account',{value:''}));for(const candidate of context.candidates)select.append(element('option',candidate.account_label,{value:candidate.membership_id}));
  const confirmation=element('label','I confirm this Parent account belongs to this Student’s '+link.relationship);confirmation.prepend(confirm);
  form.append(formField('Parent account',select),element('p','Relationship: '+link.relationship+'. Review the Student and guardian above before confirming.'),formField('Reason',reason),confirmation,submit,status);root.append(form);
  form.addEventListener('submit',async event=>{event.preventDefault();if(!form.reportValidity()||!current())return;attempt||={decision:'confirm',body:{parent_membership_id:select.value,confirm:true,reason:reason.value.trim()},key:crypto.randomUUID()};submit.disabled=true;try{await client.decideAdminParent(tenantId,link.id,attempt.decision,attempt.body,{etag:'"'+link.version+'"',key:attempt.key,signal:controller.signal});if(current())onChanged();}catch(error){failed(error,status);if(current())submit.disabled=false;}});
 }
 client.adminParentContext(tenantId,link.id,{signal:controller.signal}).then(render).catch(error=>{if(!current())return;const status=element('p',null,{role:'status'});root.append(status);failed(error,status);});
 return dispose;
}
