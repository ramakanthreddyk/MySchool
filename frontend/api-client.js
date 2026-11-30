import {identityRoutes} from './api-routes.js';
import {identityClient} from './api/identity-client.js';
import {employeeClient} from './api/employee-client.js';
import {guardianClient} from './api/guardian-client.js';
import {evidenceClient} from './api/evidence-client.js';
import {schoolClient} from './api/school-client.js';
import {sessionClient} from './api/session-client.js';
import {beginActivity} from './ui-feedback.js';
/** Browser transport keeps cookies out of JS/storage. @returns {import('./api-types').ApiClient} */
export function apiClient(baseUrl){
 async function request(path,options={}){
  const finish=beginActivity();
  try{
  const response=await fetch(baseUrl+path,{cache:'no-store',credentials:'include',...options,signal:options.signal||AbortSignal.timeout(30000)});
  let data;try{data=await response.json();}catch{data=null;}
  if(!response.ok){const error=new Error(data?.message||'Request failed');error.status=response.status;error.code=data?.code;throw error;}
  return{data,response};
  }finally{finish();}
 }
 const deadline=(signal,ms)=>signal?AbortSignal.any([signal,AbortSignal.timeout(ms)]):AbortSignal.timeout(ms);
 return {
  ...identityClient({routes:identityRoutes,request,deadline}),
  ...employeeClient({routes:identityRoutes,request,deadline}),
  ...guardianClient({routes:identityRoutes,request,deadline}),
    ...evidenceClient({routes:identityRoutes,request,deadline,baseUrl}),
  ...schoolClient({routes:identityRoutes,request,deadline}),
    ...sessionClient({routes:identityRoutes,request,deadline})
 };
}
