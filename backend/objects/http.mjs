import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {expectedVersion} from '../setup/input.mjs';
import {setupError} from '../setup/service.mjs';
const fail=(code='VALIDATION_FAILED',status=422)=>{throw new AuthError(code,status);};
async function body(req,limit){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>limit)fail();chunks.push(chunk);}return Buffer.concat(chunks);}
export function objectHttp({settings,service}){
 return async(req,res,url,headers,send)=>{
  const match=/^\/api\/v1\/tenants\/([^/]+)\/objects\/(upload|([^/]+)\/(complete|download|content))$/.exec(url.pathname);if(!match)return false;
  try{
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));if(!token||req.headers.authorization)fail('UNAUTHENTICATED',401);
   if(!service)fail('UNAVAILABLE',503);
   const tenant=match[1],id=match[3],action=match[4]||'upload',request={tenant,token,correlationId:headers['X-Correlation-ID']};
   if(action==='content'){
    if([...url.searchParams.keys()].some(k=>k!=='token')||url.searchParams.getAll('token').length!==1)fail();request.urlToken=url.searchParams.get('token');
    if(req.headers['x-requested-with']!=='MySchool')fail('FORBIDDEN',403);
    if(req.method==='GET'){
     const data=await service.read(request,id),ext={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'}[data.contentType]||'bin';
     res.once('close',()=>data.bytes.fill(0));res.writeHead(200,{...headers,'Content-Type':data.contentType,'Content-Length':String(data.bytes.length),'Content-Disposition':'attachment; filename="evidence.'+ext+'"','Referrer-Policy':'no-referrer'});res.end(data.bytes,()=>data.bytes.fill(0));return true;
    }
    if(req.method!=='PUT')fail('METHOD_NOT_ALLOWED',405);
    if(req.headers.origin!==settings.webOrigin)fail('FORBIDDEN',403);
    if(req.headers['content-encoding']&&req.headers['content-encoding']!=='identity')fail();
    request.uploadVersion=expectedVersion(req.headers['if-match']);request.uploadKey=req.headers['idempotency-key'];
    const target=await service.preflight(request,id);
    if(req.headers['content-type']!==target.contentType||req.headers['content-length']!==undefined&&req.headers['content-length']!==String(target.byteSize))fail();
    const bytes=await body(req,Math.min(target.byteSize,service.maxBytes));try{const result=await service.put(request,id,bytes,target.contentType);res.writeHead(204,{...headers,ETag:'"'+result.version+'"'});res.end();}finally{bytes.fill(0);}return true;
   }
   if([...url.searchParams.keys()].length)fail();
   if(action==='download'){
    if(req.method!=='GET')fail('METHOD_NOT_ALLOWED',405);send(200,await service.download(request,id));return true;
   }
   if(req.method!=='POST')fail('METHOD_NOT_ALLOWED',405);
   if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')fail('FORBIDDEN',403);
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail();
   let parsed;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await body(req,8192)));}catch(e){if(e instanceof AuthError)throw e;fail();}
   const options={version:expectedVersion(req.headers['if-match']),key:req.headers['idempotency-key']};
   const result=action==='upload'?await service.reserve(request,parsed,options):await service.complete(request,id,parsed,options);
   if(action==='complete')headers.ETag='"'+result.version+'"';send(200,result);return true;
  }catch(e){const safe=setupError(e);send(safe.status,{code:safe.code,message:safe.code==='VERSION_MISMATCH'?'The record changed. Reload it before continuing.':safe.code==='EVIDENCE_NOT_CLEAN'?'This evidence is not ready to download.':'The evidence request could not be completed.',correlation_id:headers['X-Correlation-ID']});}
  return true;
 };
}
