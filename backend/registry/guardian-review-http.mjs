import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {expectedVersion} from '../setup/input.mjs';
import {setupError} from '../setup/service.mjs';
export function guardianReviewHttp({settings,service}){
 return async(req,res,url,headers,send)=>{
  const match=/^\/api\/v1\/tenants\/([^/]+)\/guardian-links\/([^/]+)\/(evidence|commands\/(verify|activate|restrict|revoke))$/.exec(url.pathname);
  const contact=/^\/api\/v1\/tenants\/([^/]+)\/guardians\/([^/]+)\/(?:contacts\/([^/]+)\/evidence|(commands\/verify-contact))$/.exec(url.pathname);if(!match&&!contact)return false;
  try{
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
   if(!service)throw new AuthError('UNAVAILABLE',503);
   if((match?.[3]==='evidence'&&typeof service.candidates!=='function')||(contact&&typeof service.verifyContact!=='function')||(match?.[4]==='verify'&&typeof service.verify!=='function'))throw new AuthError('UNAVAILABLE',503);
   if(url.search)throw new AuthError('VALIDATION_FAILED',422);
   const request={tenant:(match||contact)[1],token,correlationId:headers['X-Correlation-ID']};
   if(match?.[3]==='evidence'||contact?.[3]){
    if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);send(200,contact?await service.contactCandidates(request,contact[2],contact[3]):await service.candidates(request,match[2]));return true;
   }
   if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
   if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>8192)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
   let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
   const options={key:req.headers['idempotency-key'],version:expectedVersion(req.headers['if-match'])};const result=contact?await service.verifyContact(request,contact[2],body,options):match[4]==='verify'?await service.verify(request,match[2],body,options):await service.lifecycle(request,match[2],match[4],body,options);headers.ETag='"'+result.version+'"';send(200,result);
  }catch(error){const e=setupError(error);send(e.status,{code:e.code,message:e.code==='INDEPENDENT_REVIEW_REQUIRED'?'A different authorized reviewer must decide this record.':e.code==='EVIDENCE_REVIEW_REQUIRED'?'Download and review the checked evidence before deciding.':e.code==='VERSION_MISMATCH'?'This record changed. Reopen it before deciding.':'The review could not be completed.',correlation_id:headers['X-Correlation-ID']});}
  return true;
 };
}
