import {tenantA} from './auth-fixture.mjs';
import crypto from 'node:crypto';
export const setupKeys=['schools','campuses','accounting_entities'].flatMap(t=>['list','view','create','edit'].map(a=>t+'.'+a));
export const schoolCoreKeys=[
 'tenancy.schools.list','tenancy.schools.view','tenancy.schools.create','tenancy.schools.edit',
 'academic-structure.academic_years.activate','academic-structure.academic_years.create','academic-structure.academic_years.edit','academic-structure.academic_years.list','academic-structure.academic_years.view',
 'academic-structure.grades.create','academic-structure.grades.edit','academic-structure.grades.list','academic-structure.grades.view',
 'academic-structure.sections.create','academic-structure.sections.edit','academic-structure.sections.list','academic-structure.sections.view',
 'academic-structure.terms.create','academic-structure.terms.edit','academic-structure.terms.list','academic-structure.terms.view',
 'academic-structure.programmes.create','academic-structure.programmes.edit','academic-structure.programmes.list','academic-structure.programmes.view',
 'students.students.create','students.students.edit','students.students.list','students.students.view',
 'students.guardians.create','students.guardians.edit','students.guardians.list','students.guardians.view',
 'students.guardian_links.create','students.guardian_links.edit','students.guardian_links.list','students.guardian_links.view'
];
/** Seed catalogue entries that migration-backed production databases already contain. */
export async function seedSchoolCoreCatalogue(f){
 await f.admin(async db=>{
  for(const key of schoolCoreKeys){
   const [module,action]=[key.split('.')[0],key.split('.').pop()];
   await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,$2,$3,false,$4) ON CONFLICT (key) DO NOTHING",[key,module,action,{schema_version:1,kind:'manifest',entries:[]}]);
  }
 });
}
export async function assignModuleProfile(f,profile='core'){
 if(!['core','learning','complete'].includes(profile))throw new Error('Unknown synthetic access profile');
 return f.admin(db=>db.query("INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,assigned_by_user_id,command_hash,request_hash) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id) DO UPDATE SET profile_key=EXCLUDED.profile_key,assigned_by_user_id=EXCLUDED.assigned_by_user_id,command_hash=EXCLUDED.command_hash,request_hash=EXCLUDED.request_hash",[tenantA,profile,f.user,crypto.randomBytes(32),crypto.randomBytes(32)]));
}
export async function setupBinding(f,{keys=setupKeys,kind='organisation',school=null,campus=null,entity=null,effect='allow',ceilingKeys=keys,template='owner'}={}){
 return f.admin(async db=>{
  const scope=(await db.query('INSERT INTO app.scope_bindings(tenant_id,kind,school_id,campus_id,entity_id) VALUES ($1,$2,$3,$4,$5) RETURNING id',[tenantA,kind,school,campus,entity])).rows[0].id;
  const ceiling={schema_version:1,kind:'manifest',entries:[...ceilingKeys.map(k=>({key:'permission',value_type:'text',text:k})),{key:'scope_kind',value_type:'text',text:kind}]};
  const role=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES ($1,'Setup fixture '||gen_random_uuid()::text,$3,'active',$2) RETURNING id",[tenantA,ceiling,template])).rows[0].id;
  for(const key of keys)await db.query('INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,$3 FROM app.permissions WHERE key=$4',[tenantA,role,effect,key]);
  const binding=(await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5) RETURNING id",[tenantA,f.member,role,scope,f.user])).rows[0].id;
  return{binding,role,scope};
 });
}
/** Give a synthetic sign-in exactly one school role, independent of the fixture owner's privileges. */
export async function schoolRoleIdentity(f,subject,{template,keys,school}){
 const member=await f.admin(async db=>{
  const user=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ($1,'active','en',1) RETURNING id",[subject])).rows[0].id;
  await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES ($1,$2,$3,now())',[user,f.settings.issuer,subject]);
  return (await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,user])).rows[0].id;
 });
 return setupBinding({...f,member},{template,keys,kind:'school',school});
}
export async function seedSetup(f){
 const binding=await setupBinding(f);
 return f.admin(async db=>{
  const reviewer=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Independent fixture reviewer','active','en',1) RETURNING id")).rows[0].id;
  const membership=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,reviewer])).rows[0].id;
  const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind) VALUES ($1,'organisation') RETURNING id",[tenantA])).rows[0].id;
  const ceiling={schema_version:1,kind:'manifest',entries:[{key:'permission',value_type:'text',text:'policy_versions.approve'},{key:'scope_kind',value_type:'text',text:'organisation'}]};
  const role=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES ($1,'Policy fixture reviewer','owner','active',$2) RETURNING id",[tenantA,ceiling])).rows[0].id;
  await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='policy_versions.approve'",[tenantA,role]);
  await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantA,membership,role,scope,f.user]);
  const rules={schema_version:1,kind:'policy',entries:[{key:'decision_id',value_type:'text',text:'D01'},{key:'selected_option',value_type:'text',text:'metadata_only_v1'},{key:'approver_user_id',value_type:'uuid',uuid:reviewer},{key:'effective_on',value_type:'date',date:'2020-01-01'},{key:'review_on',value_type:'date',date:'2099-01-01'}]};
  const policy=(await db.query("INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,rules,status,effective_at) VALUES ($1,'setup.metadata',1,'restrictive',$2,'effective',now()-interval '1 day') RETURNING id",[tenantA,rules])).rows[0].id;
  const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id,submitted_at,completed_at) VALUES ($1,'policy_versions','approved',1,$2,$3,now()-interval '1 day',now()) RETURNING id",[tenantA,policy,f.user])).rows[0].id;
  await db.query('UPDATE app.policy_versions SET workflow_id=$3 WHERE tenant_id=$1 AND id=$2',[tenantA,policy,workflow]);
  const account=(await db.query("INSERT INTO app.platform_billing_accounts(tenant_id,legal_name,contact_email,currency,status) VALUES ($1,'Fixture account','fixture@example.test','USD','active') RETURNING id",[tenantA])).rows[0].id;
  const plan=(await db.query("INSERT INTO app.plan_versions(key,sequence,name,status,effective_from,terms_version) VALUES ('setup-fixture',1,'Fixture','approved',now()-interval '1 day','fixture-v1') RETURNING id")).rows[0].id;
  const contract=(await db.query("INSERT INTO app.subscription_contracts(tenant_id,billing_account_id,status,starts_on,timezone,terms_version,renewal_rule,accepted_by_user_id,accepted_at) VALUES ($1,$2,'active','2020-01-01','UTC','fixture-v1','manual',$3,now()) RETURNING id",[tenantA,account,f.user])).rows[0].id;
  const item=(await db.query("INSERT INTO app.subscription_items(tenant_id,contract_id,plan_version_id,effective_from,quantity) VALUES ($1,$2,$3,now()-interval '1 day',1) RETURNING id",[tenantA,contract,plan])).rows[0].id;
    for(const key of setupKeys){const cap=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,'F01',$2,false,$3) ON CONFLICT (key) DO UPDATE SET module=EXCLUDED.module,action=EXCLUDED.action,dependency_manifest=EXCLUDED.dependency_manifest RETURNING id",['tenancy.'+key,key.split('.')[1],{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,item,cap,{schema_version:1,kind:'manifest',entries:[]}]);}
  return{...binding,reviewer,membership,policy,workflow,contract,item};
 });
}
