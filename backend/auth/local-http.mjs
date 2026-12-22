import {passwordOnly} from './staging-mode.mjs';
import {AuthError} from './store.mjs';
import {cookie,cookieName,readCookie} from './cookies.mjs';
import {requesterAddress} from './request-address.mjs';
export function localAuthHttp({settings,local}){
 return async(req,res,url,headers,send)=>{
  const mfa={'/auth/mfa/status':'status','/auth/mfa/enroll':'begin','/auth/mfa/confirm':'confirm','/auth/mfa/verify':'verify'}[url.pathname];
  if(!mfa&&!['/auth/password/login','/auth/password/change','/api/v1/me/password'].includes(url.pathname))return false;
  try{
   if(!settings.localEnabled||!local)throw new AuthError('UNAVAILABLE',503);
   if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
   if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool'||req.headers.authorization)throw new AuthError('FORBIDDEN',403);
   if(url.search||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
   const chunks=[];let length=0;
   for await(const chunk of req){length+=chunk.length;if(length>4096)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
   let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
   if(mfa){
    const token=readCookie(req.headers.cookie,cookieName(settings,'session'));
    if(!token)throw new AuthError('UNAUTHENTICATED');
    if(passwordOnly(settings)){
     if(mfa!=='status')throw new AuthError('UNAVAILABLE',503);
     send(200,{status:'disabled'});return true;
    }
    const keys=mfa==='status'?[]:mfa==='begin'?['current_password']:['code'];
    if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==keys.length||keys.some(k=>typeof body[k]!=='string'))throw new AuthError('VALIDATION_FAILED',422);
    const common={token,requester:requesterAddress(req,settings),correlationId:headers['X-Correlation-ID']};
    const result=mfa==='status'?await local.mfa.status(common):mfa==='begin'?await local.mfa.begin({...common,currentPassword:body.current_password}):await local.mfa.code({...common,code:body.code,confirm:mfa==='confirm'});
    send(200,result);return true;
   }
   const login=url.pathname==='/auth/password/login',own=url.pathname==='/api/v1/me/password',keys=login?['username','password']:own?['current_password','new_password']:['new_password'];
   if(!body||Array.isArray(body)||Object.keys(body).length!==keys.length||keys.some(k=>typeof body[k]!=='string'))throw new AuthError('VALIDATION_FAILED',422);
   const common={requester:requesterAddress(req,settings),correlationId:headers['X-Correlation-ID']};
   let result;
   if(login)result=await local.login({...common,identifier:body.username,secret:body.password});
   else{
    const token=readCookie(req.headers.cookie,cookieName(settings,own?'session':'password_change'));
    if(!token)throw new AuthError('UNAUTHENTICATED');
    result=await local.change({...common,...(own?{token,currentPassword:body.current_password}:{challenge:token}),newPassword:body.new_password});
   }
   const age=Math.max(1,Math.floor((result.expiresAt-Date.now())/1000));
   headers['Set-Cookie']=result.changeRequired?[cookie(settings,'password_change',result.token,age),cookie(settings,'session','',0)]:[cookie(settings,'session',result.token,age),cookie(settings,'password_change','',0)];
   send(200,{status:result.changeRequired?'password_change_required':'signed_in'});
  }catch(error){
   const known=error instanceof AuthError,code=known?error.code:'UNAVAILABLE';
   if(code==='UNAUTHENTICATED'&&url.pathname==='/auth/password/change')headers['Set-Cookie']=cookie(settings,'password_change','',0);
   const message=code==='INVALID_CREDENTIALS'?'Sign-in details could not be verified.':code==='INVALID_CODE'?'The authenticator code could not be verified.':code==='RATE_LIMITED'?'Too many attempts. Please try again later.':code==='WEAK_PASSWORD'?'Use a password of 15 to 128 characters that is difficult to guess.':code==='PASSWORD_UNCHANGED'?'Choose a different password.':'Your request could not be completed.';
   if(code==='RATE_LIMITED')headers['Retry-After']='900';
   send(known?error.status:503,{code,message,correlation_id:headers['X-Correlation-ID']});
  }return true;
 };
}
