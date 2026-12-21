import {seedSetup,setupBinding,assignModuleProfile} from './setup-fixture.mjs';
import {tenantA,tenantB} from './auth-fixture.mjs';
import {capabilityKey,setupDescriptors} from '../../backend/setup/catalogue.mjs';
export const calendarTables=['academic_years','terms','campus_accounting_assignments'];
export async function seedCalendar(f){
 const seed=await seedSetup(f);
 await assignModuleProfile(f,'core');
 const academic=await setupBinding(f,{template:'academic_head',keys:['academic_years','terms'].flatMap(t=>['list','view','create','edit'].map(a=>t+'.'+a))});
 const assignments=await setupBinding(f,{keys:['list','view','create','edit'].map(a=>'campus_accounting_assignments.'+a)});
 return f.admin(async db=>{
  const rules=(await db.query('SELECT rules FROM app.policy_versions WHERE id=$1',[seed.policy])).rows[0].rules,policies={};
  for(const table of ['academic_years','campus_accounting_assignments']){
   const descriptor=setupDescriptors[table].policy,newRules={...rules,entries:rules.entries.map(e=>e.key==='decision_id'?{...e,text:descriptor.decision}:e.key==='selected_option'?{...e,text:descriptor.option}:e)};
   const id=(await db.query("INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,rules,status,effective_at) VALUES ($1,$2,1,'restrictive',$3,'effective',now()-interval '1 day') RETURNING id",[tenantA,descriptor.key,newRules])).rows[0].id;
   const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id,submitted_at,completed_at) VALUES ($1,'policy_versions','approved',1,$2,$3,now()-interval '1 day',now()) RETURNING id",[tenantA,id,f.user])).rows[0].id;
   await db.query('UPDATE app.policy_versions SET workflow_id=$2 WHERE id=$1',[id,workflow]);policies[table]=id;
  }
  for(const table of calendarTables)for(const action of ['list','view','create','edit']){
   const id=(await db.query('INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,$2,$3,false,$4) ON CONFLICT (key) DO UPDATE SET module=EXCLUDED.module RETURNING id',[capabilityKey(table,action),setupDescriptors[table].module,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,seed.item,id,{schema_version:1,kind:'manifest',entries:[]}]);
  }
  const schools={};for(const tenant of [tenantA,tenantB])schools[tenant]=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Calendar school','CAL','draft','en','UTC') RETURNING id",[tenant])).rows[0].id;
  const campus=(await db.query("INSERT INTO app.campuses(tenant_id,school_id,name,code,address,timezone,status) VALUES ($1,$2,'Calendar campus','C','Fixture','UTC','active') RETURNING id",[tenantA,schools[tenantA]])).rows[0].id;
  const entity=(await db.query("INSERT INTO app.accounting_entities(tenant_id,name,currency,country_code,status) VALUES ($1,'Calendar entity','USD','US','active') RETURNING id",[tenantA])).rows[0].id;
  return{...seed,academic,assignments,policies,schools,campus,entity};
 });
}
