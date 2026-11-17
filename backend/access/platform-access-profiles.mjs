import {AuthError} from '../auth/store.mjs';
import {auditDigest} from '../auth/crypto.mjs';
import {appendAudit} from '../auth/audit.mjs';
import {requirePlatformAssurance} from '../auth/platform-assurance.mjs';
import {modulesForAccessProfile,platformAccessProfiles} from './platform-plans.mjs';

/** Return the bounded organisation/profile inventory for a current platform operator. */
export async function listPlatformAccessProfiles(client,who,settings){
 requirePlatformAssurance(who,settings);
 try{
  const rows=(await client.query('SELECT * FROM app.platform_access_profile_list($1)',[who.session_token])).rows;
  if(rows.length>500)throw new AuthError('CONFLICT',409);
  return{
   profiles:platformAccessProfiles.map(({key,label,description})=>({key,label,description,modules:modulesForAccessProfile(key)})),
   organisations:rows.map(row=>({tenant_id:row.tenant_id,name:row.organisation_name,status:row.organisation_status,profile_key:row.profile_key,profile_version:row.profile_version}))
  };
 }catch(error){throw translate(error);}
}

/** Assign one closed module profile using a current version and durable idempotency key. */
export async function assignPlatformAccessProfile(client,who,settings,{token,tenantId,body,key,version,correlationId}){
 requirePlatformAssurance(who,settings);
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==1||typeof body.profile_key!=='string'||!modulesForAccessProfile(body.profile_key))throw new AuthError('VALIDATION_FAILED',422);
 if(!Number.isSafeInteger(version)||version<0||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key))throw new AuthError('VALIDATION_FAILED',422);
 const requestDigest=auditDigest({purpose:'platform-access-profile',tenantId,profileKey:body.profile_key,version},settings.auditKey);
 try{
  const result=(await client.query('SELECT * FROM app.platform_access_profile_assign($1,$2,$3,$4,$5,$6)',[token,tenantId,body.profile_key,version,key,requestDigest])).rows[0];
  if(!result)throw new AuthError('UNAVAILABLE',503);
  if(result.changed)await appendAudit(client,settings,{userId:who.user_id,action:'platform.access_profile.assign',resourceId:tenantId,resourceType:'organisations',correlationId,authLevel:who.auth_level,operatorBindingId:result.operator_binding_id,safeChanges:{profile_key:result.profile_key,previous_profile_key:result.previous_profile_key,profile_version:result.profile_version}});
  return{tenant_id:result.tenant_id,profile_key:result.profile_key,profile_version:result.profile_version,previous_profile_key:result.previous_profile_key};
 }catch(error){throw translate(error);}
}

function translate(error){
 if(error instanceof AuthError)return error;
 const status=error.code==='42501'?403:error.code==='P0002'?404:['P0001','23505','55P03','57014','40001'].includes(error.code)?409:['22023','23503','23514','22P02'].includes(error.code)?422:503;
 return new AuthError(status===403?'FORBIDDEN':status===404?'NOT_FOUND':status===409?'CONFLICT':status===422?'VALIDATION_FAILED':'UNAVAILABLE',status);
}