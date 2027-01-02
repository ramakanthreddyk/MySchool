module.exports=function purposeContracts({api,catalogue,ui}){
 const ref=n=>({'$ref':'#/components/schemas/'+n});
 const copy=v=>JSON.parse(JSON.stringify(v)),uuid={type:'string',format:'uuid'},version={type:'integer',minimum:1,maximum:2147483647},label={type:'string',maxLength:200};
 const grant=api.components.schemas.guardian_access_grants_grantInput;
 const common=['reason','guardian_link_id','purposes','guardian_link_version','guardian_binding_version'];
 const shape=accountKey=>({type:'object',additionalProperties:false,required:[...common,accountKey],properties:Object.fromEntries([...common,accountKey].map(key=>[key,key===accountKey?uuid:copy(grant.properties[key])]))});
 api.components.schemas.guardian_access_grants_grantInput={type:'object',additionalProperties:false,required:common,properties:{...Object.fromEntries(common.map(k=>[k,copy(grant.properties[k])])),membership_id:uuid,guardian_binding_id:uuid},anyOf:[shape('membership_id'),shape('guardian_binding_id')]};
 const account={type:'object',additionalProperties:false,required:['binding_id','version','account_label'],properties:{binding_id:uuid,version,account_label:label}};
 const purpose={enum:['academic','attendance','communication','documents','care_summary']};
 const item={type:'object',additionalProperties:false,required:['id','version','account_label','purposes','effective_from','effective_to','revoked'],properties:{id:uuid,version,account_label:label,purposes:{type:'array',maxItems:5,items:purpose},effective_from:{type:'string',format:'date-time'},effective_to:{type:['string','null'],format:'date-time'},revoked:{type:'boolean'}}};
 api.components.schemas.GuardianPurposeContext={type:'object',additionalProperties:false,required:['guardian_link_id','guardian_link_version','allowed_purposes','accounts','grants','can_grant','can_revoke'],properties:{guardian_link_id:uuid,guardian_link_version:version,allowed_purposes:{type:'array',maxItems:5,items:purpose},accounts:{type:'array',maxItems:100,items:account},grants:{type:'array',maxItems:100,items:item},can_grant:{type:'boolean'},can_revoke:{type:'boolean'}}};
 api.components.schemas.GuardianPurposeReceipt={type:'object',additionalProperties:false,required:['id','version'],properties:{id:{type:'string',format:'uuid'},version:{type:'integer',minimum:1,maximum:2147483647}}};
 api.components.schemas.guardian_access_grants_revokeInput={type:'object',additionalProperties:false,required:['reason'],properties:{reason:{type:'string',minLength:1,maxLength:1000}}};
 const requirements=['Current same organisation safeguarding binding covers action/view/restricted/account and actual child/link personal source; shared-school hard denials win; current MFA and exact trusted principal required','Independent scoped registry.guardian_purpose D11 guardian_purpose_grant_v1 policy bounds purposes, review_days and maximum_days; no seeded role, subscription, consent or approval','Grant requires current clean independently attributed account/link proof and exact versions, active school/user/membership/guardian/link; no account/contact matching or self-grant','Bounded effective interval and school-local review date; serialized overlap and source checks, policy-pinned idempotency, closed id/version-only receipts and atomic history/audit/events; revocation permanently increments access_version'];
 for(const action of ['grant','revoke']){
  const op=catalogue.operations.find(o=>o.id==='guardian_access_grants_'+action),http=api.paths[op.path][op.method];
  op.async=false;
  op.response='GuardianPurposeReceipt';op.rbac_relations=requirements.join('; ');op.implementation_prerequisites={tables:['guardian_access_grants','guardian_user_bindings','guardian_binding_proofs','guardian_links','guardians','students','schools','tenant_memberships','users','policy_versions','policy_bindings','workflow_instances','objects','object_scan_results','command_requests','audit_records','outbox_events'],requirements};
  http.security=[{browserSession:[]}];http['x-implementation-stage']='Trusted purpose grant/revoke owner with verified binding selector and responsive current-policy staff controls; deployed proof/provider evidence remains separate';
  for(const status of Object.keys(http.responses))if(/^2/.test(status))delete http.responses[status];
  http.responses['200']={description:'Committed immediate purpose change',content:{'application/json':{schema:ref('GuardianPurposeReceipt')}},headers:{ETag:{schema:{type:'string'}}}};
  for(const name of ['Origin','X-Requested-With'])if(!http.parameters.some(p=>p.name===name))http.parameters.push({name,in:'header',required:true,schema:name==='Origin'?{type:'string'}:{type:'string',const:'MySchool'}});
  if(action==='revoke'&&!http.parameters.some(p=>p.name==='If-Match'))http.parameters.push({name:'If-Match',in:'header',required:true,schema:{type:'string',pattern:'^"[1-9][0-9]*"$'}});
 }
 const children=catalogue.operations.find(o=>o.id==='portal_children'),http=api.paths[children.path][children.method];
 children.capability='students.students.view';http['x-capability']=children.capability;http.security=[{browserSession:[]}];
 http['x-implementation-stage']='Current purpose/account source and separate guardian portal role; closed child display projection and source-bound paging; detailed daily attendance requires its own current purpose and permission';
 const attendance=catalogue.operations.find(o=>o.id==='portal_attendance'),attendanceHttp=api.paths[attendance.path][attendance.method];
 attendance.capability='students.students.view';attendanceHttp['x-capability']=attendance.capability;attendanceHttp.security=[{browserSession:[]}];
 attendanceHttp['x-implementation-stage']='Current verified child and attendance purpose, published daily records only, source-bound paging and responsive family view; broader attendance publication remains separate';
 const results=catalogue.operations.find(o=>o.id==='portal_results'),resultsHttp=api.paths[results.path][results.method];
 if(!resultsHttp.parameters.some(p=>p.name==='reportVersion'))resultsHttp.parameters.push({name:'reportVersion',in:'query',description:'Request the published results revision on the first report page only.',schema:{type:'integer',enum:[1]}});
 resultsHttp.responses[200].content['application/json'].schema.properties.report_version={type:'string',pattern:'^[a-f0-9]{64}$',description:'Opaque revision of the linked child’s current placement, authorised historical records and published results across all pages.'};
 for(const route of [attendanceHttp,resultsHttp])route.responses[200].content['application/json'].schema.properties.academic_years={"type":"array","items":{"type":"object","additionalProperties":false,"required":["label","starts_on","ends_on"],"properties":{"label":{"type":"string"},"starts_on":{"type":"string","format":"date"},"ends_on":{"type":"string","format":"date"},"year_key":{"type":"string","pattern":"^[a-f0-9]{64}$"}}}};
 results.capability='students.students.view';resultsHttp['x-capability']=results.capability;resultsHttp.security=[{browserSession:[]}];
 resultsHttp['x-implementation-stage']='Current verified child and academic purpose, published assessment marks only, source-bound paging and responsive family view; report-document issuance remains separate';
 api.components.schemas.PortalResult={type:'object',additionalProperties:false,required:['result_key','subject','title','assessed_on','max_mark','mark','absent','grade_label','remark','published_at'],properties:{subject_key:{type:'string',pattern:'^[a-f0-9]{64}$',description:'Stable subject identifier scoped to the guardian and child.'},result_key:{type:'string',pattern:'^[a-f0-9]{64}$',description:'Stable result identifier scoped to the guardian and child.'},subject:{type:'string'},title:{type:'string'},assessed_on:{type:'string',format:'date'},max_mark:{type:'string'},mark:{type:['string','null']},absent:{type:'boolean'},grade_label:{type:['string','null']},remark:{type:['string','null']},published_at:{type:'string',format:'date-time'}}};
 const id='guardian_purpose_context',path='/api/v1/tenants/{tenantId}/guardian-links/{id}/purpose-access';
 let context=catalogue.operations.find(o=>o.id===id);
 if(!context){context=copy(catalogue.operations.find(o=>o.id==='guardian_links_evidence_list'));catalogue.operations.push(context);}
 Object.assign(context,{id,path,method:'get',permission:'guardian_access_grants.view',capability:'students.guardian_access_grants.view',request:null,response:'GuardianPurposeContext',rbac_relations:requirements.join('; '),implementation_prerequisites:copy(catalogue.operations.find(o=>o.id==='guardian_access_grants_grant').implementation_prerequisites)});
 context.guards=['G-SESSION','G-MEMBERSHIP','G-CONTEXT','G-ACTION','G-FIELD','G-CAPABILITY','G-POLICY'];
 const endpoint=copy(api.paths['/api/v1/tenants/{tenantId}/guardian-links/{id}/evidence'].get);
 Object.assign(endpoint,{operationId:id,summary:'Current guardian family-access choices and grants','x-permission':context.permission,'x-capability':context.capability,'x-implementation-stage':'Private current account labels/binding handles and purpose grants; no membership/user/proof IDs'});
 endpoint['x-guards']=[...context.guards];
 endpoint.parameters=endpoint.parameters.filter(p=>['tenantId','id'].includes(p.name));endpoint.responses['200']={description:'Currently authorized family-access context',content:{'application/json':{schema:ref('GuardianPurposeContext')}}};
 api.paths[path]={get:endpoint};
 const consumer=ui.screens.find(s=>s.id==='F03.guardian_links');if(!consumer.operations.includes(id))consumer.operations.push(id);
};
