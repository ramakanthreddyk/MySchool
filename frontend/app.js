import {captureFamilyHistory} from './family-portal.js';
import {canLeaveHistory} from './school-history.js';
import {readSession} from './api/session-client.js';
import {apiClient} from './api-client.js';
import {mountLocalIdentity} from './local-identity.js';
import {setupRoute} from './setup-routing.js';
import {familyRoute} from './family-routing.js';
import {workspacePath,workspaceRoute} from './workspace-routing.js';
import {mountOnboarding} from './onboarding.js';
import {createWorkspace} from './workspace.js';
import {dom,pageHeader,actionButton,roleLabel,icon} from './ui.js';
import {mountFeedback,beginActivity,clearNotifications} from './ui-feedback.js';
mountFeedback();
const status=document.querySelector('#status'),retry=document.querySelector('#retry'),login=document.querySelector('#login'),logout=document.querySelector('#logout'),account=document.querySelector('#account'),tenants=document.querySelector('#tenants'),selection=document.querySelector('#selection'),accessHeading=document.querySelector('#access'),workspaceCard=document.querySelector('.workspace-card');
const notice=document.querySelector('#service-notice'),onboardingRoot=document.querySelector('#onboarding'),settingsRoot=document.querySelector('#settings'),settingsAuth=document.querySelector('#settings-auth'),workspaceActions=document.querySelector('.workspace-actions'),localIdentityRoot=document.querySelector('#local-identity'),accountMenu=document.querySelector('#account-menu'),accountLink=document.querySelector('#account-link'),tenantPickerSlot=document.querySelector('#tenant-picker-slot');
const accountLabel=document.querySelector('#account-label'),accountIdentity=document.querySelector('#account-identity');
const accountRoles=document.querySelector('#account-roles');
const entryEyebrow=document.querySelector('#entry-eyebrow'),entryTitle=document.querySelector('#entry-title'),entryDescription=document.querySelector('#entry-description'),cardEyebrow=document.querySelector('#card-eyebrow');
let platformRoleLabels=[];
/** Discard identity labels whenever the private session state is cleared. */
function clearAccountIdentity(){platformRoleLabels=[];accountRoles.replaceChildren();accountLabel.textContent='Account';accountIdentity.textContent='';accountLink.setAttribute('aria-label','Account settings');accountLink.removeAttribute('title');}
/** Display current assigned roles and their scope, separate from the signed-in identity. */
function renderAccountRoles(member,context){
 accountRoles.replaceChildren();
 if(!accountIdentity.textContent)return;
 accountRoles.append(dom('strong','Assigned roles'));
 const list=dom('ul'),rows=platformRoleLabels.map(label=>label+' · Platform');
 if(member&&context){
  for(const binding of context.bindings||[]){
   if(!binding.role_key)continue;
   const school=context.schools.find(item=>item.id===binding.school_id);
   const scope=binding.scope_kind==='organisation'?member.tenant_name:school?school.name+(binding.scope_kind==='campus'?' · Campus scope':''):binding.scope_kind==='entity'?'Accounting entity scope':'School scope';
   rows.push(roleLabel(binding.role_key)+' · '+scope);
  }
 }
 for(const row of [...new Set(rows)])list.append(dom('li',row));
 if(rows.length)accountRoles.append(list);
 else accountRoles.append(dom('p',member?'No role assigned in this organisation. Ask an Organisation Admin to assign your role.':'Choose an organisation to see your school roles.',{class:'note'}));
}
/** Use server-validated identity instead of the last username entered on this browser. */
function renderAccountIdentity(me){
 const label=me.username||me.display_name;
 accountLabel.textContent=label;
 accountIdentity.textContent='Signed in as '+me.display_name+(me.username?' ('+me.username+')':'');
 accountLink.setAttribute('aria-label','Account settings for '+label);
 accountLink.title=accountIdentity.textContent;
 platformRoleLabels=me.platform_roles.map(key=>({operations:'Platform Admin',security:'Platform Security',commercial:'Platform Commercial',support:'Platform Support',catalogue_approver:'Catalogue Approver'})[key]||roleLabel(key));
 renderAccountRoles(null,null);
}
function unavailable(message='Your workspace is temporarily unavailable. Please try again shortly.',resumeLogin=false){retry.dataset.resumeLogin=String(resumeLogin);notice.hidden=false;status.textContent=message;retry.disabled=false;retry.hidden=false;
 retry.setAttribute('aria-describedby',status.id);
 // Recover keyboard focus only when the interrupted screen has already removed its controls.
 if(document.activeElement===document.body)retry.focus();
}
const pendingLogoutStorage='myschool.pendingLogout';
function readPendingLogout(){try{const key=sessionStorage.getItem(pendingLogoutStorage);return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key||'')?key:null;}catch{return null;}}
function savePendingLogout(key){try{if(key)sessionStorage.setItem(pendingLogoutStorage,key);else sessionStorage.removeItem(pendingLogoutStorage);}catch{}}
let client,baseUrl,epoch=0,signingOut=false,logoutKey=readPendingLogout(),selectedTenantId=null,disposeOnboarding=null,familyPortalEnabled=false;
let passwordOnly=false,localEnabled=false,oidcEnabled=true,authStatusLoaded=false;
const returnKey='myschool.pendingRoute';
const sessionChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('myschool.sessionChanged'):null;
let sessionSnapshot=null,revalidatingEpoch=null,entryReads=null,familyRecovery=null;
/** Notify other tabs without persisting any account details or session credentials. */
function publishSessionChange(message='changed'){
 if(sessionChannel){sessionChannel.postMessage(message);return;}
 try{localStorage.setItem('myschool.sessionChanged',message);localStorage.removeItem('myschool.sessionChanged');}catch{/* Focus still rechecks access. */}
}
let peerSigningOut=false,peerUser=null;
/** Clear private views before a different tab's sign-out request finishes. */
function receiveSessionChange(message){
 if(signingOut||logoutKey)return;
 if(message==='signing-out'){
  if(!peerSigningOut)peerUser=sessionSnapshot?JSON.parse(sessionSnapshot).me.user_id:null;
  peerSigningOut=true;++epoch;selectedTenantId=null;
  forgetFamilyPage(true);clearPendingRoute();clearPrivate();showPendingLogout();
  account.textContent='Signing out in another tab. If it was interrupted, retry sign out here.';
 }else if(message==='changed'){
  // A new login can arrive without a preceding sign-out message.
  if(sessionSnapshot||familyRecovery){forgetFamilyPage(true);clearPendingRoute();}
  peerSigningOut=false;peerUser=null;selectedTenantId=null;logout.textContent='Sign out';
  if(!navigator.onLine){waitForConnection();return;}
  check(false);
 }
}
function supportedReturn(path){return typeof path==='string'&&(path==='/'||path==='/select-tenant'||path==='/platform/onboarding'||!!setupRoute(path)||!!familyRoute(path)||!!workspaceRoute(path)||/^\/tenants\/[0-9a-f-]{36}\/select-school$/.test(path));}
/** Route in-app links through the workspace so navigating does not reload the document. */
function handleInternalNavigation(event){
 if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 const anchor=event.target.closest?.('a[href]');if(!anchor||anchor.target&&anchor.target!=='_self'||anchor.hasAttribute('download'))return;
 const target=new URL(anchor.href,location.href);if(target.origin!==location.origin||target.pathname==='/platform/onboarding'||!supportedReturn(target.pathname))return;
 event.preventDefault();if(!workspace.canNavigate())return;history.pushState({},'',target.pathname+target.search+target.hash);window.dispatchEvent(new PopStateEvent('popstate'));
}
function clearPendingRoute(){try{sessionStorage.removeItem(returnKey);}catch{}}
function savePendingRoute(){try{sessionStorage.setItem(returnKey,supportedReturn(location.pathname)?location.pathname+location.search+location.hash:'/select-tenant');}catch{}}
function restorePendingRoute(){
 try{
  const path=sessionStorage.getItem(returnKey);clearPendingRoute();
  if(!path||location.pathname!=='/select-tenant')return;
  const target=new URL(path,location.origin);
  if(target.origin!==location.origin||!supportedReturn(target.pathname))return;
  history.replaceState({},'',target.pathname+target.search+target.hash);publishSessionChange();
 }catch{}
}
const localIdentity=mountLocalIdentity({root:localIdentityRoot,client:()=>client,onSignedIn:step=>session(++epoch,step==='login'),onSessionChanged:publishSessionChange});
let recentAuthDialog=null;
let disposeRecentAuth=null;
/** Confirm recent password proof without leaving or clearing the active Platform Admin form. */
function confirmRecentPlatformAccess(username,onConfirmed,onCancelled){
 if(!localEnabled||!username)return false;
 const stamp=epoch;
 disposeRecentAuth?.();recentAuthDialog?.close();recentAuthDialog?.remove();
 const dialog=dom('dialog',null,{class:'op-dialog','aria-label':'Confirm Platform Admin access'}),head=dom('div',null,{class:'op-dialog-head'}),root=dom('div');
 const close=actionButton({label:'Cancel',variant:'secondary',onClick:()=>dialog.close()});
 head.append(dom('h3','Confirm access to save'),close);dialog.append(head,root);document.body.append(dialog);
 let confirmed=false;
 const verifier=mountLocalIdentity({root,client:()=>client,onSessionChanged:publishSessionChange,onSignedIn:async()=>{confirmed=true;dialog.close();dialog.remove();recentAuthDialog=null;disposeRecentAuth=null;verifier.dispose();if(stamp===epoch)await onConfirmed();}});
 verifier.reauthenticate(username);recentAuthDialog=dialog;disposeRecentAuth=verifier.dispose;dialog.showModal();
 dialog.addEventListener('close',()=>{verifier.dispose();if(recentAuthDialog===dialog){recentAuthDialog=null;disposeRecentAuth=null;}dialog.remove();if(!confirmed&&stamp===epoch)onCancelled();},{once:true});
 return true;
}
// Generated by GitHub Copilot - Oct-30-2026
/** Open the existing account controls without changing the current workspace. */
function openAccount(){accountMenu.open=true;accountLink.focus();}
const workspace=createWorkspace({passwordOnly:()=>passwordOnly,root:selection,setupRoot:document.querySelector('#setup'),getClient:()=>client,getEpoch:()=>epoch,onSessionEnded:message=>{++epoch;forgetFamilyPage(true);clearPendingRoute();clearPrivate();showSignIn();account.textContent=message;},onAccessLost:()=>check(),onOpenAccount:openAccount,isFamilyPortalEnabled:()=>familyPortalEnabled,onRoleContext:renderAccountRoles});
/** Keep organisation choice bounded in the header even when the account belongs to many organisations. */
function renderOrganisationSwitcher(memberships,member){
 const field=dom(memberships.length>1?'label':'div',null,{class:'header-organisation'});
 const glyph=icon('Schools');glyph.classList.add('header-organisation-icon');
 const copy=dom('span',null,{class:'header-organisation-copy'});
 copy.append(dom('span','Current organisation',{class:'header-organisation-label'}));
 if(memberships.length>1){
  const select=dom('select',null,{'aria-label':'Organisation',title:member.tenant_name});
  for(const membership of memberships)select.append(dom('option',membership.tenant_name,{value:membership.tenant_id}));
  select.value=member.tenant_id;
  select.addEventListener('change',async()=>{const target=memberships.find(membership=>membership.tenant_id===select.value);if(!target)return;if(!workspace.canNavigate()){select.value=member.tenant_id;return;}selectedTenantId=target.tenant_id;history.pushState({},'',workspacePath(target.tenant_id));const next=++epoch;clearPrivate();await session(next);});
  copy.append(select);
 }else copy.append(dom('strong',member.tenant_name,{title:member.tenant_name}));
 field.append(glyph,copy);
 tenants.replaceChildren(field);tenantPickerSlot.append(tenants);
}
/** Give the signed-out and organisation-choice steps their own clear introduction. */
function setEntryCopy(signedIn,hasMemberships=true){
 document.body.classList.toggle('signed-in-entry',signedIn);
 entryEyebrow.textContent=signedIn?'SIGNED IN':'YOUR SCHOOL WORKSPACE';
 entryTitle.textContent=signedIn?hasMemberships?'Choose where to work.':'Your account is ready.':'Welcome to MySchool.';
 entryDescription.textContent=signedIn?hasMemberships?'Select an organisation to open its school workspace.':'There is no school workspace linked to this account yet.':'Sign in to work with your schools, students, staff and families.';
 cardEyebrow.textContent=signedIn?'YOUR ORGANISATIONS':'YOUR WORKSPACE';
}
 /** Drop the current family page before sign-out, even if the network request fails. */
