import {actionButton,dataTable,dom,emptyState,formField,pagination,statusBadge} from './ui.js';

const pageSize=25;

/** Mount the same directory under each administrator's server-verified scope. */
export function mountUserAccess({root,client,tenantId,schools,allSchools=false,platform=false,initialSchoolId=null,isCurrent,onSessionEnded}){
 const controller=new AbortController();
 const current=()=>!controller.signal.aborted&&isCurrent();
 const school=dom('select'),search=dom('input',null,{type:'search',maxlength:100}),filter=dom('form',null,{class:'inline','aria-label':'Filter users'});
 if(allSchools)school.append(new Option('Entire organisation',''));
 for(const item of schools)school.append(new Option(item.name,item.id||item.school_id));
 if(initialSchoolId&&[...school.options].some(option=>option.value===initialSchoolId))school.value=initialSchoolId;
 const apply=dom('button','Search',{type:'submit'}),refresh=actionButton({label:'Refresh users',onClick:()=>load()});
 filter.append(formField('Scope',school),formField('Name or role',search),apply,refresh);
 const status=dom('p',null,{role:'status','aria-live':'polite'}),content=dom('div');
 const guidance=platform?'Manage organisation membership here. Organisation Admin sign-in controls are on the Administrators tab.':allSchools?'Manage organisation access for school administrators, staff and parents. Assign school roles from Staff directory and connect guardian accounts from Parents & guardians.':'Manage access for staff and parents assigned only to this school. An Organisation Admin handles users with access across schools; school roles remain in Staff directory.';
 root.replaceChildren(dom('p',guidance,{class:'note'}),filter,status,content);
 let revision=0,offset=0,q='',busy=false;

 /** Remove the previous scope before a new response can be displayed. */
 function dispose(){controller.abort();root.replaceChildren();}

 /** Build row actions from what the server says the current administrator may do. */
 function render({items,total}){
  if(!items.length){content.replaceChildren(emptyState({title:'No users found',description:'Choose another scope or search for a different name or role.',level:4}));return;}
  const rows=items.map(item=>{
   const badge=statusBadge(item.status);
   if(item.user_status!=='active')badge.append(dom('span',' · Account '+item.user_status));
   const label=item.action==='suspend'?'Suspend access':'Restore access';
   return[item.display_name,item.roles.join(', ')||'No current roles',item.schools.join(', ')||'—',badge,
    item.action?actionButton({label,ariaLabel:label+' for '+item.display_name,onClick:()=>changeAccess(item)}):'—'];
  });
  const table=dom('div',null,{class:'table-scroll'});table.append(dataTable('Users',['User','Roles','Schools','Access','Actions'],rows,{rowHeader:true}));
  content.replaceChildren(table);
  if(total>pageSize)content.append(pagination({page:offset/pageSize+1,hasPrevious:offset>0,hasNext:offset+items.length<total,label:'Users',
   onPrevious:()=>{offset-=pageSize;load();},onNext:()=>{offset+=pageSize;load();}}));
 }

 /** Keep permission failures from leaving a cached user directory on screen. */
 function accessError(error){
  if(error.status===401){dispose();onSessionEnded();return true;}
  if([403,404].includes(error.status)){
   content.replaceChildren();status.textContent='User access is unavailable for this scope.';
   return true;
  }
  return false;
 }

 /** Scope, search and pagination are applied on the server. */
 async function load(message=''){
  if(!current()||busy)return;
  const stamp=++revision;
  content.replaceChildren();content.setAttribute('aria-busy','true');status.textContent='Loading users…';
  try{
   const result=await client.userAccess(tenantId,{platform,schoolId:school.value||null,q,offset,signal:controller.signal});
   if(!current()||stamp!==revision)return;
   render(result);status.textContent=message||`${result.total} ${result.total===1?'user':'users'}`;
  }catch(error){
   if(current()&&stamp===revision&&!accessError(error))status.textContent='Users could not be loaded. Refresh users to try again.';
  }finally{if(current()&&stamp===revision)content.removeAttribute('aria-busy');}
 }

 /** Confirm the organisation-wide effect and reload the authoritative version after every attempt. */
 async function changeAccess(item){
  if(busy||!current())return;
  const suspending=item.action==='suspend';
  if(!window.confirm(suspending?`Suspend ${item.display_name}’s access in this organisation?`:`Restore ${item.display_name}’s assigned access in this organisation?`))return;
  busy=true;++revision;content.replaceChildren();school.disabled=search.disabled=apply.disabled=refresh.disabled=true;
  status.textContent=suspending?'Suspending access…':'Restoring access…';
  let message;
  try{
   await client.setUserAccess(tenantId,item.id,item.action,{platform,schoolId:school.value||null,version:item.version,signal:controller.signal});
   message=suspending?'Access suspended.':'Access restored.';
  }catch(error){
   if(!current()||accessError(error))return;
   message=[409,412].includes(error.status)?'Access changed. Review the refreshed list before trying again.':'The change could not be confirmed. Review the refreshed access status.';
  }finally{
   busy=false;
   if(current())school.disabled=search.disabled=apply.disabled=refresh.disabled=false;
  }
  await load(message);
 }

 school.addEventListener('change',()=>{offset=0;q=search.value.trim();load();});
 filter.addEventListener('submit',event=>{event.preventDefault();offset=0;q=search.value.trim();load();});
 load();return dispose;
}
