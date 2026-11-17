// Closed structural prerequisites. Applicable approved D05/D11 policy remains an owner requirement.
module.exports=function guardianPayloads(components,registry){
 for(const [field,max]of [['allowed_purposes',5],['restrictions',4]]){
  const slot=registry.find(s=>s.slot==='guardian_access_grants.'+field),schema=components[slot.schema],entries=schema.properties.entries;
  schema.properties.kind={type:'string',enum:['manifest']};entries.minItems=1;entries.maxItems=max;
  entries.allOf=slot.keys.map(({key})=>({contains:{type:'object',properties:{key:{const:key}},required:['key']},minContains:key==='review_on'?1:0,maxContains:1}));
  if(field==='allowed_purposes')entries.allOf.push({contains:{type:'object',properties:{boolean:{const:true}},required:['boolean']},minContains:1});
  slot.limits.entries=max;slot.validation='Closed unique boolean purposes or deny flags with mandatory finite review_on; no unknown/duplicate keys, arbitrary expressions or implicit permission. Current source/account/link/date/policy/capability and field authorization are independent requirements.';
 }
};
