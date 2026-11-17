import crypto from 'node:crypto';
import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupHistory} from '../setup/service.mjs';
import {encodeReceipt,decodeReceipt} from '../commands/receipts.mjs';
import {guardianEvidenceAuthority} from './guardian-owner.mjs';
import {contactEvidenceAuthority} from './contact-owner.mjs';
import {uuid,sha256,boundedBytes} from './errors.mjs';
import {guardianReviewService} from '../registry/guardian-review.mjs';
import {contactReviewService} from '../registry/contact-review.mjs';
import {linkLifecycleService} from '../registry/link-lifecycle.mjs';
import {accountInvitationService} from '../registry/account-invitations.mjs';
import {accountEvidenceAuthority} from './account-owner.mjs';
import {accountRevocationService} from '../registry/account-revocation.mjs';
import {accountBindingService} from '../registry/account-binding.mjs';
import {purposeGrantService} from '../registry/purpose-grants.mjs';
import {guardianPortalService} from '../portal/service.mjs';
import {admissionsEvidenceAuthority} from '../admissions/evidence-authority.mjs';

const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
const descriptor={owner:'storage',module:'F10'};
const asDate=v=>new Date(v).toISOString();
const objectIdentity=row=>({tenant:row.tenant_id,key:row.storage_key,version:row.storage_version,keyRef:row.key_ref,byteSize:Number(row.byte_size),checksum:Buffer.from(row.checksum).toString('hex')});
const pin=row=>hash(canonical({id:row.id,version:row.version,status:row.status,...objectIdentity(row)})).toString('hex');
const same=(a,b)=>Buffer.from(a).equals(Buffer.from(b));
const receipt=row=>({id:row.id,version:row.version,status:row.status});
function commandKey(key){if(typeof key!=='string'||!/^[\x21-\x7e]{16,100}$/.test(key))fail('VALIDATION_FAILED',422);}
function expected(version){if(!Number.isInteger(version)||version<1||version>2147483647)fail('VALIDATION_FAILED',422);}

// Keep source routing closed and shared by reservation and every later object
// operation.  New source types must supply a concrete authority adapter here;
// they cannot fall through to guardian authorization.
export async function objectSourceAuthority(binding,c,request,action,{admissions=admissionsEvidenceAuthority,account=accountEvidenceAuthority,contact=contactEvidenceAuthority,guardian=guardianEvidenceAuthority,pendingClaimSource}={}){
 if(binding?.admissions_consent_evidence_id)return admissions(c,{...request,id:binding.admissions_consent_evidence_id,action});
 if(binding?.guardian_account_invitation_id)return account(c,{...request,id:binding.guardian_account_invitation_id,action},{pendingClaimSource});
 if(binding?.guardian_contact_id)return contact(c,{...request,id:binding.guardian_contact_id,action});
 if(binding?.guardian_link_id)return guardian(c,{...request,id:binding.guardian_link_id,action});
 fail();
}

export function objectUploadSource(body){
 if(body?.owner_type==='admissions_consent_evidence')return{column:'admissions_consent_evidence_id',id:body.owner_id};
 if(body?.owner_type==='guardian_account_invitations')return{column:'guardian_account_invitation_id',id:body.owner_id};
 if(body?.owner_type==='guardian_contacts')return{column:'guardian_contact_id',id:body.owner_id};
 if(body?.owner_type==='guardian_links')return{column:'guardian_link_id',id:body.owner_id};
 fail('VALIDATION_FAILED',422);
}

