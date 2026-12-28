import crypto from 'node:crypto';
import {tenantA} from './auth-fixture.mjs';
import {seedGuardianLinks,linkParents} from './guardian-link-fixture.mjs';
import {setupBinding} from './setup-fixture.mjs';
import {grantEvidence} from '../../database/evidence-access.mjs';
import {purposeGrantService} from '../../backend/registry/purpose-grants.mjs';
import {guardianPortalService} from '../../backend/portal/service.mjs';
import {encodeReceipt} from '../../backend/commands/receipts.mjs';
const profile={schema_version:1,profile:'guardian_purpose_grant_v1',required_auth:'mfa',purposes:['academic','attendance'],review_days:7,maximum_days:30};
export async function preparePurposeFixture(f,{guardians=null,student=null}={}){
 const base=await seedGuardianLinks(f,{guardians}),parents=await linkParents(f,base);
 if(student)parents.student_id=student;
 const keys=['guardian_access_grants.grant','guardian_access_grants.revoke','guardian_access_grants.view','guardian_access_grants.view.restricted','guardians.view.account','guardian_links.view','guardian_links.view.personal','students.view','students.view.personal','guardians.view','guardians.view.personal'];
 const binding=await setupBinding(f,{keys,template:'safeguarding_reviewer'});
 const {session}=await f.login();
 return f.admin(async db=>{
  await db.exec('CREATE ROLE purpose_runtime NOSUPERUSER NOBYPASSRLS NOINHERIT');await grantEvidence(db,'purpose_runtime');
  await db.exec('GRANT SELECT ON app.enrolments,app.academic_years,app.sections,app.grades,app.schools,app.school_history TO purpose_runtime');
  await db.query("UPDATE app.sessions SET auth_level='mfa' WHERE user_id=$1",[f.user]); // Isolated trusted MFA fixture only.
  for(const action of ['grant','revoke','view']){
   const cap=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES($1,'F03',$2,false,$3) RETURNING id",['students.guardian_access_grants.'+action,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,base.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);
  }
  const rules={...base.linkRules,entries:base.linkRules.entries.map(e=>e.key==='decision_id'?{...e,text:'D11'}:e.key==='selected_option'?{...e,text:JSON.stringify(profile)}:e)};
  const policy=(await db.query("INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,rules,status,effective_at) VALUES($1,'registry.guardian_purpose',1,'restrictive',$2,'effective',now()-interval '1 day') RETURNING id",[tenantA,rules])).rows[0].id;
  const wf=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id) VALUES($1,'policy_versions','approved',1,$2,$3) RETURNING id",[tenantA,policy,f.user])).rows[0].id;
  await db.query('UPDATE app.policy_versions SET workflow_id=$2 WHERE id=$1',[policy,wf]);await db.query("INSERT INTO app.policy_bindings(tenant_id,policy_version_id,scope_id,effective_from) VALUES($1,$2,$3,now()-interval '1 day')",[tenantA,policy,binding.scope]);
  const manifest={schema_version:1,kind:'manifest',entries:[{key:'scope_id',value_type:'uuid',uuid:binding.scope},...['grant','revoke','view'].flatMap(a=>[{key:'permission',value_type:'text',text:'guardian_access_grants.'+a},{key:'capability',value_type:'text',text:'students.guardian_access_grants.'+a}])]};
  await db.query("INSERT INTO app.service_principals(tenant_id,name,kind,credential_secret_ref,status,scope_manifest) VALUES($1,'Synthetic purpose worker','worker','postgres-role:purpose_runtime','active',$2)",[tenantA,manifest]);
  const user=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Synthetic family account','active','en',1) RETURNING id")).rows[0].id;
  const member=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',now()-interval '2 days',1) RETURNING id",[tenantA,user])).rows[0].id;
  // Pre-existing proof snapshots are test-only prerequisites, not evidence that
  // the upload/invitation/verification owners work end to end. All triggers are
  // restored before executing any purpose command or assertion.
  await db.exec("BEGIN;SET LOCAL session_replication_role='replica'");
  let link,account;
  try{
   const object=(await db.query("INSERT INTO app.objects(tenant_id,storage_key,storage_version,content_type,byte_size,checksum,classification,status,retention_category) VALUES($1,'synthetic-proof','fixture-v1','application/pdf',10,$2,'restricted','clean','school_records') RETURNING id",[tenantA,crypto.randomBytes(32)])).rows[0].id;
   await db.query("INSERT INTO app.object_scan_results(tenant_id,object_id,scanner,scanned_at,result) VALUES($1,$2,'test/1',now(),'clean')",[tenantA,object]);
   link=(await db.query("INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,status,effective_from,authority_evidence_id,verified_by_user_id) VALUES($1,$2,$3,'parent','active','2020-01-01',$4,$5) RETURNING id",[tenantA,parents.student_id,parents.guardian_id,object,base.reviewer])).rows[0].id;
   account=(await db.query("INSERT INTO app.guardian_user_bindings(tenant_id,guardian_id,membership_id,verified_at,status) VALUES($1,$2,$3,now()-interval '1 day','active') RETURNING id",[tenantA,parents.guardian_id,member])).rows[0].id;
   let command;
   for(const [operation,type,id]of [['guardians.bind-account','guardian_user_bindings',account],['guardian_links.activate','guardian_links',link]]){
    const cmd=(await db.query("INSERT INTO app.command_requests(tenant_id,actor_key,operation,key,request_hash,status,result_resource_type,result_resource_id,safe_result,claimed_at,completed_at) VALUES($1,$2,$3,$4,$5,'completed',$6,$7,$8,now(),now()) RETURNING id",[tenantA,base.reviewer,operation,crypto.randomUUID(),crypto.randomBytes(32),type,id,encodeReceipt(type,{id,version:1})])).rows[0].id;if(type==='guardian_user_bindings')command=cmd;
   }
   await db.query('INSERT INTO app.guardian_binding_proofs(tenant_id,guardian_user_binding_id,invitation_id,invitation_version,guardian_version,membership_version,user_version,user_security_version,evidence_object_id,verified_by_user_id,command_id) VALUES($1,$2,$3,1,1,1,1,1,$4,$5,$6)',[tenantA,account,crypto.randomUUID(),object,base.reviewer,command]);
   await db.exec('COMMIT');
  }catch(e){await db.exec('ROLLBACK');throw e;}
  return{...base,...parents,link,account,user,member,session,policy,binding};
 });
}
export function purposeFixtureServices(f,{failOutbox=false}={}){
 const tx=(tenant,work)=>f.admin(async db=>{
  await db.exec('BEGIN ISOLATION LEVEL SERIALIZABLE;SET LOCAL ROLE purpose_runtime');
  try{
   await db.query("SELECT set_config('app.tenant_id',$1,true)",[tenant]);
   const c={query:async(sql,args)=>{if(failOutbox&&sql.startsWith('INSERT INTO app.outbox_events'))throw Error('Isolated outbox failure');try{return await db.query(sql,args);}catch(e){e.message+=' [query: '+sql.slice(0,100)+']';throw e;}}};
   const result=await work(c);await db.exec('COMMIT');return result;
  }catch(e){await db.exec('ROLLBACK');throw e;}
 });
 return{...purposeGrantService({tx,settings:f.settings}),portal:guardianPortalService({tx})};
}
