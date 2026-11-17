import fs from 'node:fs/promises';
import pg from 'pg';
import {url} from '../backend/config.mjs';
import {canonical,hash} from '../backend/auth/crypto.mjs';
import {validateOnboarding} from '../backend/access/onboarding.mjs';
// Trusted administrator imports an ALREADY verified, independently reviewed
// record. This command does not perform ownership verification or grant roles.
if(!process.argv[2])throw Error('Supply a reviewed onboarding JSON file');
const document=JSON.parse(await fs.readFile(process.argv[2],'utf8'));validateOnboarding(document.request);
if(document.request.role_profile!==undefined&&document.approved_role_profile!==document.request.role_profile)throw Error('Reviewer must explicitly approve the exact first-administrator role profile');
if(!/^[0-9a-f-]{36}$/.test(document.reviewed_by_user_id||'')||typeof document.verified_evidence_reference!=='string'||!document.verified_evidence_reference.trim()||document.verified_evidence_reference.length>1000||!document.reviewed_at?.endsWith('Z')||!document.expires_at?.endsWith('Z')||!Number.isFinite(Date.parse(document.reviewed_at))||!Number.isFinite(Date.parse(document.expires_at))||Date.parse(document.reviewed_at)>Date.now()||Date.parse(document.expires_at)<=Date.now())throw Error('Actual independent reviewer, private evidence reference and valid UTC review/expiry are required');
const client=new pg.Client({connectionString:url(process.env.MIGRATION_DATABASE_URL,'MIGRATION_DATABASE_URL',['postgres:','postgresql:']),connectionTimeoutMillis:10000});
try{
 await client.connect();await client.query('BEGIN');
 const reviewer=(await client.query("SELECT 1 FROM app.platform_operator_bindings b JOIN app.users u ON u.id=b.user_id WHERE b.user_id=$1 AND b.role='security' AND u.status='active' AND b.effective_from<=now() AND (b.effective_to IS NULL OR b.effective_to>now())",[document.reviewed_by_user_id])).rows[0];
 if(!reviewer||document.reviewed_by_user_id===document.request.owner_user_id)throw Error('Independent current security reviewer required');
 await client.query("INSERT INTO app.onboarding_reviews(review_reference,owner_user_id,reviewed_by_user_id,approved_request_hash,verified_evidence_reference,reviewed_at,expires_at,status) VALUES ($1,$2,$3,$4,$5,$6,$7,'approved')",[document.request.ownership_review_reference,document.request.owner_user_id,document.reviewed_by_user_id,hash(canonical(document.request)),document.verified_evidence_reference,document.reviewed_at,document.expires_at]);
 await client.query('COMMIT');console.log('Previously verified review registered. No organisation, identity or operator role was created.');
}catch{await client.query('ROLLBACK').catch(()=>{});console.error('Review registration failed. Check independent authority, pinned request/evidence, migration and existing review reference. Credentials and evidence content are not logged.');process.exitCode=1;}finally{await client.end();}