function forgetFamilyPage(explicit=false){
 const family=familyRoute(location.pathname);
 if(!history.state?.familyMembership&&!history.state?.familyNotices&&!(explicit&&family))return;
 const {familyNotices,familyMembership,...remaining}=history.state||{};
 try{history.replaceState(remaining,'',family?'/login':location.href);}catch{/* Navigation may already be in progress. */}
}
function showSignIn(){forgetFamilyPage();selectedTenantId=null;setEntryCopy(false);accessHeading.textContent='Sign in to MySchool';settingsRoot.hidden=true;accountMenu.hidden=true;if(localIdentityRoot.parentElement!==workspaceActions)workspaceActions.prepend(localIdentityRoot);if(logout.parentElement!==workspaceActions)workspaceActions.append(logout);login.hidden=!oidcEnabled;if(localEnabled)localIdentity.signedOut();}
function clearPrivate(){
 familyRecovery=null;
 entryReads?.abort();entryReads=null;
 sessionSnapshot=null;disposeRecentAuth?.();recentAuthDialog?.close();recentAuthDialog?.remove();recentAuthDialog=null;disposeRecentAuth=null;clearAccountIdentity();clearNotifications();document.body.classList.remove('workspace-open','platform-view','signed-in-entry');accountMenu.open=false;settingsRoot.hidden=true;accountMenu.hidden=true;if(tenants.parentElement!==workspaceActions.parentElement)workspaceActions.before(tenants);if(localIdentityRoot.parentElement!==workspaceActions)workspaceActions.prepend(localIdentityRoot);if(logout.parentElement!==workspaceActions)workspaceActions.append(logout);localIdentity.clear();workspace.clear();disposeOnboarding?.();disposeOnboarding=null;onboardingRoot.replaceChildren();onboardingRoot.hidden=true;account.textContent='';tenants.replaceChildren();logout.hidden=true;}
