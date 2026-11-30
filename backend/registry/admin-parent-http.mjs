import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {expectedVersion} from '../setup/input.mjs';
import {setupError} from '../setup/service.mjs';

/** Route the normal Admin confirmation owner before generic Setup paths. */
export function adminParentHttp({settings,service}){
 return async(req,res,url,headers,send)=>{
  const match=/^\/api\/v1\/tenants\/([^/]+)\/guardian-links\/([^/]+)\/admin-relationship(?:\/commands\/(confirm|revoke))?$/.exec(url.pathname);
  if(!match)return false;
  try{
   if(url.search)throw new AuthError('VALIDATION_FAILED',422);
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));
   if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
   const request={tenant:match[1],token,correlationId:headers['X-Correlation-ID']};
   if(!match[3]){if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);send(200,await service.context(request,match[2]));return true;}
   if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
   if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>8192)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
   let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
   const result=await service.decide(request,match[2],match[3],body,{key:req.headers['idempotency-key'],version:expectedVersion(req.headers['if-match'])});
   headers.ETag='"'+result.version+'"';send(200,result);
  }catch(error){const e=setupError(error);send(e.status,{code:e.code,message:e.status===412?'This relationship changed. Reopen it before deciding.':'The relationship decision could not be completed.',correlation_id:headers['X-Correlation-ID']});}
  return true;
 };
}
