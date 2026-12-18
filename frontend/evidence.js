import {notify} from './ui-feedback.js';
import {dom as make,pageHeader,formField,emptyState} from './ui.js';
/** A definitive conflict cannot be fixed by replaying the same stale evidence version. */
function needsFreshReview(error){
 return error.status===412||(error.status===409&&error.code!=='RETRY_REQUIRED');
}

/** Both uploaders and reviewers must fetch a fresh authorised link for each download. */
async function downloadEvidence(client,tenantId,id,signal,current){
 const link=await client.objectDownload(tenantId,id,{signal});
 if(!current())return;
 const blob=await client.objectBytes(tenantId,id,link.authorized_url,{signal});
 if(!current())return;
 const url=URL.createObjectURL(blob);
 try{
  const extension={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'}[blob.type]||'bin';
  make('a',null,{href:url,download:'evidence.'+extension}).click();
 }finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}

// Restricted owner component. URLs/tokens/file contents live only in this view;
// they never enter localStorage, normal record DTOs, logs or browser history.
export function mountEvidence({root,client,tenantId,ownerId,ownerVersion,isCurrent,onSessionEnded,onAccessLost,ownerType='guardian_links'}){
 let disposed=false,busy=false,selection=null,reserved=null,etag=null,result=null,uploadKey=null,completeKey=null,reasonValue=null;
 const controller=new AbortController();
 const file=make('input',null,{type:'file',accept:'application/pdf,image/png,image/jpeg','aria-label':'Evidence file'}),reason=make('textarea',null,{maxLength:'1000',required:'required','aria-label':'Reason for evidence'}),status=make('p',null,{role:'status','aria-live':'polite'}),submit=make('button','Upload and check evidence',{type:'submit'}),download=make('button','Download checked evidence',{type:'button'}),form=make('form',null,{'aria-label':'Restricted guardian-link evidence'});
 download.hidden=true;form.append(formField('Evidence file',file),formField('Reason for evidence',reason),make('p','Evidence is collected for review. Uploading it does not verify this guardian link.',{class:'note'}),submit,download,status);if(ownerType==='guardian_contacts')form.setAttribute('aria-label','Restricted contact evidence');if(ownerType==='guardian_contacts')form.querySelector('p.note').textContent='Contact evidence is collected for independent review. Uploading it does not verify this contact or enable messaging.';if(ownerType==='guardian_account_invitations'){form.setAttribute('aria-label','Restricted account identity evidence');form.querySelector('p.note').textContent='Collect separate identity evidence for the claimed account. Contact or relationship evidence does not establish account identity.';}root.append(pageHeader({title:'Restricted evidence',level:4}),form);
 const current=()=>!disposed&&isCurrent();
 function clear(){selection=reserved=result=null;etag=uploadKey=completeKey=reasonValue=null;file.value='';reason.value='';}
 function dispose(){if(disposed)return;disposed=true;controller.abort();observer.disconnect();clear();root.replaceChildren();}
 function failure(e){
  if(!current())return;
  if(e.status===401){dispose();onSessionEnded();return;}
  if([403,404].includes(e.status)||e.code==='SOURCE_CHANGED'){dispose();onAccessLost();return;}
  status.textContent=e.status===412?'The record changed. Reopen it before uploading evidence.':e.code==='CAPACITY_EXCEEDED'?'The approved evidence limit has been reached.':e.code==='POLICY_NOT_APPROVED'?'Evidence collection is unavailable under the current approved settings.':e.status===422?'Check the file type, file size and reason.':'The result could not be confirmed. Retry the same request to confirm it.';
 }
 const observer=new MutationObserver(()=>{if(!root.isConnected||!isCurrent())dispose();});observer.observe(document.body,{childList:true,subtree:true});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy||!current()||!form.reportValidity())return;
  const cleanedReason=reason.value.trim().replace(/[\r\n\t]+/g,' ');
  if(!completeKey&&!cleanedReason){status.textContent='Enter a reason for the evidence.';return;}
  if(!selection&&!etag){
   const chosen=file.files[0];if(!chosen||!['application/pdf','image/png','image/jpeg'].includes(chosen.type)||chosen.size<1||chosen.size>52428800){status.textContent='Choose a PDF, PNG or JPEG file up to 50 MB.';return;}
   selection=chosen;uploadKey=crypto.randomUUID();
  }
  if(!completeKey){completeKey=crypto.randomUUID();reasonValue=cleanedReason;}
  busy=true;submit.disabled=true;file.disabled=true;reason.disabled=true;status.textContent='';
  try{
   if(!reserved){
    const bytes=await selection.arrayBuffer();
    let digest;
    try{
     if(!current())return;
     const hash=await crypto.subtle.digest('SHA-256',bytes);
     digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    }finally{new Uint8Array(bytes).fill(0);}
    if(!current())return;
    const reservation=await client.objectReserve(tenantId,{owner_type:ownerType,owner_id:ownerId,content_type:selection.type,byte_size:selection.size,checksum:digest},{etag:'"'+ownerVersion+'"',key:uploadKey,signal:controller.signal});
    if(!current())return;
    reserved=reservation;
   }
   if(!etag){
    const uploaded=await client.objectPut(tenantId,reserved.object_id,reserved.upload_url,selection,{key:uploadKey,signal:controller.signal});
    if(!current())return;
    if(!uploaded.etag)throw Error('Missing upload version');
    // Completion retries only need the reserved object and its confirmed version.
    etag=uploaded.etag;reserved={object_id:reserved.object_id};
    selection=uploadKey=null;file.value='';
   }
   const completed=await client.objectComplete(tenantId,reserved.object_id,{reason:reasonValue},{etag,key:completeKey,signal:controller.signal});
   if(!current())return;
   result=completed;
   status.textContent=result.status==='clean'?(ownerType==='guardian_account_invitations'?'Identity evidence checked and ready for independent account review.':ownerType==='guardian_contacts'?'Evidence checked and ready for independent contact review.':'Evidence checked and ready for review. This link still awaits verification.'):result.status==='rejected'?'This file could not be accepted.':'The check did not complete. Evidence remains unavailable for use.';
   if(result.status==='clean')notify('Evidence ready for review.');download.hidden=result.status!=='clean';submit.textContent=result.status==='quarantined'?'Retry evidence check':'Evidence check complete';submit.disabled=result.status!=='quarantined';
   if(result.status==='quarantined'){etag='"'+result.version+'"';completeKey=crypto.randomUUID();}
   else{reasonValue=completeKey=null;reason.value='';}
  }catch(e){
   failure(e);
   if(current()&&needsFreshReview(e)){
    clear();submit.hidden=true;download.hidden=true;
    if(e.status===409&&!['CAPACITY_EXCEEDED','POLICY_NOT_APPROVED'].includes(e.code))status.textContent='The evidence changed. Reopen this record before uploading again.';
    return;
   }
   if(current()&&[400,422].includes(e.status)){
    if(!etag){selection=reserved=null;uploadKey=null;file.disabled=false;}
    completeKey=reasonValue=null;reason.disabled=false;submit.textContent='Upload and check evidence';
   }else if(current())submit.textContent='Retry the same evidence request';
  }
  finally{if(current()){busy=false;if(!submit.hidden&&(!result||result.status==='quarantined'))submit.disabled=false;}}
 });
 download.addEventListener('click',async()=>{
  if(busy||!current()||!reserved)return;busy=true;download.disabled=true;
  try{
   await downloadEvidence(client,tenantId,reserved.object_id,controller.signal,current);
   if(current())status.textContent='Evidence download requested.';
  }catch(e){
   failure(e);
   if(current())status.textContent='The checked evidence could not be downloaded. Try downloading it again.';
  }finally{if(current()){busy=false;download.disabled=false;}}
 });
 return dispose;
}