export function objectTransportService({pool,storage,scanner,settings,urlKey,maxBytes=16777216}){
 if(!pool||typeof storage?.keyRef!=='string'||!scanner||!Buffer.isBuffer(urlKey)||urlKey.length!==32)throw Error('Invalid evidence transport configuration');
 const secret=Buffer.from(urlKey);boundedBytes(Buffer.alloc(0),maxBytes);
 async function tx(tenant,work){
  if(!uuid(tenant))fail('VALIDATION_FAILED',422);
  const c=await pool.connect();try{
   await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');await c.query("SELECT set_config('app.tenant_id',$1,true)",[tenant]);
   await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
   const result=await work(c);await c.query('COMMIT');return result;
  }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
 }
 const url=(tenant,id,token)=>settings.publicOrigin+'/api/v1/tenants/'+tenant+'/objects/'+id+'/content?token='+encodeURIComponent(token);
 const uploadToken=binding=>crypto.createHmac('sha256',secret).update(canonical(['object-upload-v1',binding.tenant_id,binding.id,binding.command_id,binding.membership_id])).digest('base64url');
 async function history(c,auth,row,action,before,fields,correlationId,table='objects',auditOnly=false){
  await setupHistory(c,settings,{tenant:row.tenant_id,user:auth.state.who.user_id,table,action,row,before,fields,correlationId,resource:{tenant_id:row.tenant_id,school_id:auth.data.record.school_id},descriptor,auditOnly});
 }
 async function source(c,request,id,action){
  if(!uuid(id))fail('VALIDATION_FAILED',422);
  // Source lookup contains only private routing IDs. Authorization occurs before
  // object selection or any private metadata is returned to the caller.
  let binding=(await c.query('SELECT * FROM app.object_uploads WHERE tenant_id=$1 AND object_id=$2',[request.tenant,id])).rows[0];if(!binding)fail();
  const auth=await objectSourceAuthority(binding,c,request,action,{pendingClaimSource:invitations.pendingClaimSource});
  if(auth.data.record.version!==binding.owner_version||!same(auth.digest,binding.authority_digest))fail('SOURCE_CHANGED',409);
  const row=(await c.query('SELECT * FROM app.objects WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,id])).rows[0];
  binding=(await c.query('SELECT * FROM app.object_uploads WHERE tenant_id=$1 AND object_id=$2 FOR UPDATE',[request.tenant,id])).rows[0];
  if(!row||!binding||row.classification!=='restricted'||row.retention_category!==auth.profile.retention_category||Number(row.byte_size)>auth.profile.max_bytes||!auth.profile.content_types.includes(row.content_type))fail();
  const origin=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND id=$2',[request.tenant,binding.command_id])).rows[0];
  decodeReceipt(origin,'object_uploads',binding);
  return{binding,row,auth,uploadKey:origin.key};
 }
 async function tokenLink(c,request,data,purpose){
  if(typeof request.urlToken!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(request.urlToken))fail();
  const link=(await c.query("SELECT *,expires_at>clock_timestamp() AS live FROM app.object_access_links WHERE tenant_id=$1 AND object_id=$2 AND token_hash=$3 AND purpose=$4 FOR UPDATE",[request.tenant,data.row.id,hash(request.urlToken),purpose])).rows[0];
  if(!link||!link.live||link.membership_id!==data.auth.state.who.membership_id||link.revoked_at&&(purpose!=='upload'||data.binding.finalized_object_version===null))fail();return link;
 }
 async function latestClean(c,tenant,row,auth){
  const latest=(await c.query('SELECT result,scanner FROM app.object_scan_results WHERE tenant_id=$1 AND object_id=$2 ORDER BY scanned_at DESC,id DESC LIMIT 1',[tenant,row.id])).rows[0];
  const provenance=latest?.scanner?.split('/');
  if(!['clean','retained'].includes(row.status)||!row.storage_version||latest?.result!=='clean'||provenance?.length!==2||provenance[0]!=='clamav:'+auth.profile.scanner_engine||! /^[1-9][0-9]*$/.test(provenance[1])||Number(provenance[1])<auth.profile.minimum_signature_version)fail('EVIDENCE_NOT_CLEAN',409);
 }
 const invitations=accountInvitationService({tx,settings,urlKey:secret});
 return Object.freeze({maxBytes,portal:guardianPortalService({tx}),purposeCommand:purposeGrantService({tx,settings}).command,purposeContext:purposeGrantService({tx,settings}).context,...accountRevocationService({tx,settings}),...accountBindingService({tx,settings,pendingClaimSource:invitations.pendingClaimSource,source,latestClean}),...guardianReviewService({tx,source,latestClean,settings}),...contactReviewService({tx,source,latestClean,settings}),...linkLifecycleService({tx,settings}),...invitations,
  async preflight(request,id){return tx(request.tenant,async c=>{const data=await source(c,request,id,'object.upload');await tokenLink(c,request,data,'upload');if(data.binding.membership_id!==data.auth.state.who.membership_id||request.uploadVersion!==1||request.uploadKey!==data.uploadKey)fail();return{byteSize:Number(data.row.byte_size),contentType:data.row.content_type};});},
  async reserve(request,body,{key,version}){
   commandKey(key);expected(version);
   const keys=['owner_type','owner_id','content_type','byte_size','checksum'];
   if(!body||Array.isArray(body)||Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k))||!['guardian_links','guardian_contacts','guardian_account_invitations','admissions_consent_evidence'].includes(body.owner_type)||!uuid(body.owner_id)||!['application/pdf','image/png','image/jpeg'].includes(body.content_type)||!Number.isInteger(body.byte_size)||body.byte_size<1||body.byte_size>maxBytes||!sha256(body.checksum))fail('VALIDATION_FAILED',422);
   return tx(request.tenant,async c=>{
    const uploadSource=objectUploadSource(body),ownerColumn=uploadSource.column;
    const auth=await objectSourceAuthority({[ownerColumn]:uploadSource.id},c,request,'object.upload',{pendingClaimSource:invitations.pendingClaimSource});
    if(auth.data.record.version!==version)fail('VERSION_MISMATCH',412);
    if(body.byte_size>auth.profile.max_bytes||!auth.profile.content_types.includes(body.content_type))fail('POLICY_NOT_APPROVED',409);
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,auth.state.who.user_id,'object.upload',key])]);
    const digest=hash(canonical({body,version})),previous=(await c.query("SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation='object.upload' AND key=$3 FOR UPDATE",[request.tenant,auth.state.who.user_id,key])).rows[0];
    let binding;
    if(previous){
     if(!same(previous.request_hash,digest))fail('CONFLICT',409);
     binding=(await c.query('SELECT * FROM app.object_uploads WHERE tenant_id=$1 AND command_id=$2 FOR UPDATE',[request.tenant,previous.id])).rows[0];
     if(!binding||binding.owner_version!==version||!same(binding.authority_digest,auth.digest))fail('SOURCE_CHANGED',409);decodeReceipt(previous,'object_uploads',binding);
    }else{
     await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',['object-upload-count:'+request.tenant]);
     const counts=(await c.query('SELECT count(*)::int AS n,count(*) FILTER (WHERE '+ownerColumn+'=$2)::int AS owner_n FROM app.object_uploads WHERE tenant_id=$1',[request.tenant,body.owner_id])).rows[0];if(counts.n>=1000||counts.owner_n>=auth.profile.max_objects_per_link)fail('CAPACITY_EXCEEDED',409);
     const cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at) VALUES ($1,$2,'object.upload',$3,$4,'claimed',clock_timestamp()) RETURNING id",[request.tenant,auth.state.who.user_id,key,digest])).rows[0];
     const row=(await c.query("INSERT INTO app.objects(tenant_id,storage_key,content_type,byte_size,checksum,classification,status,retention_category,key_ref) VALUES ($1,$2,$3,$4,$5,'restricted','upload_pending',$6,$7) RETURNING *",[request.tenant,crypto.randomUUID(),body.content_type,body.byte_size,Buffer.from(body.checksum,'hex'),auth.profile.retention_category,storage.keyRef])).rows[0];
     binding=(await c.query("INSERT INTO app.object_uploads(tenant_id,object_id,"+ownerColumn+",owner_version,membership_id,command_id,authority_digest,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+$8*interval '1 second') RETURNING *",[request.tenant,row.id,body.owner_id,version,auth.state.who.membership_id,cmd.id,auth.digest,auth.profile.upload_seconds])).rows[0];
     await c.query("INSERT INTO app.object_access_links(tenant_id,object_id,token_hash,membership_id,purpose,expires_at) VALUES ($1,$2,$3,$4,'upload',$5)",[request.tenant,row.id,hash(uploadToken(binding)),binding.membership_id,binding.expires_at]);
     await history(c,auth,binding,'create',0,['object_id',ownerColumn,'owner_version'],request.correlationId,'object_uploads');
     await c.query("UPDATE app.command_requests SET status='completed',result_resource_type='object_uploads',result_resource_id=$3,safe_result=$4,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,cmd.id,binding.id,encodeReceipt('object_uploads',{id:binding.id,version:binding.version})]);
    }
    return{object_id:binding.object_id,upload_url:url(request.tenant,binding.object_id,uploadToken(binding)),expires_at:asDate(binding.expires_at)};
   });
  },
  async put(request,id,bytes,contentType){
   boundedBytes(bytes,maxBytes);const content=Buffer.from(bytes);let initial;
   try{
    initial=await tx(request.tenant,async c=>{const data=await source(c,request,id,'object.upload');await tokenLink(c,request,data,'upload');if(data.binding.membership_id!==data.auth.state.who.membership_id)fail();return data;});
    const signature=contentType==='application/pdf'?content.subarray(0,5).toString()==='%PDF-':contentType==='image/png'?content.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):contentType==='image/jpeg'?content.length>=4&&content[0]===255&&content[1]===216&&content[2]===255&&content.at(-2)===255&&content.at(-1)===217:false;
    if(!signature||contentType!==initial.row.content_type||content.length!==Number(initial.row.byte_size)||!same(hash(content),initial.row.checksum))fail('VALIDATION_FAILED',422);
    if(initial.binding.finalized_object_version!==null)return{version:initial.binding.finalized_object_version};
    if(initial.row.status!=='upload_pending')fail('CONFLICT',409);
    const stored=await storage.put({tenant:request.tenant,bytes:content,key:initial.row.storage_key,version:initial.row.id,keyRef:initial.row.key_ref});
    if(stored.tenant!==request.tenant||stored.byteSize!==content.length||stored.checksum!==hash(content).toString('hex'))fail('UNAVAILABLE',503);
    return await tx(request.tenant,async c=>{
     const data=await source(c,request,id,'object.upload');const link=await tokenLink(c,request,data,'upload');
     if(!same(data.auth.digest,initial.auth.digest)||data.binding.membership_id!==data.auth.state.who.membership_id)fail('SOURCE_CHANGED',409);
     if(data.binding.finalized_object_version!==null)return{version:data.binding.finalized_object_version};
     if(data.row.status!=='upload_pending'||pin(data.row)!==pin(initial.row))fail('CONFLICT',409);
     const row=(await c.query("UPDATE app.objects SET storage_key=$3,storage_version=$4,key_ref=$5,status='quarantined',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING *",[request.tenant,id,stored.key,stored.version,stored.keyRef])).rows[0];
     await c.query('UPDATE app.object_uploads SET finalized_object_version=$3,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2',[request.tenant,data.binding.id,row.version]);
     await c.query('UPDATE app.object_access_links SET revoked_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2',[request.tenant,link.id]);
     await history(c,data.auth,row,'finalize',data.row.version,['storage_version','status'],request.correlationId);return{version:row.version};
    });
   }finally{content.fill(0);}
  },
  async complete(request,id,body,{key,version}){
   commandKey(key);expected(version);
   if(!body||Array.isArray(body)||Object.keys(body).length!==1||typeof body.reason!=='string'||!body.reason.trim()||!body.reason.isWellFormed()||[...body.reason].length>1000||/[\u0000-\u001f\u007f]/u.test(body.reason))fail('VALIDATION_FAILED',422);
   const digest=hash(canonical({id,version,body}));
   const start=await tx(request.tenant,async c=>{
    const data=await source(c,request,id,'object.complete');
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,187442))',[canonical([request.tenant,data.auth.state.who.user_id,'object.complete',key])]);
    let cmd=(await c.query("SELECT * FROM app.command_requests WHERE tenant_id=$1 AND actor_key=$2 AND operation='object.complete' AND key=$3 FOR UPDATE",[request.tenant,data.auth.state.who.user_id,key])).rows[0];
    if(cmd&&!same(cmd.request_hash,digest))fail('CONFLICT',409);
    if(cmd?.status==='completed'){const saved=decodeReceipt(cmd,'objects',data.row);if(saved.status!==data.row.status)fail('CONFLICT',409);return{saved};}
    if((await c.query("SELECT count(*)::int AS n FROM app.audit_records WHERE tenant_id=$1 AND resource_type='objects' AND resource_id=$2 AND action='objects.scan-start'",[request.tenant,id])).rows[0].n>=data.auth.profile.max_scans_per_object)fail('RATE_LIMITED',429);
    if(!data.binding.finalized_object_version||!data.row.storage_version||!['quarantined','clean'].includes(data.row.status))fail('INVALID_TRANSITION',409);
    if(!cmd&&data.row.version!==version)fail('VERSION_MISMATCH',412);
    if(!cmd){
     const intent={schema_version:1,kind:'snapshot',entries:[{key:'target_id',value_type:'uuid',uuid:id},{key:'expected_version',value_type:'decimal',decimal:String(version)},{key:'actor_membership_id',value_type:'uuid',uuid:data.auth.state.who.membership_id},{key:'reason',value_type:'text',text:body.reason}]};
     cmd=(await c.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,request_payload,claimed_at) VALUES ($1,$2,'object.complete',$3,$4,'claimed','objects',$5,$6,clock_timestamp()) RETURNING *",[request.tenant,data.auth.state.who.user_id,key,digest,id,intent])).rows[0];
    }
    if(cmd.status!=='claimed'||cmd.result_resource_type!=='objects'||cmd.result_resource_id!==id)fail('CONFLICT',409);
    cmd=(await c.query('UPDATE app.command_requests SET version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING *',[request.tenant,cmd.id])).rows[0];
    const row=(await c.query("UPDATE app.objects SET status='quarantined',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING *",[request.tenant,id])).rows[0];
    await history(c,data.auth,row,'scan-start',data.row.version,['status'],request.correlationId);return{...data,row,cmd};
   });
   if(start.saved)return start.saved;
   let bytes,outcome,scannerLabel='clamav-unavailable';try{
    const before=await scanner.version();if(before.engine!==start.auth.profile.scanner_engine||before.database<start.auth.profile.minimum_signature_version)throw Error('Scanner policy');scannerLabel=before.label;
    bytes=await storage.read(objectIdentity(start.row));if(!same(hash(bytes),start.row.checksum))throw Error('Integrity');
    const result=await scanner.scan(bytes),after=await scanner.version();if(after.engine!==before.engine||after.database!==before.database)throw Error('Scanner changed');outcome=['clean','malicious','unsupported','failed'].includes(result?.result)?result.result:'failed';
   }catch{outcome='failed';}finally{bytes?.fill(0);}
   return tx(request.tenant,async c=>{
    const data=await source(c,request,id,'object.complete'),cmd=(await c.query('SELECT * FROM app.command_requests WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[request.tenant,start.cmd.id])).rows[0];
    if(!cmd||cmd.status!=='claimed'||cmd.version!==start.cmd.version||pin(data.row)!==pin(start.row)||!same(data.auth.digest,start.auth.digest))fail('CONFLICT',409);
    await c.query('INSERT INTO app.object_scan_results(tenant_id,object_id,scanner,scanned_at,result,safe_code) VALUES ($1,$2,$3,clock_timestamp(),$4,$5)',[request.tenant,id,scannerLabel,outcome,outcome==='clean'?'CLEAN':outcome==='malicious'?'MALICIOUS':'SCAN_UNAVAILABLE']);
    const row=(await c.query('UPDATE app.objects SET status=$3,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING *',[request.tenant,id,outcome==='clean'?'clean':outcome==='malicious'?'rejected':'quarantined'])).rows[0];
    await history(c,data.auth,row,'scan',data.row.version,['status'],request.correlationId);
    await c.query("UPDATE app.command_requests SET status='completed',safe_result=$3,completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[request.tenant,cmd.id,encodeReceipt('objects',receipt(row))]);return receipt(row);
   });
  },
  async download(request,id){return tx(request.tenant,async c=>{
   const data=await source(c,request,id,'object.download');await latestClean(c,request.tenant,data.row,data.auth);
   if((await c.query("SELECT count(*)::int AS n FROM app.object_access_links WHERE tenant_id=$1 AND object_id=$2 AND membership_id=$3 AND purpose='download' AND revoked_at IS NULL AND expires_at>clock_timestamp()",[request.tenant,id,data.auth.state.who.membership_id])).rows[0].n>=20)fail('RATE_LIMITED',429);
   const token=crypto.randomBytes(32).toString('base64url');
   const link=(await c.query("INSERT INTO app.object_access_links(tenant_id,object_id,token_hash,membership_id,purpose,expires_at) VALUES ($1,$2,$3,$4,'download',clock_timestamp()+$5*interval '1 second') RETURNING expires_at",[request.tenant,id,hash(token),data.auth.state.who.membership_id,data.auth.profile.download_seconds])).rows[0];
   await history(c,data.auth,data.row,'download-link',data.row.version,['access'],request.correlationId,'objects',true);
   return{authorized_url:url(request.tenant,id,token),expires_at:asDate(link.expires_at)};
  });},
  async read(request,id){
   const initial=await tx(request.tenant,async c=>{const data=await source(c,request,id,'object.download');await tokenLink(c,request,data,'download');await latestClean(c,request.tenant,data.row,data.auth);return data;});
   let bytes;try{
    bytes=await storage.read(objectIdentity(initial.row));if(!same(hash(bytes),initial.row.checksum))fail('UNAVAILABLE',503);
    await tx(request.tenant,async c=>{const data=await source(c,request,id,'object.download');await tokenLink(c,request,data,'download');await latestClean(c,request.tenant,data.row,data.auth);if(pin(data.row)!==pin(initial.row))fail('SOURCE_CHANGED',409);await history(c,data.auth,data.row,'download',data.row.version,['access'],request.correlationId,'objects',true);});
    return{bytes,contentType:initial.row.content_type};
   }catch(e){bytes?.fill(0);throw e;}
  }
 });
}
