import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {migrate} from '../database/migrate.mjs';
import {grantAccess,grantWorker,grantActivation} from '../database/access.mjs';
const A='10000000-0000-0000-0000-000000000001',B='10000000-0000-0000-0000-000000000002';
const migrationCount=fs.readdirSync('database/migrations').filter(n=>/^\d{4}_.*\.sql$/.test(n)).length;
const studentSql="INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status,birth_date) VALUES ($1,$2,$3,'Fixture student','prospect',$4) RETURNING id";
const guardianSql="INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility,status) VALUES ($1,'Fixture guardian','en','normal','active') RETURNING id";
async function fixture(){
 const db=new PGlite();await migrate(db);await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");const schools={},campuses={},years={},programmes={},grades={};
 for(const tenant of [A,B]){
  await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Fixture','US','UTC','onboarding','US','USD')",[tenant]);
  schools[tenant]=[];campuses[tenant]=[];years[tenant]=[];programmes[tenant]=[];grades[tenant]=[];
  for(let n=0;n<2;n++){
   const school=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Fixture school',$2,'draft','en','UTC') RETURNING id",[tenant,'S'+n])).rows[0].id;schools[tenant].push(school);
   campuses[tenant].push((await db.query("INSERT INTO app.campuses(tenant_id,school_id,name,code,address,timezone,status) VALUES ($1,$2,'Fixture campus',$3,'Fixture address','UTC','active') RETURNING id",[tenant,school,'C'+n])).rows[0].id);
   years[tenant].push((await db.query("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES ($1,$2,$3,'2026-09-01','2027-06-30','draft') RETURNING id",[tenant,school,'2026/27-'+n])).rows[0].id);
   const programme=(await db.query("INSERT INTO app.programmes(tenant_id,school_id,code,name,parallel_allowed,status) VALUES ($1,$2,$3,'Fixture programme',false,'active') RETURNING id",[tenant,school,'P'+n])).rows[0].id;programmes[tenant].push(programme);
   grades[tenant].push((await db.query("INSERT INTO app.grades(tenant_id,school_id,programme_id,code,name,status) VALUES ($1,$2,$3,'G','Fixture grade','active') RETURNING id",[tenant,school,programme])).rows[0].id);
  }
 }
 return{db,schools,campuses,years,programmes,grades};
}
test('Registry placement rejects mismatches and retains immutable published parent identity',async()=>{
 const {db,schools,campuses,years,programmes,grades}=await fixture();try{
  const insert="INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES ($1,$2,$3,$4,$5,'Fixture section',$6,'draft') RETURNING id";
  const base=[A,years[A][0],grades[A][0],programmes[A][0],campuses[A][0],20];
  for(const [index,value] of [[1,years[A][1]],[2,grades[A][1]],[3,programmes[A][1]],[4,campuses[A][1]],[5,-1]]){const bad=[...base];bad[index]=value;await assert.rejects(db.query(insert,bad),e=>e.code==='23514');}
  const foreign=[...base];foreign[2]=grades[B][0];await assert.rejects(db.query(insert,foreign),e=>e.code==='23503');
  const section=(await db.query(insert,base)).rows[0].id;
  await assert.rejects(db.query('UPDATE app.programmes SET school_id=$1 WHERE id=$2',[schools[A][1],programmes[A][0]]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.academic_years SET school_id=$1 WHERE id=$2',[schools[A][1],years[A][0]]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.campuses SET school_id=$1 WHERE id=$2',[schools[A][1],campuses[A][0]]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.sections SET academic_year_id=$1,grade_id=$2,programme_id=$3,campus_id=$4 WHERE id=$5',[years[A][1],grades[A][1],programmes[A][1],campuses[A][1],section]),e=>e.code==='23514');
  assert.equal((await db.query('SELECT programme_id FROM app.sections WHERE id=$1',[section])).rows[0].programme_id,programmes[A][0]);
  await db.query(insert,[A,years[A][1],grades[A][1],programmes[A][1],campuses[A][1],20]);
 }finally{await db.close();}
});
test('Enrolment MVP guard requires coherent parents, year-bounded dates and no overlapping active history',async()=>{
 const {db,schools,campuses,years,programmes,grades}=await fixture();try{
  const section=(await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES ($1,$2,$3,$4,$5,'Enrolment section',1,'draft') RETURNING id",[A,years[A][0],grades[A][0],programmes[A][0],campuses[A][0]])).rows[0].id;
  const student=(await db.query(studentSql,[A,schools[A][0],'ENROLMENT',null])).rows[0].id;
  const insert="INSERT INTO app.enrolments(tenant_id,student_id,school_id,programme_id,academic_year_id,section_id,effective_from,effective_to,status,billable) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)";
  await db.query(insert,[A,student,schools[A][0],programmes[A][0],years[A][0],section,'2026-09-01',null,'active']);
  await assert.rejects(db.query(insert,[A,student,schools[A][1],programmes[A][0],years[A][0],section,'2026-09-01',null,'active']),e=>e.code==='23514');
  await assert.rejects(db.query(insert,[A,student,schools[A][0],programmes[A][0],years[A][0],section,'2026-08-31',null,'draft']),e=>e.code==='23514');
  await assert.rejects(db.query(insert,[A,student,schools[A][0],programmes[A][0],years[A][0],section,'2026-10-01',null,'approved']),e=>e.code==='23514');
  const second=(await db.query(studentSql,[A,schools[A][0],'ENROLMENT-TWO',null])).rows[0].id;
  await assert.rejects(db.query(insert,[A,second,schools[A][0],programmes[A][0],years[A][0],section,'2026-10-01',null,'scheduled']),e=>e.code==='23514');
 }finally{await db.close();}
});
test('Student identity preserves tenant references, finite birth dates, merge shape and acyclic history',async()=>{
 const {db,schools}=await fixture();try{
  const first=(await db.query(studentSql,[A,schools[A][0],'ONE','2014-02-28'])).rows[0].id;
  const second=(await db.query(studentSql,[A,schools[A][0],'TWO',null])).rows[0].id;
  const third=(await db.query(studentSql,[A,schools[A][1],'THREE',null])).rows[0].id;
  await assert.rejects(db.query(studentSql,[A,schools[B][0],'FOREIGN',null]),e=>e.code==='23503');
  await assert.rejects(db.query(studentSql,[A,schools[A][0],'ONE',null]),e=>e.code==='23505');
  for(const date of ['infinity','-infinity','10000-01-01','0001-01-01 BC'])await assert.rejects(db.query(studentSql,[A,schools[A][0],'BAD',date]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.students SET merged_into_id=$1 WHERE id=$2',[second,first]),e=>e.code==='23514');
  await assert.rejects(db.query("UPDATE app.students SET status='merged',merged_into_id=id WHERE id=$1",[first]),e=>e.code==='23514');
  await db.query("UPDATE app.students SET status='merged',merged_into_id=$1 WHERE id=$2",[second,first]);
  await db.query("UPDATE app.students SET status='merged',merged_into_id=$1 WHERE id=$2",[third,second]);
  await assert.rejects(db.query("UPDATE app.students SET status='merged',merged_into_id=$1 WHERE id=$2",[first,third]),e=>e.code==='23514');
  assert.equal((await db.query('SELECT status FROM app.students WHERE id=$1',[third])).rows[0].status,'prospect');
  await assert.rejects(db.query('DELETE FROM app.students WHERE id=$1',[second]),e=>['23503','23001'].includes(e.code));
  await assert.rejects(db.query('UPDATE app.students SET photo_asset_id=$1 WHERE id=$2',[third,first]),e=>e.code==='23514');
  await assert.rejects(db.query("INSERT INTO app.student_aliases(tenant_id,student_id,kind,value,source_connection_id) VALUES ($1,$2,'source_identifier','Fixture source',$3)",[A,first,third]),e=>e.code==='23514');
  await assert.rejects(db.query('UPDATE app.students SET tenant_id=$1 WHERE id=$2',[B,third]),e=>e.code==='23514');
 }finally{await db.close();}
});
test('Guardian/family/contact relations remain distinct, attributed and date bounded',async()=>{
 const {db,schools}=await fixture();try{
  const student=(await db.query(studentSql,[A,schools[A][0],'ONE',null])).rows[0].id;
  const guardian=(await db.query(guardianSql,[A])).rows[0].id,foreign=(await db.query(guardianSql,[B])).rows[0].id;
  const family=(await db.query("INSERT INTO app.families(tenant_id,label,status) VALUES ($1,'Fixture family','active') RETURNING id",[A])).rows[0].id;
  await db.query("INSERT INTO app.family_students(tenant_id,family_id,student_id,effective_from) VALUES ($1,$2,$3,'2026-01-01')",[A,family,student]);
  const link="INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,status,effective_from,effective_to) VALUES ($1,$2,$3,'guardian',$4,$5,$6) RETURNING id";
  await db.query(link,[A,student,guardian,'pending','2026-01-01',null]);
  await assert.rejects(db.query(link,[A,student,foreign,'pending','2026-01-01',null]),e=>e.code==='23503');
  await assert.rejects(db.query(link,[A,student,guardian,'active','2026-01-01',null]),e=>e.code==='23514');
  await assert.rejects(db.query(link,[A,student,guardian,'pending','2026-01-01','2025-12-31']),e=>e.code==='23514');
  await assert.rejects(db.query(link,[A,student,guardian,'pending','2026-01-01','infinity']),e=>e.code==='23514');
  await assert.rejects(db.query("INSERT INTO app.student_contact_authorities(tenant_id,student_id,guardian_id,name,contact_value,purpose,effective_from,effective_to,status) VALUES ($1,$2,$3,'Fixture contact','fixture@example.invalid','pickup','2026-01-01','2026-01-01','pending')",[A,student,guardian]),e=>e.code==='23514');
  await db.query("INSERT INTO app.guardian_contacts(tenant_id,guardian_id,kind,value,channel_allowed,purpose,is_primary) VALUES ($1,$2,'email','fixture@example.invalid',false,'school',true)",[A,guardian]);
  assert.equal((await db.query('SELECT verified_at,channel_allowed FROM app.guardian_contacts WHERE guardian_id=$1',[guardian])).rows[0].verified_at,null);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.tenant_memberships')).rows[0].n,0);
 }finally{await db.close();}
});
test('Registry owner grants stay restricted and tenant-safe; deferred checks retain original tenant at commit',async()=>{
 const {db,schools,grades,programmes,campuses,years}=await fixture();try{
  await db.exec('CREATE ROLE registry_web NOSUPERUSER NOBYPASSRLS; CREATE ROLE registry_worker NOSUPERUSER NOBYPASSRLS');await grantAccess(db,'registry_web');await grantWorker(db,'registry_worker');await grantActivation(db,'registry_worker',{worker:true});
  for(const role of ['registry_web','registry_worker']){
   await db.exec('SET ROLE '+role);
   for(const table of ['students','guardians','guardian_links','guardian_contacts','families','family_students','student_aliases','student_contact_authorities','programmes','grades','sections']){
    if(role==='registry_web'&&['students','student_aliases','guardians','guardian_contacts','programmes','grades','sections'].includes(table))assert.equal((await db.query('SELECT count(*)::int AS n FROM app.'+table)).rows[0].n,0);
    else await assert.rejects(db.query('SELECT * FROM app.'+table),e=>e.code==='42501');
    await assert.rejects(db.query('DELETE FROM app.'+table),e=>e.code==='42501');
   }
   await assert.rejects(db.query('SELECT app.validate_registry_placement()'),e=>e.code==='42501');await db.exec('RESET ROLE');
  }
  await db.exec('CREATE ROLE registry_fixture NOSUPERUSER NOBYPASSRLS; GRANT USAGE ON SCHEMA app TO registry_fixture; GRANT SELECT ON app.students,app.sections TO registry_fixture; GRANT INSERT ON app.sections TO registry_fixture; SET ROLE registry_fixture');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.sections')).rows[0].n,0);
  await db.query('BEGIN');await db.query("SELECT set_config('app.tenant_id',$1,true)",[B]);
  await db.query("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity,status) VALUES ($1,$2,$3,$4,$5,'Fixture section',20,'draft')",[B,years[B][0],grades[B][0],programmes[B][0],campuses[B][1]]);
  await db.query("SELECT set_config('app.tenant_id',$1,true)",[A]);
  await assert.rejects(db.query('COMMIT'),e=>e.code==='23514');await db.query('ROLLBACK');await db.exec('RESET ROLE');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.sections')).rows[0].n,0);
 }finally{await db.close();}
});
test('Later registry migrations upgrade nine-migration activation database without rewriting accepted intent',async()=>{
 const db=new PGlite();try{
  await db.exec('CREATE SCHEMA app_meta;CREATE TABLE app_meta.migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  const directory=new URL('../database/migrations/',import.meta.url),files=fs.readdirSync(directory).filter(n=>/^000[1-9]_.*\.sql$/.test(n)).sort();assert.equal(files.length,9);
  for(const file of files){const sql=fs.readFileSync(new URL(file,directory),'utf8');await db.exec(sql);await db.query('INSERT INTO app_meta.migrations(name,checksum) VALUES ($1,$2)',[file,crypto.createHash('sha256').update(sql).digest('hex')]);}
  await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");
  await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Retained tenant','US','UTC','active','US','USD')",[A]);
  const user=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Fixture actor','active','en',1) RETURNING id")).rows[0].id;
  const member=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active','2026-01-01',1) RETURNING id",[A,user])).rows[0].id;
  const snapshot={schema_version:1,kind:'snapshot',entries:[{key:'actor_membership_id',value_type:'uuid',uuid:member}]};
  const receipt=(await db.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,request_payload,claimed_at,completed_at,safe_result) VALUES ($1,$2,'schools.activate','retained-fixture-key',$3,'completed',$4,clock_timestamp(),clock_timestamp(),$5) RETURNING to_jsonb(command_requests) AS record",[A,member,Buffer.alloc(32,1),snapshot,{schema_version:1,kind:'result',entries:[]}])).rows[0].record;
  assert.equal(await migrate(db),migrationCount);assert.equal(await migrate(db),migrationCount);
  assert.deepEqual((await db.query('SELECT to_jsonb(r) AS record FROM app.command_requests r WHERE id=$1',[receipt.id])).rows[0].record,receipt);
  const runtime=JSON.parse(fs.readFileSync('planning/contracts/access-runtime.json','utf8'));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='app'")).rows[0].n,runtime.installed_tables.length+runtime.additional_runtime_tables.length);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.students')).rows[0].n,0);
 }finally{await db.close();}
});