export function mountGuardianReview({root,client,tenantId,ownerId,ownerVersion,invitationVersion,isCurrent,onSessionEnded,onAccessLost,onVerified,subject='guardian link'}){
 let disposed=false,busy=false,attempt=null,selected=null,reviewed=false,identityConfirm=null;
 const controller=new AbortController();
 const status=make('p',null,{role:'status','aria-live':'polite'}),list=make('select',null,{'aria-label':'Checked evidence'}),reason=make('textarea',null,{required:'required',maxLength:'1000','aria-label':'Verification reason'}),download=make('button','Download evidence for review',{type:'button'}),submit=make('button','Verify guardian link',{type:'submit'}),refresh=make('button','Refresh checked evidence',{type:'button'}),form=make('form',null,{'aria-label':'Independent guardian-link verification'});
 const evidenceState=make('div');
 submit.disabled=download.disabled=true;
 form.append(make('p','A different authorized person from the link author and evidence uploader must review and decide this link. Verification does not enable family access.',{class:'note'}),formField('Checked evidence',list),refresh,evidenceState,download,formField('Reason for verification',reason),submit,status);root.append(pageHeader({title:'Independent verification',level:4}),form);
 const current=()=>!disposed&&isCurrent();
 function dispose(){if(disposed)return;disposed=true;controller.abort();observer.disconnect();attempt=selected=null;if(identityConfirm)identityConfirm.checked=false;reason.value='';list.replaceChildren();root.replaceChildren();}
 const observer=new MutationObserver(()=>{if(!root.isConnected||!isCurrent())dispose();});observer.observe(document.body,{childList:true,subtree:true});
 /** Decisions and identity confirmations apply only to the evidence the reviewer downloaded. */
 function resetReview(){
  reviewed=false;submit.disabled=true;reason.value='';
  if(identityConfirm){identityConfirm.checked=false;identityConfirm.disabled=true;}
 }
 /** Distinguish unavailable evidence from an uncertain verification write. */
 function failure(e,fallback='The result could not be confirmed. Retry the same decision to confirm it.'){
  if(!current())return;
  if(e.status===401){dispose();onSessionEnded();return;}
  if([403,404].includes(e.status)||e.code==='SOURCE_CHANGED'){dispose();onAccessLost();return;}
  status.textContent=e.status===412?'This record changed. Reopen it before deciding.':e.code==='POLICY_NOT_APPROVED'?'Verification is unavailable under the current approved settings.':e.code==='EVIDENCE_REVIEW_REQUIRED'?'Download and review the checked evidence before deciding.':needsFreshReview(e)?'The evidence or review requirements changed. Refresh the evidence before continuing.':fallback;
 }
 async function load(){
  if(busy||attempt||!current())return;
  busy=true;refresh.disabled=true;download.disabled=submit.disabled=true;
  selected=null;resetReview();list.replaceChildren();evidenceState.replaceChildren();
  status.textContent='';
  try{
   const data=await client.guardianEvidence(tenantId,ownerId,{signal:controller.signal});
   if(!current())return;
   for(const [i,row] of data.items.entries()){
    list.append(make('option','Evidence '+(i+1)+' · '+row.content_type+' · '+new Date(row.checked_at).toLocaleString(),{value:row.id}));
   }
   selected=list.value||null;download.disabled=!selected;
   if(selected)status.textContent='Download and review the evidence, then record your decision.';
   else{
    status.textContent='No checked evidence is available for this review.';
    evidenceState.append(emptyState({title:'No checked evidence',description:'Checked evidence will appear here when it is ready for independent review.',level:5}));
   }
  }catch(e){failure(e,'Evidence could not be loaded. Refresh to try again.');}finally{if(current()){busy=false;refresh.disabled=false;}}
 }
 list.addEventListener('change',()=>{
  if(busy||attempt||!current())return;
  selected=list.value||null;resetReview();download.disabled=!selected;
  status.textContent='Download and review the evidence, then record your decision.';
 });
 refresh.addEventListener('click',load);
 download.addEventListener('click',async()=>{
  if(busy||attempt||!current()||!selected)return;
  busy=true;download.disabled=list.disabled=refresh.disabled=submit.disabled=true;
  try{
   await downloadEvidence(client,tenantId,selected,controller.signal,current);
   if(!current())return;
   reviewed=true;submit.disabled=false;
   if(identityConfirm)identityConfirm.disabled=false;
   status.textContent='Review the downloaded evidence before recording your verification.';
  }catch(e){
   if(current())resetReview();
   failure(e,'The evidence could not be downloaded. Try downloading it again.');
  }finally{if(current()){busy=false;download.disabled=list.disabled=refresh.disabled=false;}}
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy||!current()||!reviewed||!selected||!form.reportValidity())return;
  const cleanedReason=reason.value.trim().replace(/[\r\n\t]+/g,' ');
  if(!attempt&&!cleanedReason){status.textContent='Enter a reason for verification.';return;}
  attempt??={key:crypto.randomUUID(),body:{reason:cleanedReason,evidence_object_id:selected}};
  const originalLabel=subject==='contact'?'Verify contact':subject==='account'?'Bind guardian account':subject==='account-renewal'?'Renew active account identity proof':'Verify guardian link';
  busy=true;if(identityConfirm)identityConfirm.disabled=true;
  submit.disabled=list.disabled=reason.disabled=download.disabled=refresh.disabled=true;status.textContent='';
  try{
   const body=subject==='account-renewal'?{...attempt.body,confirm_identity:true,invitation_version:invitationVersion}:attempt.body;
   await client.verifyGuardianLink(tenantId,ownerId,body,{etag:'"'+ownerVersion+'"',key:attempt.key,signal:controller.signal});
   if(!current())return;dispose();notify('Review recorded.');onVerified();
  }catch(e){
   failure(e);
   if(current()){
    submit.disabled=false;
    if(needsFreshReview(e)){
     attempt=null;resetReview();submit.textContent=originalLabel;
     if(e.status===412)return;
     refresh.disabled=list.disabled=reason.disabled=false;
     download.disabled=e.code!=='EVIDENCE_REVIEW_REQUIRED';
    }else if([400,422].includes(e.status)){
     attempt=null;list.disabled=reason.disabled=download.disabled=refresh.disabled=false;if(identityConfirm)identityConfirm.disabled=false;
     status.textContent='Check the verification reason and try again.';submit.textContent=originalLabel;
    }else submit.textContent='Retry the same verification';
   }
  }finally{if(current())busy=false;}
 });
 if(subject==='contact'){submit.textContent='Verify contact';form.setAttribute('aria-label','Independent contact verification');form.querySelector('p.note').textContent='A different authorized person from the contact author and evidence uploader must decide this contact. Verification does not enable messaging or family access.';}
 if(subject==='account'){submit.textContent='Bind guardian account';form.setAttribute('aria-label','Independent account identity review');form.querySelector('p.note').textContent='A reviewer different from the issuer, claimed account and evidence uploader must independently verify identity. Binding creates no family purpose or portal access.';identityConfirm=make('input',null,{type:'checkbox',required:'required'});const confirmation=make('label','I independently reviewed this identity evidence for the actual claimed account under the approved review policy.');confirmation.prepend(identityConfirm);form.insertBefore(confirmation,submit);}
 if(subject==='account-renewal'){submit.textContent='Renew active account identity proof';form.setAttribute('aria-label','Independent account proof renewal');form.querySelector('p.note').textContent='Renewal preserves the same active guardian/account pair. Revoked bindings and prior purpose grants are never restored.';identityConfirm=make('input',null,{type:'checkbox',required:'required'});const confirmation=make('label','I independently reviewed this fresh identity evidence for the same active account under the approved renewal policy.');confirmation.prepend(identityConfirm);form.insertBefore(confirmation,submit);}
 load();return dispose;
}

