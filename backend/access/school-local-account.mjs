import {AuthError} from '../auth/store.mjs';
import {username,password,passwordHash} from '../auth/passwords.mjs';
import {auditDigest} from '../auth/crypto.mjs';
import {appendAudit} from '../auth/audit.mjs';
import {authorize} from './policy.mjs';
import {setupAuthority,setupHistory} from '../setup/service.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Issue a scoped local login without granting school data access. */
export async function issueSchoolLocalAccount(c,who,settings,{token,tenant,school,body,key,correlationId,accountKind='staff',requestScope=null}){
 if(!settings.localEnabled)throw new AuthError('UNAVAILABLE',503);
 if(!uuid.test(tenant)||!uuid.test(school)||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key))throw new AuthError('VALIDATION_FAILED',422);
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==3||!['username','display_name','temporary_password'].every(k=>Object.hasOwn(body,k)))throw new AuthError('VALIDATION_FAILED',422);
 const login=username(body.username),displayName=body.display_name;
 if(typeof displayName!=='string'||!displayName.trim()||displayName!==displayName.trim()||[...displayName].length>200||/[\u0000-\u001f\u007f]/.test(displayName))throw new AuthError('VALIDATION_FAILED',422);
 const temporary=password(body.temporary_password,{newPassword:true});
 await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
 const state=await setupAuthority(c,token,tenant);
 // Ordinary staff logins use username/password in the approved MVP; basic is accepted only while local login is enabled (checked above).
 if(state.who.user_id!==who.user_id||state.who.organisation_status!=='active'||!['basic','mfa','strong'].includes(state.who.auth_level))throw new AuthError('FORBIDDEN',403);
 const args={permission:'tenant_memberships.create',fieldPermission:'tenant_memberships.view',resource:{tenant_id:tenant,school_id:school},authLevel:state.who.auth_level,requiredAuth:'basic',relationship:true,workflow:true,policy:true,operationReady:true};
 if(!authorize(state.bindings,args)||!authorize(state.bindings.filter(b=>b.template_key==='owner'&&b.kind==='organisation'),args))throw new AuthError('FORBIDDEN',403);
 const digest=auditDigest({purpose:'school-local-account',accountKind,requestScope,tenant,school,login,displayName,temporary},settings.auditKey),derived=await passwordHash(temporary);
 try{
  const row=(await c.query('SELECT * FROM app.school_issue_local_account($1,$2,$3,$4,$5,$6,$7,$8,$9)',[token,tenant,school,key,digest,login,displayName,derived.salt,derived.verifier])).rows[0];
  if(!row)throw new AuthError('UNAVAILABLE',503);
  if(row.created){
   await setupHistory(c,settings,{tenant,user:who.user_id,table:'tenant_memberships',action:'create',row:{id:row.membership_id,version:1,status:'active'},before:0,fields:[accountKind+'_login'],correlationId,resource:{tenant_id:tenant,school_id:school},descriptor:{module:'F02',owner:'identity'}});
   await appendAudit(c,settings,{userId:who.user_id,action:'identity.'+(accountKind==='parent'?'parent':'school')+'_local_account_issue',resourceId:row.user_id,resourceType:'users',correlationId,authLevel:who.auth_level,safeChanges:{tenant_id:tenant,school_id:school,membership_id:row.membership_id,temporary:true,role_assignment:false}});
  }
  return{user_id:row.user_id,membership_id:row.membership_id,status:'temporary_password_issued'};
 }catch(error){
  if(error instanceof AuthError)throw error;
  const status=error.code==='42501'?403:error.code==='P0404'?404:['P0001','23505','55P03','57014','40001'].includes(error.code)?409:['22023','23503','23514','22P02'].includes(error.code)?422:503;
  throw new AuthError(status===403?'FORBIDDEN':status===404?'NOT_FOUND':status===409?'CONFLICT':status===422?'VALIDATION_FAILED':'UNAVAILABLE',status);
 }
}

/** Issue a Parent login and attach only the school-scoped guardian portal role. */
export async function issueParentLocalAccount(c,who,settings,args){
 const {body,token,tenant,school,correlationId}=args;
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==4||!uuid.test(body.guardian_id))throw new AuthError('VALIDATION_FAILED',422);
 const issued=await issueSchoolLocalAccount(c,who,settings,{...args,accountKind:'parent',requestScope:body.guardian_id,body:{username:body.username,display_name:body.display_name,temporary_password:body.temporary_password}});
 try{
  const result=(await c.query('SELECT * FROM app.school_assign_parent_portal_role($1,$2,$3,$4,$5)',[token,tenant,school,body.guardian_id,issued.membership_id])).rows[0];
  if(!result)throw new AuthError('UNAVAILABLE',503);
  if(result.created)await setupHistory(c,settings,{tenant,user:who.user_id,table:'role_bindings',action:'grant',row:{id:result.binding_id,version:1},before:0,fields:['guardian_portal_access'],correlationId,resource:{tenant_id:tenant,school_id:school},descriptor:{module:'F02',owner:'authorisation'}});
  return{...issued,status:'temporary_parent_password_issued'};
 }catch(error){
  if(error instanceof AuthError)throw error;
  const status=error.code==='42501'?403:error.code==='P0404'?404:['P0001','23505','23514','55P03','57014','40001'].includes(error.code)?409:['22023','23503','22P02'].includes(error.code)?422:503;
  throw new AuthError(status===403?'FORBIDDEN':status===404?'NOT_FOUND':status===409?'CONFLICT':status===422?'VALIDATION_FAILED':'UNAVAILABLE',status);
 }
}
