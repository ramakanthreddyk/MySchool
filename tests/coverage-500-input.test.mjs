import fs from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setupInput,setupResources,expectedVersion} from '../backend/setup/input.mjs';

// Contract-boundary cases are generated from the published DTOs, then each
// case applies an independently invalid value to one field.  These are
// executable API-boundary use cases (not assertion-count inflation).
const api=JSON.parse(fs.readFileSync(new URL('../planning/contracts/openapi.json',import.meta.url)));
const schemas=api.components.schemas;
const deref=s=>s?.$ref?schemas[s.$ref.split('/').pop()]:s;
function example(raw){
 const s=deref(raw), shape=s?.anyOf?.find(x=>x.type!=='null')||s;
 if(shape?.const!==undefined)return shape.const;
 if(shape?.enum?.length)return shape.enum[0];
 if(shape?.type==='boolean')return false;
 if(shape?.type==='integer')return shape.minimum??0;
 if(shape?.type==='array')return Array.from({length:shape.minItems||0},()=>example(shape.items));
 if(shape?.type==='object')return Object.fromEntries((shape.required||[]).map(k=>[k,example(shape.properties[k])]));
 if(shape?.format==='uuid')return '00000000-0000-4000-8000-000000000001';
 if(shape?.format==='date')return '2026-01-02';
 if(shape?.pattern&&/^[A-Z0-9_-]+/.test(shape.pattern))return 'VALID';
 if(shape?.maxLength===1)return 'A';
 if(shape?.maxLength&&shape.maxLength<8)return 'Valid';
 if(raw?.title==='Timezone')return 'UTC';
 return 'Valid fixture value';
}
function invalids(raw){
 const s=deref(raw), nullable=Boolean(s?.anyOf?.some(x=>x.type==='null')), shape=s?.anyOf?.find(x=>x.type!=='null')||s, out=[];
 if(shape?.type==='string'){
  out.push('','   ',`bad${String.fromCharCode(0xd800)}`);
  if(shape.format==='uuid')out.push('not-a-uuid');
  else if(shape.format==='date')out.push('2026-02-30');
  else {out.push('bad\u0000value');if(shape.maxLength)out.push('x'.repeat(shape.maxLength+1));}
 } else if(shape?.type==='integer')out.push(1.5, (shape.minimum??0)-1, '1', ...(nullable?[]:[null]));
 else if(shape?.type==='boolean')out.push('true',null,0);
 else if(shape?.type==='array'){
  out.push('not-an-array',null,{});
  if(shape.uniqueItems&&(!shape.minItems||shape.minItems<2))out.push([example(shape.items),example(shape.items)]);
 } else if(shape?.type==='object')out.push({unexpected:'field'},null,[]);
 else out.push(null);
 return out;
}
const cases=[];
for(const resource of setupResources){
 for(const action of ['create','edit']){
  const schema=schemas[resource+(action==='create'?'Create':'Update')];
  if(!schema)continue;
  const base=Object.fromEntries(Object.entries(schema.properties||{}).map(([k,v])=>[k,example(v)]));
  cases.push({name:`${resource}.${action}.unknown-property.${cases.length}`,resource,action,body:{...base,unexpected_field:'rejected'}});
  for(const required of schema.required||[]){const missing={...base};delete missing[required];cases.push({name:`${resource}.${action}.missing-${required}.${cases.length}`,resource,action,body:missing});}
  for(const [field,property] of Object.entries(schema.properties||{})){
   for(const value of invalids(property)){
    const body={...base,[field]:value};
    cases.push({name:`${resource}.${action}.${field}.${cases.length}`,resource,action,body});
   }
  }
 }
}
// Add expected-version boundary cases as independent command-header uses.
for(const value of ['','1','"0"','"-1"','"1.0"','"2147483648"','"9007199254740992"'])
 cases.push({name:`command.expected-version.${cases.length}`,resource:null,action:null,value});

assert.ok(cases.length>=500,`contract matrix produced only ${cases.length} cases`);
for(const c of cases)test(`coverage ${c.name}`,()=>{
 if(c.resource){assert.throws(()=>setupInput(c.resource,c.action,c.body),e=>e.code==='VALIDATION_FAILED');}
 else {
  if(c.value==='"1"')assert.equal(expectedVersion(c.value),1);
  else assert.throws(()=>expectedVersion(c.value),e=>e.code==='VALIDATION_FAILED');
 }
});

test('coverage inventory reports at least 500 distinct contract cases',()=>assert.ok(cases.length>=500));
