import path from 'node:path';
import {evidenceFailure} from './errors.mjs';
import {localEvidenceStorage} from './local-storage.mjs';
import {clamavScanner} from './clamav.mjs';
import {evidenceService} from './service.mjs';
import {objectTransportService} from './transport-service.mjs';

function integer(value,fallback,min,max){
 if(value===undefined)value=String(fallback);
 if(typeof value!=='string'||!/^\d+$/.test(value))evidenceFailure('EVIDENCE_CONFIG_INVALID');
 const number=Number(value);if(!Number.isSafeInteger(number)||number<min||number>max)evidenceFailure('EVIDENCE_CONFIG_INVALID');return number;
}

// Called only by a trusted owner composition root. Web/worker startup does not
// silently enable an evidence service or acquire a privileged DB connection.
export async function configuredEvidenceService({pool,owners,env=process.env,settings,transport=false}){
 if(!env.EVIDENCE_STORAGE&&!env.EVIDENCE_SCANNER)return null;
 if(env.EVIDENCE_STORAGE!=='local-encrypted-v1'||env.EVIDENCE_SCANNER!=='clamav-instream-v1'||typeof env.EVIDENCE_ROOT!=='string'||!path.isAbsolute(env.EVIDENCE_ROOT)||!env.EVIDENCE_ACTIVE_KEY_REF)evidenceFailure('EVIDENCE_CONFIG_INVALID');
 let values;try{values=JSON.parse(env.EVIDENCE_KEYS_JSON);}catch{evidenceFailure('EVIDENCE_CONFIG_INVALID');}
 if(!values||Array.isArray(values)||typeof values!=='object'||!Object.keys(values).length||Object.keys(values).length>20)evidenceFailure('EVIDENCE_CONFIG_INVALID');
 const keys=Object.create(null);
 for(const [ref,value] of Object.entries(values)){
  if(typeof value!=='string'||! /^[A-Za-z0-9+/]{43}=$/.test(value))evidenceFailure('EVIDENCE_CONFIG_INVALID');
  const key=Buffer.from(value,'base64');if(key.length!==32||key.toString('base64')!==value)evidenceFailure('EVIDENCE_CONFIG_INVALID');keys[ref]=key;
 }
 const maxBytes=integer(env.EVIDENCE_MAX_BYTES,16*1024*1024,1,50*1024*1024);
 try{
  const scanner=clamavScanner({host:env.EVIDENCE_CLAMD_HOST||'127.0.0.1',port:integer(env.EVIDENCE_CLAMD_PORT,3310,1,65535),socketPath:env.EVIDENCE_CLAMD_SOCKET||undefined,timeoutMs:integer(env.EVIDENCE_SCAN_TIMEOUT_MS,30000,100,60000),maxBytes});
  const storage=await localEvidenceStorage({root:env.EVIDENCE_ROOT,keyRef:env.EVIDENCE_ACTIVE_KEY_REF,keys,maxBytes});
  if(transport){
   const urlKey=Buffer.from(env.EVIDENCE_URL_HMAC_KEY||'','base64');
   if(!settings||urlKey.length!==32||urlKey.toString('base64')!==env.EVIDENCE_URL_HMAC_KEY||Object.values(keys).some(k=>k.equals(urlKey)||k.equals(settings.auditKey)||k.equals(settings.encryptionKey))||urlKey.equals(settings.auditKey)||urlKey.equals(settings.encryptionKey))evidenceFailure('EVIDENCE_CONFIG_INVALID');
   try{return objectTransportService({pool,storage,scanner,maxBytes,settings,urlKey});}finally{urlKey.fill(0);}
  }
  return evidenceService({pool,owners,storage,scanner,maxBytes,scannerId:'clamav-instream-v1'});
 }finally{for(const key of Object.values(keys))key.fill(0);}
}

export function evidenceRole(env=process.env){
 if(!env.EVIDENCE_DATABASE_URL&&!env.EVIDENCE_STORAGE&&!env.EVIDENCE_SCANNER)return null;
 let evidence,app;try{evidence=new URL(env.EVIDENCE_DATABASE_URL);app=new URL(env.DATABASE_URL);}catch{evidenceFailure('EVIDENCE_CONFIG_INVALID');}
 if(!['postgres:','postgresql:'].includes(evidence.protocol)||evidence.hostname!==app.hostname||(evidence.port||'5432')!==(app.port||'5432')||evidence.pathname!==app.pathname||!evidence.username||evidence.username===app.username)evidenceFailure('EVIDENCE_CONFIG_INVALID');
 for(const value of [env.WORKER_DATABASE_URL,env.MIGRATION_DATABASE_URL])if(value&&new URL(value).username===evidence.username)evidenceFailure('EVIDENCE_CONFIG_INVALID');
 const role=decodeURIComponent(evidence.username);if(!/^[a-zA-Z_][a-zA-Z0-9_-]{0,62}$/.test(role))evidenceFailure('EVIDENCE_CONFIG_INVALID');return role;
}
