import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {expectedVersion} from '../setup/input.mjs';
import {setupError,setupHistory} from '../setup/service.mjs';
import {humanActivationJob} from '../setup/activation.mjs';
import {authorize} from '../access/policy.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
const projection=source=>({id:source.job.id,status:source.job.status,...(source.job.status==='completed'?{result_id:source.row.id}:{}),...(source.job.status==='failed'?{error_code:source.job.checkpoint?.entries?.find(e=>e.key==='outcome')?.text||'OWNER_FAILED'}:{})});
export function jobHttp({store,settings}){return async(req,res,url,headers,send)=>{
 const match=/^\/api\/v1\/tenants\/([^/]+)\/jobs\/([^/]+)(\/retry)?$/.exec(url.pathname);if(!match)return false;
 try{
  const [,tenant,id,retry]=match,token=readCookie(req.headers.cookie,cookieName(settings,'session'));
  if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
  if(url.searchParams.size||req.method!==(retry?'POST':'GET'))throw new AuthError('METHOD_NOT_ALLOWED',405);
  let version,key;if(retry){if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);version=expectedVersion(req.headers['if-match']);key=req.headers['idempotency-key'];if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key)||req.headers['transfer-encoding']||req.headers['content-length']&&req.headers['content-length']!=='0')throw new AuthError('VALIDATION_FAILED',422);}
  const result=await store.withActor(token,async(c,who)=>{
   const source=await humanActivationJob(c,who,token,tenant,id);
   if(!authorize(source.state.bindings,{permission:retry?'job.retry':'job.view',resource:source.context.resource,relationship:true,workflow:true,policy:true,operationReady:true}))throw new AuthError('NOT_FOUND',404);
   if(!retry)return{data:projection(source),version:source.job.version};
   const digest=hash(canonical({id,version})),previous=(await c.query("SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation='job.retry' AND key=$3 FOR UPDATE",[tenant,who.user_id,key])).rows[0];
   if(previous){if(!Buffer.from(previous.request_hash).equals(digest))throw new AuthError('CONFLICT',409);return{data:decodeReceipt(previous,'job_runs',source.job),version:source.job.version};}
   if(source.decoded.table==='academic_years'){const school=(await c.query("SELECT app.lock_activation_target($1,'schools',$2) AS record",[tenant,source.row.school_id])).rows[0].record;if(!school||school.id!==source.decoded.value.school_id||String(school.version)!==source.decoded.value.school_version||school.calendar_timezone!==source.decoded.value.school_timezone)throw new AuthError('VERSION_MISMATCH',412);}
   if(source.job.version!==version||source.row.version!==Number(source.decoded.value.expected_version))throw new AuthError('VERSION_MISMATCH',412);
   const job=(await c.query('SELECT app.retry_activation_job($1,$2,$3) AS job',[tenant,id,version])).rows[0].job;source.job=job;const data=projection(source);
   await setupHistory(c,settings,{tenant,user:who.user_id,table:'job_runs',action:'retry',row:job,before:version,fields:['status','available_at'],correlationId:headers['X-Correlation-ID'],resource:source.context.resource,descriptor:{owner:'jobs',module:'F23'}});
   const command=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,claimed_at) VALUES ($1,$2,'job.retry',$3,$4,'claimed','job_runs',$5,clock_timestamp()) RETURNING id",[tenant,who.user_id,key,digest,id])).rows[0].id;
   await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[tenant,command,encodeReceipt('job_runs',data)]);return{data,version:job.version};
  },{serializable:true});headers.ETag='"'+result.version+'"';send(200,result.data);
 }catch(e){const safe=setupError(e);send(safe.status,{code:safe.code,message:'This task is unavailable or has changed. Refresh your workspace.',correlation_id:headers['X-Correlation-ID']});}return true;
};}
