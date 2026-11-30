import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import Ajv2020 from 'ajv/dist/2020.js';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
const A='10000000-0000-0000-0000-000000000001',B='10000000-0000-0000-0000-000000000002';
const migrationCount=fs.readdirSync('database/migrations').filter(n=>/^\d{4}_.*\.sql$/.test(n)).length;
const manifest=entries=>({schema_version:1,kind:'manifest',entries}),bool=(key,boolean)=>({key,value_type:'boolean',boolean});
const purposes=manifest([bool('academic',true),bool('communication',true),bool('documents',false)]);
const restrictions=manifest([{key:'review_on',value_type:'date',date:'2099-01-01'},bool('deny_contact',true)]);
const insertGrant="INSERT INTO app.guardian_access_grants(tenant_id,guardian_link_id,membership_id,allowed_purposes,restrictions,access_version,effective_from,effective_to) VALUES ($1,$2,$3,$4,$5,1,clock_timestamp()-interval '1 day',$6) RETURNING id";
async function migrateThroughGuardianAuthority(db){
 await db.exec('CREATE SCHEMA app_meta;CREATE TABLE app_meta.migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
 for(const name of fs.readdirSync('database/migrations').filter(n=>/^00(?:0[1-9]|1[0-3])_.*\.sql$/.test(n)).sort()){
  const sql=fs.readFileSync('database/migrations/'+name,'utf8');
  await db.exec(sql);
  await db.query('INSERT INTO app_meta.migrations(name,checksum) VALUES ($1,$2)',[name,crypto.createHash('sha256').update(sql).digest('hex')]);
 }
}
async function fixture({binding=true,grant=true,old=false}={}){
 const db=new PGlite();
 if(old){
  await db.exec('CREATE SCHEMA app_meta;CREATE TABLE app_meta.migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  for(const name of fs.readdirSync('database/migrations').filter(n=>/^00(?:0[1-9]|1[01])_.*\.sql$/.test(n)).sort()){
   const sql=fs.readFileSync('database/migrations/'+name,'utf8');await db.exec(sql);await db.query('INSERT INTO app_meta.migrations(name,checksum) VALUES ($1,$2)',[name,crypto.createHash('sha256').update(sql).digest('hex')]);
  }
 }else await migrateThroughGuardianAuthority(db);
 await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");
 const users=[];for(let n=0;n<3;n++)users.push((await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Synthetic account','active','en',1) RETURNING id")).rows[0].id);
 const f={db,users,tenants:{}};
 for(const tenant of [A,B]){
  await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Synthetic school group','US','UTC','active','US','USD')",[tenant]);
  const school=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Synthetic school','S','active','en','Europe/Berlin') RETURNING id",[tenant])).rows[0].id;
  const member=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active','2000-01-01',1) RETURNING id",[tenant,users[0]])).rows[0].id;
  const otherMember=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active','2000-01-01',1) RETURNING id",[tenant,users[2]])).rows[0].id;
  const student=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES ($1,$2,'STUDENT','Synthetic student') RETURNING id",[tenant,school])).rows[0].id;
  const otherStudent=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES ($1,$2,'OTHER','Other synthetic student') RETURNING id",[tenant,school])).rows[0].id;
  const guardian=(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility,status) VALUES ($1,'Synthetic guardian','en','normal','active') RETURNING id",[tenant])).rows[0].id;
  const otherGuardian=(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility,status) VALUES ($1,'Other synthetic guardian','en','normal','active') RETURNING id",[tenant])).rows[0].id;
  const link=(await db.query("INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,status,effective_from,verified_by_user_id) VALUES ($1,$2,$3,'guardian','active','2000-01-01',$4) RETURNING id",[tenant,student,guardian,users[1]])).rows[0].id;
  const row={school,member,otherMember,student,otherStudent,guardian,otherGuardian,link};f.tenants[tenant]=row;
  if(binding&&!old)row.binding=(await db.query("INSERT INTO app.guardian_user_bindings(tenant_id,guardian_id,membership_id,verified_at,status) VALUES ($1,$2,$3,clock_timestamp()-interval '2 days','active') RETURNING id",[tenant,guardian,member])).rows[0].id;
  if(grant&&!old)row.grant=(await db.query(insertGrant,[tenant,link,member,purposes,restrictions,null])).rows[0].id;
 }
 return f;
}
async function source(f,{tenant=A,context=tenant,member=f.tenants[tenant].member,student=f.tenants[tenant].student,purpose='academic'}={}){
 await f.db.query('BEGIN');try{await f.db.query("SELECT set_config('app.tenant_id',$1,true)",[context]);return(await f.db.query('SELECT app.guardian_purpose_source($1,$2,$3,$4) AS source',[tenant,member,student,purpose])).rows[0].source;}finally{await f.db.query('ROLLBACK');}
}

test('Guardian purpose/restriction payloads are closed, unique, typed and require true purpose plus dated review',async()=>{
 const db=new PGlite();try{
  await migrate(db);const api=JSON.parse(fs.readFileSync('planning/contracts/openapi.json')).components.schemas;
  const ajv=new Ajv2020({strict:false,validateFormats:false}),p=ajv.compile(api.Payload_guardian_access_grants_allowed_purposes),r=ajv.compile(api.Payload_guardian_access_grants_restrictions);
  assert.equal(p(purposes),true);assert.equal(r(restrictions),true);
  for(const bad of [null,[],{}, {...purposes,extra:true},{...purposes,kind:'policy'},{schema_version:1,entries:purposes.entries,extra:true},manifest([]),manifest([bool('academic',false)]),manifest([bool('wildcard',true)]),manifest([bool('academic',true),bool('academic',false)]),manifest([{key:'academic',value_type:'boolean',secret:true}]),manifest([bool('academic','true')]),manifest([{...bool('academic',true),private_note:'Secret'}])]){
   assert.equal(p(bad),false);assert.equal((await db.query('SELECT app.guardian_rules_valid($1,true) AS valid',[bad])).rows[0].valid,false);
  }
  for(const bad of [manifest([]),manifest([bool('deny_contact',false)]),manifest([...restrictions.entries,restrictions.entries[0]]),manifest([bool('academic',true)]),manifest([{key:'review_on',value_type:'text',text:'2099-01-01'}])]){assert.equal(r(bad),false);assert.equal((await db.query('SELECT app.guardian_rules_valid($1,false) AS valid',[bad])).rows[0].valid,false);}
  for(const date of ['2099-02-30','0000-01-01','infinity','2099-1-1'])assert.equal((await db.query('SELECT app.guardian_rules_valid($1,false) AS valid',[manifest([{key:'review_on',value_type:'date',date}])])).rows[0].valid,false);
 }finally{await db.close();}
});

test('Contacts alone never grant access; tenant FK and exact verified account/link binding precede grant',async()=>{
 const f=await fixture({binding:false,grant:false});try{
  const {db,tenants}=f,a=tenants[A],b=tenants[B];
  await db.query("INSERT INTO app.guardian_contacts(tenant_id,guardian_id,kind,value,verified_at,channel_allowed,purpose,is_primary) VALUES ($1,$2,'email','synthetic@example.test',clock_timestamp(),true,'communication',true)",[A,a.guardian]);
  assert.equal(await source(f),null);
  await assert.rejects(db.query(insertGrant,[A,a.link,a.member,purposes,restrictions,null]),e=>e.code==='23514');
  await assert.rejects(db.query("INSERT INTO app.guardian_user_bindings(tenant_id,guardian_id,membership_id,verified_at,status) VALUES ($1,$2,$3,now(),'active')",[A,b.guardian,a.member]),e=>e.code==='23503');
  a.binding=(await db.query("INSERT INTO app.guardian_user_bindings(tenant_id,guardian_id,membership_id,verified_at,status) VALUES ($1,$2,$3,now()-interval '2 days','active') RETURNING id",[A,a.guardian,a.member])).rows[0].id;
  assert.equal(await source(f),null); // A verified account still needs a reviewed purpose grant.
  await assert.rejects(db.query(insertGrant,[A,a.link,a.otherMember,purposes,restrictions,null]),e=>e.code==='23514');
  await assert.rejects(db.query(insertGrant,[A,b.link,a.member,purposes,restrictions,null]),e=>e.code==='23503');
  a.grant=(await db.query(insertGrant,[A,a.link,a.member,purposes,restrictions,null])).rows[0].id;
  assert.equal((await source(f)).grant_id,a.grant);
  await db.query('UPDATE app.guardian_links SET verified_by_user_id=$1 WHERE id=$2',[f.users[0],a.link]);assert.equal(await source(f),null);
 }finally{await f.db.close();}
});

test('Guardian relationship source requires actual purpose/context and returns IDs/versions without personal payload',async()=>{
 const f=await fixture();try{
  const a=f.tenants[A],result=await source(f);assert.equal(result.guardian_link_id,a.link);assert.equal(result.school_id,a.school);assert.equal(result.access_version,1);
  assert.deepEqual(Object.keys(result).sort(),['access_version','binding_id','binding_version','grant_id','grant_version','guardian_id','guardian_link_id','guardian_link_version','school_id']);
  for(const options of [{context:B},{member:a.otherMember},{student:a.otherStudent},{student:f.tenants[B].student},{purpose:'attendance'},{purpose:'documents'},{purpose:'communication'},{purpose:'wildcard'},{purpose:null}])assert.equal(await source(f,options),null);
  await f.db.query('UPDATE app.guardian_access_grants SET restrictions=$2 WHERE id=$1',[a.grant,manifest([{key:'review_on',value_type:'date',date:'2099-01-01'},bool('deny_academic',true)])]);
  assert.equal(await source(f),null);assert.ok(await source(f,{purpose:'communication'}));
 }finally{await f.db.close();}
});

test('Current parent revocation/review/expiry immediately denies guardian source and fresh verification cannot revive old grants',async()=>{
 const f=await fixture();try{
  const {db}=f,a=f.tenants[A];
  for(const [table,id,from,to]of [['guardian_links',a.link,'active','restricted'],['guardians',a.guardian,'active','ended'],['tenant_memberships',a.member,'active','suspended'],['users',f.users[0],'active','suspended'],['schools',a.school,'active','draft'],['organisations',A,'active','onboarding']]){
   await db.query('UPDATE app.'+table+' SET status=$1 WHERE id=$2',[to,id]);assert.equal(await source(f),null,table);await db.query('UPDATE app.'+table+' SET status=$1 WHERE id=$2',[from,id]);assert.ok(await source(f));
  }
  await db.query("UPDATE app.guardian_access_grants SET effective_to=clock_timestamp()+interval '5 seconds' WHERE id=$1",[a.grant]);assert.equal(await source(f),null);
  await db.query('UPDATE app.guardian_access_grants SET effective_to=NULL WHERE id=$1',[a.grant]);
  const date=(await db.query("SELECT ((clock_timestamp() AT TIME ZONE 'Europe/Berlin')::date)::text AS date")).rows[0].date;
  await db.query('UPDATE app.guardian_access_grants SET restrictions=$2 WHERE id=$1',[a.grant,manifest([{key:'review_on',value_type:'date',date}])]);assert.equal(await source(f),null);
  await db.query('UPDATE app.guardian_access_grants SET restrictions=$2 WHERE id=$1',[a.grant,restrictions]);
  await db.query("UPDATE app.guardian_user_bindings SET status='revoked' WHERE id=$1",[a.binding]);assert.equal(await source(f),null);
  await assert.rejects(db.query("UPDATE app.guardian_user_bindings SET status='active' WHERE id=$1",[a.binding]),e=>e.code==='23514');
  await db.query("UPDATE app.guardian_user_bindings SET status='active',verified_at=clock_timestamp(),version=version+1 WHERE id=$1",[a.binding]);assert.equal(await source(f),null);
  await assert.rejects(db.query("UPDATE app.guardian_user_bindings SET verified_at=clock_timestamp()-interval '2 days' WHERE id=$1",[a.binding]),e=>e.code==='23514');
  await db.query('UPDATE app.guardian_access_grants SET revoked_at=clock_timestamp() WHERE id=$1',[a.grant]);
  await assert.rejects(db.query('UPDATE app.guardian_access_grants SET revoked_at=NULL WHERE id=$1',[a.grant]),e=>e.code==='23514');
 }finally{await f.db.close();}
});

test('Guardian grants retain immutable identities, finite verification/intervals and serialized exclusive overlaps',async()=>{
 const f=await fixture({grant:false});try{
  const {db}=f,a=f.tenants[A];
  for(const value of ['infinity','-infinity','10000-01-01','0001-01-01 BC','2099-01-01'])await assert.rejects(db.query('UPDATE app.guardian_user_bindings SET verified_at=$2 WHERE id=$1',[a.binding,value]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.guardian_user_bindings SET guardian_id=$2 WHERE id=$1',[a.binding,a.otherGuardian]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.guardian_user_bindings SET id=$2 WHERE id=$1',[a.binding,crypto.randomUUID()]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.tenant_memberships SET user_id=$2 WHERE id=$1',[a.member,f.users[1]]),e=>e.code==='23514');
  const end=(await db.query("SELECT (clock_timestamp()+interval '3 days')::text AS stamp")).rows[0].stamp;
  a.grant=(await db.query(insertGrant,[A,a.link,a.member,purposes,restrictions,end])).rows[0].id;
  await assert.rejects(db.query(insertGrant,[A,a.link,a.member,purposes,restrictions,end]),e=>e.code==='23514');
  await db.query('INSERT INTO app.guardian_access_grants(tenant_id,guardian_link_id,membership_id,allowed_purposes,restrictions,access_version,effective_from,effective_to) VALUES ($1,$2,$3,$4,$5,1,$6,$6::timestamptz+interval \'1 day\')',[A,a.link,a.member,purposes,restrictions,end]);
  for(const [column,value]of [['membership_id',a.otherMember],['tenant_id',B],['guardian_link_id',f.tenants[B].link]])await assert.rejects(db.query('UPDATE app.guardian_access_grants SET '+column+'=$2 WHERE id=$1',[a.grant,value]),e=>e.code==='23514');
  for(const value of ['infinity','-infinity','10000-01-01'])await assert.rejects(db.query('UPDATE app.guardian_access_grants SET effective_to=$2 WHERE id=$1',[a.grant,value]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.guardian_access_grants SET access_version=0 WHERE id=$1',[a.grant]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.guardian_links SET student_id=$2 WHERE id=$1',[a.link,a.otherStudent]),e=>e.code==='23514');
  await db.query("UPDATE app.students SET status='merged',merged_into_id=$2 WHERE id=$1",[a.student,a.otherStudent]);assert.equal(await source(f),null);
 }finally{await f.db.close();}
});

test('Guardian link lifetime uses school-local dates and deferred validation uses originating tenant at commit',async()=>{
 const f=await fixture({grant:false});try{
  const {db}=f,a=f.tenants[A];
  await db.query("UPDATE app.schools SET calendar_timezone='Pacific/Kiritimati' WHERE id=$1",[a.school]);
  const days=(await db.query("SELECT (clock_timestamp() AT TIME ZONE 'Pacific/Kiritimati')::date::text AS today, ((clock_timestamp() AT TIME ZONE 'Pacific/Kiritimati')::date+1)::text AS tomorrow")).rows[0];
  await db.query('UPDATE app.guardian_links SET effective_to=$2 WHERE id=$1',[a.link,days.today]);
  await assert.rejects(db.query(insertGrant,[A,a.link,a.member,purposes,restrictions,null]),e=>e.code==='23514');
  const until=(await db.query("SELECT ($1::date::timestamp AT TIME ZONE 'Pacific/Kiritimati')::text AS stamp",[days.tomorrow])).rows[0].stamp;
  a.grant=(await db.query(insertGrant,[A,a.link,a.member,purposes,restrictions,until])).rows[0].id;assert.ok(await source(f));
  await db.query('UPDATE app.guardian_links SET effective_to=$2::date-1 WHERE id=$1',[a.link,days.today]);assert.equal(await source(f),null);
  await db.query('UPDATE app.guardian_links SET effective_to=NULL WHERE id=$1',[a.link]);
  await db.query('BEGIN');await db.query(insertGrant,[A,a.link,a.otherMember,purposes,restrictions,null]);await db.query("SELECT set_config('app.tenant_id',$1,true)",[B]);await assert.rejects(db.query('COMMIT'),e=>e.code==='23514');await db.query('ROLLBACK');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_access_grants WHERE membership_id=$1',[a.otherMember])).rows[0].n,0);
 }finally{await f.db.close();}
});

test('Guardian tables force RLS; web/worker get no new records/helper authority or automatic role assignments',async()=>{
 const f=await fixture();try{
  const {db}=f;
  // This fixture stops at migration 12, before the current identity and worker grant targets exist.
  await db.exec('CREATE ROLE guardian_web NOSUPERUSER NOBYPASSRLS;CREATE ROLE guardian_worker NOSUPERUSER NOBYPASSRLS;GRANT USAGE ON SCHEMA app TO guardian_web,guardian_worker;');
  for(const role of ['guardian_web','guardian_worker']){
   await db.exec('SET ROLE '+role);for(const table of ['guardian_user_bindings','guardian_access_grants'])await assert.rejects(db.query('SELECT * FROM app.'+table),e=>e.code==='42501');
   await assert.rejects(db.query('SELECT app.guardian_purpose_source($1,$2,$3,$4)',[A,f.tenants[A].member,f.tenants[A].student,'academic']),e=>e.code==='42501');await db.exec('RESET ROLE');
  }
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.role_permissions')).rows[0].n,0);
  await db.exec('CREATE ROLE guardian_reader NOSUPERUSER NOBYPASSRLS;GRANT USAGE ON SCHEMA app TO guardian_reader;GRANT SELECT ON app.guardian_user_bindings,app.guardian_access_grants TO guardian_reader;SET ROLE guardian_reader;');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_access_grants')).rows[0].n,0);
  await db.query('BEGIN');await db.query("SELECT set_config('app.tenant_id',$1,true)",[A]);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_access_grants')).rows[0].n,1);await db.query('COMMIT');assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_access_grants')).rows[0].n,0);await db.exec('RESET ROLE');
 }finally{await f.db.close();}
});

test('Eleven-to-twelve upgrade preserves existing guardian data and command receipt exactly, then replays cleanly',async()=>{
 const f=await fixture({old:true,grant:false,binding:false});try{
  const {db}=f,a=f.tenants[A];assert.equal((await db.query('SELECT count(*)::int AS n FROM app_meta.migrations')).rows[0].n,11);
  const before=(await db.query('SELECT to_jsonb(l) AS record FROM app.guardian_links l WHERE id=$1',[a.link])).rows[0].record;
  const stored=(await db.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,claimed_at,completed_at,safe_result) VALUES ($1,$2,'schools.create','legacy-guardian-upgrade-key',$3,'completed',now(),now(),$4) RETURNING to_jsonb(command_requests) AS record",[A,f.users[0],Buffer.alloc(32,1),{id:a.school,version:1}])).rows[0].record;
  assert.equal(await migrate(db),migrationCount);assert.equal(await migrate(db),migrationCount);
  assert.deepEqual((await db.query('SELECT to_jsonb(l) AS record FROM app.guardian_links l WHERE id=$1',[a.link])).rows[0].record,before);
  assert.deepEqual((await db.query('SELECT to_jsonb(c) AS record FROM app.command_requests c WHERE id=$1',[stored.id])).rows[0].record,stored);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_access_grants')).rows[0].n,0);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.guardian_user_bindings')).rows[0].n,0);
 }finally{await f.db.close();}
});
