import {notify} from './ui-feedback.js';
import {mountEvidence,mountGuardianReview} from './evidence.js';
import {dom as make,emptyState,pageHeader,formField} from './ui.js';
/** A stale version needs fresh data, while a transient conflict needs the original key. */
function needsReview(error){
 return error.status===412||error.status===409&&error.code!=='RETRY_REQUIRED';
}

function view(root,isCurrent,onSessionEnded,onAccessLost){
 let disposed=false;const controller=new AbortController();const observer=new MutationObserver(()=>{if(!root.isConnected||!isCurrent())dispose();});observer.observe(document.body,{subtree:true,childList:true});let clear=()=>{};
 function dispose(){if(disposed)return;disposed=true;controller.abort();observer.disconnect();clear();root.replaceChildren();}
 /** Private records must disappear when the source or the operator's access changes. */
 function failure(error,status,{read=false}={}){
  if(disposed||!isCurrent())return;
  if(error.status===401){dispose();onSessionEnded();return;}
  if([403,404].includes(error.status)||error.code==='SOURCE_CHANGED'){dispose();onAccessLost();return;}
  if(error.code==='CAPACITY_EXCEEDED')status.textContent='The approved limit has been reached. Review the existing records before continuing.';
  else if(error.code==='POLICY_NOT_APPROVED')status.textContent='This action is unavailable under the current approved settings.';
  else if(needsReview(error))status.textContent='This record or its access rules changed. Refresh and review the latest details before continuing.';
  else if(read)status.textContent='These records could not be loaded. Refresh to try again.';
  else status.textContent='The result could not be confirmed. Retry the same request to confirm it.';
 }
 return{signal:controller.signal,current:()=>!disposed&&isCurrent(),dispose,setClear:f=>{clear=f;},failure};
}
export function mountAccountClaim({root,client,tenantId,isCurrent,onSessionEnded}){
 const form=make('form',null,{'aria-label':'Claim an account invitation'}),code=make('input',null,{type:'text',required:'required',minLength:'43',maxLength:'43',autocomplete:'off',spellcheck:'false','aria-label':'Invitation code'}),confirm=make('input',null,{type:'checkbox',required:'required'}),label=make('label','I am submitting this invitation for my signed-in account.'),submit=make('button','Submit ownership claim',{type:'submit'}),status=make('p',null,{role:'status','aria-live':'polite'});label.prepend(confirm);form.append(formField('Invitation code',code),label,make('p','A claim awaits independent identity review. It does not link a guardian account or enable family access.',{class:'note'}),submit,status);root.append(pageHeader({title:'Account invitation',level:4}),form);
 let busy=false,attempt=null;const state=view(root,isCurrent,onSessionEnded,()=>{root.textContent='This invitation is unavailable or has expired. Reopen your organisation before trying again.';});state.setClear(()=>{code.value='';confirm.checked=false;attempt=null;});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy||!state.current()||!form.reportValidity())return;
  if(!attempt){
   if(!/^[A-Za-z0-9_-]{43}$/.test(code.value)){status.textContent='Enter the complete invitation code.';return;}
   attempt={body:{code:code.value,confirm:true},key:crypto.randomUUID()};
  }
  busy=true;code.disabled=confirm.disabled=submit.disabled=true;status.textContent='';
  try{
   await client.accountInvitationClaim(tenantId,attempt.body,{key:attempt.key,signal:state.signal});
   if(!state.current())return;
   code.value='';confirm.checked=false;attempt=null;notify('Ownership claim submitted.');
   status.textContent='Ownership claim received for independent review. Account access has not changed.';submit.textContent='Claim submitted';
  }catch(error){
   if(!state.current())return;
   if([400,404,422].includes(error.status)||(needsReview(error)&&error.code!=='SOURCE_CHANGED')){
    attempt=null;code.disabled=confirm.disabled=submit.disabled=false;
    status.textContent='Check the invitation code or ask your school for a new one.';
    submit.textContent='Submit ownership claim';code.focus();
   }else{
    state.failure(error,status);
    if(state.current()){submit.disabled=false;submit.textContent='Retry the same claim';}
   }
  }finally{if(state.current())busy=false;}
 });return state.dispose;
}
export function mountAccountInvitations({root,client,tenantId,guardian,contacts,isCurrent,onSessionEnded,onAccessLost}){
 const form=make('form',null,{'aria-label':'Guardian account invitations'}),select=make('select',null,{'aria-label':'Verified contact'}),reason=make('input',null,{required:'required',maxLength:'1000','aria-label':'Invitation reason'}),create=make('button','Create invitation',{type:'submit'}),refresh=make('button','Refresh invitations',{type:'button'}),list=make('div'),status=make('p',null,{role:'status','aria-live':'polite'}),output=make('textarea',null,{readonly:'readonly','aria-label':'Invitation code',autocomplete:'off',spellcheck:'false'}),retry=make('button','Retry the same request',{type:'button'});output.hidden=retry.hidden=true;
 for(const [i,c] of contacts.entries()){const option=make('option','Verified '+c.kind+' contact '+(i+1),{value:c.id});select.append(option);}create.disabled=!contacts.length;form.append(formField('Verified contact',select),formField('Reason',reason),make('p','Share a short-lived code through your approved process. Redemption creates a pending claim, not account access. Issuer logout ends its usability.',{class:'note'}),create,refresh,output,retry,status);root.append(pageHeader({title:'Account invitations',level:4}),form,list);
 let busy=false,attempt=null,issuedId=null,expiryTimer;
 const state=view(root,isCurrent,onSessionEnded,onAccessLost);
 /** Remove the displayed code whenever the corresponding invitation stops being usable. */
 function clearCode(){
  clearTimeout(expiryTimer);issuedId=null;output.value='';output.hidden=true;
 }
 state.setClear(()=>{clearCode();reason.value='';select.replaceChildren();list.replaceChildren();attempt=null;});
 // A code issued for one contact should never appear beside another contact.
 select.addEventListener('change',()=>{
  if(!issuedId)return;
  clearCode();status.textContent='The previous code was hidden. Changing the contact does not revoke it.';
 });
 /** Keep controls frozen until a write is confirmed or definitively rejected. */
 function locked(value){
  select.disabled=reason.disabled=refresh.disabled=value;
  create.disabled=value||!contacts.length;
  for(const button of list.querySelectorAll('button'))button.disabled=value;
 }
 /** Only a pending invitation from this issuance can keep its code on screen. */
 async function load(){
  if(busy||attempt||!state.current())return;
  busy=true;locked(true);list.replaceChildren();
  if(!issuedId)status.textContent='';
  try{
   const data=await client.accountInvitationList(tenantId,guardian.id,{signal:state.signal});
   if(!state.current())return;
   if(issuedId){
    const issued=data.items.find(row=>row.id===issuedId);
    if(issued?.status==='pending'&&Date.parse(issued.expires_at)>Date.now()){
     status.textContent='Invitation code ready. It expires '+new Date(issued.expires_at).toLocaleString()+'.';
    }else{
     clearCode();status.textContent='This invitation is no longer pending. Its code has been cleared.';
    }
   }
   for(const [i,row] of data.items.entries()){
    const item=make('div');
    item.append(make('p','Invitation '+(i+1)+' · '+row.status+' · expires '+new Date(row.expires_at).toLocaleString()));
    if(row.status!=='revoked'&&row.revocable){
     const revoke=make('button','Revoke invitation',{type:'button',class:'ui-action--danger'});
     revoke.addEventListener('click',()=>{
      if(busy||attempt||!state.current()||!reason.reportValidity())return;
      attempt={kind:'revoke',id:row.id,body:{reason:reason.value},key:crypto.randomUUID(),etag:'"'+row.version+'"'};
      run();
     });
     item.append(revoke);
    }
    list.append(item);
   }
   if(!data.items.length)list.append(emptyState({title:'No account invitations',description:'Create an invitation after a verified contact is available.',level:5}));
  }catch(error){
   state.failure(error,status,{read:true});
  }finally{if(state.current()){busy=false;locked(false);}}
 }
 /** Reuse the same invitation request across retries, including the original version. */
 async function run(){
  if(busy||!attempt||!state.current())return;
  busy=true;locked(true);retry.hidden=true;clearCode();status.textContent='';
  try{
   const a=attempt,options={key:a.key,etag:a.etag,signal:state.signal};
   const result=a.kind==='create'
    ?await client.accountInvitationCreate(tenantId,guardian.id,a.body,options)
    :await client.accountInvitationRevoke(tenantId,guardian.id,a.id,a.body,options);
   if(!state.current())return;
   if(a.kind==='create'){
    const expires=Date.parse(result.expires_at);
    if(!result.id||!result.code||!Number.isFinite(expires))throw Error('Incomplete invitation response');
    if(expires>Date.now()){
     issuedId=result.id;output.value=result.code;output.hidden=false;
     expiryTimer=setTimeout(()=>{
      if(!state.current())return;
      clearCode();status.textContent='This invitation code has expired.';
     },expires-Date.now());
     notify('Invitation created.');
     status.textContent='Invitation code ready. It expires '+new Date(expires).toLocaleString()+'.';
    }else notify('This invitation code has expired.');
   }else notify('Invitation revoked.');
   attempt=null;reason.value='';busy=false;await load();
  }catch(error){
   state.failure(error,status);
   if(!state.current())return;
   if([400,422].includes(error.status)){
    attempt=null;locked(false);status.textContent='Check the invitation reason and try again.';reason.focus();
   }else if(needsReview(error)){
    const staleGuardian=attempt.kind==='create'&&error.status===412;
    attempt=null;list.replaceChildren();refresh.disabled=false;
    if(staleGuardian){
     state.dispose();
     root.append(make('p','The guardian record changed. Reopen it before issuing another invitation.',{role:'status'}));
    }
   }else retry.hidden=false;
  }finally{if(state.current())busy=false;}
 }
 form.addEventListener('submit',e=>{e.preventDefault();if(busy||attempt||!state.current()||!form.reportValidity()||!contacts.length)return;attempt={kind:'create',body:{guardian_contact_id:select.value,reason:reason.value},key:crypto.randomUUID(),etag:'"'+guardian.version+'"'};run();});refresh.addEventListener('click',load);retry.addEventListener('click',run);load();return state.dispose;
}

