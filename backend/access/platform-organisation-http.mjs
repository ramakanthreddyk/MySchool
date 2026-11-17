import {cookieName,readCookie} from '../auth/cookies.mjs';
import {AuthError} from '../auth/store.mjs';
import {hash} from '../auth/crypto.mjs';
import {passwordHash} from '../auth/passwords.mjs';
import {
 getPlatformOrganisation,listPlatformOrganisations,parseEnabled,parseOrganisationDetails,parseTemporaryPassword,
 resetPlatformOrgAdminPassword,setPlatformOrgAdminEnabled,updatePlatformOrganisation
} from './platform-organisations.mjs';

const uuid='([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const base='/api/v1/platform/organisations';
const routes=[
 {kind:'list',method:'GET',pattern:new RegExp(`^${base}$`)},
 {kind:'detail',method:'GET',pattern:new RegExp(`^${base}/${uuid}$`)},
 {kind:'details',method:'POST',pattern:new RegExp(`^${base}/${uuid}/details$`)},
 {kind:'reset',method:'POST',pattern:new RegExp(`^${base}/${uuid}/org-admins/${uuid}/password-reset$`)},
 {kind:'enabled',method:'POST',pattern:new RegExp(`^${base}/${uuid}/org-admins/${uuid}/enabled$`)}
];

/** Handle the platform organisation workspace with browser-session CSRF checks and If-Match version control. */
export function platformOrganisationHttp({store,settings}){
 return async(req,res,url,headers,send)=>{
  let route=null,match=null;
  for(const candidate of routes){const found=candidate.pattern.exec(url.pathname);if(found){route=candidate;match=found;break;}}
  if(!route)return false;
  const fail=(code,status)=>send(status,{code,message:'Request could not be authorized.',correlation_id:headers['X-Correlation-ID']});
  try{
   if(req.headers.authorization)throw new AuthError('UNAUTHENTICATED');
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));if(!token)throw new AuthError('UNAUTHENTICATED');
   const correlationId=headers['X-Correlation-ID'];
   if(route.method==='GET'){
    if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);
    const data=await store.withActor(token,(client,who)=>route.kind==='list'
     ?listPlatformOrganisations(client,{...who,session_token:token},settings)
     :getPlatformOrganisation(client,{...who,session_token:token},settings,match[1]));
    headers.ETag='"'+hash(JSON.stringify(data)).toString('hex')+'"';send(200,data);return true;
   }
   if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
   if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('FORBIDDEN',403);
   const etag=/^"(0|[1-9][0-9]*)"$/.exec(req.headers['if-match']||'');
   if(!etag)throw new AuthError('VALIDATION_FAILED',422);
   const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>4096)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
   let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
   const version=Number(etag[1]),tenantId=match[1];
   const data=await writePlatformOrganisation({store,settings,route,match,body,token,tenantId,version,correlationId});
   send(200,data);return true;
  }catch(error){if(error instanceof AuthError)fail(error.code,error.status);else fail('UNAVAILABLE',503);}
  return true;
 };
}

/** Run one validated platform mutation; password hashing happens before the database transaction opens. */
async function writePlatformOrganisation({store,settings,route,match,body,token,tenantId,version,correlationId}){
 if(route.kind==='details'){
  const input=parseOrganisationDetails(body);
  return store.withActor(token,(client,who)=>updatePlatformOrganisation(client,who,settings,{token,tenantId,body:input,version,correlationId}),{serializable:true});
 }
 if(route.kind==='reset'){
  const derived=await passwordHash(parseTemporaryPassword(body));
  return store.withActor(token,(client,who)=>resetPlatformOrgAdminPassword(client,who,settings,{token,tenantId,userId:match[2],derived,version,correlationId}),{serializable:true});
 }
 const enabled=parseEnabled(body);
 return store.withActor(token,(client,who)=>setPlatformOrgAdminEnabled(client,who,settings,{token,tenantId,userId:match[2],enabled,version,correlationId}),{serializable:true});
}
