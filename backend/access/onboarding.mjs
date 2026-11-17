import {AuthError} from '../auth/store.mjs';
import {appendAudit} from '../auth/audit.mjs';
import {requirePlatformAssurance} from '../auth/platform-assurance.mjs';
const fields={name:200,region:64,timezone:64,data_residency_region:64,currency:3,owner_user_id:36,ownership_review_reference:100};
export function validateOnboarding(body){
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==(body.role_profile===undefined?7:8)||Object.keys(body).some(k=>!(k in fields)&&k!=='role_profile')||Object.entries(fields).some(([k,max])=>typeof body[k]!=='string'||!body[k].trim()||body[k].length>max)||body.role_profile!==undefined&&body.role_profile!=='school_admin_v1')throw new AuthError('VALIDATION_FAILED',422);
 if(Object.values(body).some(s=>/[\u0000-\u001f\u007f]/.test(s))||!/^[A-Z]{3}$/.test(body.currency)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(body.owner_user_id))throw new AuthError('VALIDATION_FAILED',422);
 try{new Intl.DateTimeFormat('en',{timeZone:body.timezone});}catch{throw new AuthError('VALIDATION_FAILED',422);}return body;
}
export async function onboard(client,who,settings,{token,body,key,correlationId}){
 validateOnboarding(body);requirePlatformAssurance(who,settings);
 await client.query("SET LOCAL statement_timeout='5s'");await client.query("SET LOCAL lock_timeout='2s'");
 try{
  const result=(await client.query('SELECT * FROM app.onboard_organisation($1,$2::jsonb,$3)',[token,JSON.stringify(body),key])).rows[0];if(!result)throw new AuthError('CONFLICT',409);
  if(result.created)await appendAudit(client,settings,{userId:who.user_id,action:'platform.onboard',resourceId:result.tenant_id,correlationId,authLevel:who.auth_level,resourceType:'organisations',operatorBindingId:result.operator_binding_id,safeChanges:{status:'onboarding',owner_membership_id:result.membership_id}});
  return{tenant_id:result.tenant_id,membership_id:result.membership_id,status:result.status};
 }catch(error){if(error instanceof AuthError)throw error;const status=error.code==='42501'?403:['P0001','23505','55P03','57014'].includes(error.code)?409:['22023','23503','23514','22P02'].includes(error.code)?422:error.code==='P0002'?401:503;throw new AuthError(status===403?'FORBIDDEN':status===409?'IDEMPOTENCY_CONFLICT':status===422?'VALIDATION_FAILED':status===401?'UNAUTHENTICATED':'UNAVAILABLE',status);}
}
