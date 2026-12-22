import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {seedActivation} from './helpers/activation-fixture.mjs';
import {activationOwners,activationInput} from '../backend/setup/activation.mjs';
import {claimJob,executeJob} from '../backend/jobs/engine.mjs';
import {decodeReceipt} from '../backend/commands/receipts.mjs';
async function request(f,session,table,id,body={reason:'Approved fixture activation'},options={}){return fetch(f.base+'/api/v1/tenants/'+(options.tenant||tenantA)+'/'+table.replaceAll('_','-')+'/'+id+'/commands/activate',{method:'POST',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':options.key||crypto.randomUUID(),'If-Match':options.etag||'"1"'},body:JSON.stringify(body)});}
async function workerCall(f,work,clock){
 await f.db.exec('RESET ROLE;SET ROLE activation_worker');
 const errors=[],pool={connect:async()=>({query:async(sql,args)=>{try{return await f.db.query(clock?sql.replaceAll('clock_timestamp()',"'"+clock+"'::timestamptz"):sql,args);}catch(e){errors.push({code:e.code,message:e.message});throw e;}},release(){}})};
 try{return await work(pool,errors);}finally{await f.db.exec('RESET ROLE;SET ROLE identity_runtime');}
}
test('Activation input accepts school-facing multiline reasons and rejects invalid dates or owner snapshots',()=>{
 assert.equal(activationInput({reason:'Reviewed calendar\nApproved campus'}).reason,'Reviewed calendar\nApproved campus');
 for(const body of [{reason:'Bad\u0000value'},{reason:'Date',effective_on:'2026-02-30'},{reason:'Date',effective_on:'0000-01-01'},{reason:'Bypass',actor_membership_id:crypto.randomUUID()}])assert.throws(()=>activationInput(body),e=>e.code==='VALIDATION_FAILED');
});
test('Ordinary calendar activation needs authority and does not bypass an explicitly bound retired policy',async()=>{
 const f=await fixture();try{
  const s=await seedActivation(f),{session}=await f.login();assert.equal((await request(f,session,'schools',s.school)).status,200);
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='retired' WHERE id=$1",[s.policies.calendar]));
  assert.equal((await request(f,session,'academic_years',s.year)).status,409);
  await f.admin(db=>db.query('DELETE FROM app.policy_bindings WHERE policy_version_id=$1',[s.policies.calendar]));
  const result=await request(f,session,'academic_years',s.year);assert.equal(result.status,200,await result.clone().text());
  await f.admin(async db=>{assert.equal((await db.query('SELECT status FROM app.academic_years WHERE id=$1',[s.year])).rows[0].status,'active');assert.equal((await db.query("SELECT count(*)::int AS n FROM app.audit_records WHERE action='academic_years.activate'")).rows[0].n,1);});
 }finally{await f.close();}
});
test('School/year activation implements authorized effects, exact retry, versions and atomic audit',async()=>{
 const f=await fixture();try{
  const s=await seedActivation(f),{session}=await f.login(),key=crypto.randomUUID();
  assert.equal((await request(f,session,'academic_years',s.year)).status,409);
  const first=await request(f,session,'schools',s.school,undefined,{key});assert.equal(first.status,200,await first.clone().text());const record=await first.json();assert.equal(record.status,'active');assert.equal(record.version,2);
  const replay=await request(f,session,'schools',s.school,undefined,{key});assert.deepEqual(await replay.json(),record);
  const stored=await f.admin(async db=>(await db.query('SELECT * FROM app.command_requests WHERE key=$1',[key])).rows[0]);assert.equal(stored.safe_result.kind,'snapshot');assert.deepEqual(decodeReceipt(stored,'schools',record),record);
  await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[key,record]));assert.deepEqual(await(await request(f,session,'schools',s.school,undefined,{key})).json(),record);
  await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[key,{...record,private_note:'Unrelated secret'}]));
  const corrupt=await request(f,session,'schools',s.school,undefined,{key});assert.equal(corrupt.status,409);assert.equal((await corrupt.text()).includes('Unrelated secret'),false);
  await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[key,stored.safe_result]));
  assert.equal((await request(f,session,'schools',s.school,{reason:'Different request'},{key})).status,409);
  assert.equal((await request(f,session,'academic_years',s.year,undefined,{etag:'"3"'})).status,412);
  const year=await request(f,session,'academic_years',s.year);assert.equal(year.status,200,await year.clone().text());assert.equal((await year.json()).status,'active');
  await f.admin(async db=>{assert.equal((await db.query("SELECT count(*)::int AS n FROM app.audit_records WHERE action LIKE '%.activate'")).rows[0].n,2);assert.equal((await db.query("SELECT count(*)::int AS n FROM app.outbox_events WHERE type LIKE '%.activate.v1'")).rows[0].n,2);});
  assert.equal((await request(f,session,'schools',s.school,{},{})).status,422);
  assert.equal((await request(f,session,'schools',s.school,{reason:'Attempt',request_payload:{}})).status,422);
  assert.equal((await request(f,session,'schools',s.school,undefined,{tenant:tenantB})).status,404);
 }finally{await f.close();}
});
test('Activation requires active accounting, membership and assignment authority without independent approvals',async()=>{
 const f=await fixture();try{
  const s=await seedActivation(f),{session}=await f.login();
  await f.admin(db=>db.query("UPDATE app.accounting_entities SET status='closed' WHERE id=$1",[s.entity]));assert.equal((await request(f,session,'schools',s.school)).status,409);
  await f.admin(db=>db.query("UPDATE app.accounting_entities SET status='active' WHERE id=$1",[s.entity]));
  await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='suspended' WHERE id=$1",[f.member]));assert.equal((await request(f,session,'schools',s.school)).status,404);
  await f.admin(db=>db.query("UPDATE app.tenant_memberships SET status='active' WHERE id=$1",[f.member]));
  await f.admin(db=>db.query("UPDATE app.entitlement_grants SET state='revoked' WHERE capability_id IN(SELECT id FROM app.capability_definitions WHERE key='tenancy.schools.activate')"));assert.equal((await request(f,session,'schools',s.school)).status,404);
  await f.admin(async db=>{assert.equal((await db.query('SELECT status FROM app.schools WHERE id=$1',[s.school])).rows[0].status,'draft');assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,0);});
 }finally{await f.close();}
});
test('Future activation remains draft, executes a pinned due owner job, and rejects stale worker replay',async()=>{
 const f=await fixture();try{
  const s=await seedActivation(f),{session}=await f.login(),key=crypto.randomUUID(),body={reason:'Scheduled fixture activation',effective_on:s.tomorrow};
  const response=await request(f,session,'schools',s.school,body,{key});assert.equal(response.status,200,await response.clone().text());const original=await response.json();assert.equal(original.status,'draft');const jobId=response.headers.get('X-Job-ID');assert.ok(jobId);
  assert.equal((await request(f,session,'schools',s.school,body,{key})).headers.get('X-Job-ID'),jobId);
  const status=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+jobId,{headers:{Cookie:session}});assert.equal(status.status,200,await status.clone().text());const statusBody=await status.json();assert.equal(statusBody.status,'queued');assert.equal(JSON.stringify(statusBody).includes(body.reason),false);
  await workerCall(f,async pool=>assert.equal(await claimJob(pool,s.worker,activationOwners(f.settings)),null));
  // SQL clock fixture advances the worker's queries; production has no clock override.
  await workerCall(f,async(pool,errors)=>{const owners=activationOwners(f.settings),claim=await claimJob(pool,s.worker,owners);assert.equal(claim.id,jobId);assert.deepEqual(await executeJob(pool,s.worker,claim,owners),{status:'completed'},JSON.stringify(errors));await assert.rejects(executeJob(pool,s.worker,claim,owners),e=>e.code==='STALE_CLAIM');},s.tomorrow+'T00:01:00.000Z');
  await f.admin(async db=>{assert.equal((await db.query('SELECT status,version FROM app.schools WHERE id=$1',[s.school])).rows[0].status,'active');assert.equal((await db.query('SELECT status FROM app.job_runs WHERE id=$1',[jobId])).rows[0].status,'completed');});
  const completedReplay=await request(f,session,'schools',s.school,body,{key});assert.equal(completedReplay.status,200);assert.deepEqual(await completedReplay.json(),original);assert.equal(completedReplay.headers.get('X-Job-ID'),jobId);
  await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[key,original]));const legacy=await request(f,session,'schools',s.school,body,{key});assert.deepEqual(await legacy.json(),original);assert.equal(legacy.headers.get('X-Job-ID'),jobId);
 }finally{await f.close();}
});
test('Activation binds clean internal evidence to approved policy and rolls back failed events',async()=>{
 const f=await fixture();try{
  const s=await seedActivation(f),{session}=await f.login();assert.equal((await request(f,session,'schools',s.school)).status,200);
  const object=await f.admin(async db=>{
   const id=(await db.query("INSERT INTO app.objects(tenant_id,storage_key,storage_version,content_type,byte_size,checksum,classification,status,retention_category) VALUES ($1,'fixture-private-evidence','version-one','text/plain',10,$2,'internal','quarantined','school_records') RETURNING id",[tenantA,crypto.randomBytes(32)])).rows[0].id;
   await db.query("UPDATE app.policy_versions SET rules=jsonb_set(rules,'{entries}',(rules->'entries')||$2::jsonb) WHERE id=$1",[s.policies.calendar,JSON.stringify([{key:'evidence_object_id',value_type:'uuid',uuid:id}])]);return id;
  });
  const unscanned=await request(f,session,'academic_years',s.year,{reason:'Evidence verification',evidence_object_id:object});assert.equal(unscanned.status,404,await unscanned.clone().text());
  await f.admin(async db=>{await db.query("INSERT INTO app.object_scan_results(tenant_id,object_id,scanner,scanned_at,result) VALUES ($1,$2,'fixture-scanner',clock_timestamp(),'clean')",[tenantA,object]);await db.query("UPDATE app.objects SET status='clean' WHERE id=$1",[object]);await db.exec("CREATE FUNCTION app.fixture_failed_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture event failure' USING ERRCODE='23514'; END $$;CREATE TRIGGER fixture_failed_event BEFORE INSERT ON app.outbox_events FOR EACH ROW EXECUTE FUNCTION app.fixture_failed_event()");});
  const key=crypto.randomUUID(),body={reason:'Evidence verification',evidence_object_id:object};assert.equal((await request(f,session,'academic_years',s.year,body,{key})).status,422);
  await f.admin(async db=>{assert.equal((await db.query('SELECT status FROM app.academic_years WHERE id=$1',[s.year])).rows[0].status,'draft');assert.equal((await db.query('SELECT count(*)::int AS n FROM app.audit_records')).rows[0].n,1);assert.equal((await db.query('SELECT count(*)::int AS n FROM app.command_requests')).rows[0].n,1);await db.exec('DROP TRIGGER fixture_failed_event ON app.outbox_events');});
  const result=await request(f,session,'academic_years',s.year,body,{key});assert.equal(result.status,200,await result.clone().text());assert.equal((await result.json()).status,'active');
 }finally{await f.close();}
});
test('Scheduled activation rechecks policy and supports guarded retry without exposing private intent',async()=>{
 const f=await fixture();try{
  const s=await seedActivation(f),{session}=await f.login(),body={reason:'Private scheduled fixture reason',effective_on:s.tomorrow};assert.equal((await request(f,session,'schools',s.school)).status,200);
  const queued=await request(f,session,'academic_years',s.year,body);assert.equal(queued.status,200,await queued.clone().text());const id=queued.headers.get('X-Job-ID');
  await f.admin(db=>db.query("UPDATE app.policy_versions SET rules=jsonb_set(rules,'{entries,1,text}',to_jsonb($2::text)) WHERE id=$1",[s.policies.calendar,JSON.stringify({...s.profiles.calendar,minimum_terms:2})]));
  await workerCall(f,async pool=>{const owners=activationOwners(f.settings),claim=await claimJob(pool,s.worker,owners);assert.equal((await executeJob(pool,s.worker,claim,owners)).status,'failed');},s.tomorrow+'T00:01:00.000Z');
  await f.admin(db=>db.query("UPDATE app.policy_versions SET rules=jsonb_set(rules,'{entries,1,text}',to_jsonb($2::text)) WHERE id=$1",[s.policies.calendar,JSON.stringify(s.profiles.calendar)]));
  const status=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id,{headers:{Cookie:session}});assert.equal(status.status,200);assert.equal((await status.json()).status,'failed');
  const retryKey=crypto.randomUUID(),headers={Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':retryKey,'If-Match':status.headers.get('ETag')};
  const retried=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id+'/retry',{method:'POST',headers});assert.equal(retried.status,200,await retried.clone().text());const retryOutcome=await retried.json();assert.equal(retryOutcome.status,'queued');
  const replay=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id+'/retry',{method:'POST',headers});assert.equal(replay.status,200);
  await workerCall(f,async pool=>{const owners=activationOwners(f.settings),claim=await claimJob(pool,s.worker,owners);assert.equal((await executeJob(pool,s.worker,claim,owners)).status,'completed');},s.tomorrow+'T00:02:00.000Z');
  const replayAfterCompletion=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id+'/retry',{method:'POST',headers});assert.equal(replayAfterCompletion.status,200);assert.deepEqual(await replayAfterCompletion.json(),retryOutcome);
  const stored=await f.admin(async db=>(await db.query('SELECT * FROM app.command_requests WHERE key=$1',[retryKey])).rows[0]);assert.equal(stored.safe_result.kind,'snapshot');assert.deepEqual(decodeReceipt(stored,'job_runs',{id,status:'completed'}),retryOutcome);
  await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[retryKey,retryOutcome]));const legacy=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id+'/retry',{method:'POST',headers});assert.equal(legacy.status,200);assert.deepEqual(await legacy.json(),retryOutcome);
  for(const saved of [{...retryOutcome,private_reason:'Unrelated secret'},{...stored.safe_result,entries:[...stored.safe_result.entries,{key:'reason',value_type:'text',text:'Unrelated secret'}]}]){
   await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[retryKey,saved]));const corrupt=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id+'/retry',{method:'POST',headers});assert.equal(corrupt.status,409);assert.equal((await corrupt.text()).includes('Unrelated secret'),false);
  }
  await f.admin(db=>db.query('UPDATE app.command_requests SET safe_result=$2 WHERE key=$1',[retryKey,stored.safe_result]));
  const revoked=await f.admin(async db=>(await db.query("UPDATE app.entitlement_grants SET state='revoked' WHERE capability_id=(SELECT id FROM app.capability_definitions WHERE key='academic-structure.academic_years.activate') RETURNING id")).rows);assert.ok(revoked.length);
  assert.equal((await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id+'/retry',{method:'POST',headers})).status,404);
  assert.equal((await fetch(f.base+'/api/v1/tenants/'+tenantB+'/jobs/'+id,{headers:{Cookie:session}})).status,404);
 }finally{await f.close();}
});
test('Retry cannot requeue a calendar intent after its parent school context changed',async()=>{
 const f=await fixture();try{
  const s=await seedActivation(f),{session}=await f.login();assert.equal((await request(f,session,'schools',s.school)).status,200);
  const queued=await request(f,session,'academic_years',s.year,{reason:'Future calendar',effective_on:s.tomorrow});assert.equal(queued.status,200);const id=queued.headers.get('X-Job-ID');
  await f.admin(db=>db.query("UPDATE app.schools SET name='Changed parent context',version=version+1 WHERE id=$1",[s.school]));
  await workerCall(f,async pool=>{const owners=activationOwners(f.settings),claim=await claimJob(pool,s.worker,owners);assert.equal((await executeJob(pool,s.worker,claim,owners)).status,'failed');},s.tomorrow+'T00:01:00.000Z');
  const status=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id,{headers:{Cookie:session}});assert.equal(status.status,200);
  const retry=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id+'/retry',{method:'POST',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID(),'If-Match':status.headers.get('ETag')}});assert.equal(retry.status,412);
  await f.admin(async db=>{assert.equal((await db.query('SELECT status FROM app.job_runs WHERE id=$1',[id])).rows[0].status,'failed');assert.equal((await db.query('SELECT status FROM app.academic_years WHERE id=$1',[s.year])).rows[0].status,'draft');});
 }finally{await f.close();}
});
test('Calendar retry preserves and accepts the unchanged approved parent context',async()=>{
 const f=await fixture();try{
  const s=await seedActivation(f),{session}=await f.login();assert.equal((await request(f,session,'schools',s.school)).status,200);
  const queued=await request(f,session,'academic_years',s.year,{reason:'Future calendar retry',effective_on:s.tomorrow});assert.equal(queued.status,200);const id=queued.headers.get('X-Job-ID');
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='retired' WHERE id=$1",[s.policies.calendar]));
  await workerCall(f,async pool=>{const owners=activationOwners(f.settings),claim=await claimJob(pool,s.worker,owners);assert.equal((await executeJob(pool,s.worker,claim,owners)).status,'failed');},s.tomorrow+'T00:01:00.000Z');
  await f.admin(db=>db.query("UPDATE app.policy_versions SET status='effective' WHERE id=$1",[s.policies.calendar]));
  const status=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id,{headers:{Cookie:session}});assert.equal(status.status,200);
  const retry=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/jobs/'+id+'/retry',{method:'POST',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':crypto.randomUUID(),'If-Match':status.headers.get('ETag')}});assert.equal(retry.status,200,await retry.clone().text());
  await workerCall(f,async pool=>{const owners=activationOwners(f.settings),claim=await claimJob(pool,s.worker,owners);assert.equal((await executeJob(pool,s.worker,claim,owners)).status,'completed');},s.tomorrow+'T00:02:00.000Z');
  await f.admin(async db=>assert.equal((await db.query('SELECT status FROM app.academic_years WHERE id=$1',[s.year])).rows[0].status,'active'));
 }finally{await f.close();}
});

