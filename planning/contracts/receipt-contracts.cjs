// Released command outcomes only. New owners register a closed profile before release.
// Full metadata responses remain compatible; student outcomes never contain identity fields.
const metadataOwners={schools:[],campuses:['school_id'],accounting_entities:['currency'],academic_years:['school_id'],terms:['academic_year_id'],campus_accounting_assignments:['campus_id','accounting_entity_id','charge_category']};
const copy=v=>JSON.parse(JSON.stringify(v));
module.exports=function installReceiptContracts(components,registry){
 const profiles=Object.entries(metadataOwners).map(([owner,context_fields])=>({owner,legacy:true,context_fields,fields:Object.entries(components[owner+'Read'].properties).map(([property,value])=>{
  const nullable=!!value.anyOf,schema=copy(nullable?value.anyOf.find(s=>s.type!=='null'):value);
  if(schema.type==='integer'){schema.minimum=Math.max(1,schema.minimum||1);schema.maximum=2147483647;}
  if(property==='currency'){schema.minLength=3;schema.maxLength=3;schema.pattern='^[A-Z]{3}$';}
  return{property,key:property==='id'?'resource_id':property,type:schema.type==='integer'?'decimal':schema.format==='uuid'?'uuid':schema.format==='date'?'date':'text',nullable,value_schema:schema};
 })}));
 const id={property:'id',key:'resource_id',type:'uuid',nullable:false,value_schema:{type:'string',format:'uuid'}};
 for(const owner of ['employee_access_invitations','role_bindings','school_employee_role_sets','students','guardians','guardian_links','guardian_contacts','guardian_account_invitations','guardian_user_bindings','guardian_access_grants','enrolments','programmes','grades','sections','object_uploads','admissions_consent_evidence','attendance_sessions','attendance_entries','assessments','assessment_results','fee_items','fee_assignments','student_charges','fee_payments'])profiles.push({owner,legacy:false,context_fields:[],fields:[copy(id),{property:'version',key:'version',type:'decimal',nullable:false,value_schema:{type:'integer',minimum:1,maximum:2147483647}}]});
 profiles.push({owner:'objects',legacy:false,context_fields:[],fields:[copy(id),{property:'version',key:'version',type:'decimal',nullable:false,value_schema:{type:'integer',minimum:1,maximum:2147483647}},{property:'status',key:'status',type:'text',nullable:false,value_schema:{type:'string',enum:['clean','quarantined','rejected']}}]});
 profiles.push({owner:'job_runs',legacy:true,context_fields:[],fields:[copy(id),{property:'status',key:'status',type:'text',nullable:false,value_schema:{type:'string',enum:['queued']}}]});
 const entry=(key,type,value)=>({type:'object',additionalProperties:false,required:['key','value_type',type],properties:{key:{const:key},value_type:{const:type},[type]:value}});
 const choices=new Map(),ownerSchemas=[];
 for(const p of profiles){
  const typeEntry=entry('resource_type','text',{const:p.owner});
  const entries=[typeEntry,...p.fields.map(f=>{
   let value=f.type==='decimal'?{type:'string',pattern:'^[1-9][0-9]{0,9}$',maxLength:10}:copy(f.value_schema);
   if(f.nullable)value={anyOf:[value,{type:'null'}]};return entry(f.key,f.type,value);
  })];
  for(const e of entries){const identity=e.properties.key.const+':'+e.properties.value_type.const,existing=choices.get(identity);if(!existing)choices.set(identity,copy(e));else{
   const type=e.properties.value_type.const,prior=existing.properties[type],values=prior.anyOf||[prior],next=e.properties[type];
   if(!values.some(v=>JSON.stringify(v)===JSON.stringify(next)))existing.properties[type]={anyOf:[...values,copy(next)]};
  }}
  ownerSchemas.push({properties:{entries:{minItems:entries.length,maxItems:entries.length,items:{oneOf:entries},allOf:entries.map(e=>({contains:e,minContains:1,maxContains:1}))}}});
 }
 const slot=registry.find(s=>s.slot==='command_requests.safe_result'),schema=components[slot.schema];
 schema.properties.kind={type:'string',enum:['snapshot']};schema.properties.entries.items={oneOf:[...choices.values()]};schema.allOf=[{oneOf:ownerSchemas}];
 schema.description='Closed released-owner snapshot envelopes. Metadata outcomes retain their exact authorized DTO; students retain only id/version; job retries retain queued id/status. No unknown/duplicate keys or personal student snapshots. Legacy bare outcomes are decoded only for explicitly listed owners after current authorization.';
 slot.keys=[...new Map(profiles.flatMap(p=>p.fields.map(f=>[f.key,{key:f.key,type:f.type}]))).values(),{key:'resource_type',type:'text'}];
 slot.owner_profiles=profiles;slot.validation=schema.description;
};
