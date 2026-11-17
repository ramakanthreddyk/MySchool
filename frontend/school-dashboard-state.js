/** Keep one active dashboard request and reject results from older school selections. */
export function createDashboardRequestState(isCurrent){
 let revision=0,controller=null,disposed=false;
 return{
  begin(){revision++;controller?.abort();controller=new AbortController();return{stamp:revision,signal:controller.signal};},
  isCurrent(stamp){return !disposed&&isCurrent()&&stamp===revision;},
  dispose(){disposed=true;revision++;controller?.abort();controller=null;}
 };
}
