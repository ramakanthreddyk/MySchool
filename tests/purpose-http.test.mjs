import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {purposeHttp} from '../backend/registry/purpose-http.mjs';
import {apiClient} from '../frontend/api-client.js';
const tenant='10000000-0000-0000-0000-000000000001',id='20000000-0000-0000-0000-000000000001';
const settings={secure:false,webOrigin:'https://school.example.test'};
async function invoke(path,{method='POST',headers={},body={reason:'Reviewed withdrawal'},service={purposeCommand:async()=>({id,version:2})}}={}){
 const req=Readable.from([Buffer.from(JSON.stringify(body))]);req.method=method;req.headers={cookie:'myschool_session='+'a'.repeat(43),origin:settings.webOrigin,'x-requested-with':'MySchool','content-type':'application/json','idempotency-key':'stable-purpose-request-key','if-match':'"1"',...headers};
 let result;const responseHeaders={'X-Correlation-ID':'test'};
 const handled=await purposeHttp({settings,service})(req,{},new URL('https://api.example.test/api/v1/tenants/'+tenant+'/guardian-access-grants/'+path),responseHeaders,(status,body)=>{result={status,body};});
 return{handled,headers:responseHeaders,...result};
}
test('Purpose HTTP enforces cookie auth, CSRF, JSON bounds and source version headers',async()=>{
 const path=id+'/commands/revoke';
 assert.equal((await invoke(path,{headers:{cookie:''}})).status,401);
 assert.equal((await invoke(path,{headers:{authorization:'Bearer x'}})).status,401);
 assert.equal((await invoke(path,{headers:{origin:'https://other.example.test'}})).status,403);
 assert.equal((await invoke(path,{headers:{'x-requested-with':''}})).status,403);
 assert.equal((await invoke(path,{method:'GET'})).status,405);
 assert.equal((await invoke(path,{headers:{'if-match':undefined}})).status,422);
 assert.equal((await invoke(path,{body:{reason:'x'.repeat(9000)}})).status,422);
 assert.equal((await invoke(path,{service:null})).status,503);
});
test('Purpose HTTP routes immediate grant/revoke and returns a closed receipt with ETag',async()=>{
 const calls=[],service={purposeCommand:async(...args)=>{calls.push(args);return{id,version:2};}};
 const r=await invoke(id+'/commands/revoke',{service});assert.equal(r.status,200);assert.deepEqual(r.body,{id,version:2});assert.equal(r.headers.ETag,'"2"');assert.equal(calls[0][1],'revoke');assert.equal(calls[0][2],id);assert.equal(calls[0][4].version,1);
 const grant=await invoke('commands/grant',{headers:{'if-match':undefined},service});assert.equal(grant.status,200);assert.equal(calls[1][1],'grant');assert.equal(calls[1][2],undefined);
 assert.equal((await invoke('commands/grant')).status,422);
});
test('Generated purpose browser client sends stable idempotency and revoke If-Match',async()=>{
 const prior=globalThis.fetch,calls=[];globalThis.fetch=async(url,options)=>{calls.push({url,options});return Response.json({id,version:2});};
 try{
  const client=apiClient('https://api.example.test');await client.grantGuardianPurposes(tenant,{reason:'Reviewed'},{key:'stable-key'});await client.revokeGuardianPurposes(tenant,id,{reason:'Withdraw'},{key:'stable-revoke-key',etag:'"1"'});
  assert.equal(new URL(calls[0].url).pathname,'/api/v1/tenants/'+tenant+'/guardian-access-grants/commands/grant');assert.equal(calls[0].options.headers['Idempotency-Key'],'stable-key');assert.equal(calls[1].options.headers['If-Match'],'"1"');assert.equal(calls[1].options.credentials,'include');
 }finally{globalThis.fetch=prior;}
});

test('Purpose review context is a session-authenticated bounded GET with no write headers',async()=>{
 let seen;
 const service={purposeContext:async(request,link)=>{seen={request,link};return{accounts:[],grants:[]};}};
 async function read({method='GET',cookie='myschool_session='+'a'.repeat(43),query='',backend=service}={}){
  const req=Readable.from([]);req.method=method;req.headers={cookie};let result;
  const handled=await purposeHttp({settings,service:backend})(req,{},new URL('https://api.example.test/api/v1/tenants/'+tenant+'/guardian-links/'+id+'/purpose-access'+query),{'X-Correlation-ID':'test'},(status,body)=>{result={status,body};});return{handled,...result};
 }
 assert.equal((await read()).status,200);assert.equal(seen.link,id);assert.equal(seen.request.tenant,tenant);
 assert.equal((await read({cookie:''})).status,401);assert.equal((await read({method:'POST'})).status,405);assert.equal((await read({query:'?limit=10000'})).status,422);assert.equal((await read({backend:null})).status,503);
});
