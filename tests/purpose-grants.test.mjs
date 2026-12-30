import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {preparePurposeFixture as prepare,purposeFixtureServices as service} from './helpers/purpose-fixture.mjs';
import {setupBinding,assignModuleProfile} from './helpers/setup-fixture.mjs';
import {purposeInput,purposeProfile} from '../backend/registry/purpose-grants.mjs';
import {invalidateGuardianPurposes} from '../backend/registry/purpose-invalidation.mjs';
import {decodeReceipt} from '../backend/commands/receipts.mjs';

const profile={schema_version:1,profile:'guardian_purpose_grant_v1',required_auth:'mfa',purposes:['academic','attendance'],review_days:7,maximum_days:30};
const models=JSON.parse(fs.readFileSync('planning/contracts/openapi.json')).components.schemas;
const ajv=new Ajv2020({strict:false,validateFormats:false}),grantSchema=ajv.compile(models.guardian_access_grants_grantInput),contextSchema=ajv.compile(models.GuardianPurposeContext);
test('Purpose input and policy reject ambiguous, excessive and authority-bearing requests',()=>{
 const body={reason:'Reviewed access',guardian_link_id:crypto.randomUUID(),membership_id:crypto.randomUUID(),purposes:['academic'],guardian_link_version:1,guardian_binding_version:1};
 assert.deepEqual(purposeInput('grant',body),body);assert.deepEqual(purposeProfile(JSON.stringify(profile)),profile);
 assert.equal(grantSchema(body),true);const binding={...body,guardian_binding_id:crypto.randomUUID()};delete binding.membership_id;assert.equal(grantSchema(binding),true);assert.equal(grantSchema({...body,guardian_binding_id:crypto.randomUUID()}),false);assert.throws(()=>purposeInput('grant',{...body,guardian_binding_id:crypto.randomUUID()}));
 for(const bad of [{...body,role:'owner'},{...body,purposes:['academic','academic']},{...body,purposes:['payer']},{...body,guardian_binding_version:0},{...body,reason:'bad\u0000reason'}])assert.throws(()=>purposeInput('grant',bad),e=>e.code==='VALIDATION_FAILED');
 for(const p of [{...profile,purposes:['*']},{...profile,review_days:0},{...profile,maximum_days:2},{...profile,extra:true}])assert.throws(()=>purposeProfile(JSON.stringify(p)),e=>e.code==='POLICY_NOT_APPROVED');
 assert.throws(()=>purposeInput('revoke',{reason:'Remove',effective_on:'2099-01-01'}));
});

