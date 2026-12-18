import {dom as make,formField,pageHeader,emptyState} from './ui.js';

/** Mount the independently policy-pinned staff role workflow. */
export function mountEmployeeAccess({root,client,tenantId,school,isCurrent,onSessionEnded}){
 let disposed=false,busy=false,attempt=null,data=null,generation=0,opened=false,loaded=false;
 const controller=new AbortController();
 const open=make('button','Manage staff access — '+school.name,{type:'button'});
 const content=make('div'),status=make('p',null,{role:'status','aria-live':'polite'});
 const retry=make('button','Retry the same access request',{type:'button'});
 const reload=make('button','Reload reviewed school access',{type:'button'});
 retry.hidden=true;reload.hidden=true;root.append(open,content,retry,reload,status);

 /** Remove projected staff details whenever the school context is no longer current. */
 function dispose(){
  if(disposed)return;disposed=true;++generation;controller.abort();window.removeEventListener('focus',focus);
  data=null;attempt=null;root.replaceChildren();
 }
 /** Confirm a callback still belongs to this authorized school view. */
 function current(stamp=generation){return!disposed&&isCurrent()&&stamp===generation;}
 /** Clear private records after current authority is lost. */
 function denied(error){
  const hadData=loaded;
  busy=false;open.disabled=false;data=null;attempt=null;content.replaceChildren();retry.hidden=true;reload.hidden=true;
  if(error.status===401){dispose();onSessionEnded();return;}
  status.textContent=error.status===409&&error.code==='POLICY_NOT_APPROVED'?'Independent staff-role review has not been configured for this school. Use Staff & roles for school-issued logins, or ask a setup owner to approve a reviewed role policy.':[403,404].includes(error.status)?(hadData?'School access changed. Current staff details have been cleared. Ask an authorised administrator to review your access.':'Reviewed staff access is not available for this school with your current access. Ask an administrator to review your access.'):'School access is unavailable. Reload to check your current permissions.';
  reload.hidden=[403,404].includes(error.status)||error.status===409&&error.code==='POLICY_NOT_APPROVED';
 }
 /** Render only members and roles supplied by the active reviewed policy. */
 function render(){
  content.replaceChildren(pageHeader({title:'Reviewed school roles — '+school.name,level:3}),make('p','This separate workflow uses the school’s existing reviewed role policy. Direct school-issued login assignments are managed in Direct school roles.',{class:'note'}));
  if(data.can_grant&&data.members.length&&data.roles.length){
   const form=make('form',null,{'aria-label':'Assign school role'});
   const member=make('select',null,{required:'required','aria-label':'Staff account'});
   const role=make('select',null,{required:'required','aria-label':'School role'});
   for(const [select,label,items]of [[member,'Staff account',data.members.map(item=>({id:item.id,label:item.label}))],[role,'School role',data.roles.map(item=>({id:item.id,label:item.name}))]]){
    select.append(make('option','Choose '+label.toLowerCase(),{value:''}));
    for(const item of items)select.append(make('option',item.label,{value:item.id}));
    form.append(formField(label,select));
   }
   const reason=make('input',null,{required:'required',maxlength:'1000',autocomplete:'off'});
   form.append(formField('Assignment reason',reason),make('button','Assign school role',{type:'submit'}));content.append(form);
   form.addEventListener('submit',event=>{
    event.preventDefault();if(!current()||busy||attempt||!form.reportValidity())return;
    const selectedMember=data.members.find(item=>item.id===member.value),selectedRole=data.roles.find(item=>item.id===role.value);
    if(!selectedMember||!selectedRole)return;
    attempt={action:'grant',key:crypto.randomUUID(),body:{membership_id:selectedMember.id,membership_version:selectedMember.version,role_id:selectedRole.id,role_version:selectedRole.version,reason:reason.value.trim()}};
    run();
   });
  }else if(data.can_grant)content.append(emptyState({title:'No reviewed staff role assignment is available',description:'The approved school policy must include an eligible staff member and role before this path can grant access.',level:4}));
  const list=make('ul',null,{'aria-label':'Reviewed staff school roles'});
  for(const binding of data.bindings){
   const item=make('li',binding.member_label+' — '+binding.role_name);
   if(data.can_revoke){
    const form=make('form',null,{'aria-label':'Revoke '+binding.role_name+' for '+binding.member_label});
    const reason=make('input',null,{required:'required',maxlength:'1000',autocomplete:'off'});
    form.append(formField('Revocation reason',reason),make('button','Revoke school role',{type:'submit'}));item.append(form);
    form.addEventListener('submit',event=>{
     event.preventDefault();if(!current()||busy||attempt||!form.reportValidity())return;
     attempt={action:'revoke',id:binding.id,etag:'"'+binding.version+'"',key:crypto.randomUUID(),body:{reason:reason.value.trim()}};
     run();
    });
   }
   list.append(item);
  }
  content.append(list);
  if(!data.bindings.length)content.append(emptyState({title:'No reviewed staff roles',description:'Active assignments governed by the reviewed policy will appear here.',level:5}));
  for(const element of content.querySelectorAll('input,select,button'))element.disabled=busy||!!attempt;
 }
 /** Load only the legacy policy-pinned access context. */
 async function load(){
  if(disposed||!isCurrent()||busy)return;
  const stamp=++generation;busy=true;open.disabled=true;reload.hidden=true;retry.hidden=true;content.replaceChildren();data=null;status.textContent='';
  try{
   const fresh=await client.employeeAccess(tenantId,school.id,{signal:controller.signal});
   if(!current(stamp))return;
   if(attempt&&!(attempt.action==='grant'?fresh.can_grant:fresh.can_revoke)){denied({status:403});return;}
   data=fresh;loaded=true;render();retry.hidden=!attempt;reload.hidden=false;
   status.textContent=attempt?'A previous access change is unconfirmed. Retry the same request.':'Reviewed school access is current.';
   return true;
  }catch(error){
   if(!current(stamp))return;
   if(attempt&&(!error.status||error.status===429||error.status>=500)){
    reload.hidden=false;status.textContent='The previous change is unconfirmed. Reload to check access before retrying.';return;
   }
   denied(error);
  }
  finally{if(current(stamp)){busy=false;open.disabled=false;for(const element of content.querySelectorAll('input,select,button'))element.disabled=!!attempt;}}
 }
 /** Recheck reviewed access after returning to the school page. */
 function focus(){if(opened&&!busy)load();}
 /** Submit the exact reviewed command and retain it unchanged after uncertain network results. */
 async function run(){
  if(!current()||busy||!attempt)return;
  busy=true;const stamp=generation,action=attempt.action;retry.hidden=true;reload.hidden=true;
  for(const element of content.querySelectorAll('input,select,button'))element.disabled=true;
  try{
   if(action==='grant')await client.grantEmployeeRole(tenantId,school.id,attempt.body,{key:attempt.key,signal:controller.signal});
   else await client.revokeEmployeeRole(tenantId,school.id,attempt.id,attempt.body,{key:attempt.key,etag:attempt.etag,signal:controller.signal});
   if(!current(stamp))return;attempt=null;busy=false;
   const refreshed=await load();if(current()&&refreshed)status.textContent='School access updated.';
  }catch(error){
   if(!current(stamp))return;
   if([401,403,404].includes(error.status)){denied(error);return;}
   if([400,409,412,422].includes(error.status)&&error.code!=='RETRY_REQUIRED'){
    attempt=null;data=null;content.replaceChildren();reload.hidden=false;
    status.textContent='The reviewed policy, staff membership, or role changed. Reload before making another change.';return;
   }
   retry.hidden=false;reload.hidden=false;
   status.textContent='The result is uncertain. Retry the same reviewed access request or reload to reconcile.';
   for(const element of content.querySelectorAll('input,select,button'))element.disabled=true;
  }finally{if(current(stamp))busy=false;}
 }
 /** Open the reviewed policy context on demand. */
 open.addEventListener('click',()=>{opened=true;load();});
 /** Reload after policy or membership changes. */
 reload.addEventListener('click',load);
 /** Replay only the frozen request after an uncertain result. */
 retry.addEventListener('click',run);
 /** Ensure stale labels are cleared on logout and cross-context navigation. */
 window.addEventListener('focus',focus);
 return dispose;
}
