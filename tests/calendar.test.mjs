import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../database/migrate.mjs';
import {grantAccess} from '../database/access.mjs';
const A='10000000-0000-0000-0000-000000000001',B='10000000-0000-0000-0000-000000000002';
async function fixture(){
 const db=new PGlite();await migrate(db);
 await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");const schools={},campuses={},entities={};
 for(const tenant of [A,B]){
  await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Fixture','US','UTC','onboarding','US','USD')",[tenant]);
  schools[tenant]=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Fixture school','S','draft','en','UTC') RETURNING id",[tenant])).rows[0].id;
  campuses[tenant]=(await db.query("INSERT INTO app.campuses(tenant_id,school_id,name,code,address,timezone,status) VALUES ($1,$2,'Fixture campus','C','Fixture address','UTC','active') RETURNING id",[tenant,schools[tenant]])).rows[0].id;
  entities[tenant]=(await db.query("INSERT INTO app.accounting_entities(tenant_id,name,currency,country_code,status) VALUES ($1,'Fixture entity','USD','US','active') RETURNING id",[tenant])).rows[0].id;
 }
 return{db,schools,campuses,entities};
}
const yearSql="INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES ($1,$2,$3,$4,$5,'draft') RETURNING id";
const termSql="INSERT INTO app.terms(tenant_id,academic_year_id,name,sequence,starts_on,ends_on,status) VALUES ($1,$2,'Fixture term',$3,$4,$5,'draft') RETURNING id";
test('Calendar SQL enforces term containment in both directions and permits atomic draft shifts',async()=>{
 const {db,schools}=await fixture();try{
  const year=(await db.query(yearSql,[A,schools[A],'2026/27','2026-09-01','2027-06-30'])).rows[0].id;
  const term=(await db.query(termSql,[A,year,1,'2026-09-01','2026-12-31'])).rows[0].id;
  await assert.rejects(db.query(termSql,[A,year,2,'2026-08-31','2026-12-31']),e=>e.code==='23514');
  await assert.rejects(db.query(termSql,[A,year,2,'2027-01-01','2027-07-01']),e=>e.code==='23514');
  await assert.rejects(db.query(termSql,[A,year,0,'2027-01-01','2027-02-01']),e=>e.code==='23514');
  await assert.rejects(db.query(termSql,[A,year,1,'2027-01-01','2027-02-01']),e=>e.code==='23505');
  await assert.rejects(db.query(termSql,[B,year,1,'2026-09-01','2026-12-31']),e=>e.code==='23503');
  await assert.rejects(db.query(yearSql,[A,schools[B],'Foreign','2026-09-01','2027-06-30']),e=>e.code==='23503');
  await assert.rejects(db.query(yearSql,[A,schools[A],'Infinite','2026-09-01','infinity']),e=>e.code==='23514');
  await assert.rejects(db.query("UPDATE app.academic_years SET starts_on='2026-10-01' WHERE tenant_id=$1 AND id=$2",[A,year]),e=>e.code==='23514');
  await db.query('BEGIN');
  await db.query("UPDATE app.terms SET starts_on='2027-09-01',ends_on='2027-12-31',version=version+1 WHERE tenant_id=$1 AND id=$2",[A,term]);
  await db.query("UPDATE app.academic_years SET starts_on='2027-09-01',ends_on='2028-06-30',version=version+1 WHERE tenant_id=$1 AND id=$2",[A,year]);
  await db.query('COMMIT');
  assert.equal((await db.query('SELECT starts_on::text AS date FROM app.terms WHERE id=$1',[term])).rows[0].date,'2027-09-01');
  await db.query('BEGIN');await db.query("UPDATE app.terms SET ends_on='2028-07-01' WHERE tenant_id=$1 AND id=$2",[A,term]);
  await assert.rejects(db.query('COMMIT'),e=>e.code==='23514');await db.query('ROLLBACK');
  assert.equal((await db.query('SELECT ends_on::text AS date FROM app.terms WHERE id=$1',[term])).rows[0].date,'2027-12-31');
 }finally{await db.close();}
});
test('Assignment intervals reject inclusive/open-ended overlap, preserve tenant FKs and support atomic correction',async()=>{
 const {db,campuses,entities}=await fixture();try{
  const insert='INSERT INTO app.campus_accounting_assignments(tenant_id,campus_id,accounting_entity_id,charge_category,effective_from,effective_to) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id';
  const first=(await db.query(insert,[A,campuses[A],entities[A],'tuition','2026-01-01','2026-06-30'])).rows[0].id;
  await assert.rejects(db.query(insert,[A,campuses[A],entities[A],'tuition','2026-06-30','2026-12-31']),e=>e.code==='23514');
  const second=(await db.query(insert,[A,campuses[A],entities[A],'tuition','2026-07-01',null])).rows[0].id;
  await assert.rejects(db.query(insert,[A,campuses[A],entities[A],'tuition','2027-01-01','2027-12-31']),e=>e.code==='23514');
  await db.query(insert,[A,campuses[A],entities[A],'meals','2026-01-01',null]);
  await db.query(insert,[B,campuses[B],entities[B],'tuition','2026-01-01',null]);
  await assert.rejects(db.query(insert,[A,campuses[B],entities[A],'transport','2026-01-01',null]),e=>e.code==='23503');
  await assert.rejects(db.query(insert,[A,campuses[A],entities[B],'transport','2026-01-01',null]),e=>e.code==='23503');
  await assert.rejects(db.query(insert,[A,campuses[A],entities[A],'transport','2026-01-01','infinity']),e=>e.code==='23514');
  await db.query('BEGIN');await db.query("UPDATE app.campus_accounting_assignments SET effective_to='2026-07-15',version=version+1 WHERE id=$1",[first]);await db.query("UPDATE app.campus_accounting_assignments SET effective_from='2026-07-16',version=version+1 WHERE id=$1",[second]);await db.query('COMMIT');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.campus_accounting_assignments')).rows[0].n,4);
 }finally{await db.close();}
});
test('Calendar runtime cannot reassign/status-change rows; deferred checks survive changed RLS context at commit',async()=>{
 const {db,schools}=await fixture();try{
  const year=(await db.query(yearSql,[B,schools[B],'B calendar','2026-09-01','2027-06-30'])).rows[0].id;
  await db.exec('CREATE ROLE calendar_runtime NOSUPERUSER NOBYPASSRLS');await grantAccess(db,'calendar_runtime');await db.exec('SET ROLE calendar_runtime');
  for(const table of ['academic_years','terms','campus_accounting_assignments']){assert.equal((await db.query('SELECT count(*)::int AS n FROM app.'+table)).rows[0].n,0);await assert.rejects(db.query('UPDATE app.'+table+' SET tenant_id=$1',[A]),e=>e.code==='42501');}
  await assert.rejects(db.query("UPDATE app.academic_years SET status='active'"),e=>e.code==='42501');
  await db.exec('RESET ROLE; CREATE ROLE calendar_fixture NOSUPERUSER NOBYPASSRLS; GRANT USAGE ON SCHEMA app TO calendar_fixture; GRANT SELECT ON app.academic_years,app.terms TO calendar_fixture; GRANT UPDATE(version) ON app.academic_years TO calendar_fixture; GRANT INSERT(tenant_id,academic_year_id,name,sequence,starts_on,ends_on,status) ON app.terms TO calendar_fixture; SET ROLE calendar_fixture;');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.academic_years')).rows[0].n,0);
  await db.query('BEGIN');await db.query("SELECT set_config('app.tenant_id',$1,true)",[B]);
  await db.query(termSql,[B,year,1,'2026-08-01','2026-12-01']);
  await db.query("SELECT set_config('app.tenant_id',$1,true)",[A]);
  await assert.rejects(db.query('COMMIT'),e=>e.code==='23514');await db.query('ROLLBACK');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM app.academic_years')).rows[0].n,0);
  await db.exec('RESET ROLE');assert.equal((await db.query('SELECT count(*)::int AS n FROM app.terms')).rows[0].n,0);
 }finally{await db.close();}
});
