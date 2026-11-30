import {AuthError} from '../auth/store.mjs';
import {grantedKeys,ceiling,scopeMatches,hasRecordGrant} from './policy.mjs';
import {readySetupGrants,isSetupCapability} from '../setup/capabilities.mjs';
import {modulesForAccessProfile,platformAccessProfiles} from './platform-plans.mjs';
export async function tenantMember(client,who,tenantId){
 await client.query("SELECT set_config('app.tenant_id',$1,true)",[tenantId]);
 const member=(await client.query("SELECT m.id,m.access_version FROM app.tenant_memberships m JOIN app.organisations o ON o.id=m.tenant_id WHERE m.tenant_id=$1 AND m.user_id=$2 AND m.status='active' AND m.effective_from<=now() AND (m.effective_to IS NULL OR m.effective_to>now()) AND o.status IN ('onboarding','active')",[tenantId,who.user_id])).rows[0];
 if(!member)throw new AuthError('NOT_FOUND',404);return member;
}
export async function readBindings(client,tenantId,membershipId,{current=false}={}){
 const profile=await readModuleProfile(client,tenantId),moduleKeys=profile?.modules??[];
 const rows=(await client.query("SELECT b.id,r.template_key,r.permission_ceiling,b.scope_id,s.kind,s.school_id,s.campus_id,s.entity_id,p.key,rp.effect FROM app.role_bindings b JOIN app.roles r ON r.tenant_id=b.tenant_id AND r.id=b.role_id JOIN app.scope_bindings s ON s.tenant_id=b.tenant_id AND s.id=b.scope_id LEFT JOIN app.role_permissions rp ON rp.tenant_id=r.tenant_id AND rp.role_id=r.id LEFT JOIN app.permissions p ON p.id=rp.permission_id WHERE b.tenant_id=$1 AND b.membership_id=$2 AND b.revoked_at IS NULL AND b.effective_from<=now() AND (b.effective_to IS NULL OR b.effective_to>now()) AND r.status='active' ORDER BY b.id,p.key".replace("AND r.status='active'",current?"AND r.status='active' AND (rp.effect='deny' OR b.effective_to IS NULL OR b.effective_to>clock_timestamp()+interval '30 seconds')":"AND r.status='active'").replaceAll('now()',current?'clock_timestamp()':'now()'),[tenantId,membershipId])).rows;
 const result=new Map();for(const row of rows){if(!result.has(row.id))result.set(row.id,{id:row.id,tenant_id:tenantId,template_key:row.template_key,kind:row.kind,school_id:row.school_id,campus_id:row.campus_id,entity_id:row.entity_id,ceiling:row.permission_ceiling,module_keys:moduleKeys,effects:{}});if(row.key)result.get(row.id).effects[row.key]=row.effect;}return[...result.values()];
}
/** Read the tenant's explicitly assigned administrative module profile. */
export async function readModuleProfile(client,tenantId){
 const key=(await client.query('SELECT profile_key FROM app.tenant_access_profiles WHERE tenant_id=$1',[tenantId])).rows[0]?.profile_key??null;
 const profile=platformAccessProfiles.find(item=>item.key===key);
 return profile?{key:profile.key,label:profile.label,modules:modulesForAccessProfile(key)}:null;
}
export async function readCapabilities(client,tenantId,{current=false}={}){
 return(await client.query("SELECT d.key,d.module,d.action,d.dependency_manifest,g.limits,g.school_id,g.state,g.entitlement_version FROM app.entitlement_grants g JOIN app.capability_definitions d ON d.id=g.capability_id JOIN app.subscription_items i ON i.tenant_id=g.tenant_id AND i.id=g.subscription_item_id JOIN app.subscription_contracts c ON c.tenant_id=i.tenant_id AND c.id=i.contract_id JOIN app.platform_billing_accounts a ON a.tenant_id=c.tenant_id AND a.id=c.billing_account_id JOIN app.plan_versions p ON p.id=i.plan_version_id WHERE g.tenant_id=$1 AND g.state IN ('trial','active','grace') AND g.effective_from<=now() AND (g.effective_to IS NULL OR g.effective_to>now()) AND (i.school_id IS NULL OR g.school_id=i.school_id) AND i.quantity>0 AND i.effective_from<=now() AND (i.effective_to IS NULL OR i.effective_to>now()) AND c.status IN ('trial','active','grace') AND c.starts_on<=(now() AT TIME ZONE c.timezone)::date AND (c.ends_on IS NULL OR c.ends_on>=(now() AT TIME ZONE c.timezone)::date) AND a.status='active' AND p.status IN ('approved','offered','retired') ORDER BY d.key,g.school_id".replaceAll('now()',current?'clock_timestamp()':'now()').replaceAll('>clock_timestamp()',current?">clock_timestamp()+interval '30 seconds'":'>now()'),[tenantId])).rows;
}
export async function accessContext(client,who,tenantId){
 const member=await tenantMember(client,who,tenantId),bindings=await readBindings(client,tenantId,member.id);
 const valid=bindings.filter(b=>ceiling(b));
 const allSchools=(await client.query("SELECT id,name,status,calendar_timezone AS timezone FROM app.schools WHERE tenant_id=$1 AND status IN ('draft','active','closing') ORDER BY id",[tenantId])).rows;
 const allEntities=(await client.query("SELECT id,name,currency FROM app.accounting_entities WHERE tenant_id=$1 AND status IN ('active','closing') ORDER BY id",[tenantId])).rows;
 const schools=allSchools.filter(s=>valid.some(b=>b.kind==='organisation'||['school','campus'].includes(b.kind)&&b.school_id===s.id));
 const entities=allEntities.filter(e=>valid.some(b=>b.kind==='organisation'||b.kind==='entity'&&b.entity_id===e.id));
 const visible=valid.map(b=>({binding_id:b.id,role_key:b.template_key,scope_kind:b.kind,school_id:b.school_id,campus_id:b.campus_id,entity_id:b.entity_id,module_keys:b.module_keys,permission_keys:grantedKeys(b).sort(),field_grants:grantedKeys(b).filter(k=>/\.(salary|clinical|personal)$/.test(k)).sort(),max_amount:ceiling(b).maxAmount,currency:ceiling(b).currency}));
 const denials=bindings.filter(b=>Object.values(b.effects).includes('deny')).map(b=>({scope_kind:b.kind,school_id:b.school_id,campus_id:b.campus_id,entity_id:b.entity_id,permission_keys:Object.keys(b.effects).filter(k=>b.effects[k]==='deny').sort()}));
 const allCapabilities=valid.length?await readCapabilities(client,tenantId):[],ready=readySetupGrants(allCapabilities);
 const capabilities=allCapabilities.filter(g=>(!isSetupCapability(g.key)||ready.includes(g))&&(g.school_id===null||schools.some(s=>s.id===g.school_id)));
 const entitlementVersion=(await client.query('SELECT COALESCE(max(entitlement_version),1)::int AS v FROM app.entitlement_grants WHERE tenant_id=$1',[tenantId])).rows[0].v;
 if(schools.length>1000||entities.length>1000||visible.length>1000||capabilities.length>10000)throw new AuthError('CONFLICT',409);
 const safeSchools=schools.filter(s=>!bindings.some(b=>b.effects['schools.view']==='deny'&&scopeMatches(b,{tenant_id:tenantId,school_id:s.id})));
 const safeEntities=entities.filter(e=>!bindings.some(b=>b.effects['accounting_entities.view']==='deny'&&scopeMatches(b,{tenant_id:tenantId,entity_id:e.id})));
 return{membership_id:member.id,access_version:member.access_version,entitlement_version:entitlementVersion,module_profile:await readModuleProfile(client,tenantId),schools:safeSchools,entities:safeEntities,permission_keys:[...new Set(visible.flatMap(b=>b.permission_keys))].filter(k=>!bindings.some(b=>b.kind==='organisation'&&b.effects[k]==='deny')).sort(),field_grants:[...new Set(visible.flatMap(b=>b.field_grants))].filter(k=>!bindings.some(b=>b.kind==='organisation'&&b.effects[k]==='deny')).sort(),capability_keys:[...new Set(capabilities.map(g=>g.key))].sort(),bindings:visible,scope_denials:denials,capability_grants:capabilities.map(({key,school_id,state})=>({key,school_id,state})),auth_level:who.auth_level};
}
