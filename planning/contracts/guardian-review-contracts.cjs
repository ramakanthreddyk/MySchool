module.exports=function({schema,api,catalogue,ui}){
 const id='guardian_links_verify',op=catalogue.operations.find(o=>o.id===id),http=api.paths[op.path][op.method];
 api.components.schemas.guardian_links_verifyInput={type:'object',additionalProperties:false,required:['reason','evidence_object_id'],properties:{reason:{type:'string',minLength:1,maxLength:1000},evidence_object_id:{type:'string',format:'uuid'}}};
 api.components.schemas.GuardianVerificationReceipt={type:'object',additionalProperties:false,required:['id','version'],properties:{id:{type:'string',format:'uuid'},version:{type:'integer',minimum:1,maximum:2147483647}}};
 op.response='GuardianVerificationReceipt';http.responses['200'].content['application/json'].schema={$ref:'#/components/schemas/GuardianVerificationReceipt'};
 const requirements=[
  'Actual pending proof-free link and immutable student/guardian school; current same-binding verify/view/personal and both parents, scoped hard denials, safeguarding reviewer and MFA/strong auth; school authority cannot bootstrap an unlinked guardian',
  'Explicit human decision under current independently approved scoped registry.guardian_link_verification/D05 guardian_link_verification_v1 and registry.guardian_evidence/D11 profiles; no automatic policy approval or fabricated workflow job',
  'Deciding user differs from every retained source create/edit actor and the evidence uploader user; a completed attributed source create must exist; separate trusted evidence principal carries exact guardian_links.verify permission and source capability/scope',
  'Exact current source upload binding/digest, restricted immutable finalized clean object and latest scanner provenance; policy maximum_evidence_age_days 1..90, current approved school state/relationship, deciding-user audited download after latest scan',
  'Only pending-to-verified transition; immutable evidence/verifier attribution, forward SQL gates, atomic owner/audit/declared event/private reason and closed id/version receipt; If-Match and stable key with current authority/policy/clean proof on replay',
  'Private bounded candidate projection and responsive reviewer controls clear IDs/files/tokens/reasons on access/context loss; verification creates no active link, contact proof, account binding, purpose grant, login, consent or portal access'
 ];
 for(const oid of [id,'guardian_links_evidence_list']){
  const o=catalogue.operations.find(o=>o.id===oid),h=api.paths[o.path][o.method];o.capability='students.guardian_links.verify';o.implementation_prerequisites={tables:['guardian_user_bindings','guardian_access_grants','guardian_links','students','guardians','schools','object_uploads','objects','object_scan_results','object_access_links','tenant_memberships','service_principals','command_requests','audit_records','outbox_events','policy_versions','policy_bindings','workflow_instances'],requirements};o.rbac_relations=requirements.join('; ');h.security=[{browserSession:[]}];h['x-implementation-stage']='Independent pending guardian-link verification only; activation/contact/account/purpose/portal owners gated';
  if(o.method==='post')for(const name of ['Origin','X-Requested-With'])if(!h.parameters.some(p=>p.name===name))h.parameters.push({name,in:'header',required:true,schema:name==='Origin'?{type:'string'}:{type:'string',const:'MySchool'}});
 }
 http.responses['200'].headers={ETag:{description:'Verified source version',schema:{type:'string'}}};
 api.components.schemas.Error.properties.code.enum.push('INDEPENDENT_REVIEW_REQUIRED','EVIDENCE_REVIEW_REQUIRED');
 const screen=ui.screens.find(s=>s.id==='F03.guardian_links');if(!screen.operations.includes('guardian_links_evidence_list'))screen.operations.push('guardian_links_evidence_list');
 schema.tables.find(t=>t.name==='guardian_links').implementation_constraints.push({id:'guardian.link.verification',kind:'owner_deferred_constraint',expression:'Pending-to-verified only; immutable clean exact source evidence and independent verifier, completed attributed create/verify commands, deciding-user download after latest scan; all other status transitions remain gated',contract:'44_Guardian_Link_Verification.md'});
};
