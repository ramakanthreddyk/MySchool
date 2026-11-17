import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {expectedVersion} from '../setup/input.mjs';
import {setupError} from '../setup/service.mjs';
export function accountInvitationHttp({settings,service}){
 return async(req,res,url,headers,send)=>{
  const staff=/^\/api\/v1\/tenants\/([^/]+)\/guardians\/([^/]+)\/account-invitations(?:\/([^/]+)\/revoke)?$/.exec(url.pathname),claim=/^\/api\/v1\/tenants\/([^/]+)\/me\/guardian-account-claims$/.exec(url.pathname);if(!staff&&!claim)return false;
  try{
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);if(!service)throw new AuthError('UNAVAILABLE',503);if(url.search)throw new AuthError('VALIDATION_FAILED',422);
   const request={tenant:(staff||claim)[1],token,correlationId:headers['X-Correlation-ID']};
   if(staff&&!staff[3]&&req.method==='GET'){send(200,await service.invitationList(request,staff[2]));return true;}
   if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
   if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>8192)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
   const options={key:req.headers['idempotency-key']};if(claim){if(req.headers['if-match']!==undefined)throw new AuthError('VALIDATION_FAILED',422);}else options.version=expectedVersion(req.headers['if-match']);
   const result=claim?await service.invitationClaim(request,body,options):staff[3]?await service.invitationRevoke(request,staff[2],staff[3],body,options):await service.invitationCreate(request,staff[2],body,options);headers.ETag='"'+result.version+'"';send(200,result);
  }catch(error){const e=setupError(error);send(e.status,{code:e.code,message:e.status===404?'This invitation is unavailable or has expired.':e.status===412?'The record changed. Reopen it before continuing.':e.code==='CAPACITY_EXCEEDED'?'The approved invitation limit has been reached.':'The invitation request could not be completed.',correlation_id:headers['X-Correlation-ID']});}return true;
 };
}
