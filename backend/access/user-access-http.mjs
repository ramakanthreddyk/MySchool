import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {appendAudit} from '../auth/audit.mjs';
import {requirePlatformAssurance} from '../auth/platform-assurance.mjs';
import {expectedVersion} from '../setup/input.mjs';
import {setupError,setupHistory} from '../setup/service.mjs';

const uuidPattern='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const uuid=new RegExp(`^${uuidPattern}$`);
const route=new RegExp(`^/api/v1/(tenants|platform/organisations)/(${uuidPattern})/user-access(?:/(${uuidPattern}))?$`);

/** Parse the bounded JSON decision behind the same browser-origin and version guards as other admin writes. */
async function decision(req,settings){
 if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
 const version=expectedVersion(req.headers['if-match']);
 const chunks=[];let length=0;
 for await(const chunk of req){length+=chunk.length;if(length>512)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
 let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
 if(!body||Object.keys(body).length!==1||!['suspend','restore'].includes(body.action))throw new AuthError('VALIDATION_FAILED',422);
 return{action:body.action,version};
}

/** Use separate platform and tenant entry points while applying the same versioned membership owner. */
export function userAccessHttp({store,settings}){
 return async(req,res,url,headers,send)=>{
  const match=route.exec(url.pathname);if(!match)return false;
  const [,scope,tenant,target]=match,platform=scope==='platform/organisations',correlationId=headers['X-Correlation-ID'];
  try{
   if(req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
   const token=readCookie(req.headers.cookie,cookieName(settings,'session'));
   if(!token)throw new AuthError('UNAUTHENTICATED',401);
   if(req.method!==(target?'PUT':'GET'))throw new AuthError('METHOD_NOT_ALLOWED',405);
   const query=url.searchParams,keys=[...query.keys()];
   if(new Set(keys).size!==keys.length||keys.some(key=>!(target?['school_id']:['school_id','q','offset']).includes(key)))throw new AuthError('VALIDATION_FAILED',422);
   const school=query.get('school_id'),search=query.get('q')?.trim()||'',offset=query.get('offset')||'0';
   if(school!==null&&!uuid.test(school)||search.length>100||!/^[0-9]{1,8}$/.test(offset))throw new AuthError('VALIDATION_FAILED',422);
   const input=target?await decision(req,settings):null;
   const data=await store.withActor(token,async(c,who)=>{
    if(platform)requirePlatformAssurance(who,settings);
    await c.query("SET LOCAL statement_timeout='5s'");
    await c.query("SET LOCAL lock_timeout='2s'");
    if(!target){
     return (await c.query('SELECT app.user_access_directory($1,$2,$3,$4,$5,$6) AS directory',[token,tenant,school,platform,search,Number(offset)])).rows[0].directory;
    }
    const {action,version}=input;
    const row=(await c.query('SELECT * FROM app.user_access_set($1,$2,$3,$4,$5,$6,$7)',[token,tenant,school,platform,target,version,action])).rows[0];
    await setupHistory(c,settings,{tenant,user:who.user_id,table:'tenant_memberships',action,row,before:version,fields:['status','access_version'],correlationId,resource:{school_id:school},descriptor:{module:'F02',owner:'identity'}});
    if(platform)await appendAudit(c,settings,{userId:who.user_id,action:'platform.user_access.'+action,resourceId:row.id,resourceType:'tenant_memberships',correlationId,authLevel:who.auth_level,operatorBindingId:row.operator_binding_id,beforeVersion:version,afterVersion:row.version,safeChanges:{tenant_id:tenant,status:row.status}});
    return{id:row.id,status:row.status,version:row.version};
   },{serializable:!!target});
   send(200,data);
  }catch(error){
   const failure=error.code==='42501'?new AuthError('FORBIDDEN',403):error.code==='22023'?new AuthError('VALIDATION_FAILED',422):setupError(error);
   send(failure.status,{code:failure.code,message:'User access could not be updated or loaded.',correlation_id:correlationId});
  }
  return true;
 };
}
