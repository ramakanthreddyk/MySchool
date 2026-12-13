import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {compile} from '../database/generate.mjs';
import {migrate} from '../database/migrate.mjs';
import {parseAdmissionsEnquiryProfile,approvedAdmissionsEnquiryPolicy} from '../backend/admissions/policy.mjs';
import {parseIndiaAdmissionsEvidenceTransportProfile} from '../backend/admissions/consent.mjs';
import {parseAdmissionsRetentionRules,currentAdmissionsRetention,hasActiveAdmissionsHold} from '../backend/privacy/retention.mjs';

const profile={schema_version:1,profile:'admissions_enquiry_v1',intake_mode:'staff_only',jurisdiction_country:'IN',jurisdiction_subdivision:null,retention_days:365,consent_evidence_required:true};
const rules={schema_version:1,kind:'policy',entries:[
 {key:'category',value_type:'text',text:'admissions_enquiries'},
 {key:'trigger',value_type:'text',text:'created_at'},
 {key:'duration_days',value_type:'decimal',decimal:'365'},
 {key:'method',value_type:'text',text:'redact'},
 {key:'review_on',value_type:'date',date:'2099-01-01'}
]};
const transportProfile={schema_version:1,profile:'india_admissions_evidence_transport_v1',jurisdiction_country:'IN',purpose:'admissions.enquiry',content_types:['application/pdf','image/png'],max_bytes:1048576,max_objects:2,max_scans:2,upload_seconds:300,download_seconds:30,required_auth:'mfa',retention_category:'admissions_consent_evidence',scanner_engine:'1.2.3',minimum_signature_version:1};

test('admissions policy has no implicit jurisdiction, retention or public intake',()=>{
 assert.deepEqual(parseAdmissionsEnquiryProfile(JSON.stringify(profile)),profile);
 for(const change of [
  {jurisdiction_country:undefined},{jurisdiction_country:'de'},{jurisdiction_country:'DE'},{jurisdiction_subdivision:'Berlin'},
  {retention_days:undefined},{retention_days:0},{retention_days:36501},{retention_days:'365'},
  {intake_mode:'public'},{consent_evidence_required:false},{extra:true}
 ]){
  const candidate={...profile,...change};
  if(Object.hasOwn(change,'jurisdiction_country')&&change.jurisdiction_country===undefined)delete candidate.jurisdiction_country;
  if(Object.hasOwn(change,'retention_days')&&change.retention_days===undefined)delete candidate.retention_days;
  assert.throws(()=>parseAdmissionsEnquiryProfile(candidate),error=>error.code==='POLICY_NOT_APPROVED');
 }
});

test('India admissions evidence transport policy is closed and has no storage defaults',()=>{
 assert.deepEqual(parseIndiaAdmissionsEvidenceTransportProfile(transportProfile),transportProfile);
 for(const change of [
  {jurisdiction_country:'DE'},{purpose:'portal.access'},{content_types:['text/plain']},{max_bytes:0},{max_objects:21},{max_scans:0},
  {upload_seconds:59},{download_seconds:61},{required_auth:'basic'},{retention_category:'Admissions'},{scanner_engine:'latest'},
  {minimum_signature_version:0},{extra:true}
 ])assert.throws(()=>parseIndiaAdmissionsEvidenceTransportProfile({...transportProfile,...change}),error=>error.code==='POLICY_NOT_APPROVED');
});

test('admissions policy denies when no independent policy is effective',async()=>{
 const db={query:async()=>({rows:[]})};
 // No policy data and no fallback imply denial even before an owner is released.
 await assert.rejects(approvedAdmissionsEnquiryPolicy(db,{who:{membership_id:'00000000-0000-0000-0000-000000000001'}},'00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003'),error=>error.code==='POLICY_NOT_APPROVED');
});

test('admissions retention rules require an exact reviewed duration and redaction method',()=>{
 assert.deepEqual(parseAdmissionsRetentionRules(rules),{category:'admissions_enquiries',trigger:'created_at',duration_days:365,method:'redact',review_on:'2099-01-01'});
 for(const entry of [
  {key:'duration_days',value_type:'decimal',decimal:'0'},
  {key:'duration_days',value_type:'decimal',decimal:'365.5'},
  {key:'duration_days',value_type:'decimal',decimal:'00365'},
  {key:'method',value_type:'text',text:'delete'},
  {key:'trigger',value_type:'text',text:'closed_at'},
  {key:'review_on',value_type:'date',date:'2099-02-30'}
 ]){
  const candidate={...rules,entries:rules.entries.map(e=>e.key===entry.key?entry:e)};
  assert.throws(()=>parseAdmissionsRetentionRules(candidate),error=>error.code==='POLICY_NOT_APPROVED');
 }
 assert.throws(()=>parseAdmissionsRetentionRules({...rules,entries:[...rules.entries,rules.entries[0]]}),error=>error.code==='POLICY_NOT_APPROVED');
});

