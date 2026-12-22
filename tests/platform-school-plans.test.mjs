import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fixture,tenantA} from './helpers/auth-fixture.mjs';
import {assignModuleProfile,seedSetup} from './helpers/setup-fixture.mjs';
import {prepareOnboarding} from './helpers/onboarding-fixture.mjs';

const now=()=>Math.floor(Date.now()/1000);

async function platformOnboard(f,session,body,key=crypto.randomUUID()){
 const response=await fetch(f.base+'/api/v1/platform/organisations/onboard',{method:'POST',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 return{status:response.status,data:await response.json(),etag:response.headers.get('ETag')};
}

async function listPlans(f,session){
 const response=await fetch(f.base+'/api/v1/platform/school-plans',{method:'GET',headers:{Cookie:session,'X-Requested-With':'MySchool'}});
 return{status:response.status,data:await response.json(),etag:response.headers.get('ETag')};
}

async function assignPlan(f,session,tenantId,body,version,key=crypto.randomUUID()){
 const response=await fetch(f.base+'/api/v1/platform/organisations/'+tenantId+'/school-plan',{method:'POST',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':key,'If-Match':'"'+version+'"','Content-Type':'application/json'},body:JSON.stringify(body)});
 return{status:response.status,data:await response.json(),etag:response.headers.get('ETag')};
}

async function assignProfile(f,session,tenantId,profileKey='core',version=0,key=crypto.randomUUID()){
 const response=await fetch(f.base+'/api/v1/platform/organisations/'+tenantId+'/access-profile',{method:'POST',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':key,'If-Match':'"'+version+'"','Content-Type':'application/json'},body:JSON.stringify({profile_key:profileKey})});
 return{status:response.status,data:await response.json(),etag:response.headers.get('ETag')};
}

async function createSchool(f,session,tenant,body,key=crypto.randomUUID()){
 const response=await fetch(f.base+'/api/v1/tenants/'+tenant+'/schools',{method:'POST',headers:{Cookie:session,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Idempotency-Key':key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 return{status:response.status,data:await response.json(),etag:response.headers.get('ETag')};
}

async function seedSchoolPolicy(f,tenantId,requestedByUserId){
 await f.admin(async db=>{
  const reviewer=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Plan reviewer','active','en',1) RETURNING id")).rows[0].id;
  const membership=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantId,reviewer])).rows[0].id;
  const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind) VALUES ($1,'organisation') RETURNING id",[tenantId])).rows[0].id;
  const ceiling={schema_version:1,kind:'manifest',entries:[{key:'permission',value_type:'text',text:'policy_versions.approve'},{key:'scope_kind',value_type:'text',text:'organisation'}]};
  const role=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES ($1,'Plan policy reviewer','owner','active',$2) RETURNING id",[tenantId,ceiling])).rows[0].id;
  await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='policy_versions.approve'",[tenantId,role]);
  await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantId,membership,role,scope,requestedByUserId]);
  const rules={schema_version:1,kind:'policy',entries:[{key:'decision_id',value_type:'text',text:'D01'},{key:'selected_option',value_type:'text',text:'metadata_only_v1'},{key:'approver_user_id',value_type:'uuid',uuid:reviewer},{key:'effective_on',value_type:'date',date:'2020-01-01'},{key:'review_on',value_type:'date',date:'2099-01-01'}]};
  const policy=(await db.query("INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,rules,status,effective_at) VALUES ($1,'setup.metadata',1,'restrictive',$2,'effective',now()-interval '1 day') RETURNING id",[tenantId,rules])).rows[0].id;
  const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id,submitted_at,completed_at) VALUES ($1,'policy_versions','approved',1,$2,$3,now()-interval '1 day',now()) RETURNING id",[tenantId,policy,requestedByUserId])).rows[0].id;
  await db.query('UPDATE app.policy_versions SET workflow_id=$3 WHERE tenant_id=$1 AND id=$2',[tenantId,policy,workflow]);
 });
}

test('Platform school-plan assignment enforces two-school limit without changing another organisation entitlements',async()=>{
 const f=await fixture({strongAcrValues:['urn:fixture:strong'],mfaAcrValues:['fixture:mfa']});
 try{
  await seedSetup(f);
  await assignModuleProfile(f,'core');
  const prep=await prepareOnboarding(f,{reference:'plan-assignment-review',subject:'plan-owner-subject'});
  const operator=(await f.login({overrides:{acr:'urn:fixture:strong',auth_time:now()}})).session;

  const onboard=await platformOnboard(f,operator,prep.body,'plan-onboard-key-001');
  assert.equal(onboard.status,200,JSON.stringify(onboard.data));
  const targetTenant=onboard.data.tenant_id;
    const profile=await assignProfile(f,operator,targetTenant,'core',0,'plan-profile-key-001');
    assert.equal(profile.status,200,JSON.stringify(profile.data));
  await seedSchoolPolicy(f,targetTenant,f.user);
  // Default onboarding must work using the migrated catalogue alone.
  const currency=await f.admin(db=>db.query("SELECT minor_units FROM app.currencies WHERE code='INR' AND active"));
  assert.equal(currency.rows[0]?.minor_units,2);

  await f.admin(db=>db.query("UPDATE app.sessions SET issued_at=now()-interval '11 minutes' WHERE token_hash=sha256(convert_to($1,'UTF8'))",[operator.split('=')[1]]));
  const listed=await listPlans(f,operator);
  assert.equal(listed.status,200,JSON.stringify(listed.data));
  const schoolCore=listed.data.plans.find(plan=>plan.key==='school-core');
  assert.ok(schoolCore);
  const targetRow=listed.data.organisations.find(org=>org.tenant_id===targetTenant);
  assert.ok(targetRow);

  const freshOperator=(await f.login({overrides:{acr:'urn:fixture:strong',auth_time:now()}})).session;
  const assign=await assignPlan(f,freshOperator,targetTenant,{plan_version_id:schoolCore.id,school_limit:2},targetRow.assignment_version??0,'plan-assign-key-001');
  assert.equal(assign.status,200,JSON.stringify(assign.data));
  assert.equal(assign.data.school_limit,2);
  const provisioned=await f.admin(async db=>({
   grants:(await db.query("SELECT d.key FROM app.entitlement_grants g JOIN app.capability_definitions d ON d.id=g.capability_id WHERE g.tenant_id=$1 AND g.state='active'",[targetTenant])).rows.map(row=>row.key),
   owner:(await db.query("SELECT p.key FROM app.roles r JOIN app.role_permissions rp ON rp.tenant_id=r.tenant_id AND rp.role_id=r.id JOIN app.permissions p ON p.id=rp.permission_id WHERE r.tenant_id=$1 AND r.name='Initial bounded owner' AND rp.effect='allow'",[targetTenant])).rows.map(row=>row.key),
   teacher:(await db.query("SELECT permission_ceiling FROM app.roles WHERE tenant_id=$1 AND name='School Teacher' AND template_key='teacher'",[targetTenant])).rows
  }));
  for(const key of ['tenancy.schools.activate','tenancy.campuses.create','academic-structure.academic_years.activate','academic-structure.subjects.create','students.enrolments.apply','attendance.attendance_sessions.submit','assessment.assessments.enter-results'])assert.ok(provisioned.grants.includes(key),key);
  for(const key of ['schools.activate','academic_years.activate','subjects.create','enrolments.apply','attendance_sessions.generate','assessments.create','guardians.view.personal','guardian_links.view.personal'])assert.ok(provisioned.owner.includes(key),key);
  assert.ok(!provisioned.owner.includes('fee_items.create'),'core profile must not provision financial write permission');
  assert.equal(provisioned.teacher.length,1);assert.ok(provisioned.teacher[0].permission_ceiling.entries.some(e=>e.key==='scope_kind'&&e.text==='school'));

  const complete=await assignProfile(f,freshOperator,targetTenant,'complete',1,'plan-complete-profile-001');
  assert.equal(complete.status,200,JSON.stringify(complete.data));
  const reconcile=await assignPlan(f,freshOperator,targetTenant,{plan_version_id:schoolCore.id,school_limit:2},assign.data.assignment_version,'plan-reconcile-key-001');
  assert.equal(reconcile.status,200,JSON.stringify(reconcile.data));
  for(const key of ['guardians.list','guardians.view','guardian_links.list','guardian_links.view','guardians.create','guardians.edit','guardian_links.create','guardian_links.edit','notices.create'])assert.ok(!provisioned.owner.includes(key),'core profile retains previous guardian boundaries');
  const completeProvisioned=await f.admin(async db=>({
   grants:(await db.query("SELECT d.key FROM app.entitlement_grants g JOIN app.capability_definitions d ON d.id=g.capability_id WHERE g.tenant_id=$1 AND g.state='active'",[targetTenant])).rows.map(row=>row.key),
   owner:(await db.query("SELECT p.key FROM app.roles r JOIN app.role_permissions rp ON rp.tenant_id=r.tenant_id AND rp.role_id=r.id JOIN app.permissions p ON p.id=rp.permission_id WHERE r.tenant_id=$1 AND r.name='Initial bounded owner' AND rp.effect='allow'",[targetTenant])).rows.map(row=>row.key),
   finance:(await db.query("SELECT p.key FROM app.roles r JOIN app.role_permissions rp ON rp.tenant_id=r.tenant_id AND rp.role_id=r.id JOIN app.permissions p ON p.id=rp.permission_id WHERE r.tenant_id=$1 AND r.name='School Finance Admin' AND r.template_key='finance_admin' AND rp.effect='allow'",[targetTenant])).rows.map(row=>row.key),
   parent:(await db.query("SELECT permission_ceiling FROM app.roles WHERE tenant_id=$1 AND name='School Parent' AND template_key='guardian'",[targetTenant])).rows
  }));
  for(const key of ['guardians.list','guardians.view','guardian_links.list','guardian_links.view','guardians.create','guardians.edit','guardian_links.create','guardian_links.edit','notices.create'])assert.ok(completeProvisioned.owner.includes(key),key);
  for(const key of ['assessment.assessments.review','assessment.assessments.publish','fees.fee_items.create','fees.fee_assignments.create','payments.fee_payments.record'])assert.ok(completeProvisioned.grants.includes(key),key);
  for(const key of ['fee_items.create','fee_assignments.create','fee_payments.record'])assert.ok(completeProvisioned.finance.includes(key),key);
  for(const key of ['fee_items.create','fee_assignments.create','fee_payments.record'])assert.ok(!completeProvisioned.owner.includes(key),key);
  assert.equal(completeProvisioned.parent.length,1);assert.ok(completeProvisioned.parent[0].permission_ceiling.entries.some(e=>e.key==='scope_kind'&&e.text==='school'));

  const owner=(await f.login({overrides:{sub:'plan-owner-subject',acr:'fixture:mfa',auth_time:now()}})).session;
  const baseSchool={name:'Assigned plan school',primary_language:'en',calendar_timezone:'UTC'};
  const first=await createSchool(f,owner,targetTenant,{...baseSchool,code:'PA1',name:'Assigned School A'});
  const second=await createSchool(f,owner,targetTenant,{...baseSchool,code:'PA2',name:'Assigned School B'});
  const third=await createSchool(f,owner,targetTenant,{...baseSchool,code:'PA3',name:'Assigned School C'});
  assert.equal(first.status,201,JSON.stringify(first.data));
  assert.equal(second.status,201,JSON.stringify(second.data));
  assert.equal(third.status,409,JSON.stringify(third.data));
  assert.equal(third.data.code,'CAPACITY_EXCEEDED');

  const orgAdmin=(await f.login({overrides:{acr:'fixture:mfa',auth_time:now()}})).session;
  const a1=await createSchool(f,orgAdmin,tenantA,{...baseSchool,code:'UA1',name:'Unaffected School 1'});
  const a2=await createSchool(f,orgAdmin,tenantA,{...baseSchool,code:'UA2',name:'Unaffected School 2'});
  const a3=await createSchool(f,orgAdmin,tenantA,{...baseSchool,code:'UA3',name:'Unaffected School 3'});
  assert.equal(a1.status,201,JSON.stringify(a1.data));
  assert.equal(a2.status,201,JSON.stringify(a2.data));
  assert.equal(a3.status,201,JSON.stringify(a3.data));

  const after=await listPlans(f,operator);
  const afterTarget=after.data.organisations.find(org=>org.tenant_id===targetTenant);
  assert.equal(afterTarget.school_limit,2);
  assert.equal(afterTarget.used_school_count,2);
  assert.equal(afterTarget.plan_version_id,schoolCore.id);
 }finally{await f.close();}
});

test('School setup provisioning emits all nine calendar capabilities with the API module',async()=>{
 const {ensureSetupCapabilityDefinitions}=await import('../scripts/provisioning-store.mjs');
 const {readySetupGrants}=await import('../backend/setup/capabilities.mjs');
 const entries=[];
 const empty={schema_version:1,kind:'manifest',entries:[]};
 await ensureSetupCapabilityDefinitions({query:async(sql,values)=>{
  if(sql.startsWith('INSERT INTO app.capability_definitions')){
   const [key,module,action,manifest]=values;
   if(/^academic-structure\.(academic_years|terms)\./.test(key))
    entries.push({key,module,action,dependency_manifest:JSON.parse(manifest),limits:empty});
  }
  return{rows:[]};
 }});
 assert.equal(entries.length,9);
 assert.equal(readySetupGrants(entries).length,9);
 assert.ok(entries.every(entry=>entry.module==='F04'));
});
