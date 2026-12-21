import {tenantA} from './auth-fixture.mjs';
import {seedStudents} from './student-fixture.mjs';
import {setupBinding} from './setup-fixture.mjs';
export const guardianKeys=['guardians.list','guardians.view','guardians.create','guardians.edit','guardians.view.personal','guardian_contacts.view.personal'];
export async function seedGuardians(f,{personal=true,contacts=true,kind='organisation',template='registrar',students=null}={}){
 const base=students||await seedStudents(f);
 const keys=guardianKeys.filter(k=>(personal||k!=='guardians.view.personal')&&(contacts||k!=='guardian_contacts.view.personal'));
 const binding=await setupBinding(f,{keys,kind,school:kind==='school'?base.schools[tenantA][0]:null,template});
 return f.admin(async db=>{
  const profile={schema_version:1,profile:'guardian_collection_v1',contact_kinds:['email','phone','address'],contact_purposes:['communication','emergency'],max_contacts:20};
  const rules={schema_version:1,kind:'policy',entries:[{key:'decision_id',value_type:'text',text:'D11'},{key:'selected_option',value_type:'text',text:JSON.stringify(profile)},{key:'approver_user_id',value_type:'uuid',uuid:base.reviewer},{key:'effective_on',value_type:'date',date:'2020-01-01'},{key:'review_on',value_type:'date',date:'2099-01-01'}]};
  const policy=(await db.query("INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,rules,status,effective_at) VALUES ($1,'registry.guardians',1,'restrictive',$2,'effective',now()-interval '1 day') RETURNING id",[tenantA,rules])).rows[0].id;
  const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id,submitted_at,completed_at) VALUES ($1,'policy_versions','approved',1,$2,$3,now()-interval '1 day',now()) RETURNING id",[tenantA,policy,f.user])).rows[0].id;await db.query('UPDATE app.policy_versions SET workflow_id=$2 WHERE id=$1',[policy,workflow]);
  const scope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind) VALUES ($1,'organisation') RETURNING id",[tenantA])).rows[0].id;await db.query("INSERT INTO app.policy_bindings(tenant_id,policy_version_id,scope_id,effective_from) VALUES ($1,$2,$3,now()-interval '1 day')",[tenantA,policy,scope]);
  for(const action of ['list','view','create','edit']){
   const cap=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,'F03',$2,false,$3) ON CONFLICT (key) DO UPDATE SET module=EXCLUDED.module RETURNING id",['students.guardians.'+action,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,base.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);
  }
  return{...base,...binding,guardianPolicy:policy,guardianRules:rules,guardianProfile:profile};
 });
}
export async function guardianRelation(f,seed,{school=seed.schools[tenantA][0],status='verified',from='2020-01-01',to=null,guardian=null,verifier=seed.reviewer}={}){
 return f.admin(async db=>{
  guardian||=(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility) VALUES ($1,'Linked guardian','en','normal') RETURNING id",[tenantA])).rows[0].id;
  const student=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES ($1,$2,gen_random_uuid()::text,'Relation fixture') RETURNING id",[tenantA,school])).rows[0].id;
  const link=(await db.query('INSERT INTO app.guardian_links(tenant_id,student_id,guardian_id,relationship,status,effective_from,effective_to,verified_by_user_id) VALUES ($1,$2,$3,\'guardian\',$4,$5,$6,$7) RETURNING id',[tenantA,student,guardian,status,from,to,verifier])).rows[0].id;return{guardian,student,link};
 });
}
