import {auditDigest} from './crypto.mjs';
export async function appendAudit(client,settings,{userId=null,principalId=null,action,resourceId,correlationId,authLevel='basic',beforeVersion=null,afterVersion=1,resourceType='sessions',safeChanges=null,operatorBindingId=null}){
 if((userId===null)===(principalId===null))throw Error('Exactly one attributed audit actor is required');
 await client.query('SELECT pg_advisory_xact_lock(187442,2)');
 const last=(await client.query('SELECT audit_sequence,integrity_hash FROM app.platform_audit_records WHERE audit_region=$1 ORDER BY audit_sequence DESC LIMIT 1',[settings.auditRegion])).rows[0];
 const sequence=(BigInt(last?.audit_sequence||0)+1n).toString(),occurredAt=(await client.query('SELECT now() AS at')).rows[0].at;
 const changes=safeChanges||{status:action==='identity.login'?'signed_in':'signed_out',auth_level:authLevel};
 const payload={actor_user_id:userId,action,resource_type:resourceType,resource_id:resourceId,before_version:beforeVersion,after_version:afterVersion,safe_changes:changes,occurred_at:new Date(occurredAt).toISOString(),correlation_id:correlationId,audit_key_id:settings.auditKeyId,audit_sequence:sequence,audit_region:settings.auditRegion,previous_integrity_hash:last?Buffer.from(last.integrity_hash).toString('hex'):null};
 if(operatorBindingId)payload.operator_binding_id=operatorBindingId;
 if(principalId)payload.actor_principal_id=principalId;
 const digest=auditDigest(payload,settings.auditKey);
 await client.query('INSERT INTO app.platform_audit_records(actor_user_id,action,resource_type,resource_id,before_version,after_version,safe_changes,occurred_at,correlation_id,audit_key_id,previous_integrity_hash,integrity_hash,audit_sequence,audit_region,operator_binding_id,actor_principal_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)',[userId,action,resourceType,resourceId,payload.before_version,payload.after_version,changes,occurredAt,correlationId,settings.auditKeyId,last?.integrity_hash||null,digest,sequence,settings.auditRegion,operatorBindingId,principalId]);
}
