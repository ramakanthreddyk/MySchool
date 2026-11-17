import fs from 'node:fs';
import {compile} from './generate.mjs';
const old=fs.readFileSync(new URL('./migrations/0053_platform_local_account.sql',import.meta.url),'utf8');
let owner=old.slice(old.indexOf('CREATE OR REPLACE FUNCTION app.onboard_organisation'));
if(!owner.startsWith('CREATE OR REPLACE FUNCTION app.onboard_organisation'))throw Error('Reviewed onboarding source missing');
function replaceOnce(before,after){if(!owner.includes(before)||owner.indexOf(before)!==owner.lastIndexOf(before))throw Error('Onboarding source changed: '+before);owner=owner.replace(before,after);}
replaceOnce('(SELECT count(*) FROM jsonb_object_keys(request_body))<>7',"(SELECT count(*) FROM jsonb_object_keys(request_body)) NOT IN (7,8)\n OR ((SELECT count(*) FROM jsonb_object_keys(request_body))=8 AND NOT request_body ? 'role_profile')\n OR (request_body ? 'role_profile' AND request_body->>'role_profile'<>'school_admin_v1')");
replaceOnce("owner_id=(request_body->>'owner_user_id')::uuid;",`IF request_body ? 'role_profile' THEN
  owner_keys:=owner_keys||ARRAY[
   'tenant_memberships.create','tenant_memberships.view','role_bindings.view','role_bindings.create','role_bindings.revoke',
   'academic_years.list','academic_years.view','academic_years.create','academic_years.edit',
   'terms.list','terms.view','terms.create','terms.edit',
   'programmes.list','programmes.view','programmes.create','programmes.edit',
   'grades.list','grades.view','grades.create','grades.edit',
   'sections.list','sections.view','sections.create','sections.edit',
   'students.list','students.view','students.create','students.edit','students.view.personal'];
 END IF;
 owner_id=(request_body->>'owner_user_id')::uuid;`);
export function schoolLocalAccountSql(){return compile(['school_local_account_issues'],{existing:['organisations','schools','users','tenant_memberships']})+fs.readFileSync(new URL('./school-local-account.sql',import.meta.url),'utf8')+'\n'+owner;}
if(process.argv[1]?.endsWith('generate-school-local-account.mjs')){
 fs.writeFileSync(new URL('./migrations/0056_school_local_account.sql',import.meta.url),schoolLocalAccountSql(),{flag:'wx'});
 console.log('Created forward school local account migration.');
}
