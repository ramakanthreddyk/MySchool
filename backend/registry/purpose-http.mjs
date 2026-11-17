import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {expectedVersion} from '../setup/input.mjs';
import {setupError} from '../setup/service.mjs';
export function purposeHttp({settings,service}){return async(req,res,url,headers,send)=>{
 const match=/^\/api\/v1\/tenants\/([^/]+)\/guardian-access-grants(?:\/([^/]+))?\/commands\/(grant|revoke)$/.exec(url.pathname);
 const context=/^\/api\/v1\/tenants\/([^/]+)\/guardian-links\/([^/]+)\/purpose-access$/.exec(url.pathname);
 if(!match&&!context)return false;
 try{
  const token=readCookie(req.headers.cookie,cookieName(settings,'session'));if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
  if(context){if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);if(url.search)throw new AuthError('VALIDATION_FAILED',422);if(!service?.purposeContext)throw new AuthError('UNAVAILABLE',503);send(200,await service.purposeContext({tenant:context[1],token,correlationId:headers['X-Correlation-ID']},context[2]));return true;}
  const [,tenant,id,action]=match;
  if(req.method!=='POST'||Boolean(id)!==(action==='revoke'))throw new AuthError('METHOD_NOT_ALLOWED',405);
  if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
  if(url.search||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||action==='grant'&&req.headers['if-match']!==undefined)throw new AuthError('VALIDATION_FAILED',422);
  const version=action==='revoke'?expectedVersion(req.headers['if-match']):undefined;
  const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>8192)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
  let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
  if(!service?.purposeCommand)throw new AuthError('UNAVAILABLE',503);
  const result=await service.purposeCommand({tenant,token,correlationId:headers['X-Correlation-ID']},action,id,body,{key:req.headers['idempotency-key'],version});
  headers.ETag='"'+result.version+'"';send(200,result);
 }catch(error){const safe=setupError(error);send(safe.status,{code:safe.code,message:safe.status===412?'This access record changed. Reload it before saving.':'The family access request could not be completed.',correlation_id:headers['X-Correlation-ID']});}
 return true;
};}
