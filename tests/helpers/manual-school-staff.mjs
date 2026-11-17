import crypto from 'node:crypto';
import {tenantA} from './auth-fixture.mjs';
import {prepareEmployees} from './employee-fixture.mjs';
import {provisionLocalCredential} from '../../backend/auth/local-provision.mjs';

/** Prepare an exact synthetic staff review only inside an isolated manual fixture. */
export async function seedManualStaff(f,{setup,registry}){
 const login='synthetic.staff',temporary='Staff-'+crypto.randomBytes(20).toString('base64url');
 const user=await f.admin(async db=>(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES('Preview Staff','active','en',1) RETURNING id")).rows[0].id);
 await f.admin(db=>provisionLocalCredential(db,f.settings,{userId:user,login,temporaryPassword:temporary}));
 const school=registry.schools[tenantA][0];
 const member=await f.admin(async db=>{
  const row=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES($1,$2,'active',clock_timestamp()-interval '1 day',1) RETURNING id",[tenantA,user])).rows[0];
  await db.query('INSERT INTO app.school_local_account_issues(tenant_id,school_id,issuer_membership_id,user_id,membership_id,command_hash,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7)',[tenantA,school,f.member,user,row.id,crypto.randomBytes(32),crypto.randomBytes(32)]);
  return row.id;
 });
 await prepareEmployees(f,{setup,school,other:registry.schools[tenantA][1],member,permissions:['students.list','students.view','students.create','students.edit','students.view.personal']});
 return{login,temporary};
}
