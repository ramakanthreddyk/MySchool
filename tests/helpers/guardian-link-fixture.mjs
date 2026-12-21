import {tenantA} from './auth-fixture.mjs';
import {seedGuardians} from './guardian-fixture.mjs';
import {setupBinding} from './setup-fixture.mjs';
export const linkKeys=['guardian_links.list','guardian_links.view','guardian_links.create','guardian_links.edit','guardian_links.view.personal','students.list','students.view','students.view.personal','guardians.list','guardians.view','guardians.view.personal'];
export async function seedGuardianLinks(f,{kind='organisation',keys=linkKeys,template='registrar',guardians=null}={}){
 const base=guardians||await seedGuardians(f,{kind}),binding=await setupBinding(f,{keys,kind,school:kind==='school'?base.schools[tenantA][0]:null,template});
 return f.admin(async db=>{
  const profile={schema_version:1,profile:'guardian_link_collection_v1',school_states:['active'],relationships:['parent','guardian','carer'],max_links_per_student:20};
  const rules={schema_version:1,kind:'policy',entries:[{key:'decision_id',value_type:'text',text:'D05'},{key:'selected_option',value_type:'text',text:JSON.stringify(profile)},{key:'approver_user_id',value_type:'uuid',uuid:base.reviewer},{key:'effective_on',value_type:'date',date:'2020-01-01'},{key:'review_on',value_type:'date',date:'2099-01-01'}]};
  const policy=(await db.query("INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,rules,status,effective_at) VALUES ($1,'registry.guardian_links',1,'restrictive',$2,'effective',now()-interval '1 day') RETURNING id",[tenantA,rules])).rows[0].id;
  const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id,submitted_at,completed_at) VALUES ($1,'policy_versions','approved',1,$2,$3,now()-interval '1 day',now()) RETURNING id",[tenantA,policy,f.user])).rows[0].id;await db.query('UPDATE app.policy_versions SET workflow_id=$2 WHERE id=$1',[policy,workflow]);await db.query("INSERT INTO app.policy_bindings(tenant_id,policy_version_id,scope_id,effective_from) VALUES ($1,$2,$3,now()-interval '1 day')",[tenantA,policy,binding.scope]);
  for(const action of ['list','view','create','edit']){const cap=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,'F03',$2,false,$3) ON CONFLICT (key) DO UPDATE SET module=EXCLUDED.module RETURNING id",['students.guardian_links.'+action,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,base.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);}
  return{...base,linkBinding:binding,linkPolicy:policy,linkRules:rules,linkProfile:profile};
 });
}
export async function linkParents(f,s,{school=s.schools[tenantA][0],guardian=null,name='Link fixture'}={}){
 return f.admin(async db=>{
  guardian||=(await db.query("INSERT INTO app.guardians(tenant_id,legal_name,preferred_language,contact_visibility) VALUES ($1,$2,'en','normal') RETURNING id",[tenantA,name+' guardian'])).rows[0].id;
  const student=(await db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name) VALUES ($1,$2,gen_random_uuid()::text,$3) RETURNING id",[tenantA,school,name+' student'])).rows[0].id;
  return{student_id:student,guardian_id:guardian,relationship:'parent',effective_from:'2020-01-01'};
 });
}
