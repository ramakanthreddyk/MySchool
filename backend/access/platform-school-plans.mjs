import {AuthError} from '../auth/store.mjs';
import {auditDigest} from '../auth/crypto.mjs';
import {appendAudit} from '../auth/audit.mjs';
import {requirePlatformAssurance} from '../auth/platform-assurance.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Return current approved plan options and each organisation's school entitlement usage. */
export async function listPlatformSchoolPlans(client,who,settings){
 requirePlatformAssurance(who,settings);
 try{
  const row=(await client.query('SELECT app.platform_school_plan_list($1) AS result',[who.session_token])).rows[0]?.result;
  if(!row||!Array.isArray(row.plans)||!Array.isArray(row.organisations))throw new AuthError('UNAVAILABLE',503);
  if(row.plans.length>100||row.organisations.length>500)throw new AuthError('CONFLICT',409);
  return{
   plans:row.plans.map(plan=>({
    id:plan.id,
    key:plan.key,
    name:plan.name,
    sequence:plan.sequence,
    terms_version:plan.terms_version
   })),
   organisations:row.organisations.map(org=>({
    tenant_id:org.tenant_id,
    name:org.name,
    status:org.status,
    plan_version_id:org.plan_version_id,
    plan_name:org.plan_name,
    school_limit:org.school_limit,
    used_school_count:org.used_school_count,
    assignment_version:org.assignment_version
   }))
  };
 }catch(error){throw translate(error);}
}

/** Assign one approved school plan and school limit to an organisation with idempotency and version checks. */
export async function assignPlatformSchoolPlan(client,who,settings,{token,tenantId,body,key,version,correlationId}){
 requirePlatformAssurance(who,settings);
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==2||typeof body.plan_version_id!=='string'||!uuid.test(body.plan_version_id)||!Number.isSafeInteger(body.school_limit)||body.school_limit<1||body.school_limit>1000)throw new AuthError('VALIDATION_FAILED',422);
 if(!Number.isSafeInteger(version)||version<0||typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key))throw new AuthError('VALIDATION_FAILED',422);
 const requestDigest=auditDigest({purpose:'platform-school-plan',tenantId,planVersionId:body.plan_version_id,schoolLimit:body.school_limit,version},settings.auditKey);
 try{
  const result=(await client.query('SELECT * FROM app.platform_school_plan_assign($1,$2,$3,$4,$5,$6,$7)',[token,tenantId,body.plan_version_id,body.school_limit,version,key,requestDigest])).rows[0];
  if(!result)throw new AuthError('UNAVAILABLE',503);
  if(result.changed)await appendAudit(client,settings,{userId:who.user_id,action:'platform.school_plan.assign',resourceId:tenantId,resourceType:'organisations',correlationId,authLevel:who.auth_level,operatorBindingId:result.operator_binding_id,safeChanges:{plan_version_id:result.plan_version_id,plan_name:result.plan_name,school_limit:result.school_limit,used_school_count:result.used_school_count,previous_plan_version_id:result.previous_plan_version_id,previous_school_limit:result.previous_school_limit,assignment_version:result.assignment_version}});
  return{
   tenant_id:result.tenant_id,
   plan_version_id:result.plan_version_id,
   plan_name:result.plan_name,
   school_limit:result.school_limit,
   used_school_count:result.used_school_count,
   assignment_version:result.assignment_version,
   previous_plan_version_id:result.previous_plan_version_id,
   previous_school_limit:result.previous_school_limit
  };
 }catch(error){throw translate(error);}
}

function translate(error){
 if(error instanceof AuthError)return error;
 const status=error.code==='42501'?403:error.code==='P0002'?404:['P0001','23505','55P03','57014','40001'].includes(error.code)?409:['22023','23503','23514','22P02'].includes(error.code)?422:503;
 return new AuthError(status===403?'FORBIDDEN':status===404?'NOT_FOUND':status===409?'CONFLICT':status===422?'VALIDATION_FAILED':'UNAVAILABLE',status);
}
