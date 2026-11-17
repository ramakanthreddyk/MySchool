import {AuthError} from '../auth/store.mjs';
import {hash,canonical} from '../auth/crypto.mjs';
import {setupAuthority} from '../setup/service.mjs';
import {readCapabilities} from '../access/context.mjs';
import {scopeMatches} from '../access/policy.mjs';
import {readySetupGrants} from '../setup/capabilities.mjs';
import {approvedScopedPolicy} from '../setup/activation.mjs';
import {workerManifest} from '../jobs/engine.mjs';
import {guardianLinkCan,guardianLinkSource} from '../registry/guardian-links.mjs';
import {guardianStaffSources} from '../registry/guardians.mjs';
const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
export const evidenceCapability='students.guardian_links.verify';
export function evidenceProfile(text){
 let p;try{p=JSON.parse(text);}catch{fail('POLICY_NOT_APPROVED',409);}
 const keys=['schema_version','profile','content_types','max_bytes','max_objects_per_link','max_scans_per_object','upload_seconds','download_seconds','required_auth','retention_category','scanner_engine','minimum_signature_version'];
 if(!p||Array.isArray(p)||Object.keys(p).length!==keys.length||keys.some(k=>!Object.hasOwn(p,k))||p.schema_version!==1||p.profile!=='guardian_evidence_v1'||!Array.isArray(p.content_types)||!p.content_types.length||new Set(p.content_types).size!==p.content_types.length||p.content_types.some(t=>!['application/pdf','image/png','image/jpeg'].includes(t))||!Number.isInteger(p.max_bytes)||p.max_bytes<1||p.max_bytes>52428800||!Number.isInteger(p.max_objects_per_link)||p.max_objects_per_link<1||p.max_objects_per_link>20||!Number.isInteger(p.upload_seconds)||p.upload_seconds<60||p.upload_seconds>900||!Number.isInteger(p.download_seconds)||p.download_seconds<15||p.download_seconds>60||!['mfa','strong'].includes(p.required_auth)||typeof p.retention_category!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(p.retention_category))fail('POLICY_NOT_APPROVED',409);return p;
}
export async function guardianEvidenceAuthority(c,{token,tenant,id,action},{reviewReplay=false}={}){
 const state=await setupAuthority(c,token,tenant);
 if(state.who.organisation_status==='restricted')fail();
 await c.query('SELECT app.lock_activation_authority($1,$2)',[tenant,state.who.membership_id]);
 state.grants=readySetupGrants(await readCapabilities(c,tenant,{current:true}),{additional:[evidenceCapability]});
 const data=await guardianLinkSource(c,tenant,id);if(!data)fail();
 const source=await guardianStaffSources(c,tenant,data.record.guardian_id);
 if(!guardianLinkCan(state,tenant,'verify',data,source,true)||!state.bindings.some(b=>b.template_key==='safeguarding_reviewer'&&guardianLinkCan({...state,bindings:[b]},tenant,'verify',data,source,true)))fail();
 if(!(data.record.status==='pending'||reviewReplay&&data.record.status==='verified')||data.student.status==='merged'||data.guardian.status!=='active'||!['draft','active'].includes(data.school_status)||!reviewReplay&&(await c.query('SELECT app.guardian_link_proof_retained($1,$2) AS retained',[tenant,id])).rows[0].retained)fail('DEPENDENT_CHANGE_REQUIRED',409);
 const policy=await approvedScopedPolicy(c,state,tenant,data.record.school_id,{key:'registry.guardian_evidence',decision:'D11',parse:evidenceProfile});
 if(policy.rules.evidence_object_id&&!(await c.query('SELECT app.lock_activation_evidence($1,$2) AS evidence',[tenant,policy.rules.evidence_object_id])).rows[0].evidence)fail('POLICY_NOT_APPROVED',409);
 const levels={basic:0,mfa:1,strong:2};if((levels[state.who.auth_level]??-1)<levels[policy.profile.required_auth])fail('FORBIDDEN',403);
 // The separately provisioned trusted evidence credential needs its own current
 // tenant principal/manifest; it cannot borrow the activation worker identity.
 const candidates=(await c.query("SELECT id FROM app.service_principals WHERE tenant_id=$1 AND kind='worker' AND status='active' AND credential_secret_ref='postgres-role:'||current_user::text ORDER BY id LIMIT 2",[tenant])).rows;
 if(candidates.length!==1)fail('UNAVAILABLE',503);
 const principal=(await c.query('SELECT app.lock_job_authority($1,NULL) AS principal',[candidates[0].id])).rows[0].principal,manifest=workerManifest(principal.scope_manifest);
 const scopes=(await c.query('SELECT * FROM app.scope_bindings WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[tenant,manifest.scopes])).rows;
 if(!manifest.permissions.includes(action)||!manifest.capabilities.includes(evidenceCapability)||scopes.length!==new Set(manifest.scopes).size||!scopes.some(s=>scopeMatches(s,{tenant_id:tenant,school_id:data.record.school_id})))fail();
 const sourceDigest=version=>hash(canonical({owner:id,version,student:data.student.id,studentVersion:data.student.version,guardian:data.guardian.id,guardianVersion:data.guardian.version,school:data.record.school_id,policy:policy.id,policyVersion:policy.version,policyHash:policy.digest,policyBinding:policy.binding_id,principal:principal.id}));
 const digest=sourceDigest(data.record.version),replayDigest=reviewReplay&&data.record.status==='verified'?sourceDigest(data.record.version-1):digest;
 if(typeof policy.profile.scanner_engine!=='string'||policy.profile.scanner_engine.length>32||! /^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9_.-]+)?$/.test(policy.profile.scanner_engine)||!Number.isInteger(policy.profile.minimum_signature_version)||policy.profile.minimum_signature_version<1||policy.profile.minimum_signature_version>2147483647||!Number.isInteger(policy.profile.max_scans_per_object)||policy.profile.max_scans_per_object<1||policy.profile.max_scans_per_object>20)fail('POLICY_NOT_APPROVED',409);
 return{state,data,policy,profile:policy.profile,digest,replayDigest,principalId:principal.id};
}
