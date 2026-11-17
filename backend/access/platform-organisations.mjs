import {AuthError} from '../auth/store.mjs';
import {appendAudit} from '../auth/audit.mjs';
import {requirePlatformAssurance} from '../auth/platform-assurance.mjs';
import {password} from '../auth/passwords.mjs';

const organisationStatuses=['onboarding','active','restricted'];
const directoryLimit=500;

/** Validate an organisation edit body; the SQL function requires both legal and display names. */
export function parseOrganisationDetails(body){
 if(!body||Array.isArray(body)||typeof body!=='object')throw new AuthError('VALIDATION_FAILED',422);
 if(Object.keys(body).some(key=>!['name','legal_name','status'].includes(key))||!['name','legal_name','status'].every(key=>Object.hasOwn(body,key)))throw new AuthError('VALIDATION_FAILED',422);
 const name=typeof body.name==='string'?body.name.trim():'',legalName=typeof body.legal_name==='string'?body.legal_name.trim():'';
 if(name.length<1||name.length>200||legalName.length<1||legalName.length>200||!organisationStatuses.includes(body.status))throw new AuthError('VALIDATION_FAILED',422);
 return{name,legal_name:legalName,status:body.status};
}

/** Validate the temporary password supplied by a platform operator and return the plaintext for hashing outside the transaction. */
export function parseTemporaryPassword(body){
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==1||!Object.hasOwn(body,'temporary_password'))throw new AuthError('VALIDATION_FAILED',422);
 return password(body.temporary_password,{newPassword:true});
}

/** Validate the enable/disable body for one Organisation Admin account. */
export function parseEnabled(body){
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==1||typeof body.enabled!=='boolean')throw new AuthError('VALIDATION_FAILED',422);
 return body.enabled;
}

/** Return the bounded organisation directory for a current platform operator. */
export async function listPlatformOrganisations(client,who,settings){
 requirePlatformAssurance(who,settings);
 try{
  const rows=(await client.query('SELECT * FROM app.platform_organisation_directory($1)',[who.session_token])).rows;
  if(rows.length>directoryLimit)throw new AuthError('CONFLICT',409);
  return{organisations:rows.map(directoryRow)};
 }catch(error){throw translate(error);}
}

/** Return one organisation with its schools and Organisation Admin accounts; the admin list never includes verifiers. */
export async function getPlatformOrganisation(client,who,settings,tenantId){
 requirePlatformAssurance(who,settings);
 try{
  const org=(await client.query('SELECT * FROM app.platform_organisation_directory($1) WHERE tenant_id=$2',[who.session_token,tenantId])).rows[0];
  if(!org)throw new AuthError('NOT_FOUND',404);
  const schools=(await client.query('SELECT * FROM app.platform_organisation_schools($1,$2)',[who.session_token,tenantId])).rows;
  const admins=(await client.query('SELECT * FROM app.platform_org_admin_list($1,$2)',[who.session_token,tenantId])).rows;
  return{
   organisation:directoryRow(org),
   schools:schools.map(row=>({school_id:row.school_id,name:row.name,code:row.code,status:row.status})),
   org_admins:admins.map(row=>({user_id:row.user_id,username:row.username,user_status:row.user_status,must_change:row.must_change,expires_at:row.expires_at,disabled:row.disabled,credential_version:row.credential_version,user_version:row.user_version}))
  };
 }catch(error){throw translate(error);}
}

/** Change organisation name, legal name and the active/restricted status using the current version. */
export async function updatePlatformOrganisation(client,who,settings,{token,tenantId,body,version,correlationId}){
 requirePlatformAssurance(who,settings);
 const input=parseOrganisationDetails(body);
 try{
  const row=(await client.query('SELECT * FROM app.platform_organisation_update($1,$2,$3,$4,$5,$6)',[token,tenantId,version,input.name,input.legal_name,input.status])).rows[0];
  if(!row)throw new AuthError('UNAVAILABLE',503);
  await appendAudit(client,settings,{userId:who.user_id,action:'platform.organisation.update',resourceId:tenantId,resourceType:'organisations',correlationId,authLevel:who.auth_level,operatorBindingId:row.operator_binding_id,safeChanges:{status:row.status,version:row.version}});
  return{organisation:{tenant_id:row.tenant_id,name:row.name,legal_name:row.legal_name,status:row.status,version:row.version}};
 }catch(error){throw translate(error);}
}

/** Reset an Organisation Admin password with a pre-hashed temporary verifier; the audit row never includes the secret. */
export async function resetPlatformOrgAdminPassword(client,who,settings,{token,tenantId,userId,derived,version,correlationId}){
 requirePlatformAssurance(who,settings);
 try{
  const row=(await client.query('SELECT * FROM app.platform_org_admin_reset($1,$2,$3,$4,$5,$6)',[token,tenantId,userId,version,derived.salt,derived.verifier])).rows[0];
  if(!row)throw new AuthError('UNAVAILABLE',503);
  await appendAudit(client,settings,{userId:who.user_id,action:'platform.org_admin.password_reset',resourceId:userId,resourceType:'users',correlationId,authLevel:who.auth_level,operatorBindingId:row.operator_binding_id,beforeVersion:row.credential_version-1,afterVersion:row.credential_version,safeChanges:{tenant_id:tenantId,temporary:true,sessions_revoked:true}});
  return{status:'temporary_password_reset',credential_version:row.credential_version};
 }catch(error){throw translate(error);}
}

/** Enable or disable one Organisation Admin account; disabling also revokes that user's sessions in SQL. */
export async function setPlatformOrgAdminEnabled(client,who,settings,{token,tenantId,userId,enabled,version,correlationId}){
 requirePlatformAssurance(who,settings);
 try{
  const row=(await client.query('SELECT * FROM app.platform_org_admin_set_enabled($1,$2,$3,$4,$5)',[token,tenantId,userId,version,enabled])).rows[0];
  if(!row)throw new AuthError('UNAVAILABLE',503);
  await appendAudit(client,settings,{userId:who.user_id,action:'platform.org_admin.set_enabled',resourceId:userId,resourceType:'users',correlationId,authLevel:who.auth_level,operatorBindingId:row.operator_binding_id,afterVersion:row.user_version,safeChanges:{tenant_id:tenantId,user_status:row.user_status,enabled}});
  return{user_id:userId,user_status:row.user_status,user_version:row.user_version};
 }catch(error){throw translate(error);}
}

function directoryRow(row){
 return{tenant_id:row.tenant_id,name:row.name,legal_name:row.legal_name,status:row.status,version:row.version,profile_key:row.profile_key,profile_version:row.profile_version};
}

/** Map database rejections to the same public status codes used by the other platform services. */
function translate(error){
 if(error instanceof AuthError)return error;
 const status=error.code==='42501'?403:['P0002','P0404'].includes(error.code)?404:['P0001','23505','55P03','57014','40001'].includes(error.code)?409:['22023','23503','23514','22P02'].includes(error.code)?422:503;
 return new AuthError(status===403?'FORBIDDEN':status===404?'NOT_FOUND':status===409?'CONFLICT':status===422?'VALIDATION_FAILED':'UNAVAILABLE',status);
}
