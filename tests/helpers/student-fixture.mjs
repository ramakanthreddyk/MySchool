import {tenantA,tenantB} from './auth-fixture.mjs';
import {seedSetup,setupBinding,assignModuleProfile} from './setup-fixture.mjs';
export const studentKeys=['students.list','students.view','students.create','students.edit','students.view.personal'];
export async function seedStudents(f,{personal=true,setup=null,schools={}}={}){
 const base=setup||await seedSetup(f);
 await assignModuleProfile(f,'core');
 await f.admin(async db=>{
  for(const [tenant,code,name] of [[tenantA,'S1','Registry school'],[tenantA,'S2','Other school'],[tenantB,'S1','Foreign school']]){
   if((schools[tenant]?.length??0)>=(code==='S1'?1:2))continue;
   const id=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,$2,$3,'active','en','UTC') RETURNING id",[tenant,name,code])).rows[0].id;(schools[tenant]||=[]).push(id);
  }
 });
 const binding=await setupBinding(f,{keys:personal?studentKeys:studentKeys.filter(k=>!k.endsWith('.personal')),kind:'school',school:schools[tenantA][0],template:'registrar'});
 return f.admin(async db=>{
  const profile={schema_version:1,profile:'registry_identity_v1',optional_fields:['preferred_name','birth_date','gender_code'],school_states:['active']};
  const rules={schema_version:1,kind:'policy',entries:[{key:'decision_id',value_type:'text',text:'D11'},{key:'selected_option',value_type:'text',text:JSON.stringify(profile)},{key:'approver_user_id',value_type:'uuid',uuid:base.reviewer},{key:'effective_on',value_type:'date',date:'2020-01-01'},{key:'review_on',value_type:'date',date:'2099-01-01'}]};
  const policy=(await db.query("INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,rules,status,effective_at) VALUES ($1,'registry.identity',1,'restrictive',$2,'effective',now()-interval '1 day') RETURNING id",[tenantA,rules])).rows[0].id;
  const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id,submitted_at,completed_at) VALUES ($1,'policy_versions','approved',1,$2,$3,now()-interval '1 day',now()) RETURNING id",[tenantA,policy,f.user])).rows[0].id;
  await db.query('UPDATE app.policy_versions SET workflow_id=$2 WHERE id=$1',[policy,workflow]);
  await db.query("INSERT INTO app.policy_bindings(tenant_id,policy_version_id,scope_id,effective_from) VALUES ($1,$2,$3,now()-interval '1 day')",[tenantA,policy,binding.scope]);
  for(const action of ['list','view','create','edit']){
   const cap=(await db.query('INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,\'F03\',$2,false,$3) ON CONFLICT (key) DO UPDATE SET module=EXCLUDED.module RETURNING id',['students.students.'+action,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,base.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);
  }
  return{...base,...binding,schools,policy,rules,profile};
 });
}
