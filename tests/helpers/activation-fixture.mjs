import {seedSetup,setupBinding,assignModuleProfile} from './setup-fixture.mjs';
import {tenantA} from './auth-fixture.mjs';
import {grantWorker,grantActivation} from '../../database/access.mjs';
export async function seedActivation(f){
 const base=await seedSetup(f);
 await assignModuleProfile(f,'core');
 await setupBinding(f,{keys:['schools.view','schools.activate']});
 await setupBinding(f,{keys:['academic_years.list','academic_years.view','academic_years.activate'],template:'academic_head'});
 await setupBinding(f,{keys:['job.view','job.retry'],template:'authenticated_user'});
 f.settings.workerRole='activation_worker';
 return f.admin(async db=>{
  const today=(await db.query('SELECT clock_timestamp()::date::text AS today')).rows[0].today;
  const tomorrow=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
  const school=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Activation school','ACT','draft','en','UTC') RETURNING id",[tenantA])).rows[0].id;
  const year=(await db.query("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES ($1,$2,'Activation year',$3,$4,'draft') RETURNING id",[tenantA,school,today,new Date(Date.parse(today)+100*86400000).toISOString().slice(0,10)])).rows[0].id;
  await db.query("INSERT INTO app.terms(tenant_id,academic_year_id,name,sequence,starts_on,ends_on,status) VALUES ($1,$2,'Activation term',1,$3,$4,'draft')",[tenantA,year,today,new Date(Date.parse(today)+60*86400000).toISOString().slice(0,10)]);
  const campus=(await db.query("INSERT INTO app.campuses(tenant_id,school_id,name,code,address,timezone,status) VALUES ($1,$2,'Activation campus','ACT','Fixture address','UTC','active') RETURNING id",[tenantA,school])).rows[0].id;
  const entity=(await db.query("INSERT INTO app.accounting_entities(tenant_id,name,currency,country_code,status) VALUES ($1,'Activation entity','USD','US','active') RETURNING id",[tenantA])).rows[0].id;
  await db.query("INSERT INTO app.campus_accounting_assignments(tenant_id,campus_id,accounting_entity_id,charge_category,effective_from) VALUES ($1,$2,$3,'tuition',$4)",[tenantA,campus,entity,today]);
  const policies={};
  const profiles={school:{schema_version:1,profile:'school_activation_v1',academic_year_id:year,minimum_campuses:1},calendar:{schema_version:1,profile:'calendar_activation_v1',minimum_terms:1,require_nonoverlap:true},accounting:{schema_version:1,profile:'accounting_assignment_activation_v1',charge_categories:['tuition']}};
  for(const kind of Object.keys(profiles)){
   const rules={schema_version:1,kind:'policy',entries:[{key:'decision_id',value_type:'text',text:{school:'D01',calendar:'D09',accounting:'D06'}[kind]},{key:'selected_option',value_type:'text',text:JSON.stringify(profiles[kind])},{key:'approver_user_id',value_type:'uuid',uuid:base.reviewer},{key:'effective_on',value_type:'date',date:'2020-01-01'},{key:'review_on',value_type:'date',date:'2099-01-01'}]};
   const policy=(await db.query("INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,rules,status,effective_at) VALUES ($1,$2,1,'restrictive',$3,'effective',now()-interval '1 day') RETURNING id",[tenantA,'activation.'+kind,rules])).rows[0].id;
   const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id,submitted_at,completed_at) VALUES ($1,'policy_versions','approved',1,$2,$3,now()-interval '1 day',now()) RETURNING id",[tenantA,policy,f.user])).rows[0].id;
   await db.query('UPDATE app.policy_versions SET workflow_id=$2 WHERE id=$1',[policy,workflow]);
   await db.query("INSERT INTO app.policy_bindings(tenant_id,policy_version_id,scope_id,effective_from) VALUES ($1,$2,$3,now()-interval '1 day')",[tenantA,policy,base.scope]);policies[kind]=policy;
  }
  for(const [table,owner,module] of [['schools','tenancy','F01'],['academic_years','academic-structure','F04']])for(const action of ['list','view','activate']){
   let cap=(await db.query('SELECT id FROM app.capability_definitions WHERE key=$1',[owner+'.'+table+'.'+action])).rows[0]?.id;
   if(!cap)cap=(await db.query('INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,$2,$3,false,$4) RETURNING id',[owner+'.'+table+'.'+action,module,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   if(!(await db.query('SELECT id FROM app.entitlement_grants WHERE tenant_id=$1 AND capability_id=$2',[tenantA,cap])).rows.length)await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1)",[tenantA,base.item,cap,{schema_version:1,kind:'manifest',entries:[]}]);
  }
  await db.exec('CREATE ROLE activation_worker NOSUPERUSER NOBYPASSRLS');await grantWorker(db,'activation_worker');await grantActivation(db,'activation_worker',{worker:true});
  const manifest={schema_version:1,kind:'manifest',entries:[{key:'scope_id',value_type:'uuid',uuid:base.scope},...['schools.activate','academic_years.activate'].map(text=>({key:'permission',value_type:'text',text})),...['tenancy.schools.activate','academic-structure.academic_years.activate'].map(text=>({key:'capability',value_type:'text',text}))]};
  const worker=(await db.query("INSERT INTO app.service_principals(tenant_id,name,kind,credential_secret_ref,status,scope_manifest) VALUES ($1,'Activation fixture worker','worker','postgres-role:activation_worker','active',$2) RETURNING id",[tenantA,manifest])).rows[0].id;
  return{...base,school,year,campus,entity,policies,profiles,worker,today,tomorrow};
 });
}
