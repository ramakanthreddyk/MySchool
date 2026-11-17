import {AuthError,transaction} from './store.mjs';
import {hash,auditDigest,randomToken} from './crypto.mjs';
import {appendAudit} from './audit.mjs';
import {username,password,passwordHash,passwordMatches} from './passwords.mjs';
import {localMfaStore} from './local-mfa.mjs';

export function localAuthStore(pool,settings){
 const query=(c,sql,args)=>c.query(sql,args).then(r=>r.rows[0]?.value);
 async function throttle(requester,identifier){
  const allowed=await transaction(pool,c=>query(c,'SELECT app.local_auth_throttle($1::bytea,$2::bytea) AS value',[auditDigest({purpose:'local-address',address:requester},settings.auditKey),auditDigest({purpose:'local-identifier',identifier},settings.auditKey)]));
  if(!allowed)throw new AuthError('RATE_LIMITED',429);
 }
 async function audit(c,result,correlationId,action){
  await appendAudit(c,settings,{userId:result.user_id,action,resourceId:result.credential_id||result.id,resourceType:result.credential_id?'local_credentials':result.change_required?'local_password_changes':'sessions',correlationId,safeChanges:{status:result.change_required?'password_change_required':'signed_in',auth_level:'basic'}});
 }
 return{
  mfa:localMfaStore(pool,settings),
  async login({identifier,secret,requester,correlationId}){
   const name=username(identifier);password(secret);await throttle(requester,name);
   const source=await transaction(pool,c=>query(c,'SELECT app.local_credential_lookup($1::text) AS value',[name]));
   if(!await passwordMatches(secret,source))throw new AuthError('INVALID_CREDENTIALS',401);
   const token=randomToken(),changeToken=randomToken();
   const result=await transaction(pool,async c=>{
    const row=await query(c,'SELECT app.local_password_login($1::text,$2::integer,$3::integer,$4::bytea,$5::bytea) AS value',[name,source.version,source.security_version,hash(token),hash(changeToken)]);
    if(!row)throw new AuthError('INVALID_CREDENTIALS',401);
    await audit(c,row,correlationId,row.change_required?'identity.password_challenge':'identity.login');return row;
   });
   return{changeRequired:result.change_required,token:result.change_required?changeToken:token,expiresAt:new Date(result.expires_at)};
  },
  async change({challenge,token,currentPassword,newPassword,requester,correlationId}){
   password(newPassword,{newPassword:true});if(!challenge&&!token)throw new AuthError('UNAUTHENTICATED');
   await throttle(requester,'password-change:'+hash(challenge||token).toString('hex'));
   const own=!challenge,source=await transaction(pool,c=>query(c,own?'SELECT app.local_password_own_source($1::bytea) AS value':'SELECT app.local_password_change_source($1::bytea) AS value',[hash(challenge||token)]));
   if(!source)throw new AuthError('UNAUTHENTICATED');
   if(own&&!await passwordMatches(currentPassword,source))throw new AuthError('INVALID_CREDENTIALS',401);
   if(await passwordMatches(newPassword,source))throw new AuthError('PASSWORD_UNCHANGED',422);
   const next=await passwordHash(newPassword),session=randomToken();
   const result=await transaction(pool,async c=>{
    const row=await query(c,own?'SELECT app.local_password_own_change($1::bytea,$2::integer,$3::bytea,$4::bytea,$5::bytea) AS value':'SELECT app.local_password_change($1::bytea,$2::integer,$3::bytea,$4::bytea,$5::bytea) AS value',[hash(challenge||token),source.version,next.salt,next.verifier,hash(session)]);
    if(!row)throw new AuthError('UNAUTHENTICATED');
    await audit(c,row,correlationId,'identity.password_changed');return row;
   });return{token:session,expiresAt:new Date(result.expires_at)};
  }
 };
}
