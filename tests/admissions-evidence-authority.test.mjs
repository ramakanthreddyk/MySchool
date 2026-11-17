import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdmissionsEvidenceAuthority} from '../backend/admissions/evidence-authority.mjs';

const tenant='00000000-0000-0000-0000-000000000001';
const consentId='00000000-0000-0000-0000-000000000002';
const schoolId='00000000-0000-0000-0000-000000000003';
const policyId='00000000-0000-0000-0000-000000000004';
const bindingId='00000000-0000-0000-0000-000000000005';
const principalId='00000000-0000-0000-0000-000000000006';
const scopeId='00000000-0000-0000-0000-000000000007';
const profile={schema_version:1,profile:'india_admissions_evidence_transport_v1',jurisdiction_country:'IN',purpose:'admissions.enquiry',content_types:['application/pdf'],max_bytes:1024,max_objects:2,max_scans:2,upload_seconds:300,download_seconds:30,required_auth:'mfa',retention_category:'admissions_consent_evidence',scanner_engine:'1.2.3',minimum_signature_version:1};
const consentProfile={schema_version:1,profile:'india_admissions_consent_v1',jurisdiction_country:'IN',purpose:'admissions.enquiry',notice_revision:'notice-v1',required_auth:'mfa',maximum_evidence_age_days:30};
const record={id:consentId,tenant_id:tenant,school_id:schoolId,status:'pending',version:1,evidence_object_id:null,purpose:'admissions.enquiry',notice_revision:'notice-v1',policy_version_id:policyId,policy_binding_id:bindingId};
const policy={id:policyId,version:1,digest:'consent-digest',binding_id:bindingId,profile:consentProfile};
const transport={id:'00000000-0000-0000-0000-000000000008',version:1,digest:'transport-digest',binding_id:'00000000-0000-0000-0000-000000000009',profile};

function client(row=record,scopeSchool=schoolId){return{query:async sql=>{
 if(sql.includes('lock_activation_authority'))return{rows:[{}]};
 if(sql.includes('FROM app.admissions_consent_evidence'))return{rows:[row]};
 if(sql.includes('FROM app.schools'))return{rows:[{id:schoolId,status:'active'}]};
 if(sql.includes('FROM app.service_principals'))return{rows:[{id:principalId}]};
 if(sql.includes('lock_job_authority'))return{rows:[{principal:{id:principalId,scope_manifest:{}}}]};
 if(sql.includes('FROM app.scope_bindings'))return{rows:[{id:scopeId,tenant_id:tenant,kind:'school',school_id:scopeSchool}]};
 throw Error('Unexpected query: '+sql);
}};}
function authority(options={}){return createAdmissionsEvidenceAuthority({
 authority:async()=>({who:{organisation_status:'active',auth_level:'mfa',membership_id:'00000000-0000-0000-0000-000000000010'},bindings:[]}),
 capabilities:async()=>[],permitted:()=>true,
 consentPolicy:options.consentPolicy??(async()=>options.consent??policy),transportPolicy:options.transportPolicy??(async()=>transport),
 manifestFor:()=>options.manifest??{permissions:['object.upload'],capabilities:['students.admissions_consent_evidence.create'],scopes:[scopeId]}
 });}
const request={token:'private-test-token',tenant,id:consentId,action:'object.upload'};

test('admissions evidence authority pins exact pending consent sources and has a stable digest',async()=>{
 const service=authority();
 const first=await service(client(),request),second=await service(client(),request);
 assert.equal(first.digest.toString('hex'),second.digest.toString('hex'));
 assert.equal(first.profile.max_objects_per_link,2);
 assert.equal(first.profile.max_scans_per_object,2);
});

test('admissions evidence authority denies a stale consent policy pin or unusable worker manifest',async()=>{
 const stale={...policy,binding_id:'00000000-0000-0000-0000-000000000011'};
 await assert.rejects(authority({consent:stale})(client(),request),error=>error.code==='POLICY_CHANGED'&&error.status===409);
 await assert.rejects(authority({manifest:{permissions:['object.upload'],capabilities:[],scopes:[scopeId]}})(client(),request),error=>error.code==='UNAVAILABLE'&&error.status===503);
});

test('admissions evidence authority fails closed for unavailable policy resolution and an out-of-scope principal',async()=>{
 const policyDenied=Object.assign(new Error('Policy unavailable'),{code:'POLICY_NOT_APPROVED',status:409});
 await assert.rejects(authority({consentPolicy:async()=>{throw policyDenied;}})(client(),request),error=>error===policyDenied);
 await assert.rejects(authority()(client(record,'00000000-0000-0000-0000-000000000012'),request),error=>error.code==='UNAVAILABLE'&&error.status===503);
});
