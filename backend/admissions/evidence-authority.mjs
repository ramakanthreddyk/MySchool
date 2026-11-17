import {AuthError} from '../auth/store.mjs';
import {canonical,hash} from '../auth/crypto.mjs';
import {setupAuthority} from '../setup/service.mjs';
import {readCapabilities} from '../access/context.mjs';
import {authorize,scopeMatches} from '../access/policy.mjs';
import {workerManifest} from '../jobs/engine.mjs';
import {approvedIndiaAdmissionsConsentPolicy,approvedIndiaAdmissionsEvidenceTransportPolicy} from './policy.mjs';

const fail=(code='NOT_FOUND',status=404)=>{throw new AuthError(code,status);};
const levels={basic:0,mfa:1,strong:2};

// Private adapter for the future restricted object-transport branch.  It does
// not reserve, upload, scan, read or expose an object by itself.
export function createAdmissionsEvidenceAuthority({authority=setupAuthority,capabilities=readCapabilities,permitted=authorize,consentPolicy=approvedIndiaAdmissionsConsentPolicy,transportPolicy=approvedIndiaAdmissionsEvidenceTransportPolicy,manifestFor=workerManifest}={}){
 return async function admissionsEvidenceAuthority(c,{token,tenant,id,action}){
 const state=await authority(c,token,tenant);
 if(state.who.organisation_status==='restricted'||!['mfa','strong'].includes(state.who.auth_level))fail('FORBIDDEN',403);
 await c.query('SELECT app.lock_activation_authority($1,$2)',[tenant,state.who.membership_id]);
 const record=(await c.query("SELECT * FROM app.admissions_consent_evidence WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenant,id])).rows[0];
 if(!record||record.status!=='pending'||record.evidence_object_id!==null)fail('DEPENDENT_CHANGE_REQUIRED',409);
 const school=(await c.query("SELECT id,status FROM app.schools WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenant,record.school_id])).rows[0];
 if(!school||!['draft','active'].includes(school.status))fail();
 state.grants=await capabilities(c,tenant,{current:true});
 const consent=await consentPolicy(c,state,tenant,record.school_id);
 const transport=await transportPolicy(c,state,tenant,record.school_id);
 if(record.policy_version_id!==consent.id||record.policy_binding_id!==consent.binding_id||record.purpose!==consent.profile.purpose||record.notice_revision!==consent.profile.notice_revision)fail('POLICY_CHANGED',409);
 const args={permission:'admissions_consent_evidence.create',resource:{tenant_id:tenant,school_id:record.school_id},capability:'students.admissions_consent_evidence.create',grants:state.grants,authLevel:state.who.auth_level,requiredAuth:consent.profile.required_auth,relationship:true,workflow:true,policy:true,operationReady:true};
 if(!permitted(state.bindings,args)||(levels[state.who.auth_level]??-1)<levels[transport.profile.required_auth])fail('FORBIDDEN',403);
 const candidates=(await c.query("SELECT id FROM app.service_principals WHERE tenant_id=$1 AND kind='worker' AND status='active' AND credential_secret_ref='postgres-role:'||current_user::text ORDER BY id LIMIT 2",[tenant])).rows;
 if(candidates.length!==1)fail('UNAVAILABLE',503);
 const principal=(await c.query('SELECT app.lock_job_authority($1,NULL) AS principal',[candidates[0].id])).rows[0].principal;
 const manifest=manifestFor(principal.scope_manifest);
 const scopes=(await c.query('SELECT * FROM app.scope_bindings WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[tenant,manifest.scopes])).rows;
 if(!manifest.permissions.includes(action)||!manifest.capabilities.includes('students.admissions_consent_evidence.create')||scopes.length!==new Set(manifest.scopes).size||!scopes.some(scope=>scopeMatches(scope,{tenant_id:tenant,school_id:record.school_id})))fail('UNAVAILABLE',503);
 const p=transport.profile;
 const profile=Object.freeze({...p,max_objects_per_link:p.max_objects,max_scans_per_object:p.max_scans});
 const digest=hash(canonical({ownerType:'admissions_consent_evidence',owner:record.id,version:record.version,school:record.school_id,notice:record.notice_revision,purpose:record.purpose,consentPolicy:consent.id,consentPolicyVersion:consent.version,consentPolicyHash:consent.digest,consentBinding:consent.binding_id,transportPolicy:transport.id,transportPolicyVersion:transport.version,transportPolicyHash:transport.digest,transportBinding:transport.binding_id,principal:principal.id}));
 return{state,data:{record,school_id:record.school_id},consent,transport,profile,principalId:principal.id,digest};
 };
}

export const admissionsEvidenceAuthority=createAdmissionsEvidenceAuthority();
