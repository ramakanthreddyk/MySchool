import fs from 'node:fs';
import {compile} from './generate.mjs';
const old=fs.readFileSync(new URL('./migrations/0004_onboarding.sql',import.meta.url),'utf8');
const original="PERFORM u.id FROM app.users u JOIN app.external_identities i ON i.user_id=u.id WHERE u.id=owner_id AND u.status='active' FOR SHARE OF u,i;";
const replacement="PERFORM 1 FROM app.users u WHERE u.id=owner_id AND u.status='active' AND (EXISTS(SELECT 1 FROM app.external_identities i WHERE i.user_id=u.id AND i.verified_at IS NOT NULL) OR EXISTS(SELECT 1 FROM app.local_credentials c WHERE c.user_id=u.id AND c.must_change=false AND c.disabled_at IS NULL AND c.expires_at IS NULL)) FOR SHARE OF u;";
if(!old.includes(original)||old.indexOf(original)!==old.lastIndexOf(original))throw Error('Published onboarding source changed');
const owner=old.slice(old.indexOf('CREATE FUNCTION app.onboard_organisation')).replace('CREATE FUNCTION app.onboard_organisation','CREATE OR REPLACE FUNCTION app.onboard_organisation').replace(original,replacement);
export function platformLocalAccountSql(){return compile(['platform_local_account_issues'],{existing:['users']})+fs.readFileSync(new URL('./platform-local-account.sql',import.meta.url),'utf8')+'\n'+owner;}
if(process.argv[1]?.endsWith('generate-platform-local-account.mjs')){
 fs.writeFileSync(new URL('./migrations/0053_platform_local_account.sql',import.meta.url),platformLocalAccountSql(),{flag:'wx'});
 console.log('Created forward platform account migration.');
}