export function mountLinkLifecycle({root,client,tenantId,record,actions,isCurrent,onSessionEnded,onAccessLost,onChanged}){
 let disposed=false,busy=false,attempt=null;const controller=new AbortController();
 const form=make('form'),select=make('select'),reason=make('textarea'),submit=make('button','Record decision'),status=make('p'),note=make('p','Restriction or revocation permanently ends existing purpose grants. Activation does not grant family access.');form.setAttribute('aria-label','Guardian link status decision');select.setAttribute('aria-label','Link decision');reason.setAttribute('aria-label','Decision reason');reason.required=true;reason.maxLength=1000;submit.type='submit';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 for(const action of actions){const option=make('option',({activate:'Activate link',restrict:'Restrict link',revoke:'Revoke link'})[action]);option.value=action;select.append(option);}form.append(note,formField('Link decision',select),formField('Reason for decision',reason),submit,status);root.append(form);
 const current=()=>!disposed&&isCurrent();function dispose(){if(disposed)return;disposed=true;controller.abort();observer.disconnect();attempt=null;reason.value='';root.replaceChildren();}const observer=new MutationObserver(()=>{if(!root.isConnected||!isCurrent())dispose();});observer.observe(document.body,{childList:true,subtree:true});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy||!current()||!form.reportValidity())return;
  const cleanedReason=reason.value.trim().replace(/[\r\n\t]+/g,' ');
  if(!attempt&&!cleanedReason){status.textContent='Enter a reason for the decision.';return;}
  attempt??={action:select.value,body:{reason:cleanedReason},key:crypto.randomUUID()};
  busy=true;submit.disabled=select.disabled=reason.disabled=true;status.textContent='';
  try{
   await client.linkLifecycle(tenantId,record.id,attempt.action,attempt.body,{key:attempt.key,etag:'"'+record.version+'"',signal:controller.signal});
   if(!current())return;dispose();onChanged();
  }catch(e){
   if(!current())return;
   if(e.status===401){dispose();onSessionEnded();return;}
   if([403,404].includes(e.status)||e.code==='SOURCE_CHANGED'){dispose();onAccessLost();return;}
   if([400,422].includes(e.status)){
    attempt=null;select.disabled=reason.disabled=false;status.textContent='Check the decision reason and try again.';submit.textContent='Record decision';
   }else if(needsFreshReview(e)){
    attempt=null;reason.value='';submit.textContent='Record decision';
    status.textContent='This link or its review requirements changed. Reopen the record before deciding.';
    return;
   }else{
    status.textContent='The result could not be confirmed. Retry the same decision to confirm it.';
    submit.textContent='Retry the same decision';
   }
   submit.disabled=false;
  }finally{if(current())busy=false;}
 });return dispose;
}
