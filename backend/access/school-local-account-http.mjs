import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {issueSchoolLocalAccount,issueParentLocalAccount} from './school-local-account.mjs';
import {resetSchoolLocalPassword} from './school-local-reset.mjs';
const route=/^\/api\/v1\/tenants\/([0-9a-f-]{36})\/schools\/([0-9a-f-]{36})\/(staff-logins|parent-logins)(\/reset)?$/;
export function schoolLocalAccountHttp({store,settings}){
 return async(req,res,url,headers,send)=>{
  const match=route.exec(url.pathname);if(!match)return false;
  try{
   if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
   if(url.search||req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool'||req.headers.authorization)throw new AuthError('FORBIDDEN',403);
   const key=req.headers['idempotency-key'];if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));if(!token)throw new AuthError('UNAUTHENTICATED');
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>4096)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
   let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
   if(match[3]==='parent-logins'&&match[4])throw new AuthError('METHOD_NOT_ALLOWED',405);
   const owner=match[4]?resetSchoolLocalPassword:match[3]==='parent-logins'?issueParentLocalAccount:issueSchoolLocalAccount;
   const result=await store.withActor(token,(c,who)=>owner(c,who,settings,{token,tenant:match[1],school:match[2],body,key,correlationId:headers['X-Correlation-ID']}),{serializable:true});
   send(match[4]?200:201,result);
  }catch(error){const known=error instanceof AuthError;send(known?error.status:503,{code:known?error.code:'UNAVAILABLE',message:match[4]?'The staff password could not be reset. Check current school access and try again.':match[3]==='parent-logins'?'The Parent login could not be created. Check current school access and guardian details.':'The staff login could not be created. Check current school access and try again.',correlation_id:headers['X-Correlation-ID']});}
  return true;
 };
}
