import test from 'node:test';
import assert from 'node:assert/strict';
import {admissionsConsentOwner} from '../backend/admissions/consent-owner.mjs';

const tenant='00000000-0000-0000-0000-000000000001';
const school='00000000-0000-0000-0000-000000000002';
const id='00000000-0000-0000-0000-000000000003';
const user='00000000-0000-0000-0000-000000000004';
const membership='00000000-0000-0000-0000-000000000005';
const policy={id:'00000000-0000-0000-0000-000000000006',binding_id:'00000000-0000-0000-0000-000000000007',profile:{purpose:'admissions.enquiry',notice_revision:'notice-v1',required_auth:'mfa'}};
const request={tenant,token:'private-test-token',correlationId:'private-test-correlation'};
const key='withdraw-consent-0001';

function fixture({allowed=true,version=1,status='verified'}={}){
 let row={id,tenant_id:tenant,school_id:school,status,version,policy_version_id:policy.id,policy_binding_id:policy.binding_id,purpose:'admissions.enquiry',notice_revision:'notice-v1'};
 const commands=new Map();let command=null,history=0,authorityCalls=0;
 const c={query:async(sql,args=[])=>{
  if(sql.includes('lock_activation_authority'))return{rows:[{}]};
  if(sql.includes('FROM app.schools'))return{rows:[{id:school,status:'active'}]};
  if(sql.includes('FROM app.admissions_consent_evidence'))return{rows:[row]};
  if(sql.includes('pg_advisory_xact_lock'))return{rows:[{}]};
  if(sql.includes("SELECT * FROM app.command_requests")){command=commands.get(args[3])??null;return{rows:command?[command]:[]};}
  if(sql.startsWith('INSERT INTO app.command_requests')){command={id:'00000000-0000-0000-0000-000000000008',key:args[3],request_hash:args[4],status:'claimed',result_resource_type:null,result_resource_id:null,safe_result:null};commands.set(command.key,command);return{rows:[command]};}
  if(sql.startsWith("UPDATE app.admissions_consent_evidence SET status='withdrawn'")){if(row.status!=='verified'||row.version!==args[2])return{rows:[]};row={...row,status:'withdrawn',version:row.version+1};return{rows:[{id:row.id,version:row.version,status:row.status,tenant_id:tenant,school_id:school}]};}
  if(sql.startsWith("UPDATE app.command_requests SET status='completed'")){command={...command,status:'completed',result_resource_type:'admissions_consent_evidence',result_resource_id:args[2],safe_result:args[3]};commands.set(command.key,command);return{rows:[]};}
  throw Error('Unexpected query: '+sql);
 }};
 const owner=admissionsConsentOwner({tx:async(_tenant,work)=>work(c),settings:{},authority:async()=>{authorityCalls++;return{who:{organisation_status:'active',auth_level:'mfa',membership_id:membership,user_id:user},bindings:[]};},capabilities:async()=>[],permitted:()=>allowed,consentPolicy:async()=>policy,history:async()=>{history++;}});
 return{owner,get row(){return row;},get history(){return history;},get authorityCalls(){return authorityCalls;}};
}

test('private consent withdrawal has an exact retry and records one transition',async()=>{
 const f=fixture();
 const first=await f.owner.withdraw(request,id,{}, {idempotencyKey:key,version:1});
 assert.deepEqual(first,{id,version:2});
 assert.equal(f.row.status,'withdrawn');assert.equal(f.history,1);
 const replay=await f.owner.withdraw(request,id,{}, {idempotencyKey:key,version:1});
 assert.deepEqual(replay,first);assert.equal(f.history,1);
 assert.ok(f.authorityCalls>=3,'authority is checked before and after the mutation and on replay');
});

test('private consent withdrawal fails closed for lost authority, stale versions and a second transition',async()=>{
 await assert.rejects(fixture({allowed:false}).owner.withdraw(request,id,{}, {idempotencyKey:key,version:1}),error=>error.code==='FORBIDDEN'&&error.status===403);
 await assert.rejects(fixture({version:2}).owner.withdraw(request,id,{}, {idempotencyKey:key,version:1}),error=>error.code==='VERSION_MISMATCH'&&error.status===412);
 const f=fixture();await f.owner.withdraw(request,id,{}, {idempotencyKey:key,version:1});
 await assert.rejects(f.owner.withdraw(request,id,{}, {idempotencyKey:'withdraw-consent-0002',version:2}),error=>error.code==='INVALID_TRANSITION'&&error.status===409);
});

