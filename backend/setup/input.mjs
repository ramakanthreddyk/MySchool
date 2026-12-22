import fs from 'node:fs';
import {AuthError} from '../auth/store.mjs';
import {setupResources} from './catalogue.mjs';
const api=JSON.parse(fs.readFileSync(new URL('../../planning/contracts/openapi.json',import.meta.url)));
export {setupResources};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=()=>{throw new AuthError('VALIDATION_FAILED',422);};
// Use the canonical DTO rather than a second handwritten list of writable fields.
export function setupInput(resource,action,body){
 if(!setupResources.includes(resource)||!['create','edit'].includes(action))fail();
 const schema=api.components.schemas[resource+(action==='create'?'Create':'Update')];
 if(!body||typeof body!=='object'||Array.isArray(body)||![Object.prototype,null].includes(Object.getPrototypeOf(body)))fail();
 const keys=Object.keys(body);
 // Never combine a lifecycle change with edits to the reviewed record.
 if(action==='edit'&&['terms','sections'].includes(resource)&&Object.hasOwn(body,'activate')){
  if(keys.length!==1||body.activate!==true)fail();
  return {status:'active'};
 }
 if(!keys.length||keys.some(k=>!Object.hasOwn(schema.properties,k))||(schema.required||[]).some(k=>!Object.hasOwn(body,k)))fail();
 return Object.fromEntries(keys.map(key=>[key,authorValue(schema.properties[key],body[key],key)]));
}
function authorValue(property,value,key){
  if(property.$ref)property=api.components.schemas[property.$ref.split('/').pop()];
  const nullable=property.anyOf?.some(s=>s.type==='null'),shape=property.anyOf?.find(s=>s.type!=='null')||property;
  if(value===null&&nullable)return null;
  if(shape.const!==undefined&&value!==shape.const||shape.enum&&!shape.enum.includes(value))fail();
  if(shape.type==='boolean'){if(typeof value!=='boolean')fail();return value;}
  if(shape.type==='array'){if(!Array.isArray(value)||value.length<(shape.minItems||0)||value.length>(shape.maxItems||500)||shape.uniqueItems&&new Set(value.map(v=>JSON.stringify(v))).size!==value.length)fail();return value.map(v=>authorValue(shape.items,v,key));}
  if(shape.type==='object'){
   if(!value||Array.isArray(value)||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value)))fail();
   const keys=Object.keys(value);if(keys.length<(shape.minProperties||0)||keys.some(k=>!Object.hasOwn(shape.properties,k))||(shape.required||[]).some(k=>!Object.hasOwn(value,k)))fail();
   return Object.fromEntries(keys.map(k=>[k,authorValue(shape.properties[k],value[k],k)]));
  }
  if(shape.type==='integer'){if(!Number.isInteger(value)||value<(shape.minimum??-2147483648)||value>(shape.maximum??2147483647))fail();return value;}
  // PostgreSQL varchar lengths count code points, not UTF-16 code units.
  if(typeof value!=='string'||!value.isWellFormed()||!value.trim()||[...value].length>(shape.maxLength||Infinity)||[...value].length<(shape.minLength||1)||/[\u0000-\u001f\u007f]/u.test(value))fail();
  if(shape.pattern&&!new RegExp(shape.pattern,'u').test(value)||shape.format==='uuid'&&!uuid.test(value))fail();
  if(shape.format==='date'&&(value.startsWith('0000')||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))fail();
  if(['timezone','calendar_timezone'].includes(key)){try{new Intl.DateTimeFormat('en',{timeZone:value});}catch{fail();}}
  if(['primary_language','preferred_language'].includes(key)){try{if(Intl.getCanonicalLocales(value).length!==1)fail();}catch{fail();}}
  return value;
}
export function expectedVersion(value){
 if(typeof value!=='string'||!/^"[1-9][0-9]*"$/.test(value))fail();
 const number=Number(value.slice(1,-1));if(!Number.isSafeInteger(number)||number>2147483647)fail();return number;
}