test('Purpose owner grants/replays/revokes atomically under current scoped authority and SQL source checks',async()=>{
 const f=await fixture();try{
  const s=await prepare(f),owner=service(f),request={tenant:tenantA,token:s.session.split('=')[1],correlationId:crypto.randomUUID()},body={reason:'Synthetic reviewed access',guardian_link_id:s.link,membership_id:s.member,purposes:['academic'],guardian_link_version:1,guardian_binding_version:1},key=crypto.randomUUID();
  await assignModuleProfile(f,'complete');
  const initial=await owner.context(request,s.link);assert.equal(initial.accounts.length,1);assert.equal(initial.accounts[0].binding_id,s.account);assert.equal(initial.can_grant,true);assert.equal(initial.can_revoke,true);assert.equal(initial.grants.length,0);assert.equal(JSON.stringify(initial).includes(s.member),false);assert.equal(JSON.stringify(initial).includes('proof_id'),false);
  assert.equal(contextSchema(initial),true,JSON.stringify(contextSchema.errors));
  const first=await owner.command(request,'grant',undefined,body,{key});assert.equal(first.version,1);
  const portalRole=await setupBinding(f,{keys:['portal.children'],template:'guardian',kind:'school',school:s.schools[tenantA][0]});
  await f.admin(async db=>{await db.query('UPDATE app.role_bindings SET membership_id=$2 WHERE id=$1',[portalRole.binding,s.member]);await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,$2,$3,now())',[s.user,f.settings.issuer,'synthetic-family-subject']);});
  const familyLogin=await f.login({overrides:{sub:'synthetic-family-subject'}}),familyRequest={tenant:tenantA,token:familyLogin.session.split('=')[1],limit:50};
  const children=await owner.portal.children(familyRequest);assert.equal(children.items.length,1);assert.equal(children.items[0].id,s.student_id);assert.deepEqual(Object.keys(children.items[0]).sort(),['access_stamp','class_name','display_name','id','school_id','school_name','section_name']);assert.equal(children.next_cursor,null);
  const overview=await owner.portal.childOverview({...familyRequest,studentId:s.student_id});assert.equal(overview.child.id,s.student_id);
  assert.deepEqual((await owner.portal.children({...request,limit:50})).items,[]);
  await assert.rejects(owner.portal.children({...familyRequest,studentId:crypto.randomUUID()}),e=>e.code==='NOT_FOUND');
  await assert.rejects(owner.portal.childOverview({...familyRequest,studentId:crypto.randomUUID()}),e=>e.code==='NOT_FOUND');
  assert.deepEqual(await owner.command(request,'grant',undefined,body,{key}),first);
  await assert.rejects(owner.command(request,'grant',undefined,{...body,purposes:['attendance']},{key}),e=>e.code==='CONFLICT');
  await assert.rejects(owner.command(request,'grant',undefined,{...body,guardian_binding_version:2},{key:crypto.randomUUID()}),e=>e.code==='VERSION_MISMATCH');
  await assert.rejects(owner.command({...request,tenant:tenantB},'grant',undefined,body,{key:crypto.randomUUID()}));
  await f.admin(async db=>{const cmd=(await db.query('SELECT * FROM app.command_requests WHERE key=$1',[key])).rows[0];assert.deepEqual(decodeReceipt(cmd,'guardian_access_grants',first),first);assert.equal((await db.query("SELECT count(*)::int AS n FROM app.audit_records WHERE resource_type='guardian_access_grants'")).rows[0].n,1);});
  await assert.rejects(service(f,{failOutbox:true}).command(request,'revoke',first.id,{reason:'Synthetic rollback'},{key:crypto.randomUUID(),version:1}));
  await f.admin(async db=>assert.equal((await db.query('SELECT revoked_at FROM app.guardian_access_grants WHERE id=$1',[first.id])).rows[0].revoked_at,null));
  const revokeKey=crypto.randomUUID(),revoked=await owner.command(request,'revoke',first.id,{reason:'Synthetic withdrawal'},{key:revokeKey,version:1});assert.equal(revoked.version,2);
  assert.deepEqual((await owner.portal.children(familyRequest)).items,[]);
  await assert.rejects(owner.portal.childOverview({...familyRequest,studentId:s.student_id}),e=>e.code==='NOT_FOUND');
  assert.deepEqual(await owner.command(request,'revoke',first.id,{reason:'Synthetic withdrawal'},{key:revokeKey,version:1}),revoked);
  await assert.rejects(owner.command(request,'grant',undefined,body,{key}),e=>e.code==='CONFLICT');
  await f.admin(async db=>{const row=(await db.query('SELECT * FROM app.guardian_access_grants WHERE id=$1',[first.id])).rows[0];assert.ok(row.revoked_at);assert.equal(row.access_version,2);});
  // A second grant remains permanently revocable through the shared primitive.
  const bindingBody={...body,guardian_binding_id:s.account};delete bindingBody.membership_id;
  const next=await owner.command(request,'grant',undefined,bindingBody,{key:crypto.randomUUID()});
  const access=await owner.context(request,s.link);assert.equal(access.grants.length,2);assert.equal(access.grants.filter(g=>g.revoked).length,1);assert.equal(access.grants[0].account_label,'Synthetic family account');
  assert.equal(contextSchema(access),true,JSON.stringify(contextSchema.errors));
  await f.admin(async db=>{await db.exec('BEGIN');await db.query("SELECT set_config('app.tenant_id',$1,true)",[tenantA]);try{assert.equal(await invalidateGuardianPurposes(db,f.settings,{tenant:tenantA,user:f.user,correlationId:crypto.randomUUID(),linkId:s.link}),1);await db.exec('COMMIT');}catch(e){await db.exec('ROLLBACK');throw e;}assert.ok((await db.query('SELECT revoked_at FROM app.guardian_access_grants WHERE id=$1',[next.id])).rows[0].revoked_at);});
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='retired' WHERE id=$1",[s.policy]));
  await assert.rejects(owner.command(request,'grant',undefined,body,{key:crypto.randomUUID()}),e=>e.code==='POLICY_NOT_APPROVED');
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='effective' WHERE id=$1",[s.policy]));
  await f.admin(db=>db.query("UPDATE app.sessions SET auth_level='basic' WHERE user_id=$1",[f.user]));
  await assert.rejects(owner.command(request,'grant',undefined,body,{key:crypto.randomUUID()}),e=>e.code==='NOT_FOUND');
  await f.admin(db=>db.query("UPDATE app.sessions SET auth_level='mfa' WHERE user_id=$1",[f.user]));
  const another=await owner.command(request,'grant',undefined,body,{key:crypto.randomUUID()});
  await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='suspended' WHERE id=$1",[s.member]));
  await assert.rejects(owner.command(request,'grant',undefined,body,{key:crypto.randomUUID()}),e=>e.code==='PREREQUISITES_NOT_MET');
  assert.equal((await owner.command(request,'revoke',another.id,{reason:'Withdraw inactive source'},{key:crypto.randomUUID(),version:1})).version,2);
  await setupBinding(f,{keys:['guardian_access_grants.grant'],kind:'school',school:s.schools[tenantA][0],effect:'deny',template:'safeguarding_reviewer'});
  await assert.rejects(owner.command(request,'grant',undefined,body,{key:crypto.randomUUID()}),e=>e.code==='NOT_FOUND');
 }finally{await f.close();}
});