function commandFixture({row:initial,reviewer=user}={}){
 let row=initial,command=null;const commands=new Map(),digest='a'.repeat(64),object='00000000-0000-0000-0000-000000000009';
 const c={query:async(sql,args=[])=>{
  if(sql.includes('lock_activation_authority'))return{rows:[{}]};
  if(sql.includes('FROM app.schools'))return{rows:[{id:school,status:'active'}]};
  if(sql.includes('FROM app.admissions_consent_evidence'))return{rows:row?[row]:[]};
  if(sql.includes('FROM app.objects o JOIN app.object_uploads'))return{rows:[{id:object,status:'clean',classification:'restricted',admissions_consent_evidence_id:id}]};
  if(sql.includes('FROM app.object_scan_results'))return{rows:[{ok:1}]};
  if(sql.includes('pg_advisory_xact_lock'))return{rows:[{}]};
  if(sql.includes('SELECT * FROM app.command_requests')){command=commands.get(args[3])??null;return{rows:command?[command]:[]};}
  if(sql.startsWith('INSERT INTO app.command_requests')){command={id:'00000000-0000-0000-0000-000000000008',key:args[3],request_hash:args[4],status:'claimed'};commands.set(command.key,command);return{rows:[command]};}
  if(sql.startsWith('INSERT INTO app.admissions_consent_evidence')){row={id,tenant_id:tenant,school_id:school,status:'pending',version:1,subject_digest:Buffer.from(digest,'hex'),policy_version_id:policy.id,policy_binding_id:policy.binding_id,purpose:'admissions.enquiry',notice_revision:'notice-v1',created_by_membership_id:membership};return{rows:[row]};}
  if(sql.startsWith('UPDATE app.admissions_consent_evidence SET evidence_object_id')){row={...row,evidence_object_id:args[2],version:row.version+1};return{rows:[{id,version:row.version,status:row.status,tenant_id:tenant,school_id:school}]};}
  if(sql.startsWith("UPDATE app.admissions_consent_evidence SET status='verified'")){row={...row,status:'verified',verified_by_user_id:args[2],version:row.version+1};return{rows:[{id,version:row.version,status:row.status,tenant_id:tenant,school_id:school}]};}
  if(sql.startsWith("UPDATE app.command_requests SET status='completed'")){command={...command,status:'completed',result_resource_type:'admissions_consent_evidence',result_resource_id:args[2],safe_result:args[3]};commands.set(command.key,command);return{rows:[]};}
  throw Error('Unexpected query: '+sql);
 }};
 const owner=admissionsConsentOwner({tx:async(_tenant,work)=>work(c),settings:{},authority:async()=>({who:{organisation_status:'active',auth_level:'mfa',membership_id:reviewer===user?membership:'00000000-0000-0000-0000-000000000010',user_id:reviewer},bindings:[]}),capabilities:async()=>[],permitted:()=>true,consentPolicy:async()=>policy,history:async()=>{}});
 return{owner,digest,object,get row(){return row;}};
}

test('private consent create is policy-pinned and replays the exact closed receipt',async()=>{
 const f=commandFixture(),body={school_id:school,purpose:'admissions.enquiry',notice_revision:'notice-v1',subject_digest:f.digest,representative_role:'self',verification_method:'independent_adult'};
 const first=await f.owner.create(request,body,{idempotencyKey:'create-consent-00001'});assert.deepEqual(first,{id,version:1});
 assert.deepEqual(await f.owner.create(request,body,{idempotencyKey:'create-consent-00001'}),first);
 await assert.rejects(f.owner.create(request,{...body,notice_revision:'other'}, {idempotencyKey:'create-consent-00002'}),error=>error.code==='POLICY_NOT_APPROVED'&&error.status===409);
});

test('private consent attach and independent verify replay only the committed transition',async()=>{
 const pending={id,tenant_id:tenant,school_id:school,status:'pending',version:1,evidence_object_id:null,policy_version_id:policy.id,policy_binding_id:policy.binding_id,purpose:'admissions.enquiry',notice_revision:'notice-v1',created_by_membership_id:membership};
 const attach=commandFixture({row:pending}),attached=await attach.owner.attachEvidence(request,id,{evidence_object_id:attach.object},{idempotencyKey:'attach-consent-00001',version:1});
 assert.deepEqual(attached,{id,version:2});assert.deepEqual(await attach.owner.attachEvidence(request,id,{evidence_object_id:attach.object},{idempotencyKey:'attach-consent-00001',version:1}),attached);
 const verify=commandFixture({row:{...pending,version:2,evidence_object_id:'00000000-0000-0000-0000-000000000009'},reviewer:'00000000-0000-0000-0000-000000000011'});
 const checked=await verify.owner.verify(request,id,{reason:'Independent review'},{idempotencyKey:'verify-consent-00001',version:2});assert.deepEqual(checked,{id,version:3});
 assert.deepEqual(await verify.owner.verify(request,id,{reason:'Independent review'},{idempotencyKey:'verify-consent-00001',version:2}),checked);
 const selfReview=commandFixture({row:{...pending,version:2,evidence_object_id:'00000000-0000-0000-0000-000000000009'}});
 await assert.rejects(selfReview.owner.verify(request,id,{reason:'Self review'},{idempotencyKey:'verify-consent-00002',version:2}),error=>error.code==='INDEPENDENT_REVIEW_REQUIRED'&&error.status===403);
});
