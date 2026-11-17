import {dom,actionButton} from './ui.js';

const activities=new Set(),listeners=new Set();

/** Publish presentation state without coupling the API transport to a mounted page. */
function publish(event){for(const listener of listeners)listener(event);}

/** Track overlapping requests; the returned release is safe to call more than once. */
export function beginActivity(){
 const token=Symbol();activities.add(token);publish({type:'activity',busy:true});
 return()=>{if(activities.delete(token))publish({type:'activity',busy:activities.size>0});};
}

/** Announce a confirmed user action; owners decide when a result is actually successful. */
export function notify(message,{tone='success'}={}){
 if(message)publish({type:'toast',message:String(message),tone:['success','error','info'].includes(tone)?tone:'info'});
}

/** Remove transient private messages when the session or workspace changes. */
export function clearNotifications(){publish({type:'clear'});}

/** Mount the single application progress indicator and accessible toast region. */
export function mountFeedback(root=document.body){
 const progress=dom('div',null,{class:'ui-progress',hidden:true,'aria-hidden':'true'});
 const region=dom('div',null,{class:'ui-toasts',role:'region','aria-label':'Notifications'});
 root.append(progress,region);
 const dismissals=new Map();
 let activityDelay=null;
 /** Clear timers as well as nodes so dismissed messages cannot outlive their workspace. */
 function clear(){for(const dismiss of [...dismissals.values()])dismiss();}
 /** Render a bounded notification without moving focus away from the current task. */
 function showToast({message,tone}){
  if([...region.children].some(item=>item.dataset.message===message))return;
  if(region.childElementCount>=3)dismissals.get(region.firstElementChild)?.();
  const toast=dom('div',null,{class:'ui-toast ui-toast--'+tone,role:tone==='error'?'alert':'status','aria-atomic':'true'});
  toast.dataset.message=message;
  const text=dom('p',message),close=actionButton({label:'×',variant:'quiet',ariaLabel:'Dismiss notification'});
  let timer;
  /** Release the notification and its timer on dismiss, timeout or context change. */
  function dismiss(){clearTimeout(timer);dismissals.delete(toast);toast.remove();}
  /** Keep keyboard and pointer users in control of when a message disappears. */
  function schedule(){clearTimeout(timer);if(tone!=='error'&&!toast.matches(':hover')&&!toast.contains(document.activeElement))timer=setTimeout(dismiss,6000);}
  close.addEventListener('click',dismiss);
  toast.addEventListener('pointerenter',()=>clearTimeout(timer));
  toast.addEventListener('pointerleave',schedule);
  toast.addEventListener('focusin',()=>clearTimeout(timer));
  toast.addEventListener('focusout',event=>{if(!toast.contains(event.relatedTarget))schedule();});
  toast.append(text,close);region.append(toast);dismissals.set(toast,dismiss);schedule();
 }
 /** Delay short requests to avoid flicker while preserving concurrent request tracking. */
 function update(event){
  if(event.type==='clear'){clear();return;}
  if(event.type==='toast'){showToast(event);return;}
  if(event.type==='activity'){
   if(event.busy){if(progress.hidden&&activityDelay===null)activityDelay=setTimeout(()=>{progress.hidden=false;activityDelay=null;},150);}
   else{clearTimeout(activityDelay);activityDelay=null;progress.hidden=true;}
  }
 }
 listeners.add(update);
 return()=>{listeners.delete(update);clearTimeout(activityDelay);clear();progress.remove();region.remove();};
}