test('retention preflight rejects missing, ambiguous, mismatched and unaudited decisions',async()=>{
 const tenant='00000000-0000-0000-0000-000000000001';
 const row={id:'00000000-0000-0000-0000-000000000002',version:3,rules,workflow_kind:'retention_policy_versions',workflow_status:'approved',content_version:3,requested_by_user_id:'00000000-0000-0000-0000-000000000003',completed_at:new Date(),today:'2026-10-24'};
 const db=rows=>({query:async()=>({rows})});
 for(const rows of [[],[row,row]])await assert.rejects(currentAdmissionsRetention(db(rows),tenant,profile),error=>error.code==='POLICY_NOT_APPROVED');
 await assert.rejects(currentAdmissionsRetention(db([{...row,rules:{...rules,entries:rules.entries.map(e=>e.key==='duration_days'?{...e,decimal:'366'}:e)}}]),tenant,profile),error=>error.code==='POLICY_NOT_APPROVED');
 const unaudited={query:async sql=>({rows:sql.startsWith('SELECT r.id')?[row]:[]})};
 await assert.rejects(currentAdmissionsRetention(unaudited,tenant,profile),error=>error.code==='POLICY_NOT_APPROVED');
});

test('retention and legal-hold foundation is canonical and private',async()=>{
 const names=['retention_policy_versions','legal_holds'];
 const runtime=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
 const sql=fs.readFileSync(new URL('../database/migrations/0045_retention_governance_foundation.sql',import.meta.url),'utf8');
 assert.equal(sql.replace(/^--[^\n]*\n/,''),compile(names,{existing:runtime.installed_tables.filter(n=>!names.includes(n))}));
 const db=new PGlite();try{
  await migrate(db,{lock:false});
  for(const name of names){
   const row=(await db.query('SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid=$1::regclass',[`app.${name}`])).rows[0];
   assert.deepEqual(row,{relrowsecurity:true,relforcerowsecurity:true});
  }
  await db.exec('CREATE ROLE privacy_runtime NOSUPERUSER NOBYPASSRLS; GRANT USAGE ON SCHEMA app TO privacy_runtime; SET ROLE privacy_runtime;');
  for(const name of names)await assert.rejects(db.query(`SELECT * FROM app.${name}`),error=>error.code==='42501');
  await db.exec('RESET ROLE');
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('EUR','Euro',2,true)");
  await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Retention fixture','DE','Europe/Berlin','active','DE','EUR')",['00000000-0000-0000-0000-000000000001']);
  const user=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Policy author','active','de',1) RETURNING id")).rows[0].id;
  const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,requested_by_user_id,completed_at) VALUES ($1,'retention_policy_versions','approved',3,$2,now()) RETURNING id",['00000000-0000-0000-0000-000000000001',user])).rows[0].id;
  await db.query("INSERT INTO app.retention_policy_versions(tenant_id,version,category,sequence,rules,status,workflow_id) VALUES ($1,3,'admissions_enquiries',1,$2,'effective',$3)",['00000000-0000-0000-0000-000000000001',rules,workflow]);
  await assert.rejects(currentAdmissionsRetention(db,'00000000-0000-0000-0000-000000000001',profile),error=>error.code==='POLICY_NOT_APPROVED');
 }finally{await db.close();}
});

test('admissions legal-hold read blocks broad and exact holds while new bad targets are rejected',async()=>{
 const tenant='00000000-0000-0000-0000-000000000001',enquiry='00000000-0000-0000-0000-000000000010';
 const db=new PGlite();try{
  await migrate(db,{lock:false});
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('EUR','Euro',2,true)");
  await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Hold fixture','DE','Europe/Berlin','active','DE','EUR')",[tenant]);
  const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,completed_at) VALUES ($1,'legal_holds','approved',1,now()) RETURNING id",[tenant])).rows[0].id;
  const insert=async(type,id)=>db.query("INSERT INTO app.legal_holds(tenant_id,category,resource_type,resource_id,reason,starts_at,workflow_id,status) VALUES ($1,'admissions_enquiries',$2,$3,'Isolated test hold',now()-interval '1 day',$4,'active') RETURNING id",[tenant,type,id,workflow]);
  const held=async()=>{await db.query('BEGIN');try{return await hasActiveAdmissionsHold(db,tenant,enquiry);}finally{await db.query('COMMIT');}};
  assert.equal(await held(),false);
  const other=(await insert('enquiries','00000000-0000-0000-0000-000000000011')).rows[0].id;
  assert.equal(await held(),false);
  await db.query('UPDATE app.legal_holds SET resource_id=$2 WHERE tenant_id=$1 AND id=$3',[tenant,enquiry,other]);
  assert.equal(await held(),true);
  await db.query("UPDATE app.legal_holds SET status='released' WHERE tenant_id=$1 AND id=$2",[tenant,other]);
  assert.equal(await held(),false);
  const broad=(await insert(null,null)).rows[0].id;
  assert.equal(await held(),true);
  await db.query("UPDATE app.legal_holds SET ends_at=now()-interval '1 hour' WHERE tenant_id=$1 AND id=$2",[tenant,broad]);
  assert.equal(await held(),false);
  await assert.rejects(insert(null,enquiry),error=>error.code==='23514');
  await assert.rejects(insert('other_resource','00000000-0000-0000-0000-000000000011'),error=>error.code==='23514');
  await assert.rejects(hasActiveAdmissionsHold(db,tenant,'bad'),error=>error.code==='POLICY_NOT_APPROVED');
 }finally{await db.close();}
});

