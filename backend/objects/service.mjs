import crypto from 'node:crypto';
import fs from 'node:fs';
import {canonical} from '../auth/crypto.mjs';
import {evidenceFailure,uuid,boundedBytes,sha256} from './errors.mjs';

const classifications=['public','internal','personal','financial','salary','restricted','clinical'];
const mimeTypes=['application/pdf','image/png','image/jpeg','text/csv'];
const ownerTypes=new Set(JSON.parse(fs.readFileSync(new URL('../../planning/contracts/openapi.json',import.meta.url))).components.schemas.UploadRequest.properties.owner_type.enum);
const grantKeys=['ownerId','ownerVersion','classification','retentionCategory','contentTypes','maxBytes','authorityDigest'];
const fingerprint=value=>crypto.createHash('sha256').update(canonical(value)).digest('hex');
const checksum=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function identity(row){
 const byteSize=Number(row.byte_size),digest=Buffer.from(row.checksum).toString('hex');
 if(!Number.isSafeInteger(byteSize)||!sha256(digest))evidenceFailure('STORAGE_IDENTITY_INVALID');
 return{tenant:row.tenant_id,key:row.storage_key,version:row.storage_version,keyRef:row.key_ref,byteSize,checksum:digest};
}
function pin(row){return fingerprint({id:row.id,version:row.version,status:row.status,...identity(row),contentType:row.content_type,classification:row.classification,retentionCategory:row.retention_category});}

// There is intentionally no HTTP registration API. Owner implementations must
// supply primary-record authorization, retained ownership and atomic history.
// A catalogue permission or object classification is never an owner adapter.
export function evidenceOwners(definitions){
 const owners=new Map();
 for(const definition of definitions){
  if(!definition||!ownerTypes.has(definition.type)||owners.has(definition.type)||['authorize','attach','history'].some(k=>typeof definition[k]!=='function'))evidenceFailure('EVIDENCE_OWNER_INVALID');
  owners.set(definition.type,Object.freeze({...definition}));
 }
 return Object.freeze({get:type=>owners.get(type)});
}

