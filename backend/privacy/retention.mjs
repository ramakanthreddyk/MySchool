import {AuthError} from '../auth/store.mjs';
import {readBindings} from '../access/context.mjs';
import {authorize} from '../access/policy.mjs';

const deny=()=>{throw new AuthError('POLICY_NOT_APPROVED',409);};
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number(value.slice(0,4))>0&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The catalogue's retention JSON slot permits repeated entries for generic
// categories. Admissions is deliberately narrower: one reviewed value per key.
export function parseAdmissionsRetentionRules(value){
 const keys=['category','trigger','duration_days','method','review_on'];
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3
  ||value.schema_version!==1||value.kind!=='policy'||!Array.isArray(value.entries)||value.entries.length!==keys.length)deny();
 const values=new Map();
 for(const entry of value.entries){
  const type=entry?.key==='duration_days'?'decimal':entry?.key==='review_on'?'date':'text';
  if(!entry||!keys.includes(entry.key)||values.has(entry.key)||entry.value_type!==type||Object.keys(entry).length!==3
   ||typeof entry[type]!=='string'||Object.keys(entry).some(key=>!['key','value_type',type].includes(key)))deny();
  values.set(entry.key,entry[type]);
 }
 const days=values.get('duration_days');
 if(values.get('category')!=='admissions_enquiries'||values.get('trigger')!=='created_at'
  ||values.get('method')!=='redact'||!/^[1-9]\d{0,4}$/.test(days)||Number(days)>36500
  ||!date(values.get('review_on')))deny();
 return Object.freeze({category:'admissions_enquiries',trigger:'created_at',duration_days:Number(days),method:'redact',review_on:values.get('review_on')});
}

// This is a collection precondition, not an expiry worker or an approval owner.
// A live reader must also hold current applicant authority; this function only
// pins the separately approved retention decision to the admissions profile.
export async function currentAdmissionsRetention(c,tenant,profile){
 const rows=(await c.query("SELECT r.id,r.version,r.rules,r.status,w.kind AS workflow_kind,w.status AS workflow_status,w.content_version,w.requested_by_user_id,w.completed_at,(clock_timestamp() AT TIME ZONE o.timezone)::date::text AS today FROM app.retention_policy_versions r JOIN app.workflow_instances w ON w.tenant_id=r.tenant_id AND w.id=r.workflow_id JOIN app.organisations o ON o.id=r.tenant_id WHERE r.tenant_id=$1 AND r.category='admissions_enquiries' AND r.status='effective' ORDER BY r.sequence LIMIT 2 FOR SHARE OF r,w",[tenant])).rows;
 if(rows.length!==1)deny();
 const row=rows[0],rules=parseAdmissionsRetentionRules(row.rules);
 if(row.workflow_kind!=='retention_policy_versions'||!['approved','applied'].includes(row.workflow_status)
  ||row.content_version!==row.version||!row.requested_by_user_id||!row.completed_at
  ||rules.review_on<=row.today||rules.duration_days!==profile?.retention_days)deny();
 const audits=(await c.query("SELECT action,actor_user_id,audit_sequence,safe_changes FROM app.audit_records WHERE tenant_id=$1 AND resource_type='retention_policy_versions' AND resource_id=$2 AND action IN ('retention_policy_versions.approve','retention_policy_versions.activate') ORDER BY audit_sequence DESC LIMIT 10",[tenant,row.id])).rows;
 const activated=audits.find(a=>a.action==='retention_policy_versions.activate');
 const approved=audits.find(a=>a.action==='retention_policy_versions.approve'&&activated&&BigInt(a.audit_sequence)<BigInt(activated.audit_sequence));
 const after=record=>record?.safe_changes?.entries?.find(e=>e.key==='after_version'&&e.value_type==='decimal')?.decimal;
 if(!activated||!approved||after(activated)!==String(row.version)||!approved.actor_user_id
  ||approved.actor_user_id===row.requested_by_user_id||!Number.isSafeInteger(Number(after(approved)))
  ||Number(after(approved))!==row.version-1)deny();
 const reviewer=(await c.query('SELECT app.activation_reviewer($1,$2) AS id',[tenant,approved.actor_user_id])).rows[0]?.id;
 if(!reviewer||!authorize(await readBindings(c,tenant,reviewer,{current:true}),{
  permission:'retention_policy_versions.approve',resource:{tenant_id:tenant},relationship:true,workflow:true,policy:true,operationReady:true
 }))deny();
 return Object.freeze({id:row.id,version:row.version,rules});
}

// Call inside the same transaction as a future redaction decision. Hold owner
// writes must take this category lock too, before changing rows, so a new hold
// cannot race a redaction. This read alone never authorizes erasure.
export async function hasActiveAdmissionsHold(c,tenant,enquiryId){
 if(typeof tenant!=='string'||!uuid.test(tenant)||typeof enquiryId!=='string'||!uuid.test(enquiryId))deny();
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[`retention-holds:${tenant}:admissions_enquiries`]);
 const rows=(await c.query("SELECT resource_type,resource_id FROM app.legal_holds WHERE tenant_id=$1 AND category='admissions_enquiries' AND status='active' AND starts_at<=clock_timestamp() AND (ends_at IS NULL OR ends_at>clock_timestamp()) ORDER BY id LIMIT 1001 FOR SHARE",[tenant])).rows;
 if(rows.length>1000)deny();
 return rows.some(row=>{
  if(row.resource_type===null&&row.resource_id===null)return true;
  if(row.resource_type==='enquiries'&&row.resource_id===enquiryId)return true;
  // Unknown or incomplete targets cannot make a record eligible for erasure.
  return row.resource_type!=='enquiries'||row.resource_id===null;
 });
}
