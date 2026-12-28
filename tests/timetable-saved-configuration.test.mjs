import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fixture,tenantA} from './helpers/auth-fixture.mjs';
import {prepareEnrolment} from './helpers/enrolment-fixture.mjs';
import {setupBinding} from './helpers/setup-fixture.mjs';
import {phase1Actions,capabilityKey} from '../backend/setup/catalogue.mjs';

/** Use one isolated signed session for every configuration and generator HTTP request. */
function schoolRequest(f,cookie){
 return async(path,{body,key=crypto.randomUUID(),version}={})=>{
  const response=await fetch(f.base+`/api/v1/tenants/${tenantA}/${path}`,{
   method:body===undefined?'GET':'POST',
   headers:{Cookie:cookie,...(body===undefined?{}:{Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':key}),...(version===undefined?{}:{'If-Match':'"'+version+'"'})},
   ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  return{status:response.status,data:await response.json()};
 };
}

/** Seed one active section, subject and teacher assignment inside the disposable auth fixture. */
async function savedFixture(f){
 const seed=await prepareEnrolment(f);
 await setupBinding(f,{template:'academic_head',keys:['assessments.list','assessments.view','assessments.create'],kind:'school',school:seed.school});
 await setupBinding(f,{template:'attendance_admin',keys:['attendance_sessions.list','attendance_sessions.view','attendance_sessions.generate'],kind:'school',school:seed.school});
 await setupBinding(f,{template:'teacher',keys:[],kind:'school',school:seed.school});
 return f.admin(async db=>{
  const keys=Object.entries(phase1Actions).flatMap(([table,actions])=>actions.map(action=>capabilityKey(table,action)));
  await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,now()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key=ANY($4)",[tenantA,seed.item,{schema_version:1,kind:'manifest',entries:[]},keys]);
  const profile=(await db.query("INSERT INTO app.staff_profiles(tenant_id,legal_name,staff_reference,status) VALUES($1,'Saved timetable teacher','SAVED-TEACHER','active') RETURNING id",[tenantA])).rows[0].id;
  const binding=(await db.query("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES($1,$2,$3,clock_timestamp(),'active') RETURNING id",[tenantA,profile,f.member])).rows[0].id;
  const subject=(await db.query("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES($1,$2,'SAVED-MATH','Mathematics','active') RETURNING id",[tenantA,seed.school])).rows[0].id;
  const assignment=(await db.query("INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id) VALUES($1,$2,$3,$4,$5,$6,current_date-10,$7) RETURNING id",[tenantA,seed.school,binding,seed.year,seed.section,subject,f.member])).rows[0].id;
  return{...seed,assignment};
 });
}

/** Count retained command and active slot rows without relying on a second login. */
async function savedCounts(f){
 return f.admin(async db=>{
  const slots=(await db.query("SELECT count(*)::int AS n FROM app.teacher_timetable_slots WHERE tenant_id=$1 AND status='active'",[tenantA])).rows[0].n;
  const commands=(await db.query("SELECT count(*)::int AS n FROM app.command_requests WHERE tenant_id=$1 AND operation='timetable-generation.commit'",[tenantA])).rows[0].n;
  return{slots,commands};
 });
}

/** Detect preview or rejected-commit writes to commands, audit, events or timetable rows. */
async function writeFootprint(f){
 return f.admin(async db=>{
  const tables=['app.command_requests','app.audit_records','app.outbox_events','app.teacher_timetable_slots'];
  const counts={};
  for(const table of tables)counts[table]=Number((await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE tenant_id=$1`,[tenantA])).rows[0].n);
  return counts;
 });
}

test('Saved timetable configuration allocates, commits and replays without changing existing slots',async()=>{
 const f=await fixture();
 try{
  const seed=await savedFixture(f),session=(await f.login()).session,request=schoolRequest(f,session);
  assert.ok(session,'one isolated authentication session is required');
  const configPath=`timetable-configuration?schoolId=${seed.school}`;
  const before=await request(configPath);
  assert.equal(before.status,200,JSON.stringify(before.data));
  const section=before.data.sections.find(item=>item.section_id===seed.section);
  const requirement=before.data.requirements.find(item=>item.assignment_id===seed.assignment);
  assert.equal(section.settings,null);
  assert.equal(requirement.lessons_per_week,null);
  const settings={weekdays:[6],day_start:480,period_minutes:45,period_count:4,break_periods:[]};
  const saveBody={school_id:seed.school,sections:[{section_id:seed.section,version:section.version,settings}],requirements:[{assignment_id:seed.assignment,version:requirement.version,lessons_per_week:2,block_periods:1}]};
  const saved=await request('timetable-configuration/commands/save',{body:saveBody});
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  assert.equal(saved.data.sections_saved,1);
  assert.equal(saved.data.requirements_saved,1);
  const loaded=await request(configPath);
  assert.equal(loaded.status,200,JSON.stringify(loaded.data));
  assert.deepEqual(loaded.data.sections.find(item=>item.section_id===seed.section).settings,settings);
  assert.equal(loaded.data.requirements.find(item=>item.assignment_id===seed.assignment).lessons_per_week,2);

  const baseline=await savedCounts(f);
  assert.deepEqual(baseline,{slots:0,commands:0});
  const beforePreview=await writeFootprint(f);
  const previewBody={school_id:seed.school};
  const preview=await request('timetable-generation/commands/preview',{body:previewBody});
  assert.equal(preview.status,200,JSON.stringify(preview.data));
  assert.equal(preview.data.valid,true,JSON.stringify(preview.data));
  assert.equal(preview.data.placed.length,2,'saved requirements must allocate real lessons');
  assert.deepEqual(await savedCounts(f),baseline,'preview must write neither slots nor generation commands');
  assert.deepEqual(await writeFootprint(f),beforePreview,'preview must not write commands, audit, events or slots');

  const wrong=await request('timetable-generation/commands/commit',{body:{school_id:seed.school,plan_digest:'0'.repeat(64)}});
  assert.equal(wrong.status,409,JSON.stringify(wrong.data));
  assert.deepEqual(await savedCounts(f),baseline);
  assert.deepEqual(await writeFootprint(f),beforePreview);

  const current=await request(configPath);
  const changed={...settings,break_periods:[3]};
  const resaved=await request('timetable-configuration/commands/save',{body:{school_id:seed.school,sections:[{section_id:seed.section,version:current.data.sections.find(item=>item.section_id===seed.section).version,settings:changed}],requirements:[]}});
  assert.equal(resaved.status,200,JSON.stringify(resaved.data));
  const refreshed=await request('timetable-generation/commands/preview',{body:previewBody});
  assert.equal(refreshed.status,200,JSON.stringify(refreshed.data));
  assert.deepEqual(refreshed.data.placed,preview.data.placed,'unused break must not move allocated lessons');
  assert.notEqual(refreshed.data.digest,preview.data.digest,'saved settings must change the digest');
  const beforeStale=await writeFootprint(f);
  const stale=await request('timetable-generation/commands/commit',{body:{school_id:seed.school,plan_digest:preview.data.digest}});
  assert.equal(stale.status,409,JSON.stringify(stale.data));
  assert.deepEqual(await savedCounts(f),baseline);
  assert.deepEqual(await writeFootprint(f),beforeStale);

  const commitBody={school_id:seed.school,plan_digest:refreshed.data.digest},commitKey=crypto.randomUUID();
  const committed=await request('timetable-generation/commands/commit',{body:commitBody,key:commitKey});
  assert.equal(committed.status,200,JSON.stringify(committed.data));
  assert.equal(committed.data.created,2);
  assert.equal(committed.data.slots.length,2);
  assert.deepEqual(await savedCounts(f),{slots:2,commands:1});
  const replay=await request('timetable-generation/commands/commit',{body:commitBody,key:commitKey});
  assert.equal(replay.status,200,JSON.stringify(replay.data));
  assert.deepEqual(replay.data,committed.data);
  assert.deepEqual(await savedCounts(f),{slots:2,commands:1});

  for(const slot of committed.data.slots){
   const cancelled=await request(`timetable-slots/${slot.id}/commands/cancel`,{body:{},version:1});
   assert.equal(cancelled.status,200,JSON.stringify(cancelled.data));
  }
  assert.deepEqual(await savedCounts(f),{slots:0,commands:1});
  const ended=await request(`teaching-assignments/${seed.assignment}/commands/end`,{body:{},version:1});
  assert.equal(ended.status,200,JSON.stringify(ended.data));
  await f.admin(db=>db.query("UPDATE app.sections SET status='closed' WHERE tenant_id=$1 AND id=$2 AND status='active'",[tenantA,seed.section]));
  const retired=await f.admin(db=>db.query('SELECT status FROM app.sections WHERE tenant_id=$1 AND id=$2',[tenantA,seed.section]));
  assert.equal(retired.rows[0].status,'closed');
 }finally{await f.close();}
});

test('Manual timetable move cancels and replaces atomically, rejects conflicts and replays once',async()=>{
 const f=await fixture();
 try{
  const seed=await savedFixture(f),session=(await f.login()).session,request=schoolRequest(f,session);
  const config=await request(`timetable-configuration?schoolId=${seed.school}`);
  assert.equal(config.status,200);
  const section=config.data.sections.find(item=>item.section_id===seed.section);
  const settings={weekdays:[6],day_start:480,period_minutes:45,period_count:4,break_periods:[]};
  const saved=await request('timetable-configuration/commands/save',{body:{school_id:seed.school,sections:[{section_id:seed.section,version:section.version,settings}],requirements:[]}});
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  const first=await request('timetable-slots',{body:{assignment_id:seed.assignment,weekday:6,start_minute:480,end_minute:525}});
  const second=await request('timetable-slots',{body:{assignment_id:seed.assignment,weekday:6,start_minute:570,end_minute:615}});
  assert.equal(first.status,201,JSON.stringify(first.data));assert.equal(second.status,201,JSON.stringify(second.data));
  const key=crypto.randomUUID(),body={weekday:6,start_minute:525,end_minute:570};
  const moved=await request(`timetable-slots/${first.data.id}/commands/move`,{body,key,version:first.data.version});
  assert.equal(moved.status,200,JSON.stringify(moved.data));
  assert.notEqual(moved.data.id,first.data.id);
  const replay=await request(`timetable-slots/${first.data.id}/commands/move`,{body,key,version:first.data.version});
  assert.equal(replay.status,200,JSON.stringify(replay.data));assert.deepEqual(replay.data,moved.data);
  const conflict=await request(`timetable-slots/${moved.data.id}/commands/move`,{body:{weekday:6,start_minute:570,end_minute:615},version:moved.data.version});
  assert.equal(conflict.status,409,JSON.stringify(conflict.data));
  const refreshed=await request(`timetable-configuration?schoolId=${seed.school}`);
  const availability=await request('timetable-configuration/commands/save',{body:{school_id:seed.school,sections:[],requirements:[],availability:[{staff_binding_id:refreshed.data.requirements.find(item=>item.assignment_id===seed.assignment).staff_binding_id,weekday:6,start_minute:480,end_minute:570}],availability_digest:refreshed.data.availability_digest}});
  assert.equal(availability.status,200,JSON.stringify(availability.data));
  const unavailable=await request(`timetable-slots/${moved.data.id}/commands/move`,{body:{weekday:6,start_minute:615,end_minute:660},version:moved.data.version});
  assert.equal(unavailable.status,409,JSON.stringify(unavailable.data));
  const afterAvailability=await request(`timetable-configuration?schoolId=${seed.school}`);
  const updatedSection=afterAvailability.data.sections.find(item=>item.section_id===seed.section);
  const withBreak=await request('timetable-configuration/commands/save',{body:{school_id:seed.school,sections:[{section_id:seed.section,version:updatedSection.version,settings:{...settings,break_periods:[3]}}],requirements:[]}});
  assert.equal(withBreak.status,200,JSON.stringify(withBreak.data));
  const breakMove=await request(`timetable-slots/${moved.data.id}/commands/move`,{body:{weekday:6,start_minute:615,end_minute:660},version:moved.data.version});
  assert.equal(breakMove.status,422,JSON.stringify(breakMove.data));
  const rows=await f.admin(db=>db.query('SELECT id,status,start_minute FROM app.teacher_timetable_slots WHERE tenant_id=$1 AND assignment_id=$2 ORDER BY start_minute,id',[tenantA,seed.assignment]));
  assert.equal(rows.rows.length,3,'historical slot remains');
  assert.equal(rows.rows.find(row=>row.id===first.data.id).status,'cancelled');
  assert.equal(rows.rows.find(row=>row.id===moved.data.id).status,'active','failed move rolls back cancellation');
  assert.equal(rows.rows.filter(row=>row.status==='active').length,2,'replay makes no duplicate');
  const endPath=`teaching-assignments/${seed.assignment}/commands/end`;
  const closeWith=(ids,version=1,key=crypto.randomUUID())=>request(endPath,{body:{active_slot_ids:ids},version,key});
  const ids=[moved.data.id,second.data.id];
  assert.equal((await closeWith([first.data.id,second.data.id])).status,412,'moved lesson invalidates review even when count is unchanged');
  assert.equal((await closeWith([second.data.id,second.data.id])).status,422);
  assert.equal((await closeWith([],1)).status,412);
  assert.equal((await request(endPath,{body:{},version:1})).status,412,'a missing review cannot cancel active lessons');
  assert.equal((await closeWith(ids,2)).status,412,'assignment version must still match');
  assert.equal((await savedCounts(f)).slots,2);
  const endKey=crypto.randomUUID();
  const ended=await closeWith(ids,1,endKey);
  assert.equal(ended.status,200,JSON.stringify(ended.data));
  const repeated=await closeWith([...ids].reverse(),1,endKey);
  assert.equal(repeated.status,200);
  assert.deepEqual(repeated.data,ended.data);
  assert.equal((await closeWith(ids)).status,412,'a second editor cannot close the same assignment');
  await f.admin(db=>db.query("UPDATE app.sections SET status='closed' WHERE tenant_id=$1 AND id=$2 AND status='active'",[tenantA,seed.section]));
  assert.equal((await savedCounts(f)).slots,0);
 }finally{await f.close();}
});
