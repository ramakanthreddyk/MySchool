import crypto from 'node:crypto';
import {AuthError,transaction} from './store.mjs';
import {hash,seal,unseal,auditDigest} from './crypto.mjs';
import {passwordMatches} from './passwords.mjs';
import {appendAudit} from './audit.mjs';

function base32(bytes){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,value=0,result='';for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){result+=alphabet[(value>>>(bits-=5))&31];}}if(bits)result+=alphabet[(value<<(5-bits))&31];return result;}
function totp(secret,counter){const input=Buffer.alloc(8);input.writeBigUInt64BE(BigInt(counter));const digest=crypto.createHmac('sha1',secret).update(input).digest(),offset=digest.at(-1)&15;return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');}
function matchingCounter(secret,code){if(typeof code!=='string'||!/^\d{6}$/.test(code))throw new AuthError('INVALID_CODE',401);const now=Math.floor(Date.now()/30000);for(let n=now-1;n<=now+1;n++){const expected=totp(secret,n);if(crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(code)))return n;}throw new AuthError('INVALID_CODE',401);}

export function localMfaStore(pool,settings){
 const one=async(c,sql,args)=>(await c.query(sql,args)).rows[0]?.value;
 async function limit(requester,token){const permitted=await transaction(pool,c=>one(c,'SELECT app.local_auth_throttle($1::bytea,$2::bytea) AS value',[auditDigest({purpose:'mfa-address',requester},settings.auditKey),auditDigest({purpose:'mfa-session',token:hash(token).toString('hex')},settings.auditKey)]));if(!permitted)throw new AuthError('RATE_LIMITED',429);}
 async function factor(c,token){return one(c,'SELECT app.local_totp_source($1::bytea) AS value',[hash(token)]);}
 function secretFrom(source){try{const value=unseal(Buffer.from(source.secret,'hex'),settings.encryptionKey,'local-totp:'+source.user_id);const secret=Buffer.from(value.secret,'base64url');if(secret.length!==20)throw Error();return secret;}catch{throw new AuthError('UNAVAILABLE',503);}}
 return{
  async status({token}){const source=await transaction(pool,c=>factor(c,token));return{status:source?.status??'not_enrolled'};},
  async begin({token,currentPassword,requester,correlationId}){
   await limit(requester,token);
   const source=await transaction(pool,c=>one(c,'SELECT app.local_password_own_source($1::bytea) AS value',[hash(token)]));
   if(!source)throw new AuthError('UNAUTHENTICATED');
   if(!await passwordMatches(currentPassword,source))throw new AuthError('INVALID_CREDENTIALS',401);
   const secret=crypto.randomBytes(20),encoded=base32(secret),ciphertext=seal({secret:secret.toString('base64url')},settings.encryptionKey,'local-totp:'+source.user_id);
   try{await transaction(pool,async c=>{
    if(!await one(c,'SELECT app.local_totp_begin($1::bytea,$2::bytea) AS value',[hash(token),ciphertext]))throw new AuthError('CONFLICT',409);
    await appendAudit(c,settings,{userId:source.user_id,action:'identity.mfa_enrollment_started',resourceId:source.user_id,resourceType:'local_totp_factors',correlationId,safeChanges:{status:'pending'}});
   });}finally{secret.fill(0);}
   return{status:'pending',secret:encoded,provisioning_uri:'otpauth://totp/'+encodeURIComponent('MySchool:'+source.user_id)+'?secret='+encoded+'&issuer=MySchool&algorithm=SHA1&digits=6&period=30'};
  },
  async code({token,code,requester,correlationId,confirm=false}){
   await limit(requester,token);
   const source=await transaction(pool,c=>factor(c,token));if(!source||source.status!==(confirm?'pending':'active'))throw new AuthError('NOT_ENROLLED',409);
   const secret=secretFrom(source);let counter;try{counter=matchingCounter(secret,code);}finally{secret.fill(0);}
   const result=await transaction(pool,async c=>{
    const okay=await one(c,confirm?'SELECT app.local_totp_complete($1::bytea,$2::bigint,$3::integer) AS value':'SELECT app.local_totp_verify($1::bytea,$2::bigint,$3::integer) AS value',[hash(token),counter,source.version]);
    if(!okay)throw new AuthError('INVALID_CODE',401);
    await appendAudit(c,settings,{userId:source.user_id,action:confirm?'identity.mfa_enrolled':'identity.mfa_verified',resourceId:source.user_id,resourceType:'local_totp_factors',correlationId,authLevel:'mfa',safeChanges:{status:'mfa_verified'}});
    return{status:'mfa_verified'};
   });return result;
  }
 };
}