test('hold target guard upgrades legacy malformed rows without making them erasable',async()=>{
 const tenant='00000000-0000-0000-0000-000000000001',enquiry='00000000-0000-0000-0000-000000000010',directory=new URL('../database/migrations/',import.meta.url);
 const files=fs.readdirSync(directory).filter(name=>/^\d{4}_[a-z0-9_]+\.sql$/.test(name)&&name<'0046_').sort();
 assert.equal(files.length,45);
 const db=new PGlite();try{
  await db.exec('CREATE SCHEMA app_meta; CREATE TABLE app_meta.migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  for(const name of files){const sql=fs.readFileSync(new URL(name,directory),'utf8');await db.exec(sql);await db.query('INSERT INTO app_meta.migrations(name,checksum) VALUES ($1,$2)',[name,crypto.createHash('sha256').update(sql).digest('hex')]);}
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('EUR','Euro',2,true)");
  await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Legacy hold fixture','DE','Europe/Berlin','active','DE','EUR')",[tenant]);
  const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,completed_at) VALUES ($1,'legal_holds','approved',1,now()) RETURNING id",[tenant])).rows[0].id;
  const legacy=(await db.query("INSERT INTO app.legal_holds(tenant_id,category,resource_type,resource_id,reason,starts_at,workflow_id,status) VALUES ($1,'admissions_enquiries','other_resource',$2,'Legacy ambiguous hold',now()-interval '1 day',$3,'active') RETURNING id",[tenant,enquiry,workflow])).rows[0].id;
  // The legacy fixture deliberately stops before 0046.  The upgrade must then
  // apply every migration shipped by the current build, not a historic count.
  const currentFiles=fs.readdirSync(directory).filter(name=>/^\d{4}_[a-z0-9_]+\.sql$/.test(name));
  assert.equal(await migrate(db,{lock:false}),currentFiles.length);
  const held=async()=>{await db.query('BEGIN');try{return await hasActiveAdmissionsHold(db,tenant,enquiry);}finally{await db.query('COMMIT');}};
  assert.equal(await held(),true);
  await assert.rejects(db.query("UPDATE app.legal_holds SET reason='Still active' WHERE tenant_id=$1 AND id=$2",[tenant,legacy]),error=>error.code==='23514');
  await db.query("UPDATE app.legal_holds SET status='released' WHERE tenant_id=$1 AND id=$2",[tenant,legacy]);
  assert.equal(await held(),false);
 }finally{await db.close();}
});

test('runtime migration manifest, private India consent storage and upload linkage match the shipped chain',async()=>{
 const directory=new URL('../database/migrations/',import.meta.url);
 const files=fs.readdirSync(directory).filter(name=>/^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
 const runtime=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
 assert.deepEqual(runtime.migrations,files);
 assert.ok(runtime.installed_tables.includes('admissions_consent_evidence'));
 const db=new PGlite();try{
  assert.equal(await migrate(db,{lock:false}),files.length);
  const tables=(await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='app' AND table_type='BASE TABLE' ORDER BY table_name")).rows;
  assert.deepEqual(tables.map(row=>row.table_name),[...runtime.installed_tables,...runtime.additional_runtime_tables].sort());
  const relation=(await db.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='app.admissions_consent_evidence'::regclass")).rows[0];
  assert.deepEqual(relation,{relrowsecurity:true,relforcerowsecurity:true});
  const source=(await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name='object_uploads' AND column_name='admissions_consent_evidence_id'")).rows;
  assert.equal(source.length,1);
  await db.exec('CREATE ROLE consent_runtime NOSUPERUSER NOBYPASSRLS; GRANT USAGE ON SCHEMA app TO consent_runtime; SET ROLE consent_runtime;');
  await assert.rejects(db.query('SELECT * FROM app.admissions_consent_evidence'),error=>error.code==='42501');
  await db.exec('RESET ROLE');
 }finally{await db.close();}
});
