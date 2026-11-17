import fs from 'node:fs';
import {AuthError} from '../auth/store.mjs';
const slot=JSON.parse(fs.readFileSync(new URL('../../planning/contracts/payload-registry.json',import.meta.url))).slots.find(s=>s.slot==='command_requests.safe_result');
const profiles=new Map(slot.owner_profiles.map(p=>[p.owner,p]));
const conflict=()=>{throw new AuthError('CONFLICT',409);};
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function valid(value,schema){
 if(value===null)return false;
 if(schema.type==='integer')return Number.isInteger(value)&&value>=schema.minimum&&value<=schema.maximum;
 if(schema.type!=='string'||typeof value!=='string'||!value.isWellFormed())return false;
 const length=[...value].length;if(schema.minLength!==undefined&&length<schema.minLength||schema.maxLength!==undefined&&length>schema.maxLength||schema.enum&&!schema.enum.includes(value)||schema.pattern&&!new RegExp(schema.pattern).test(value))return false;
 if(schema.format==='uuid')return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
 if(schema.format==='date')return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number(value.slice(0,4))>0&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 if(schema.format==='date-time')return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number(value.slice(11,13))<=23&&Number(value.slice(14,16))<=59&&Number(value.slice(17,19))<=59&&Number.isFinite(Date.parse(value))&&valid(value.slice(0,10),{type:'string',format:'date'});
 return !/[\u0000-\u001f]/.test(value);
}
function validate(owner,result,current){
 const p=profiles.get(owner);if(!p||!object(result)||Object.keys(result).length!==p.fields.length)conflict();
 for(const f of p.fields)if(!Object.hasOwn(result,f.property)||!(result[f.property]===null&&f.nullable)&&!valid(result[f.property],f.value_schema))conflict();
 if(result.id!==current.id||Object.hasOwn(result,'tenant_id')&&result.tenant_id!==current.tenant_id||Object.hasOwn(result,'version')&&(!Number.isInteger(current.version)||result.version>current.version))conflict();
 for(const key of p.context_fields)if(result[key]!==current[key])conflict();
 return p;
}
export function encodeReceipt(owner,result){
 const p=validate(owner,result,result);
 return{schema_version:1,kind:'snapshot',entries:[{key:'resource_type',value_type:'text',text:owner},...p.fields.map(f=>({key:f.key,value_type:f.type,[f.type]:f.type==='decimal'?String(result[f.property]):result[f.property]}))]};
}
// Call only after locking and reauthorizing the actual source owner. Never return stored JSON directly.
export function decodeReceipt(command,owner,current){
 const p=profiles.get(owner),saved=command.safe_result;
 if(!p||!object(current)||command.status!=='completed'||command.result_resource_type!==owner||command.result_resource_id!==current.id||!object(saved))conflict();
 let result;
 if(Object.hasOwn(saved,'schema_version')||Object.hasOwn(saved,'entries')||Object.hasOwn(saved,'kind')){
  if(Object.keys(saved).length!==3||saved.schema_version!==1||saved.kind!=='snapshot'||!Array.isArray(saved.entries)||saved.entries.length!==p.fields.length+1)conflict();
  const fields=new Map(p.fields.map(f=>[f.key,f])),seen=new Set();result={};
  for(const e of saved.entries){
   if(!object(e)||seen.has(e.key))conflict();seen.add(e.key);
   const f=fields.get(e.key),type=e.key==='resource_type'?'text':f?.type;
   if(!type||Object.keys(e).length!==3||e.value_type!==type||!Object.hasOwn(e,type))conflict();
   if(e.key==='resource_type'){if(e.text!==owner)conflict();continue;}
   if(type==='decimal'&&(typeof e.decimal!=='string'||! /^[1-9][0-9]{0,9}$/.test(e.decimal)))conflict();
   result[f.property]=type==='decimal'?Number(e.decimal):e[type];
  }
 }else{if(!p.legacy)conflict();result={...saved};}
 validate(owner,result,current);return result;
}
