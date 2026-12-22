import {passwordOnly} from './staging-mode.mjs';
import {randomToken,hash} from './crypto.mjs';
import {cookie,cookieName,readCookie} from './cookies.mjs';
import {AuthError} from './store.mjs';
import {onboard} from '../access/onboarding.mjs';
import {issuePlatformLocalAccount} from './platform-local-account.mjs';
import {domainHttp} from '../domain-http.mjs';
import {requesterAddress} from './request-address.mjs';
const allowedReturns=new Set(['/','/session','/select-tenant']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function authHttp({store,provider=null,settings,evidence=null,local=null}){
 const domains=domainHttp({store,settings,evidence,local});
 return async(req,res,requestUrl,headers,send)=>{
    if(await domains(req,res,requestUrl,headers,send))return true;
  const path=requestUrl.pathname;
  if(!['/auth/login','/auth/callback','/auth/status','/api/v1/me','/api/v1/me/memberships','/api/v1/me/logout','/api/v1/platform/organisations/onboard','/api/v1/platform/local-accounts'].includes(path)&&!/^\/api\/v1\/tenants\/[^/]+\/access-context$/.test(path))return false;
  const fail=(code,status)=>send(status,{code,message:code==='ACCOUNT_NOT_LINKED'?'Your identity needs verified account linking. Contact the administrator.':'Request could not be authorized.',correlation_id:headers['X-Correlation-ID']});
  if(path==='/auth/status'){if(req.method!=='GET')send(405,{code:'METHOD_NOT_ALLOWED'});else send(200,{enabled:true,local_enabled:!!settings.localEnabled,oidc_enabled:!!provider,...(passwordOnly(settings)?{password_only:true}:{})});return true;}
  try{
   if(path==='/auth/login'){
    if(!provider)throw new AuthError('UNAVAILABLE',503);
    if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);
    if([...requestUrl.searchParams.keys()].some(k=>k!=='returnTo'))throw new AuthError('VALIDATION_FAILED',422);
    const returnPath=requestUrl.searchParams.get('returnTo')||'/select-tenant';if(!allowedReturns.has(returnPath))throw new AuthError('VALIDATION_FAILED',422);
    const browser=randomToken(),state=randomToken(),nonce=randomToken(),verifier=randomToken();
    const authorizationUrl=await provider.authorizationUrl({state,nonce,verifier});
    await store.begin({state,browser,requester:requesterAddress(req,settings),verifier,nonce,returnPath});
    res.writeHead(302,{...headers,Location:authorizationUrl,'Set-Cookie':cookie(settings,'login',browser,300)});res.end();return true;
   }
   if(path==='/auth/callback'){
    if(!provider)throw new AuthError('UNAVAILABLE',503);
    if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);
    const states=requestUrl.searchParams.getAll('state'),browser=readCookie(req.headers.cookie,cookieName(settings,'login'));
    if(states.length!==1||!/^[A-Za-z0-9_-]{43}$/.test(states[0])||!browser)throw new AuthError('INVALID_LOGIN',400);
    const saved=await store.consume({state:states[0],browser});
    if(!allowedReturns.has(saved.returnPath))throw new AuthError('INVALID_LOGIN',400);
    // State is consumed before provider I/O: failed/replayed callbacks require fresh login.
    const current=new URL(settings.redirectUri);current.search=requestUrl.search;
    let identity;try{identity=await provider.verify(current,saved);}catch{throw new AuthError('INVALID_LOGIN',400);}
    const token=randomToken();const {expiresAt}=await store.establish({identity,token,correlationId:headers['X-Correlation-ID']});
    res.writeHead(302,{...headers,Location:settings.webOrigin+saved.returnPath,'Set-Cookie':[cookie(settings,'session',token,Math.max(1,Math.floor((expiresAt-Date.now())/1000))),cookie(settings,'login','',0)]});res.end();return true;
   }
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED');
   if(path==='/api/v1/platform/organisations/onboard'||path==='/api/v1/platform/local-accounts'){
    if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
    if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
    const key=req.headers['idempotency-key'];if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
    const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>8192)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
    let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
    const result=await store.withActor(token,(client,who)=>path==='/api/v1/platform/local-accounts'?issuePlatformLocalAccount(client,who,settings,{token,body,key,correlationId:headers['X-Correlation-ID']}):onboard(client,who,settings,{token,body,key,correlationId:headers['X-Correlation-ID']}));send(path==='/api/v1/platform/local-accounts'?201:200,result);return true;
   }
   if(path==='/api/v1/me/logout'){
    if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
    if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
    const key=req.headers['idempotency-key'];if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key))throw new AuthError('VALIDATION_FAILED',422);
    if(req.headers['content-length']&&req.headers['content-length']!=='0'||req.headers['transfer-encoding'])throw new AuthError('VALIDATION_FAILED',422);
    const {oidcSession}=await store.logout({token,key,correlationId:headers['X-Correlation-ID']});
    headers['Set-Cookie']=cookie(settings,'session','',0);
    const logoutUrl=oidcSession?provider?.logoutUrl():null;if(logoutUrl){headers['X-Provider-Logout-URL']=logoutUrl;headers['Access-Control-Expose-Headers']='X-Provider-Logout-URL, X-Correlation-ID';}
    send(200,{status:'signed_out'});return true;
   }
   if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);
   if(path==='/api/v1/me'||path==='/api/v1/me/memberships'){
    const data=path==='/api/v1/me'?await store.me(token):await store.memberships(token);
    headers.ETag='"'+hash(JSON.stringify(data)).toString('hex')+'"';send(200,data);
   }
   else{
    const tenantId=path.split('/')[4];if(!uuid.test(tenantId))throw new AuthError('VALIDATION_FAILED',422);
    const data=await store.accessContext(token,tenantId);headers.ETag='"'+hash(JSON.stringify(data)).toString('hex')+'"';send(200,data);
   }
  }catch(error){if(error instanceof AuthError)fail(error.code,error.status);else fail('UNAVAILABLE',503);}
  return true;
 };
}