export function mountAccountBinding({root,client,tenantId,guardian,isCurrent,onSessionEnded,onAccessLost}){
 const state=view(root,isCurrent,onSessionEnded,onAccessLost),refresh=make('button','Refresh identity review cases',{type:'button'}),status=make('p',null,{role:'status','aria-live':'polite'}),list=make('div');root.append(pageHeader({title:'Independent account identity review',level:4}),make('p','Review separate identity evidence for the actual signed-in account. A label, contact match or invitation claim is not identity approval.',{class:'note'}),refresh,status,list);let busy=false,generation=0;state.setClear(()=>{list.replaceChildren();++generation;});
 async function load(){if(busy||!state.current())return;busy=true;refresh.disabled=true;const current=++generation;list.replaceChildren();status.textContent='';try{const data=await client.accountBindingCases(tenantId,guardian.id,{signal:state.signal});if(!state.current()||current!==generation)return;for(const row of data.items){const renewal=row.status==='renewal_review',item=make('section',null,{'aria-label':renewal?'Active account proof renewal case':'Claimed account identity case'});item.append(make('p','Signed-in account label: '+(row.account_label||'Unnamed account')),make('p',row.status==='revoked'?'Account binding revoked. Previous purpose grants remain revoked.':row.status==='bound'?'Independent account binding recorded. Family access still requires separate purpose approval.':renewal?'Active account proof needs fresh independent review. Renewing will not restore any previous purpose grants.':'Awaiting independent identity review.'));list.append(item);if(!['pending_review','renewal_review'].includes(row.status))continue;const open=make('button',renewal?'Review renewal evidence':'Review identity evidence',{type:'button'});item.append(open);open.addEventListener('click',()=>{if(!state.current()||current!==generation)return;open.disabled=true;const upload=make('section'),review=make('section');item.append(upload,review);const valid=()=>state.current()&&current===generation,lost=()=>{if(!valid())return;state.dispose();onAccessLost();};mountEvidence({root:upload,client,tenantId,ownerId:row.id,ownerVersion:row.version,ownerType:'guardian_account_invitations',isCurrent:valid,onSessionEnded,onAccessLost:lost});const accountClient={...client,guardianEvidence:(_tenant,_id,options)=>client.accountBindingEvidence(tenantId,guardian.id,row.id,options),verifyGuardianLink:(_tenant,_id,body,options)=>renewal?client.renewGuardianAccount(tenantId,guardian.id,row.id,body,options):client.bindGuardianAccount(tenantId,guardian.id,row.id,{...body,confirm_identity:true},options)};mountGuardianReview({root:review,client:accountClient,tenantId,ownerId:row.id,ownerVersion:renewal?row.binding_version:row.version,invitationVersion:row.version,subject:renewal?'account-renewal':'account',isCurrent:valid,onSessionEnded,onAccessLost:lost,onVerified:()=>{if(valid())load();}});});}status.textContent=data.items.length?'':'No account identity cases are available for your current authority.';}catch(e){state.failure(e,status,{read:true});}finally{if(state.current()){busy=false;refresh.disabled=false;}}}
 refresh.addEventListener('click',load);load();return state.dispose;
}