/** Keep the retry available until the server has settled the pending sign-out. */
function showPendingLogout(){
 setEntryCopy(false);notice.hidden=true;retry.hidden=true;login.hidden=true;
 accessHeading.textContent='Sign out';logout.hidden=false;logout.textContent='Retry sign out';
 account.textContent='Sign-out could not be confirmed. Retry when your connection is available.';
}
function entryReader(current){
 entryReads??=new AbortController();
 const {signal}=entryReads;
 return get=>readSession(get,{
  signal,
  current:()=>current===epoch&&!signingOut&&!logoutKey,
  onRetry:()=>{if(!sessionSnapshot&&notice.hidden)account.textContent='Connection interrupted. Trying again…';}
 });
}
async function readConfig(signal){
 const response=await fetch('/config.json',{cache:'no-store',signal});
 if(!response.ok)throw Object.assign(Error('Configuration unavailable'),{status:response.status});
 return response.json();
}
// Only a failed family read may be retried automatically. Never replay credentials or writes.
/** Keep a single recovery target, scoped to this navigation and session. */
function entryFailure(error,current,message,resumeLogin,historyView){
 const reconnect=familyRoute(location.pathname)&&!resumeLogin&&!logoutKey&&
  (!navigator.onLine||error instanceof TypeError||error.name==='TimeoutError'||[408,502,503,504].includes(error.status));
 if(reconnect){
  familyRecovery={current,url:location.href,historyView};
  message=navigator.onLine?'Could not verify family access. Try again to reopen this page.':'You’re offline. We’ll check family access when you reconnect.';
 }
 unavailable(message,resumeLogin);
}
async function session(current=++epoch,passwordLogin=false,entryConfig=null,historyView=null){
 if(signingOut||current!==epoch)return null;
 clearPrivate();
 if(logoutKey){showPendingLogout();return null;}
 login.hidden=true;notice.hidden=true;retry.hidden=true;
 try{
  const read=entryReader(current);
  account.textContent=passwordLogin?'Opening your workspace…':'Checking your session…';
  // Reuse config only within this check. A later login still loads fresh flags.
  const api=client;
  // A successful password exchange already established a session. Keep anonymous probes sequential.
  let runtime,me,memberships;
  if(passwordLogin){
   [runtime,me,memberships]=await Promise.all([
    entryConfig||read(readConfig),read(signal=>api.me({signal})),read(signal=>api.memberships({signal}))
   ]);
  }else{
   runtime=entryConfig||await read(readConfig);if(current!==epoch)return null;
   me=await read(signal=>api.me({signal}));if(current!==epoch)return null;
   memberships=await read(signal=>api.memberships({signal}));
  }
  if(current!==epoch)return null;
  familyPortalEnabled=runtime.familyPortalEnabled===true;
  account.textContent='';restorePendingRoute();login.hidden=true;logout.hidden=false;settingsRoot.hidden=false;accountMenu.hidden=false;settingsAuth.replaceChildren(localIdentityRoot,logout);if(localEnabled&&me.password_available)localIdentity.signedIn({authLevel:me.auth_level});
  sessionSnapshot=JSON.stringify({me,memberships});
  renderAccountIdentity(me);
  const platformOperator=me.platform_roles.some(role=>['operations','security'].includes(role));
  accessHeading.textContent=platformOperator&&!memberships.length?'Platform administration':'Your schools';
  account.textContent=memberships.length?memberships.length===1?'1 organisation available.':memberships.length+' organisations available.':platformOperator?'Platform onboarding information is available below.':'No current school membership is available. A platform administrator must link your account to an organisation.';
  // Generated by GitHub Copilot - Oct-30-2026
  /** Keep platform onboarding out of normal school workspace unless explicitly opened. */
  const showPlatformOnboarding=platformOperator&&(!memberships.length||location.pathname==='/platform/onboarding');
  if(showPlatformOnboarding){
   document.body.classList.add('platform-view');
   let platformReady=false,platformUnavailable=false;
   if(['basic','mfa','strong'].includes(me.auth_level)){
    try{await client.listPlatformAccessProfiles();platformReady=true;}
    catch(error){if(error.status===401)throw error;if(error.status!==403)platformUnavailable=true;}
    if(current!==epoch)return null;
   }
   if(platformReady)disposeOnboarding=mountOnboarding({root:onboardingRoot,client,operatorId:me.user_id,isCurrent:()=>current===epoch,onIdentity:renderAccountIdentity,onRecentAuthRequired:(onConfirmed,onCancelled)=>confirmRecentPlatformAccess(me.password_available?me.username:null,onConfirmed,onCancelled),onSessionEnded:()=>{if(current!==epoch)return;++epoch;clearPrivate();showSignIn();account.textContent='Your session ended. Sign in again.';},onAccessLost:()=>{if(current!==epoch)return;session();}});
   else{
    const heading=pageHeader({title:'Platform administration unavailable',kicker:'PLATFORM ADMIN'}),message=dom('p'),recovery=dom('div',null,{class:'platform-access-message'}),actions=dom('div',null,{class:'platform-actions'});
    message.textContent=platformUnavailable?'The platform service is temporarily unavailable. Your session and organisation data are unchanged.':'This account no longer has Platform Admin access.';
    actions.append(actionButton({label:'Try again',variant:'primary',onClick:()=>session()}));
    recovery.append(heading,message,actions);onboardingRoot.replaceChildren(recovery);onboardingRoot.hidden=false;
   }
  }
  const deepTenant=setupRoute(location.pathname)?.tenantId||familyRoute(location.pathname)?.tenantId||workspaceRoute(location.pathname)?.tenantId||/^\/tenants\/([0-9a-f-]{36})\/select-school$/.exec(location.pathname)?.[1];
  let target=deepTenant||selectedTenantId,initialContext=null;
  // Only skip the chooser for a normal password login at the home page.
  // showContext still loads fresh permissions. Keep explicit selection and deep links intact.
  if(passwordLogin&&location.pathname==='/'&&!target&&!platformOperator&&memberships.length===1){
   selectedTenantId=target=memberships[0].tenant_id;
  }
  // A parent with one organisation should land with their children, without a school picker.
  if(!target&&memberships.length===1&&!platformOperator&&familyPortalEnabled){
   initialContext=await read(signal=>client.accessContext(memberships[0].tenant_id,{signal}));if(current!==epoch)return null;
   if(initialContext.permission_keys.includes('portal.children')&&initialContext.permission_keys.every(key=>key.startsWith('portal.'))){target=memberships[0].tenant_id;selectedTenantId=target;}
  }
  if(!target&&!showPlatformOnboarding){setEntryCopy(true,memberships.length>0);accessHeading.textContent=memberships.length?'Choose an organisation':'No organisations available';}
  for(const m of memberships){const button=actionButton({label:m.tenant_name,className:'tenant-tile',ariaLabel:m.tenant_name});button.dataset.monogram=m.tenant_name.trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join('')||'S';if(target===m.tenant_id){button.classList.add('is-selected');button.setAttribute('aria-current','true');}button.addEventListener('click',async()=>{selectedTenantId=m.tenant_id;const next=++epoch;clearPrivate();await session(next);});tenants.append(button);}
  if(target){const member=memberships.find(m=>m.tenant_id===target);if(member){workspaceCard.removeAttribute('aria-busy');accessHeading.textContent='School workspace';account.textContent='';renderOrganisationSwitcher(memberships,member);await workspace.showContext(member,current,initialContext,read,historyView);}else{selectedTenantId=null;selection.textContent='No current access to this organisation.';}}
  return{me,memberships};
 }catch(error){
  if(current!==epoch)return null;
  clearPrivate();
  if(error.status===401)showSignIn();
  else{setEntryCopy(false);accessHeading.textContent='Your workspace';entryFailure(error,current,'Your account could not be loaded. Please try again shortly.',passwordLogin,historyView);}
  return null;
 }
}
async function check(forceProbe=true,resumeLogin=false,historyView=null){
 if(signingOut||peerSigningOut)return;const current=++epoch;
 const finish=beginActivity();
 workspaceCard.setAttribute('aria-busy','true');retry.disabled=true;retry.hidden=true;notice.hidden=true;clearPrivate();accessHeading.textContent='Your workspace';login.hidden=true;account.textContent='';
 try{
  if(logoutKey&&client){showPendingLogout();return;}
  let runtime=null;
  if(forceProbe||!client||!authStatusLoaded){
   const read=entryReader(current);
   account.textContent='Connecting to MySchool…';
   runtime=await read(readConfig);if(current!==epoch)return;
   baseUrl=runtime.backendUrl===''?window.location.origin:runtime.backendUrl;
   familyPortalEnabled=runtime.familyPortalEnabled===true;client=apiClient(baseUrl);
   if(logoutKey){showPendingLogout();return;}
   const api=client,readyUrl=baseUrl+'/health/ready';
   const [,auth]=await Promise.all([
    read(async signal=>{
     const response=await fetch(readyUrl,{cache:'no-store',signal});
     if(!response.ok)throw Object.assign(Error('Service unavailable'),{status:response.status});
     // Finish the small readiness body before the deadline aborts its stream.
     await response.text();
    }),
    read(signal=>api.authStatus({signal}))
   ]);
   if(current!==epoch)return;
   account.textContent='';
   passwordOnly=auth.password_only===true;authStatusLoaded=auth.enabled;localEnabled=auth.local_enabled===true;oidcEnabled=auth.oidc_enabled!==false;
   if(!auth.enabled){account.textContent='Sign-in is not available yet. Please contact your administrator.';return;}
  }else account.textContent='';
  await session(current,resumeLogin,runtime,historyView);
 }catch(error){if(current===epoch){account.textContent='';entryFailure(error,current,undefined,resumeLogin,historyView);}}finally{finish();if(current===epoch){workspaceCard.removeAttribute('aria-busy');retry.disabled=false;}}
}
/** Revalidate entry pages that do not have a school workspace to recheck on focus. */
async function revalidateSession(){
 // A tab can miss logout completion. Never restore the account that was signing out.
 if(peerSigningOut&&client&&!signingOut&&!logoutKey){
  const stamp=epoch;
  try{
   const me=await client.me({signal:AbortSignal.timeout(5000)});
   if(!peerUser||me.user_id===peerUser)return;
  }catch(error){if(error.status!==401)return;}
  if(stamp===epoch&&peerSigningOut)receiveSessionChange('changed');
  return;
 }
 if(signingOut||logoutKey||disposeOnboarding||!sessionSnapshot||revalidatingEpoch===epoch)return;
 const current=epoch;revalidatingEpoch=current;
 try{
  if(await workspace.revalidate(revalidateSession)||current!==epoch)return;
  const read=entryReader(current);
  const me=await read(signal=>client.me({signal}));
  if(current!==epoch)return;
  const memberships=await read(signal=>client.memberships({signal}));
  if(current===epoch&&JSON.stringify({me,memberships})!==sessionSnapshot){selectedTenantId=null;check(false);}
 }catch(error){
  if(current!==epoch)return;
  if(error.status===401){++epoch;clearPrivate();showSignIn();account.textContent='Your session ended. Sign in again.';}
  else{++epoch;clearPrivate();setEntryCopy(false);accessHeading.textContent='Your workspace';unavailable('Your account could not be loaded. Please try again shortly.');}
 }finally{if(revalidatingEpoch===current)revalidatingEpoch=null;}
}
login.addEventListener('click',()=>{savePendingRoute();window.location.assign(baseUrl+'/auth/login?returnTo=%2Fselect-tenant');});
logout.addEventListener('click',async()=>{
 if(signingOut||!client||!canLeaveHistory(document.querySelector('#setup')))return;
 peerSigningOut=false;signingOut=true;logoutKey??=crypto.randomUUID();savePendingLogout(logoutKey);++epoch;
 logout.disabled=true;forgetFamilyPage(true);clearPendingRoute();clearPrivate();login.hidden=true;
 publishSessionChange('signing-out');
 let providerLogoutUrl,message='Signed out of MySchool.';
 try{({providerLogoutUrl}=await client.logout({key:logoutKey}));}
 catch(error){
  if(error.status!==401){showPendingLogout();return;}
  message='Your MySchool session is no longer active.';
 }finally{signingOut=false;logout.disabled=false;retry.disabled=false;}
 logoutKey=null;savePendingLogout(null);logout.textContent='Sign out';publishSessionChange();
 if(providerLogoutUrl){window.location.assign(providerLogoutUrl);return;}
 if(!authStatusLoaded){await check();if(accountMenu.hidden===false||!notice.hidden||!authStatusLoaded)return;}
 else showSignIn();
 account.textContent=message;
});
retry.prepend(icon('Refresh'));
retry.addEventListener('click',()=>{
 // After accepted credentials only refresh the session and its permissions. Initial startup still probes both services.
 const resume=retry.dataset.resumeLogin==='true';
 check(!resume,resume,familyRecovery?.historyView);
});
/** Dismiss account controls and restore keyboard focus to their trigger. */
accountMenu.addEventListener('keydown',event=>{if(event.key==='Escape'&&accountMenu.open){accountMenu.open=false;accountLink.focus();}});
/** Dismiss the account popover when the user continues elsewhere. */
document.addEventListener('pointerdown',event=>{if(accountMenu.open&&!accountMenu.contains(event.target))accountMenu.open=false;});
document.addEventListener('click',handleInternalNavigation);
/** Drop in-flight family reads before another account can take over the browser. */
function waitForConnection(){
 const historyView=captureFamilyHistory(selection);
 const current=++epoch;
 clearPrivate();
 selectedTenantId=null;
 workspaceCard.removeAttribute('aria-busy');
 login.hidden=true;accessHeading.textContent='Your workspace';
 familyRecovery={current,url:location.href,historyView};
 unavailable('You’re offline. We’ll check your account when you reconnect.');
}
window.addEventListener('offline',()=>{
 if(!signingOut&&!peerSigningOut&&!logoutKey&&selection.querySelector('.family-portal'))waitForConnection();
});
window.addEventListener('online',()=>{
 if(peerSigningOut){revalidateSession();return;}
 if(familyRecovery?.current===epoch&&familyRecovery.url===location.href&&!signingOut&&!logoutKey)check(false,false,familyRecovery.historyView);
});
window.addEventListener('pageshow',event=>{if(event.persisted)check();});
window.addEventListener('popstate',()=>{clearNotifications();if(signingOut)return;if(peerSigningOut){forgetFamilyPage(true);revalidateSession();return;}if(logoutKey||!workspace.routeChanged())check(false);});
sessionChannel?.addEventListener('message',event=>receiveSessionChange(event.data));
if(!sessionChannel)window.addEventListener('storage',event=>{if(event.key==='myschool.sessionChanged')receiveSessionChange(event.newValue);});
// Chromium can close family print preview without returning a focus event.
window.addEventListener('afterprint',()=>{
 if(document.querySelector('.family-fee-receipt[data-print-scope],.family-print-sheet[data-print-scope]'))revalidateSession();
});
window.addEventListener('focus',revalidateSession);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')revalidateSession();});
check();