test('Term activation needs an active year and rejects mixed edits and stale versions',async()=>{
 const f=await fixture();
 try{
  const s=await seedActivation(f);
  const {setupBinding}=await import('./helpers/setup-fixture.mjs');
  await setupBinding(f,{keys:['terms.edit','terms.view'],template:'academic_head'});
  const {session}=await f.login();
  await f.admin(db=>db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,id,now()-interval '1 day','active',$3,1 FROM app.capability_definitions WHERE key IN ('academic-structure.terms.edit','academic-structure.terms.view','academic-structure.terms.list')",[tenantA,s.item,{schema_version:1,kind:'manifest',entries:[]}]));
  const id=await f.admin(async db=>(await db.query('SELECT id FROM app.terms WHERE academic_year_id=$1',[s.year])).rows[0].id);
  /** Exercise the actual versioned edit route with a fresh key for each command. */
  const patch=(body,version=1,key=crypto.randomUUID())=>fetch(f.base+'/api/v1/tenants/'+tenantA+'/terms/'+id,{method:'PATCH',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':key,'If-Match':'"'+version+'"'},body:JSON.stringify(body)});
  assert.equal((await patch({activate:true,name:'changed'})).status,422);
  assert.equal((await patch({activate:true})).status,409);
  assert.equal((await request(f,session,'schools',s.school)).status,200);
  assert.equal((await request(f,session,'academic_years',s.year)).status,200);
  const key=crypto.randomUUID(),response=await patch({activate:true},1,key);
  assert.equal(response.status,200,await response.clone().text());
  assert.equal((await response.json()).status,'active');
  assert.equal((await patch({activate:true},1,key)).status,200);
  assert.equal((await patch({activate:true})).status,412);
  assert.equal((await patch({activate:true},2)).status,409);
 }finally{await f.close();}
});
