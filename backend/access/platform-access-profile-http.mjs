import {cookieName,readCookie} from '../auth/cookies.mjs';
import {AuthError} from '../auth/store.mjs';
import {hash} from '../auth/crypto.mjs';
import {assignPlatformAccessProfile,listPlatformAccessProfiles} from './platform-access-profiles.mjs';

const tenantPath=/^\/api\/v1\/platform\/organisations\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/access-profile$/;

/** Handle platform access-profile monitoring and assignment with browser-session CSRF checks. */
export function platformAccessProfileHttp({store,settings}){
 return async(req,res,url,headers,send)=>{
  const path=url.pathname,isList=path==='/api/v1/platform/access-profiles',match=tenantPath.exec(path);
  if(!isList&&!match)return false;
  const fail=(code,status)=>send(status,{code,message:'Request could not be authorized.',correlation_id:headers['X-Correlation-ID']});
  try{
   if(req.headers.authorization)throw new AuthError('UNAUTHENTICATED');
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));if(!token)throw new AuthError('UNAUTHENTICATED');
   if(isList){
    if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);
    const data=await store.withActor(token,(client,who)=>listPlatformAccessProfiles(client,{...who,session_token:token},settings));
    headers.ETag='"'+hash(JSON.stringify(data)).toString('hex')+'"';send(200,data);return true;
   }
   if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
   if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('FORBIDDEN',403);
   const key=req.headers['idempotency-key'],etag=/^"(0|[1-9][0-9]*)"$/.exec(req.headers['if-match']||'');
   if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!etag)throw new AuthError('VALIDATION_FAILED',422);
   const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>4096)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
   let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
   const data=await store.withActor(token,(client,who)=>assignPlatformAccessProfile(client,who,settings,{token,tenantId:match[1],body,key,version:Number(etag[1]),correlationId:headers['X-Correlation-ID']}),{serializable:true});
   headers.ETag='"'+data.profile_version+'"';send(200,data);return true;
  }catch(error){if(error instanceof AuthError)fail(error.code,error.status);else fail('UNAVAILABLE',503);}
  return true;
 };
}