import {AuthError} from '../auth/store.mjs';

const deny=()=>{throw new AuthError('POLICY_NOT_APPROVED',409);};
const notice=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

// Closed India-only policy input for the unreleased consent owner. This does
// not create a consent record or accept evidence; it prevents future owner
// code from treating a generic D11 policy as authority for applicant data.
export function parseIndiaAdmissionsConsentProfile(input){
 let p;try{p=typeof input==='string'?JSON.parse(input):input;}catch{deny();}
 const keys=['schema_version','profile','jurisdiction_country','purpose','notice_revision','required_auth','maximum_evidence_age_days'];
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==keys.length||keys.some(key=>!Object.hasOwn(p,key))
  ||p.schema_version!==1||p.profile!=='india_admissions_consent_v1'||p.jurisdiction_country!=='IN'
  ||p.purpose!=='admissions.enquiry'||typeof p.notice_revision!=='string'||!notice.test(p.notice_revision)
  ||!['mfa','strong'].includes(p.required_auth)||!Number.isSafeInteger(p.maximum_evidence_age_days)
  ||p.maximum_evidence_age_days<1||p.maximum_evidence_age_days>90)deny();
 return Object.freeze({...p});
}

// A separate policy is required for restricted evidence transport.  Consent
// review does not silently choose storage retention, file types or scanner
// requirements, and guardian evidence policy cannot be reused for applicants.
export function parseIndiaAdmissionsEvidenceTransportProfile(input){
 let p;try{p=typeof input==='string'?JSON.parse(input):input;}catch{deny();}
 const keys=['schema_version','profile','jurisdiction_country','purpose','content_types','max_bytes','max_objects','max_scans','upload_seconds','download_seconds','required_auth','retention_category','scanner_engine','minimum_signature_version'];
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==keys.length||keys.some(key=>!Object.hasOwn(p,key))
  ||p.schema_version!==1||p.profile!=='india_admissions_evidence_transport_v1'||p.jurisdiction_country!=='IN'||p.purpose!=='admissions.enquiry'
  ||!Array.isArray(p.content_types)||!p.content_types.length||new Set(p.content_types).size!==p.content_types.length||p.content_types.some(type=>!['application/pdf','image/png','image/jpeg'].includes(type))
  ||!Number.isInteger(p.max_bytes)||p.max_bytes<1||p.max_bytes>52428800
  ||!Number.isInteger(p.max_objects)||p.max_objects<1||p.max_objects>20
  ||!Number.isInteger(p.max_scans)||p.max_scans<1||p.max_scans>20
  ||!Number.isInteger(p.upload_seconds)||p.upload_seconds<60||p.upload_seconds>900
  ||!Number.isInteger(p.download_seconds)||p.download_seconds<15||p.download_seconds>60
  ||!['mfa','strong'].includes(p.required_auth)||typeof p.retention_category!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(p.retention_category)
  ||typeof p.scanner_engine!=='string'||p.scanner_engine.length>32||! /^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9_.-]+)?$/.test(p.scanner_engine)
  ||!Number.isInteger(p.minimum_signature_version)||p.minimum_signature_version<1||p.minimum_signature_version>2147483647)deny();
 return Object.freeze({...p,content_types:Object.freeze([...p.content_types])});
}

export function consentSubjectDigestInput({school_id,purpose,notice_revision,subject_digest}){
 if(typeof school_id!=='string'||typeof purpose!=='string'||purpose!=='admissions.enquiry'
  ||typeof notice_revision!=='string'||!notice.test(notice_revision)
  ||typeof subject_digest!=='string'||!/^[a-f0-9]{64}$/.test(subject_digest)){
  throw new AuthError('VALIDATION_FAILED',422);
 }
 return Object.freeze({school_id,purpose,notice_revision,subject_digest});
}
