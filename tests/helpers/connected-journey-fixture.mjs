import crypto from 'node:crypto';
import {setupDescriptors,capabilityKey} from '../../backend/setup/catalogue.mjs';

const setupCapabilityKeys=[
 ...['schools','campuses','accounting_entities','academic_years','programmes','grades','sections']
  .flatMap(table=>['list','view','create','edit'].map(action=>capabilityKey(table,action)))
];

const setupPermissionKeys=[
 'schools.list','schools.view','schools.create','schools.edit',
 'campuses.list','campuses.view','campuses.create','campuses.edit',
 'accounting_entities.list','accounting_entities.view','accounting_entities.create','accounting_entities.edit',
 'terms.list','terms.view','terms.create','terms.edit'
];

const academicPermissionKeys=[
 'academic_years.list','academic_years.view','academic_years.create','academic_years.edit',
 'programmes.list','programmes.view','programmes.create','programmes.edit',
 'grades.list','grades.view','grades.create','grades.edit',
 'sections.list','sections.view','sections.create','sections.edit'
];

const reviewerSubject='connected-setup-reviewer-subject';

/**
 * Seed independent setup-policy approval and setup capabilities for one tenant in isolated fixtures.
 * This preserves existing auth/policy gates while enabling connected journey tests.
 */
export async function enableTenantSetupPrerequisites(f,tenantId,ownerUserId){
 return f.admin(async db=>{
  const reviewer=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Connected setup reviewer','active','en',1) RETURNING id")).rows[0].id;
  await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES ($1,$2,$3,now())',[reviewer,f.settings.issuer,reviewerSubject]);
  const reviewerMembership=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantId,reviewer])).rows[0].id;
  const reviewerScope=(await db.query("INSERT INTO app.scope_bindings(tenant_id,kind) VALUES ($1,'organisation') RETURNING id",[tenantId])).rows[0].id;
  const reviewerCeiling={schema_version:1,kind:'manifest',entries:[{key:'permission',value_type:'text',text:'policy_versions.approve'},{key:'scope_kind',value_type:'text',text:'organisation'}]};
  const reviewerRole=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES ($1,'Connected setup policy reviewer','owner','active',$2) RETURNING id",[tenantId,reviewerCeiling])).rows[0].id;
  await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key='policy_versions.approve'",[tenantId,reviewerRole]);
  await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantId,reviewerMembership,reviewerRole,reviewerScope,f.user]);

  async function bindEffectivePolicy(key,decision,selectedOption){
   const rules={schema_version:1,kind:'policy',entries:[
    {key:'decision_id',value_type:'text',text:decision},
    {key:'selected_option',value_type:'text',text:selectedOption},
    {key:'approver_user_id',value_type:'uuid',uuid:reviewer},
    {key:'effective_on',value_type:'date',date:'2020-01-01'},
    {key:'review_on',value_type:'date',date:'2099-01-01'}
   ]};
   const policy=(await db.query("INSERT INTO app.policy_versions(tenant_id,key,sequence,kind,rules,status,effective_at) VALUES ($1,$2,1,'restrictive',$3,'effective',now()-interval '1 day') RETURNING id",[tenantId,key,rules])).rows[0].id;
   const workflow=(await db.query("INSERT INTO app.workflow_instances(tenant_id,kind,status,content_version,policy_version_id,requested_by_user_id,submitted_at,completed_at) VALUES ($1,'policy_versions','approved',1,$2,$3,now()-interval '1 day',now()) RETURNING id",[tenantId,policy,f.user])).rows[0].id;
   await db.query('UPDATE app.policy_versions SET workflow_id=$3 WHERE tenant_id=$1 AND id=$2',[tenantId,policy,workflow]);
   await db.query("INSERT INTO app.policy_bindings(tenant_id,policy_version_id,scope_id,effective_from) VALUES ($1,$2,$3,now()-interval '1 day')",[tenantId,policy,reviewerScope]);
  }

  await bindEffectivePolicy('setup.metadata','D01','metadata_only_v1');
  await bindEffectivePolicy('setup.calendar','D09','draft_calendar_v1');
  await bindEffectivePolicy('academics.placement_setup','D09',JSON.stringify({
   schema_version:1,
   profile:'placement_setup_v1',
   school_states:['draft','active'],
   max_programmes:100,
   max_grades_per_programme:100,
   max_sections_per_grade:100,
   max_section_capacity:100
  }));

    const ownerMembership=(await db.query("SELECT id FROM app.tenant_memberships WHERE tenant_id=$1 AND user_id=$2 AND status='active' ORDER BY effective_from DESC NULLS LAST,id DESC LIMIT 1",[tenantId,ownerUserId])).rows[0]?.id;
    if(ownerMembership){
     const ownerCeiling={schema_version:1,kind:'manifest',entries:[...new Set(setupPermissionKeys)].map(key=>({key:'permission',value_type:'text',text:key})).concat([{key:'scope_kind',value_type:'text',text:'organisation'}])};
     const ownerRole=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES ($1,'Connected setup owner extension','owner','active',$2) RETURNING id",[tenantId,ownerCeiling])).rows[0].id;
     await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key=ANY($3::text[])",[tenantId,ownerRole,setupPermissionKeys]);
     await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantId,ownerMembership,ownerRole,reviewerScope,f.user]);

      const academicCeiling={schema_version:1,kind:'manifest',entries:[...new Set(academicPermissionKeys)].map(key=>({key:'permission',value_type:'text',text:key})).concat([{key:'scope_kind',value_type:'text',text:'organisation'}])};
      const academicRole=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES ($1,'Connected setup academic head extension','academic_head','active',$2) RETURNING id",[tenantId,academicCeiling])).rows[0].id;
      await db.query("INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,'allow' FROM app.permissions WHERE key=ANY($3::text[])",[tenantId,academicRole,academicPermissionKeys]);
      await db.query("INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval '1 day',$5)",[tenantId,ownerMembership,academicRole,reviewerScope,f.user]);
    }

  const item=(await db.query("SELECT id FROM app.subscription_items WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1",[tenantId])).rows[0]?.id;
  if(!item)throw new Error('Connected journey requires an active subscription item for setup capabilities');

  for(const key of setupCapabilityKeys){
   const [owner,table,action]=key.split('.');
   const module=setupDescriptors[table]?.module;
   if(!module)throw new Error('Connected journey setup capability table is unknown: '+table);
   if(owner!==setupDescriptors[table].owner||action===undefined)throw new Error('Connected journey setup capability key is invalid: '+key);
   const capability=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ($1,$2,$3,false,$4) ON CONFLICT (key) DO UPDATE SET module=EXCLUDED.module,action=EXCLUDED.action,dependency_manifest=EXCLUDED.dependency_manifest RETURNING id",[key,module,action,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) SELECT $1,$2,$3,now()-interval '1 day','active',$4,1 WHERE NOT EXISTS (SELECT 1 FROM app.entitlement_grants WHERE tenant_id=$1 AND subscription_item_id=$2 AND capability_id=$3)",[tenantId,item,capability,{schema_version:1,kind:'manifest',entries:[]}]);
  }

  await db.query("INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,assigned_by_user_id,command_hash,request_hash) VALUES ($1,'complete',$2,$3,$4) ON CONFLICT (tenant_id) DO UPDATE SET profile_key=EXCLUDED.profile_key,assigned_by_user_id=EXCLUDED.assigned_by_user_id,command_hash=EXCLUDED.command_hash,request_hash=EXCLUDED.request_hash",[tenantId,f.user,crypto.randomBytes(32),crypto.randomBytes(32)]);
  return{reviewerSubject};
 });
}
