import {AuthError} from '../auth/store.mjs';
import {username,password,passwordHash} from '../auth/passwords.mjs';
import {auditDigest} from '../auth/crypto.mjs';
import {appendAudit} from '../auth/audit.mjs';
import {authorize} from './policy.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export async function resetSchoolLocalPassword(c,who,settings,{token,tenant,school,body,key,correlationId}){
 if(!settings.localEnabled)throw new AuthError('UNAVAILABLE',503);
 if(!uuid.test(tenant)||!uuid.test(school)||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key))throw new AuthError('VALIDATION_FAILED',422);
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==2||!['username','temporary_password'].every(k=>Object.hasOwn(body,k)))throw new AuthError('VALIDATION_FAILED',422);
 const login=username(body.username),temporary=password(body.temporary_password,{newPassword:true});
 await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
 const state=await setupAuthority(c,token,tenant);
 if(state.who.user_id!==who.user_id||state.who.organisation_status!=='active'||!['mfa','strong'].includes(state.who.auth_level))throw new AuthError('FORBIDDEN',403);
 const args={permission:'tenant_memberships.create',fieldPermission:'tenant_memberships.view',resource:{tenant_id:tenant,school_id:school},authLevel:state.who.auth_level,requiredAuth:'mfa',relationship:true,workflow:true,policy:true,operationReady:true};
 if(!authorize(state.bindings,args)||!authorize(state.bindings.filter(b=>b.template_key==='owner'&&b.kind==='organisation'),args))throw new AuthError('FORBIDDEN',403);
 const digest=auditDigest({purpose:'school-local-reset',tenant,school,login,temporary},settings.auditKey),derived=await passwordHash(temporary);
 try{
  const row=(await c.query('SELECT * FROM app.school_reset_local_password($1,$2,$3,$4,$5,$6,$7,$8)',[token,tenant,school,key,digest,login,derived.salt,derived.verifier])).rows[0];
  if(!row)throw new AuthError('UNAVAILABLE',503);
  if(row.created){
   await setupHistory(c,settings,{tenant,user:who.user_id,table:'local_credentials',action:'reset',row:{id:row.credential_id,version:row.credential_version},before:row.credential_version-1,fields:['temporary_password','sessions'],correlationId,resource:{tenant_id:tenant,school_id:school},descriptor:{module:'F02',owner:'identity'}});
   await appendAudit(c,settings,{userId:who.user_id,action:'identity.school_local_password_reset',resourceId:row.credential_id,resourceType:'local_credentials',correlationId,authLevel:who.auth_level,beforeVersion:row.credential_version-1,afterVersion:row.credential_version,safeChanges:{tenant_id:tenant,school_id:school,temporary:true,sessions_revoked:true}});
  }
  return{status:'temporary_password_reset'};
 }catch(error){
  if(error instanceof AuthError)throw error;
  const status=error.code==='42501'?403:error.code==='P0404'?404:['P0001','23505','55P03','57014','40001'].includes(error.code)?409:['22023','23503','23514','22P02'].includes(error.code)?422:503;
  throw new AuthError(status===403?'FORBIDDEN':status===404?'NOT_FOUND':status===409?'CONFLICT':status===422?'VALIDATION_FAILED':'UNAVAILABLE',status);
 }
}
