import crypto from 'node:crypto';
import {canonical} from '../auth/crypto.mjs';
import {AuthError} from '../auth/store.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const empty={schema_version:1,kind:'snapshot',entries:[]};
const outcome=value=>({schema_version:1,kind:'snapshot',entries:[{key:'outcome',value_type:'text',text:value}]});
const fail=()=>new AuthError('FORBIDDEN',403);
function manifest(value){
 if(!value||value.schema_version!==1||value.kind!=='manifest'||Object.keys(value).length!==3||!Array.isArray(value.entries)||value.entries.length>500)throw fail();
 const scopes=[],permissions=[],capabilities=[];
 for(const e of value.entries){const type=e?.key==='scope_id'?'uuid':['permission','capability'].includes(e?.key)?'text':null;
  if(!type||e.value_type!==type||Object.keys(e).length!==3||typeof e[type]!=='string'||type==='uuid'&&!uuid.test(e.uuid))throw fail();
  (e.key==='scope_id'?scopes:e.key==='permission'?permissions:capabilities).push(e[type]);
 }
 if(!scopes.length||!permissions.length||!capabilities.length)throw fail();
 return{scopes,permissions,capabilities};
}
export {manifest as workerManifest};
export function jobRegistry(owners){
 const result=new Map();
 for(const owner of owners){
  if(!owner||!/^[a-z][a-z0-9_.-]{1,63}$/.test(owner.kind)||result.has(owner.kind)||owner.mode!=='local_transaction'||typeof owner.permission!=='string'||typeof owner.capability!=='string'||typeof owner.authorize!=='function'||typeof owner.run!=='function')throw Error('Invalid or duplicate local job owner');
  result.set(owner.kind,Object.freeze({...owner}));
 }return result;
}
async function principal(c,id,jobId=null){
 if(!uuid.test(id))throw fail();
 let p;try{p=(await c.query('SELECT app.lock_job_authority($1,$2) AS principal',[id,jobId])).rows[0]?.principal;}catch(error){if(error.code==='P0403')throw fail();throw error;}
 if(!p)throw fail();
 const grants=manifest(p.scope_manifest);
 await c.query("SELECT set_config('app.tenant_id',$1,true)",[p.tenant_id]);
 const scopes=(await c.query('SELECT id FROM app.scope_bindings WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[p.tenant_id,grants.scopes])).rows;
 if(scopes.length!==new Set(grants.scopes).size)throw fail();
 return{...p,grants};
}
async function transaction(pool,work){
 const c=await pool.connect();try{
  await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
  await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
  try{const result=await work(c);await c.query('COMMIT');return result;}catch(error){await c.query('ROLLBACK');throw error;}
 }finally{c.release();}
}
function permitted(p,owner){return p.grants.permissions.includes(owner.permission)&&p.grants.capabilities.includes(owner.capability);}
async function actorCurrent(c,job){
 if(!job.actor_membership_id)return true;
 return(await c.query("SELECT (app.lock_job_authority($1,$2)->>'actor_current')::boolean AS current",[job.principal_id,job.id])).rows[0].current===true;
}
/** Called only inside an authorized owner transaction; this is not a public queue API. */
export async function enqueueJob(c,{tenant,kind,sourceKey,principalId,actorMembershipId=null,workflowId=null,scheduledAt,expiresAt=null,checkpoint=empty}){
 if(![tenant,principalId].every(v=>uuid.test(v))||actorMembershipId&&!uuid.test(actorMembershipId)||workflowId&&!uuid.test(workflowId)||!/^[a-z][a-z0-9_.-]{1,63}$/.test(kind)||typeof sourceKey!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(sourceKey)||![scheduledAt,...(expiresAt?[expiresAt]:[])].every(v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v))throw new AuthError('VALIDATION_FAILED',422);
 // Checkpoint is owned by the handler; never contains an opaque browser session.
 if(canonical(checkpoint)!==canonical(empty))throw new AuthError('VALIDATION_FAILED',422);
 const p=(await c.query("SELECT id FROM app.service_principals WHERE id=$1 AND tenant_id=$2 AND kind='worker' AND status='active' AND (expires_at IS NULL OR expires_at>$3::timestamptz+interval '30 seconds')",[principalId,tenant,scheduledAt])).rows[0];
 if(!p)throw fail();
 const inserted=(await c.query("INSERT INTO app.job_runs(tenant_id,kind,source_key,principal_id,actor_membership_id,workflow_id,status,scheduled_at,available_at,expires_at,attempt_count,checkpoint) VALUES ($1,$2,$3,$4,$5,$6,'queued',$7,$7,$8,0,$9) ON CONFLICT (tenant_id,kind,source_key) DO NOTHING RETURNING to_jsonb(job_runs) AS job",[tenant,kind,sourceKey,principalId,actorMembershipId,workflowId,scheduledAt,expiresAt,checkpoint])).rows[0]?.job;
 if(inserted)return inserted;
 const job=(await c.query('SELECT to_jsonb(j) AS job FROM app.job_runs j WHERE tenant_id=$1 AND kind=$2 AND source_key=$3 FOR UPDATE',[tenant,kind,sourceKey])).rows[0]?.job;
 if(!job||job.principal_id!==principalId||job.actor_membership_id!==actorMembershipId||job.workflow_id!==workflowId||Date.parse(job.scheduled_at)!==Date.parse(scheduledAt)||(job.expires_at===null?null:Date.parse(job.expires_at))!==(expiresAt===null?null:Date.parse(expiresAt)))throw new AuthError('CONFLICT',409);
 return job;
}
export async function claimJob(pool,principalId,registry,{leaseSeconds=60}={}){
 if(!Number.isInteger(leaseSeconds)||leaseSeconds<30||leaseSeconds>300)throw Error('Lease must be 30–300 seconds');
 return transaction(pool,async c=>{
  const p=await principal(c,principalId),kinds=[...registry.values()].filter(owner=>permitted(p,owner)).map(owner=>owner.kind);
  if(!kinds.length)return null;
  await c.query("WITH expired AS (SELECT id FROM app.job_runs WHERE tenant_id=$1 AND principal_id=$2 AND kind=ANY($3::text[]) AND status IN ('queued','running') AND (status='queued' OR lease_expires_at<=clock_timestamp()) AND (expires_at<=clock_timestamp() OR attempt_count>=20) ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 100) UPDATE app.job_runs j SET status='failed',checkpoint=$4,claim_token=NULL,claimed_by=NULL,lease_expires_at=NULL,heartbeat_at=NULL,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 FROM expired e WHERE j.tenant_id=$1 AND j.id=e.id",[p.tenant_id,p.id,kinds,outcome('EXECUTION_LIMIT_REACHED')]);
  const job=(await c.query("SELECT * FROM app.job_runs WHERE tenant_id=$1 AND principal_id=$2 AND kind=ANY($3::text[]) AND scheduled_at<=clock_timestamp() AND available_at<=clock_timestamp() AND attempt_count<20 AND (expires_at IS NULL OR expires_at>clock_timestamp()+interval '30 seconds') AND (status='queued' OR status='running' AND lease_expires_at<=clock_timestamp()) ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1",[p.tenant_id,p.id,kinds])).rows[0];
  if(!job)return null;
  return(await c.query("UPDATE app.job_runs SET status='running',claim_token=$3,claimed_by=$4,lease_expires_at=clock_timestamp()+$5*interval '1 second',heartbeat_at=clock_timestamp(),attempt_count=attempt_count+1,updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2 RETURNING to_jsonb(job_runs) AS job",[p.tenant_id,job.id,crypto.randomUUID(),p.id,leaseSeconds])).rows[0].job;
 });
}
export async function renewClaim(pool,principalId,claim,registry,{leaseSeconds=60}={}){
 if(!Number.isInteger(leaseSeconds)||leaseSeconds<30||leaseSeconds>300)throw Error('Lease must be 30–300 seconds');
 return transaction(pool,async c=>{
  const p=await principal(c,principalId,claim.id),job=await lockedClaim(c,p,claim),owner=registry.get(job.kind);
  if(!owner||!permitted(p,owner)||!p.actor_current||await owner.authorize(c,job,p)!==true)throw fail();
  return(await c.query("UPDATE app.job_runs SET lease_expires_at=LEAST(clock_timestamp()+$3*interval '1 second',coalesce(expires_at,'infinity'::timestamptz)),heartbeat_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2 RETURNING to_jsonb(job_runs) AS job",[p.tenant_id,job.id,leaseSeconds])).rows[0].job;
 });
}
async function lockedClaim(c,p,claim){
 const job=(await c.query("SELECT * FROM app.job_runs WHERE tenant_id=$1 AND id=$2 AND principal_id=$3 AND status='running' AND claim_token=$4 AND claimed_by=$3 AND lease_expires_at>clock_timestamp() AND (expires_at IS NULL OR expires_at>clock_timestamp()) FOR UPDATE",[p.tenant_id,claim.id,p.id,claim.claim_token])).rows[0];
 if(!job)throw new AuthError('STALE_CLAIM',409);return job;
}
async function finish(c,job,status,code){
 await c.query("UPDATE app.job_runs SET status=$3,checkpoint=$4,claim_token=NULL,claimed_by=NULL,lease_expires_at=NULL,heartbeat_at=NULL,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[job.tenant_id,job.id,status,outcome(code)]);
}
/** Local owner effects and completion share one transaction. External outcomes need a separate reconciler. */
export async function executeJob(pool,principalId,claim,registry){
 try{return await transaction(pool,async c=>{
  const p=await principal(c,principalId,claim.id),job=await lockedClaim(c,p,claim),owner=registry.get(job.kind);
  if(!owner||!permitted(p,owner)||!p.actor_current||!await actorCurrent(c,job)||await owner.authorize(c,job,p)!==true){await finish(c,job,'failed','AUTHORITY_UNAVAILABLE');return{status:'failed',code:'AUTHORITY_UNAVAILABLE'};}
  await owner.run(c,job,p);
  // Owner must not commit, replace the claim or extend its own fence.
  await lockedClaim(c,p,claim);
  if(!await actorCurrent(c,job)||await owner.authorize(c,job,p)!==true)throw new AuthError('AUTHORITY_CHANGED',403);
  await principal(c,principalId);
  await finish(c,job,'completed','COMPLETED');return{status:'completed'};
 });}catch(error){
  if(error.code==='STALE_CLAIM'||error.code==='FORBIDDEN')throw error;
  // The owner transaction rolled back. Record only a bounded safe failure.
  const code=error.code==='AUTHORITY_CHANGED'?'AUTHORITY_UNAVAILABLE':'OWNER_FAILED';
  await transaction(pool,async c=>{const p=await principal(c,principalId),job=await lockedClaim(c,p,claim);await finish(c,job,'failed',code);});
  return{status:'failed',code};
 }
}
