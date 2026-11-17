import {AuthError} from '../auth/store.mjs';
import {approvedScopedPolicy} from '../setup/activation.mjs';
import {currentAdmissionsRetention} from '../privacy/retention.mjs';
import {parseIndiaAdmissionsConsentProfile,parseIndiaAdmissionsEvidenceTransportProfile} from './consent.mjs';

const deny=()=>{throw new AuthError('POLICY_NOT_APPROVED',409);};
const subdivision=/^[A-Z0-9]{1,3}(?:-[A-Z0-9]{1,3})?$/;

// This is a closed, reviewed policy *input*, not an applicant-data release.
// Jurisdiction and retention are supplied by the school's independent policy
// reviewers; the application never selects them by default.
export function parseAdmissionsEnquiryProfile(input){
 let p;try{p=typeof input==='string'?JSON.parse(input):input;}catch{deny();}
 const keys=['schema_version','profile','intake_mode','jurisdiction_country','jurisdiction_subdivision','retention_days','consent_evidence_required'];
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==keys.length||keys.some(k=>!Object.hasOwn(p,k))
  ||p.schema_version!==1||p.profile!=='admissions_enquiry_v1'||p.intake_mode!=='staff_only'
  // Admissions is deliberately India-only until a separately reviewed
  // jurisdiction profile and data-protection baseline are added. A generic
  // ISO-country acceptance here would let a school release applicant data
  // under a policy the product has not implemented or reviewed.
  ||p.jurisdiction_country!=='IN'
  ||p.jurisdiction_subdivision!==null&&(typeof p.jurisdiction_subdivision!=='string'||!subdivision.test(p.jurisdiction_subdivision))
  ||!Number.isSafeInteger(p.retention_days)||p.retention_days<1||p.retention_days>36500
  ||p.consent_evidence_required!==true)deny();
 return Object.freeze({...p});
}

export async function approvedAdmissionsEnquiryPolicy(c,state,tenant,school){
 const policy=await approvedScopedPolicy(c,state,tenant,school,{
  key:'admissions.enquiry',decision:'D11',parse:parseAdmissionsEnquiryProfile
 });
 // A broad organisation policy cannot silently authorize school applicant data.
 if(policy.scope_kind!=='school'||policy.school_id!==school||policy.binding_id===undefined)deny();
 return {...policy,retention:await currentAdmissionsRetention(c,tenant,policy.profile)};
}

// This binds the future private consent owner to an independently approved
// school policy. It is deliberately separate from the enquiry policy: neither
// a retention profile nor catalogue eligibility can authorize consent intake.
export async function approvedIndiaAdmissionsConsentPolicy(c,state,tenant,school){
 const policy=await approvedScopedPolicy(c,state,tenant,school,{
  key:'admissions.consent',decision:'D11',parse:parseIndiaAdmissionsConsentProfile
 });
 if(policy.scope_kind!=='school'||policy.school_id!==school||policy.binding_id===undefined)deny();
 return policy;
}

// Storage/scanning settings are deliberately distinct from the consent
// decision policy.  This resolver releases neither a transport endpoint nor
// applicant collection; it is an adapter prerequisite only.
export async function approvedIndiaAdmissionsEvidenceTransportPolicy(c,state,tenant,school){
 const policy=await approvedScopedPolicy(c,state,tenant,school,{
  key:'admissions.evidence_transport',decision:'D11',parse:parseIndiaAdmissionsEvidenceTransportProfile
 });
 if(policy.scope_kind!=='school'||policy.school_id!==school||policy.binding_id===undefined)deny();
 return policy;
}
