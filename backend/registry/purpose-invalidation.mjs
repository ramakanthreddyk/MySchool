import {AuthError} from '../auth/store.mjs';
import {setupHistory} from '../setup/service.mjs';
import {uuid} from '../objects/errors.mjs';

const fail=(code,status=409)=>{throw new AuthError(code,status);};

// Internal owner primitive. The caller owns the SERIALIZABLE transaction,
// current human/principal/policy authorization, command and final receipt.
// Never use dates to select grants: future and already-expired grants must
// remain revoked if an account or relationship is subsequently renewed.
export async function invalidateGuardianPurposes(c,settings,{
 tenant,user,correlationId,linkId,bindingId,bindingVersion
}){
 if(!uuid(tenant)||!uuid(user)||Boolean(linkId)===Boolean(bindingId)||
    linkId&&!uuid(linkId)||bindingId&&(!uuid(bindingId)||!Number.isInteger(bindingVersion)||bindingVersion<1))
  fail('VALIDATION_FAILED',422);

 let predicate,values;
 if(linkId){
  const link=(await c.query('SELECT id FROM app.guardian_links WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[tenant,linkId])).rows[0];
  if(!link)fail('NOT_FOUND',404);
  predicate='g.guardian_link_id=$2';values=[tenant,linkId];
 }else{
  const binding=(await c.query('SELECT id,guardian_id,membership_id,status,version FROM app.guardian_user_bindings WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[tenant,bindingId])).rows[0];
  if(!binding)fail('NOT_FOUND',404);
  if(binding.version!==bindingVersion)fail('VERSION_MISMATCH',412);
  // A future account owner must revoke the binding in this same transaction
  // before invalidating purposes. This helper cannot bypass its SQL gate.
  if(binding.status!=='revoked')fail('INVALID_TRANSITION');
  predicate='l.guardian_id=$2 AND g.membership_id=$3';
  values=[tenant,binding.guardian_id,binding.membership_id];
 }
 const grants=(await c.query(`SELECT g.*,s.school_id AS source_school_id
  FROM app.guardian_access_grants g JOIN app.guardian_links l
   ON l.tenant_id=g.tenant_id AND l.id=g.guardian_link_id
  JOIN app.students s ON s.tenant_id=l.tenant_id AND s.id=l.student_id
  WHERE g.tenant_id=$1 AND ${predicate} AND g.revoked_at IS NULL
  ORDER BY g.id LIMIT 1001 FOR UPDATE OF g`,values)).rows;
 if(grants.length>1000)fail('CAPACITY_EXCEEDED');
 for(const grant of grants){
  const revoked=(await c.query(`UPDATE app.guardian_access_grants
   SET revoked_at=clock_timestamp(),access_version=access_version+1,
       version=version+1,updated_at=clock_timestamp()
   WHERE tenant_id=$1 AND id=$2 AND version=$3 AND revoked_at IS NULL
   RETURNING *`,[tenant,grant.id,grant.version])).rows[0];
  if(!revoked)fail('VERSION_MISMATCH',412);
  await setupHistory(c,settings,{tenant,user,table:'guardian_access_grants',
   action:'revoke',row:revoked,before:grant.version,
   fields:['revoked_at','access_version'],correlationId,
   resource:{tenant_id:tenant,school_id:grant.source_school_id},
   descriptor:{owner:'students',module:'F03'}});
 }
 // Make the postcondition explicit for future account owners as well as link
 // owners; transaction isolation must reject concurrent phantom insertion.
 if((await c.query(`SELECT 1 FROM app.guardian_access_grants g
  JOIN app.guardian_links l ON l.tenant_id=g.tenant_id AND l.id=g.guardian_link_id
  WHERE g.tenant_id=$1 AND ${predicate} AND g.revoked_at IS NULL LIMIT 1`,values)).rows.length)
  fail('DEPENDENT_CHANGE_REQUIRED');
 return grants.length;
}