// pool must be a trusted, separately provisioned evidence connection. This
// module neither provisions SQL grants nor shares its connection with browsers.
export function evidenceService({pool,storage,scanner,owners,scannerId='clamav-instream',maxBytes=16*1024*1024}){
 if(!pool||typeof pool.connect!=='function'||typeof storage?.put!=='function'||typeof storage?.read!=='function'||typeof scanner?.scan!=='function'||typeof owners?.get!=='function'||typeof scannerId!=='string'||!/^[a-zA-Z0-9_.-]{1,64}$/.test(scannerId))evidenceFailure('EVIDENCE_CONFIG_INVALID');
 boundedBytes(Buffer.alloc(0),maxBytes);
 async function transaction(tenant,work){
  if(!uuid(tenant))evidenceFailure('EVIDENCE_IDENTITY_INVALID');
  const c=await pool.connect();
  try{
   await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
   await c.query("SELECT set_config('app.tenant_id',$1,true)",[tenant]);
   await c.query("SET LOCAL statement_timeout='5s'");await c.query("SET LOCAL lock_timeout='2s'");
   const result=await work(c);await c.query('COMMIT');return result;
  }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
 }
 function ownerFor(request){
  if(!request||!uuid(request.tenant)||!uuid(request.ownerId)||typeof request.ownerType!=='string'||!Number.isInteger(request.ownerVersion)||request.ownerVersion<1)evidenceFailure('EVIDENCE_IDENTITY_INVALID');
  const owner=owners.get(request.ownerType);if(!owner)evidenceFailure('EVIDENCE_OWNER_UNRELEASED');return owner;
 }
 async function authority(c,owner,request,action,object){
  // The adapter locks current actor/source/policy and checks action, field
  // clearance, scoped hard denials, capability and exact retained object link.
  const grant=await owner.authorize(c,{...request,action,object});
  if(!grant||Object.keys(grant).length!==grantKeys.length||grantKeys.some(k=>!Object.hasOwn(grant,k))||grant.ownerId!==request.ownerId||grant.ownerVersion!==request.ownerVersion||!classifications.includes(grant.classification)||typeof grant.retentionCategory!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(grant.retentionCategory)||!Array.isArray(grant.contentTypes)||!grant.contentTypes.length||new Set(grant.contentTypes).size!==grant.contentTypes.length||grant.contentTypes.some(t=>!mimeTypes.includes(t))||!Number.isInteger(grant.maxBytes)||grant.maxBytes<1||grant.maxBytes>maxBytes||!sha256(grant.authorityDigest))evidenceFailure('EVIDENCE_FORBIDDEN');
  if(object&&(object.classification!==grant.classification||object.retention_category!==grant.retentionCategory||!grant.contentTypes.includes(object.content_type)||Number(object.byte_size)>grant.maxBytes))evidenceFailure('EVIDENCE_FORBIDDEN');
  return grant;
 }
 async function lock(c,tenant,id){
  if(!uuid(id))evidenceFailure('EVIDENCE_IDENTITY_INVALID');
  const row=(await c.query('SELECT * FROM app.objects WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[tenant,id])).rows[0];
  if(!row)evidenceFailure('EVIDENCE_NOT_FOUND');return row;
 }
 const receipt=row=>Object.freeze({id:row.id,version:row.version,status:row.status});
 return Object.freeze({
  async upload(request,bytes){
   const owner=ownerFor(request);boundedBytes(bytes,maxBytes);
   if(!bytes.length||!mimeTypes.includes(request.contentType)||!sha256(request.checksum)||checksum(bytes)!==request.checksum)evidenceFailure('EVIDENCE_CONTENT_INVALID');
   // Copy once before any I/O so authorization and checksum describe precisely
   // the bytes sealed by storage. External work never runs inside a DB lock.
   const content=Buffer.from(bytes);let grant;
   try{
    grant=await transaction(request.tenant,c=>authority(c,owner,request,'upload'));
    if(content.length>grant.maxBytes||!grant.contentTypes.includes(request.contentType))evidenceFailure('EVIDENCE_CONTENT_INVALID');
    const stored=await storage.put({tenant:request.tenant,bytes:content});
    if(stored.tenant!==request.tenant||stored.checksum!==request.checksum||stored.byteSize!==content.length)evidenceFailure('STORAGE_INTEGRITY_FAILED');
    return await transaction(request.tenant,async c=>{
     const current=await authority(c,owner,request,'upload');
     if(fingerprint(grant)!==fingerprint(current))evidenceFailure('EVIDENCE_AUTHORITY_CHANGED');
     const row=(await c.query("INSERT INTO app.objects(tenant_id,storage_key,storage_version,content_type,byte_size,checksum,classification,status,retention_category,key_ref) VALUES ($1,$2,$3,$4,$5,$6,$7,'quarantined',$8,$9) RETURNING *",[request.tenant,stored.key,stored.version,request.contentType,stored.byteSize,Buffer.from(stored.checksum,'hex'),grant.classification,grant.retentionCategory,stored.keyRef])).rows[0];
     // Attach is a specific source-owner write, including its version/receipt.
     // Quarantined attachments must never satisfy an approval/proof predicate.
     await owner.attach(c,{...request,object:row});
     await owner.history(c,{...request,action:'upload',object:row});
     return receipt(row);
    });
   }finally{content.fill(0);}
  },
  async scan(request,id,version){
   const owner=ownerFor(request);if(!Number.isInteger(version)||version<1)evidenceFailure('EVIDENCE_VERSION_INVALID');
   const source=await transaction(request.tenant,async c=>{
    let row=await lock(c,request.tenant,id);const grant=await authority(c,owner,request,'scan',row);
    if(row.version!==version)evidenceFailure('EVIDENCE_VERSION_MISMATCH');
    // Retained objects require their reviewed retention owner before rescanning.
    // A clean object is quarantined before external work: process failure or
    // actor revocation must never leave known/possibly unsafe bytes downloadable.
    if(!['quarantined','clean'].includes(row.status)||!row.storage_version)evidenceFailure('EVIDENCE_TRANSITION_INVALID');
    row=(await c.query("UPDATE app.objects SET status='quarantined',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING *",[request.tenant,id])).rows[0];
    await owner.history(c,{...request,action:'scan-start',object:row});
    return{row,grant};
   });
   let bytes,outcome;
   try{
    bytes=await storage.read(identity(source.row));
    if(checksum(bytes)!==identity(source.row).checksum)evidenceFailure('STORAGE_INTEGRITY_FAILED');
    const result=await scanner.scan(bytes);
    if(!result||!['clean','malicious','unsupported','failed'].includes(result.result))evidenceFailure('SCANNER_RESPONSE_INVALID');
    outcome={result:result.result,code:result.result==='clean'?'CLEAN':result.result==='malicious'?'MALICIOUS':result.result==='unsupported'?'UNSUPPORTED':'SCAN_FAILED'};
   }catch{
    // No provider text, signature, file path or personal value is persisted.
    outcome={result:'failed',code:'SCAN_FAILED'};
   }finally{bytes?.fill(0);}
   return transaction(request.tenant,async c=>{
    const row=await lock(c,request.tenant,id),grant=await authority(c,owner,request,'scan',row);
    if(pin(row)!==pin(source.row)||fingerprint(grant)!==fingerprint(source.grant))evidenceFailure('EVIDENCE_AUTHORITY_CHANGED');
    // clock_timestamp comes from the database. Equal/newer retained scan times
    // are rejected by SQL instead of forging a future scan timestamp.
    await c.query('INSERT INTO app.object_scan_results(tenant_id,object_id,scanner,scanned_at,result,safe_code) VALUES ($1,$2,$3,clock_timestamp(),$4,$5)',[request.tenant,id,scannerId,outcome.result,outcome.code]);
    const status=outcome.result==='clean'?'clean':outcome.result==='malicious'?'rejected':'quarantined';
    const after=(await c.query('UPDATE app.objects SET status=$3,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING *',[request.tenant,id,status])).rows[0];
    await owner.history(c,{...request,action:'scan',object:after,result:outcome.result});return receipt(after);
   });
  },
  async download(request,id){
   const owner=ownerFor(request);
   async function approved(c){
    const row=await lock(c,request.tenant,id),grant=await authority(c,owner,request,'download',row);
    const scan=(await c.query('SELECT result FROM app.object_scan_results WHERE tenant_id=$1 AND object_id=$2 ORDER BY scanned_at DESC,id DESC LIMIT 1',[request.tenant,id])).rows[0];
    if(!['clean','retained'].includes(row.status)||scan?.result!=='clean')evidenceFailure('EVIDENCE_NOT_CLEAN');return{row,grant};
   }
   const source=await transaction(request.tenant,approved);let bytes;
   try{
    bytes=await storage.read(identity(source.row));
    if(checksum(bytes)!==identity(source.row).checksum)evidenceFailure('STORAGE_INTEGRITY_FAILED');
    // Recheck after the external read, immediately before returning private
    // bytes. Callers must send no-store/nosniff attachment responses.
    await transaction(request.tenant,async c=>{
     const current=await approved(c);
     if(pin(source.row)!==pin(current.row)||fingerprint(source.grant)!==fingerprint(current.grant))evidenceFailure('EVIDENCE_AUTHORITY_CHANGED');
     await owner.history(c,{...request,action:'download',object:current.row});
    });
    return{bytes,contentType:source.row.content_type};
   }catch(e){bytes?.fill(0);throw e;}
  }
 });
}