export function mountAccountRevocation({root,client,tenantId,guardian,isCurrent,onSessionEnded,onAccessLost}){
 const state=view(root,isCurrent,onSessionEnded,onAccessLost),list=make('div'),
  refresh=make('button','Refresh account bindings',{type:'button'}),
  reason=make('input',null,{required:'required',maxLength:'1000','aria-label':'Account revocation reason'}),
  retry=make('button','Retry the same revocation',{type:'button'}),
  status=make('p',null,{role:'status','aria-live':'polite'});
 retry.hidden=true;
 root.append(pageHeader({title:'Revoke guardian account binding',level:4}),make('p','Revocation permanently withdraws this account binding and all of its existing purpose grants for this guardian. Renewing identity later will require new purpose approvals.',{class:'note'}),formField('Reason for revocation',reason),refresh,retry,status,list);
 let busy=false,attempt=null;
 state.setClear(()=>{reason.value='';attempt=null;list.replaceChildren();});
 function lock(value){reason.disabled=refresh.disabled=value;for(const button of list.querySelectorAll('button'))button.disabled=value;}
 async function load(){
  if(busy||attempt||!state.current())return;busy=true;lock(true);list.replaceChildren();status.textContent='';
  try{const data=await client.accountBindings(tenantId,guardian.id,{signal:state.signal});if(!state.current())return;
   for(const row of data.items){const item=make('section',null,{'aria-label':'Guardian account binding'});item.append(make('p','Account label: '+(row.account_label||'Unnamed account')),make('p',row.status==='revoked'?'Revoked':'Active binding'));
    if(row.status==='active'){const button=make('button','Revoke this account binding',{type:'button',class:'ui-action--danger'});button.addEventListener('click',()=>{if(busy||attempt||!state.current()||!reason.reportValidity())return;attempt={id:row.id,body:{reason:reason.value},key:crypto.randomUUID(),etag:'"'+row.version+'"'};run();});item.append(button);}list.append(item);
   }
   if(!data.items.length)list.append(emptyState({title:'No account bindings',description:'No guardian account bindings are available for this record.',level:5}));
  }catch(e){state.failure(e,status,{read:true});}finally{if(state.current()){busy=false;lock(false);}}
 }
 async function run(){
  if(busy||!attempt||!state.current())return;busy=true;lock(true);retry.hidden=true;retry.disabled=true;status.textContent='';
  try{const a=attempt;await client.revokeGuardianAccount(tenantId,guardian.id,a.id,a.body,{key:a.key,etag:a.etag,signal:state.signal});if(!state.current())return;attempt=null;reason.value='';notify('Account binding and purpose grants revoked.');busy=false;lock(false);await load();}
  catch(e){
   state.failure(e,status);
   if(state.current()&&[400,422].includes(e.status)){attempt=null;lock(false);status.textContent='Check the revocation reason and try again.';reason.focus();}
   else if(state.current()&&needsReview(e)){
    attempt=null;list.replaceChildren();reason.value='';refresh.disabled=false;
   }else if(state.current()){retry.hidden=false;retry.disabled=false;}
  }
  finally{if(state.current())busy=false;}
 }
 refresh.addEventListener('click',load);retry.addEventListener('click',run);load();return state.dispose;
}
