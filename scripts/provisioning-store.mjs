import crypto from 'node:crypto';
import {setupResources,setupDescriptors,capabilityKey} from '../backend/setup/catalogue.mjs';

export const setupActions=Object.freeze(['list','view','create','edit']);

/** Ensure one active organisation scope binding for the tenant. */
export async function ensureOrganisationScope(client,{tenantId}){
 const existing=(await client.query("SELECT id FROM app.scope_bindings WHERE tenant_id=$1 AND kind='organisation' ORDER BY created_at LIMIT 1",[tenantId])).rows[0];
 if(existing)return existing.id;
 const row=(await client.query("INSERT INTO app.scope_bindings(tenant_id,kind) VALUES($1,'organisation') RETURNING id",[tenantId])).rows[0];
 return row.id;
}

/** Ensure one school scope binding exists for a specific school. */
export async function ensureSchoolScope(client,{tenantId,schoolId}){
 const existing=(await client.query(
  "SELECT id FROM app.scope_bindings WHERE tenant_id=$1 AND kind='school' AND school_id=$2 ORDER BY created_at LIMIT 1",
  [tenantId,schoolId]
 )).rows[0];
 if(existing)return existing.id;
 const created=(await client.query(
  "INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES($1,'school',$2) RETURNING id",
  [tenantId,schoolId]
 )).rows[0];
 return created.id;
}

/** Add a binding only if this membership, role and scope lack a current one. */
export async function ensureRoleBinding(client,{tenantId,membershipId,roleId,scopeId,grantedByUserId,useWallClock=false}){
 const clock=useWallClock?'clock_timestamp()':'now()';
 const existing=(await client.query(
  `SELECT id FROM app.role_bindings WHERE tenant_id=$1 AND membership_id=$2 AND role_id=$3 AND scope_id=$4 AND revoked_at IS NULL AND effective_from<=${clock} AND (effective_to IS NULL OR effective_to>${clock}) ORDER BY created_at LIMIT 1`,
  [tenantId,membershipId,roleId,scopeId]
 )).rows[0];
 if(existing)return false;
 await client.query(
  `INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,effective_to,granted_by_user_id,workflow_id) VALUES($1,$2,$3,$4,${clock},NULL,$5,NULL)`,
  [tenantId,membershipId,roleId,scopeId,grantedByUserId]
 );
 return true;
}

/** Ensure requested tenant profile is available for module access checks. */
export async function ensureTenantModuleProfile(client,{tenantId,assignedByUserId,profile='complete',stampPrefix}){
 const existing=(await client.query("SELECT profile_key,version FROM app.tenant_access_profiles WHERE tenant_id=$1 FOR UPDATE",[tenantId])).rows[0];
 if(existing?.profile_key===profile)return false;
 const stamp=stampPrefix+':'+Date.now();
 const commandHash=crypto.createHash('sha256').update(stamp).digest();
 const requestHash=crypto.createHash('sha256').update(stamp+':request').digest();
 if(existing){
  await client.query(
   "UPDATE app.tenant_access_profiles SET profile_key=$2, previous_profile_key=$3, assigned_by_user_id=$4, assigned_at=clock_timestamp(), updated_at=clock_timestamp(), version=version+1, command_hash=$5, request_hash=$6 WHERE tenant_id=$1",
   [tenantId,profile,existing.profile_key,assignedByUserId,commandHash,requestHash]
  );
  return true;
 }
 await client.query(
  "INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,previous_profile_key,assigned_by_user_id,assigned_at,version,command_hash,request_hash) VALUES($1,$2,NULL,$3,clock_timestamp(),1,$4,$5)",
  [tenantId,profile,assignedByUserId,commandHash,requestHash]
 );
 return true;
}

/** Include lifecycle commands that are separate from the usual setup actions. */
export function setupCapabilityEntries(moduleOverrides={}){
 const pairs=setupResources.flatMap(table=>setupActions.map(action=>[table,action]));
 pairs.push(['schools','activate'],['academic_years','activate'],...['approve','apply','end'].map(action=>['enrolments',action]));
 return pairs.map(([table,action])=>({key:capabilityKey(table,action),module:moduleOverrides[table]??setupDescriptors[table].module,action}));
}

/** Add missing definitions while keeping any previously provisioned definitions. */
export async function ensureCapabilityDefinitions(client,entries){
 let created=0;
 for(const {key,module,action} of entries){
  const exists=(await client.query("SELECT id FROM app.capability_definitions WHERE key=$1",[key])).rows[0];
  if(exists)continue;
  await client.query(
   "INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES($1,$2,$3,false,$4::jsonb)",
   [key,module,action,JSON.stringify({schema_version:1,kind:'manifest',entries:[]})]
  );
  created+=1;
 }
 return created;
}

/** Preserve the module codes used by the bootstrap and multi-school fixture commands. */
export async function ensureSetupCapabilityDefinitions(client){
 const entries=setupCapabilityEntries({academic_years:'F02',terms:'F02',campus_accounting_assignments:'F02'});
 const created=await ensureCapabilityDefinitions(client,entries);
 return{created,keys:entries.map(entry=>entry.key)};
}
