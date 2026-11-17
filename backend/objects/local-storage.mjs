import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {EvidenceError,evidenceFailure,uuid,sha256,boundedBytes} from './errors.mjs';

// Trusted-server adapter. The root must be private to this process's OS identity;
// it must never be a frontend/static directory or writable by school users.
// Keys come from a deployment secret store, never from an object/upload request.
export async function localEvidenceStorage({root,keyRef,keys,maxBytes=16*1024*1024}){
 if(typeof root!=='string'||!path.isAbsolute(root)||!keys||typeof keyRef!=='string'||!/^[a-zA-Z0-9_.-]{1,64}$/.test(keyRef))evidenceFailure('STORAGE_CONFIG_INVALID');
 boundedBytes(Buffer.alloc(0),maxBytes);
 const keyring=new Map(Object.entries(keys).map(([ref,key])=>{
  if(!/^[a-zA-Z0-9_.-]{1,64}$/.test(ref)||!Buffer.isBuffer(key)||key.length!==32)evidenceFailure('STORAGE_CONFIG_INVALID');
  return[ref,Buffer.from(key)];
 }));
 if(!keyring.has(keyRef))evidenceFailure('STORAGE_CONFIG_INVALID');
 await fs.mkdir(root,{recursive:true,mode:0o700});
 if((await fs.lstat(root)).isSymbolicLink())evidenceFailure('STORAGE_CONFIG_INVALID');
 const base=await fs.realpath(root);
 const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
 const aad=(tenant,key,version,ref)=>Buffer.from(JSON.stringify(['myschool-evidence-v1',tenant,key,version,ref]));
 async function directory(tenant,create=false){
  if(!uuid(tenant))evidenceFailure('STORAGE_IDENTITY_INVALID');
  const dir=path.join(base,tenant);
  if(create)await fs.mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  const stat=await fs.lstat(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink()||await fs.realpath(dir)!==dir)evidenceFailure('STORAGE_IDENTITY_INVALID');
  return dir;
 }
 function identity(value){
  if(!value||!uuid(value.tenant)||!uuid(value.key)||!uuid(value.version)||!sha256(value.checksum)||!Number.isSafeInteger(value.byteSize)||value.byteSize<0||value.byteSize>maxBytes||!keyring.has(value.keyRef))evidenceFailure('STORAGE_IDENTITY_INVALID');
 }
 const adapter={keyRef,
  async put({tenant,bytes,key=crypto.randomUUID(),version=crypto.randomUUID(),keyRef:ref=keyRef}){
   boundedBytes(bytes,maxBytes);
   if(!uuid(key)||!uuid(version)||!keyring.has(ref))evidenceFailure('STORAGE_IDENTITY_INVALID');
   // Copy before the first await: caller mutation cannot change sealed bytes.
   const content=Buffer.from(bytes);
   let handle,file;
   try{
    const dir=await directory(tenant,true);file=path.join(dir,key+'.'+version);
    const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',keyring.get(ref),iv);
    cipher.setAAD(aad(tenant,key,version,ref));
    const encrypted=Buffer.concat([Buffer.from('MSE1'),iv,cipher.update(content),cipher.final(),cipher.getAuthTag()]);
    handle=await fs.open(file,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL| (constants.O_NOFOLLOW||0),0o600);
    await handle.writeFile(encrypted);await handle.sync();await handle.close();handle=null;
    // A failed DB commit may leave an encrypted orphan. Never delete it as part
    // of a failed retry: a committed owner might already reference its identity.
    return Object.freeze({tenant,key,version,keyRef:ref,byteSize:content.length,checksum:digest(content)});
   }catch(e){
    if(e.code==='EEXIST'){
     const expected={tenant,key,version,keyRef:ref,byteSize:content.length,checksum:digest(content)},existing=await adapter.read(expected);
     try{if(!existing.equals(content))evidenceFailure('STORAGE_INTEGRITY_FAILED');return Object.freeze(expected);}finally{existing.fill(0);}
    }
    if(handle){await handle.close().catch(()=>{});if(file)await fs.unlink(file).catch(()=>{});}
    if(e instanceof EvidenceError)throw e;evidenceFailure('STORAGE_UNAVAILABLE');
   }finally{content.fill(0);}
  },
  async read(value){
   identity(value);let handle,plain;
   try{
    const dir=await directory(value.tenant),file=path.join(dir,value.key+'.'+value.version);
    if((await fs.lstat(file)).isSymbolicLink())evidenceFailure('STORAGE_IDENTITY_INVALID');
    handle=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size!==value.byteSize+32)evidenceFailure('STORAGE_INTEGRITY_FAILED');
    // Bound reads even if a privileged local process changes a file after stat.
    const encrypted=Buffer.alloc(stat.size);let offset=0;
    while(offset<encrypted.length){const {bytesRead}=await handle.read(encrypted,offset,encrypted.length-offset,offset);if(!bytesRead)evidenceFailure('STORAGE_INTEGRITY_FAILED');offset+=bytesRead;}
    const trailing=Buffer.alloc(1);if((await handle.read(trailing,0,1,offset)).bytesRead)evidenceFailure('STORAGE_INTEGRITY_FAILED');
    if(encrypted.subarray(0,4).toString()!=='MSE1')evidenceFailure('STORAGE_INTEGRITY_FAILED');
    const decipher=crypto.createDecipheriv('aes-256-gcm',keyring.get(value.keyRef),encrypted.subarray(4,16));
    decipher.setAAD(aad(value.tenant,value.key,value.version,value.keyRef));decipher.setAuthTag(encrypted.subarray(-16));
    plain=Buffer.concat([decipher.update(encrypted.subarray(16,-16)),decipher.final()]);
    if(plain.length!==value.byteSize||digest(plain)!==value.checksum)evidenceFailure('STORAGE_INTEGRITY_FAILED');
    return plain;
   }catch(e){
    plain?.fill(0);if(e instanceof EvidenceError)throw e;evidenceFailure('STORAGE_INTEGRITY_FAILED');
   }finally{if(handle)await handle.close().catch(()=>{});}
  }
 };return Object.freeze(adapter);
}
