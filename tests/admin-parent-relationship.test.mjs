import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {seedGuardianLinks,linkParents} from './helpers/guardian-link-fixture.mjs';
import {browserSetupPrerequisites} from './helpers/browser-setup-prerequisites.mjs';
import {assignModuleProfile} from './helpers/setup-fixture.mjs';

/** Exercise Admin confirmation, scoped Parent reads and immediate revocation in an isolated tenant. */
test('Organisation Admin confirms one issued Parent relationship and revocation closes child access',async()=>{
 const f=await fixture(),seed=await seedGuardianLinks(f),parents=await linkParents(f,seed,{name:'MVP relationship'}),unlinked=await linkParents(f,seed,{name:'Unlinked same school'}),otherSchool=await linkParents(f,seed,{name:'Unlinked other school',school:seed.schools[tenantA][1]});
 try{
  await browserSetupPrerequisites(f);
  await assignModuleProfile(f,'complete');
  await f.admin(async db=>{
   await db.query("UPDATE app.roles SET template_key='owner' WHERE tenant_id=$1 AND id=$2",[tenantA,seed.linkBinding.role]);
   const studentView=(await db.query("SELECT id FROM app.capability_definitions WHERE key='students.students.view'")).rows[0];
   if(studentView)await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES($1,$2,$3,now()-interval '1 day','active',$4,1) ON CONFLICT DO NOTHING",[tenantA,seed.item,studentView.id,{schema_version:1,kind:'manifest',entries:[]}]);
  });
  const admin=(await f.login()).session;
  const create=await fetch(f.base+`/api/v1/tenants/${tenantA}/guardian-links`,{method:'POST',headers:{Cookie:admin,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':'mvp-link-create-key-001'},body:JSON.stringify(parents)});
  assert.equal(create.status,201,await create.clone().text());const created=await create.json(),link=created.record?.id||created.id;
  await f.admin(async db=>{const parentUser=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('MVP Parent','active','en',1) RETURNING id")).rows[0].id;await db.query("INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES($1,'https://fixture.example.test/issuer','mvp-parent-subject',now())",[parentUser]);});
  const parentLogin=await f.login({overrides:{sub:'mvp-parent-subject'}});
  const member=await f.admin(async db=>{
   const user=(await db.query("SELECT user_id FROM app.external_identities WHERE subject='mvp-parent-subject'")).rows[0].user_id;
   const member=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,user])).rows[0].id;
   const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES($1,'school',$2) RETURNING id",[tenantA,seed.schools[tenantA][0]])).rows[0].id;
   const keys=['portal.children','portal.attendance','portal.results','portal.balances'];const ceiling={schema_version:1,kind:'manifest',entries:[...keys.map(k=>({key:'permission',value_type:'text',text:k})),{key:'scope_kind',value_type:'text',text:'school'}]};
   const role=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES($1,'MVP Parent','guardian','active',$2) RETURNING id",[tenantA,ceiling])).rows[0].id;
   await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key=ANY($3::text[])",[tenantA,role,keys]);
   const binding=(await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES($1,$2,$3,$4,now()-interval '1 day',$5) RETURNING id",[tenantA,member,role,scope,f.user])).rows[0].id;
   await db.query('INSERT INTO app.parent_local_account_issues(tenant_id,school_id,guardian_id,membership_id,user_id,issuer_membership_id,role_binding_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[tenantA,seed.schools[tenantA][0],parents.guardian_id,member,user,f.member,binding]);return member;
  });
  const path=f.base+`/api/v1/tenants/${tenantA}/guardian-links/${link}/admin-relationship`;
  const context=await fetch(path,{headers:{Cookie:admin}});assert.equal(context.status,200,await context.clone().text());const options=await context.json();assert.equal(options.candidates.length,1);assert.equal(options.candidates[0].membership_id,member);assert.equal(options.approval,null);
  const children=f.base+`/api/v1/tenants/${tenantA}/portal/children`;
  const before=await fetch(children,{headers:{Cookie:parentLogin.session}});assert.ok([200,404].includes(before.status));if(before.status===200)assert.equal((await before.json()).items.length,0);
  const linkView=await fetch(f.base+`/api/v1/tenants/${tenantA}/guardian-links/${link}`,{headers:{Cookie:admin}});const etag=linkView.headers.get('etag');
  const confirmBody={parent_membership_id:member,confirm:true,reason:'School Admin checked this Parent and Student relationship'};
  const post=(decision,body,version,key,cookie=admin,tenant=tenantA)=>fetch(f.base+`/api/v1/tenants/${tenant}/guardian-links/${link}/admin-relationship/commands/${decision}`,{method:'POST',headers:{Cookie:cookie,Origin:f.settings.webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json','Idempotency-Key':key,'If-Match':version},body:JSON.stringify(body)});
  assert.equal((await post('confirm',{...confirmBody,confirm:false},etag,'mvp-invalid-confirm-001')).status,422);
  assert.equal((await post('confirm',confirmBody,etag,'mvp-parent-denied-001',parentLogin.session)).status,404);
  assert.equal((await post('confirm',confirmBody,etag,'mvp-cross-tenant-001',admin,tenantB)).status,404);
  const confirmed=await post('confirm',confirmBody,etag,'mvp-parent-confirm-001');assert.equal(confirmed.status,200,await confirmed.clone().text());const approval=await confirmed.json();assert.equal(approval.status,'active');assert.equal(approval.student_id,parents.student_id);assert.equal(approval.guardian_id,parents.guardian_id);
  assert.equal((await post('confirm',confirmBody,etag,'mvp-parent-confirm-002')).status,409);
  const visible=await fetch(children,{headers:{Cookie:parentLogin.session}});assert.equal(visible.status,200,await visible.clone().text());assert.deepEqual((await visible.json()).items.map(x=>x.id),[parents.student_id]);
  const portalPath=id=>f.base+`/api/v1/tenants/${tenantA}/portal/child-overview?studentId=${id}`;
  assert.equal((await fetch(portalPath(parents.student_id),{headers:{Cookie:parentLogin.session}})).status,200);
  assert.equal((await fetch(f.base+`/api/v1/tenants/${tenantA}/portal/attendance?studentId=${parents.student_id}`,{headers:{Cookie:parentLogin.session}})).status,200);
  assert.equal((await fetch(f.base+`/api/v1/tenants/${tenantA}/portal/results?studentId=${parents.student_id}`,{headers:{Cookie:parentLogin.session}})).status,200);
  assert.equal((await fetch(portalPath(unlinked.student_id),{headers:{Cookie:parentLogin.session}})).status,404);
  assert.equal((await fetch(portalPath(otherSchool.student_id),{headers:{Cookie:parentLogin.session}})).status,404);
  assert.equal((await fetch(f.base+`/api/v1/tenants/${tenantA}/fee-statements/${unlinked.student_id}`,{headers:{Cookie:parentLogin.session}})).status,404);
  const revoked=await post('revoke',{confirm:true,reason:'Relationship withdrawn'},'"'+approval.version+'"','mvp-parent-revoke-001');assert.equal(revoked.status,200,await revoked.clone().text());assert.equal((await revoked.json()).status,'revoked');
  const after=await fetch(children,{headers:{Cookie:parentLogin.session}});assert.equal(after.status,200);assert.equal((await after.json()).items.length,0);
  assert.equal((await fetch(portalPath(parents.student_id),{headers:{Cookie:parentLogin.session}})).status,404);
  const audit=await f.admin(async db=>(await db.query("SELECT action FROM app.audit_records WHERE tenant_id=$1 AND action IN ('guardian_admin_approvals.confirm','guardian_admin_approvals.revoke') ORDER BY audit_sequence",[tenantA])).rows.map(r=>r.action));assert.deepEqual(audit,['guardian_admin_approvals.confirm','guardian_admin_approvals.revoke']);
 }finally{await f.close();}
});
