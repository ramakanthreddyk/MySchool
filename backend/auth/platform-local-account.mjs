import {AuthError} from './store.mjs';
import {username,password,passwordHash} from './passwords.mjs';
import {auditDigest} from './crypto.mjs';
import {appendAudit} from './audit.mjs';
import {requirePlatformAssurance} from './platform-assurance.mjs';

export async function issuePlatformLocalAccount(c,who,settings,{token,body,key,correlationId}){
 if(!settings.localEnabled)throw new AuthError('UNAVAILABLE',503);
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==3||!['username','display_name','temporary_password'].every(k=>Object.hasOwn(body,k)))throw new AuthError('VALIDATION_FAILED',422);
 const login=username(body.username),displayName=body.display_name;
 if(typeof displayName!=='string'||!displayName.trim()||[...displayName].length>200||/[\u0000-\u001f\u007f]/.test(displayName))throw new AuthError('VALIDATION_FAILED',422);
 const temporary=password(body.temporary_password,{newPassword:true});
 requirePlatformAssurance(who,settings);
 const digest=auditDigest({purpose:'platform-local-account',login,displayName:displayName.trim(),temporary},settings.auditKey);
 const derived=await passwordHash(temporary);
 try{
  await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
  const row=(await c.query('SELECT * FROM app.platform_issue_local_account($1,$2,$3,$4,$5,$6,$7)',[token,key,digest,login,displayName.trim(),derived.salt,derived.verifier])).rows[0];
  if(!row)throw new AuthError('UNAVAILABLE',503);
  if(row.created)try{await appendAudit(c,settings,{userId:who.user_id,action:'identity.platform_local_account_issue',resourceId:row.user_id,resourceType:'users',correlationId,authLevel:who.auth_level,operatorBindingId:row.operator_binding_id,safeChanges:{temporary:true,expires_in_hours:24,membership_assignment:false,role_assignment:false}});}catch{throw new AuthError('UNAVAILABLE',503);}
  return{user_id:row.user_id,status:'temporary_password_issued'};
 }catch(error){
  if(error instanceof AuthError)throw error;
  const status=error.code==='42501'?403:['P0001','23505','55P03','57014','40001'].includes(error.code)?409:['22023','23503','23514','22P02'].includes(error.code)?422:503;
  throw new AuthError(status===403?'FORBIDDEN':status===409?'CONFLICT':status===422?'VALIDATION_FAILED':'UNAVAILABLE',status);
 }
}
