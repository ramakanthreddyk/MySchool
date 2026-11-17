import test from 'node:test';
import assert from 'node:assert/strict';
import {objectSourceAuthority,objectUploadSource} from '../backend/objects/transport-service.mjs';

const request={tenant:'00000000-0000-0000-0000-000000000001',token:'private-test-token'};
const ids={admissions_consent_evidence:'00000000-0000-0000-0000-000000000002',guardian_account_invitation:'00000000-0000-0000-0000-000000000003',guardian_contact:'00000000-0000-0000-0000-000000000004',guardian_link:'00000000-0000-0000-0000-000000000005'};

test('restricted transport dispatches each concrete source to only its authority adapter',async()=>{
 const calls=[],adapter=name=>async(_c,args,options)=>{calls.push({name,args,options});return{name};};
 const deps={admissions:adapter('admissions'),account:adapter('account'),contact:adapter('contact'),guardian:adapter('guardian'),pendingClaimSource:'claim-source'};
 for(const [column,id] of Object.entries(ids)){
  const result=await objectSourceAuthority({[column+'_id']:id},{},request,'object.upload',deps);
  assert.equal(result.name,{admissions_consent_evidence:'admissions',guardian_account_invitation:'account',guardian_contact:'contact',guardian_link:'guardian'}[column]);
 }
 assert.deepEqual(calls.map(call=>call.name),['admissions','account','contact','guardian']);
 assert.equal(calls[1].options.pendingClaimSource,'claim-source');
 await assert.rejects(objectSourceAuthority({}, {}, request,'object.upload',deps),error=>error.code==='NOT_FOUND'&&error.status===404);
});

test('upload source columns are closed and admissions has no guardian fallback',()=>{
 assert.deepEqual(objectUploadSource({owner_type:'admissions_consent_evidence',owner_id:ids.admissions_consent_evidence}),{column:'admissions_consent_evidence_id',id:ids.admissions_consent_evidence});
 assert.deepEqual(objectUploadSource({owner_type:'guardian_links',owner_id:ids.guardian_link}),{column:'guardian_link_id',id:ids.guardian_link});
 assert.throws(()=>objectUploadSource({owner_type:'unsupported',owner_id:ids.guardian_link}),error=>error.code==='VALIDATION_FAILED'&&error.status===422);
});
