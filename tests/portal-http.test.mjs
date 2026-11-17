import {test} from 'node:test';
import assert from 'node:assert/strict';
import {portalHttp} from '../backend/portal/http.mjs';
import {apiClient} from '../frontend/api-client.js';
const tenant='10000000-0000-0000-0000-000000000001',student='20000000-0000-0000-0000-000000000001';
const cookie='myschool_session='+'a'.repeat(43);
async function invoke(path,{method='GET',headers={cookie},service}={}){
 let result;
 const handled=await portalHttp({settings:{secure:false},service})({method,headers},{},new URL('https://example.test/api/v1/tenants/'+tenant+'/portal/'+path),{'X-Correlation-ID':'test'},(status,body)=>{result={status,body};});
 return{handled,...result};
}
test('Portal endpoints fail closed without an owner and require a signed cookie',async()=>{
 for(const path of ['children','attendance?studentId='+student]){
  const r=await invoke(path);assert.equal(r.status,503);assert.equal(r.body.code,'UNAVAILABLE');assert.equal(JSON.stringify(r).includes(student),false);
 }
 assert.equal((await invoke('children',{headers:{}})).status,401);
 assert.equal((await invoke('children',{headers:{cookie,authorization:'Bearer x'}})).status,401);
 assert.equal((await invoke('children',{method:'POST'})).status,405);
});
test('Portal parses the canonical attendance query and bounds pagination before invoking an owner',async()=>{
 const calls=[],service={attendance:async input=>{calls.push(input);return{items:[],next_cursor:null};}};
 const r=await invoke('attendance?studentId='+student+'&limit=12',{service});assert.equal(r.status,200);assert.equal(calls[0].studentId,student);assert.equal(calls[0].tenant,tenant);assert.equal(calls[0].limit,12);
 for(const path of ['attendance','attendance?studentId=invalid','attendance?studentId='+student+'&limit=101','children?limit=0','children?limit=1e1','children?cursor=','children?unexpected=true','children?limit=1&limit=2'])assert.equal((await invoke(path,{service})).status,422,path);
 assert.equal(calls.length,1);assert.equal((await invoke('attendance/'+student,{service})).handled,false);
});
test('Child overview requires a child filter and calls only the scoped owner',async()=>{
 const calls=[],service={childOverview:async input=>{calls.push(input);return{child:{id:student,display_name:'Linked child'}};}};
 assert.equal((await invoke('child-overview',{service})).status,422);
 assert.equal((await invoke('child-overview?studentId='+student+'&limit=2',{service})).status,422);
 const result=await invoke('child-overview?studentId='+student,{service});
 assert.equal(result.status,200);assert.equal(result.body.child.id,student);
 assert.equal(calls.length,1);assert.equal(calls[0].studentId,student);
});
test('Portal browser client follows generated paths and sends child IDs as query values',async()=>{
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({items:[],next_cursor:null}),{status:200,headers:{'Content-Type':'application/json'}});};
 try{
  const client=apiClient('https://example.test');await client.portalAttendance(tenant,student,{limit:10});await client.portalChildren(tenant,{limit:5});
  const url=new URL(calls[0].url);assert.equal(url.pathname,'/api/v1/tenants/'+tenant+'/portal/attendance');assert.equal(url.searchParams.get('studentId'),student);assert.equal(url.searchParams.get('limit'),'10');assert.equal(calls[0].options.credentials,'include');assert.equal(calls[0].options.cache,'no-store');
 }finally{globalThis.fetch=original;}
});
