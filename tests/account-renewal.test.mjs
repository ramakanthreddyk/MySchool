import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {grantAccess} from '../database/access.mjs';
import {grantEvidence} from '../database/evidence-access.mjs';
import {accountBindingHttp} from '../backend/registry/account-binding-http.mjs';
import {accountBindingService} from '../backend/registry/account-binding.mjs';
import {identityRoutes} from '../frontend/api-routes.js';
import {fixture} from './helpers/auth-fixture.mjs';
import {preparePurposeFixture} from './helpers/purpose-fixture.mjs';

const tenant='10000000-0000-0000-0000-000000000001';
const guardian='20000000-0000-0000-0000-000000000001';
const invitation='30000000-0000-0000-0000-000000000001';
const binding='40000000-0000-0000-0000-000000000001';

test('Renewal route forwards closed command input, binding If-Match and stable retry key',async()=>{
 const calls=[],settings={secure:false,webOrigin:'https://school.example.test'},body={reason:'Fresh independent review',evidence_object_id:'50000000-0000-0000-0000-000000000001',confirm_identity:true,invitation_version:4};
 const service={renewAccount:async(...args)=>{calls.push(args);return{id:binding,version:5};}};
 const handler=accountBindingHttp({settings,service}),path=identityRoutes.guardian_account_renew.path.replace('{tenantId}',tenant).replace('{id}',guardian).replace('{invitationId}',invitation),request={
  method:'POST',
  headers:{cookie:'myschool_session='+'a'.repeat(43),origin:settings.webOrigin,'x-requested-with':'MySchool','content-type':'application/json','idempotency-key':'renewal-retry-key-12345','if-match':'"4"'},
  async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}
 },headers={};let response;
 await handler(request,{},new URL(path,'https://school.example.test'),headers,(status,result)=>{response={status,result};});
 assert.equal(response.status,200);assert.deepEqual(response.result,{id:binding,version:5});assert.equal(headers.ETag,'"5"');
 assert.equal(calls.length,1);assert.equal(calls[0][0].tenant,tenant);assert.equal(calls[0][1],guardian);assert.equal(calls[0][2],invitation);assert.deepEqual(calls[0][3],body);assert.deepEqual(calls[0][4],{key:'renewal-retry-key-12345',version:4});
});

test('Renewal rejects malformed confirmation before opening database work',async()=>{
 const service=accountBindingService({tx:async(_tenant,work)=>work({query(){throw Error('Unexpected database access');}}),settings:{},pendingClaimSource:async()=>{},source:async()=>{},latestClean:async()=>{}});
 await assert.rejects(service.renewAccount({tenant},guardian,invitation,{reason:'\u0000',evidence_object_id:'50000000-0000-0000-0000-000000000001',confirm_identity:true,invitation_version:4},{key:'renewal-retry-key-12345',version:4}),e=>e.code==='VALIDATION_FAILED');
 await assert.rejects(service.renewAccount({tenant},guardian,invitation,{reason:'valid',evidence_object_id:'50000000-0000-0000-0000-000000000001',confirm_identity:true,invitation_version:4,unexpected:true},{key:'renewal-retry-key-12345',version:4}),e=>e.code==='VALIDATION_FAILED');
});

test('Renewal proof generations stay private to trusted evidence credentials',async()=>{
 const db=new PGlite();
 try{
  await migrate(db);
  await db.exec('CREATE ROLE renewal_web NOSUPERUSER NOBYPASSRLS;CREATE ROLE renewal_evidence NOSUPERUSER NOBYPASSRLS NOINHERIT');
  await grantAccess(db,'renewal_web');await grantEvidence(db,'renewal_evidence');
  const rls=(await db.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='app.guardian_binding_proof_generations'::regclass")).rows[0];
  assert.equal(rls.relrowsecurity,true);assert.equal(rls.relforcerowsecurity,true);
  const grants=(await db.query("SELECT has_table_privilege('renewal_web','app.guardian_binding_proof_generations','SELECT') AS web_read,has_table_privilege('renewal_evidence','app.guardian_binding_proof_generations','SELECT') AS evidence_read,has_table_privilege('renewal_evidence','app.guardian_binding_proof_generations','UPDATE') AS evidence_update,has_column_privilege('renewal_evidence','app.guardian_user_bindings','verified_at','UPDATE') AS timestamp_update")).rows[0];
  assert.deepEqual(grants,{web_read:false,evidence_read:true,evidence_update:false,timestamp_update:true});
 }finally{await db.close();}
});

test('A binding timestamp cannot advance without its exact proof generation',async()=>{
 const f=await fixture();
 try{
  const prepared=await preparePurposeFixture(f);
  await assert.rejects(f.admin(db=>db.query("UPDATE app.guardian_user_bindings SET verified_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND id=$2",[tenant,prepared.account])),e=>e.code==='23514');
 }finally{await f.close();}
});
