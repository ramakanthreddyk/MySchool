import {username,passwordHash} from './passwords.mjs';
import {appendAudit} from './audit.mjs';
import crypto from 'node:crypto';
// Explicit trusted-owner tool only. Never called by web startup or a public route.
export async function provisionLocalCredential(c,settings,{userId=null,login,temporaryPassword,displayName='Administrator',platformCandidate=false,preserveExistingLogin=false}){
 if(typeof preserveExistingLogin!=='boolean'||preserveExistingLogin&&(userId===null||platformCandidate))throw Error('Preserving a login requires an existing local account');
 if(preserveExistingLogin&&login!==undefined&&login!==null)throw Error('An existing login cannot be supplied when preserving it');
 const name=preserveExistingLogin?null:username(login),derived=await passwordHash(temporaryPassword);
 if(typeof platformCandidate!=='boolean'||platformCandidate&&userId!==null)throw Error('A platform candidate must be a new user');
 if(userId!==null&&!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(userId))throw Error('A valid existing user ID is required');
 if(typeof displayName!=='string'||!displayName.trim()||[...displayName].length>200)throw Error('A display name of 1 to 200 characters is required');
 await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 try{
  const owner=(await c.query("SELECT current_user=tableowner AS allowed FROM pg_tables WHERE schemaname='app' AND tablename='local_credentials'")).rows[0];
  if(!owner?.allowed)throw Error('Local account provisioning requires the trusted migration owner');
  await c.query('SELECT pg_advisory_xact_lock(187442,52)');
  if(platformCandidate){
   await c.query('SELECT pg_advisory_xact_lock(187442,58)');
   await c.query('LOCK TABLE app.platform_operator_bindings IN SHARE ROW EXCLUSIVE MODE');
   const sponsor=(await c.query("SELECT u.id FROM app.local_auth_bootstrap b JOIN app.users u ON u.id=b.user_id JOIN app.local_credentials c ON c.user_id=u.id WHERE b.singleton=true AND u.status='active' AND NOT c.must_change AND c.disabled_at IS NULL AND c.expires_at IS NULL FOR UPDATE OF b,u,c")).rows[0];
   if(!sponsor)throw Error('A completed initial local account is required as bootstrap sponsor');
   if((await c.query('SELECT 1 FROM app.platform_operator_bindings LIMIT 1')).rows.length)throw Error('Initial platform operator bootstrap is already closed');
  }
  const databaseRole=(await c.query('SELECT current_user AS name')).rows[0].name;
  const principals=(await c.query("SELECT id,status FROM app.service_principals WHERE tenant_id IS NULL AND kind='operator' AND credential_secret_ref=$1 ORDER BY id LIMIT 2",['postgres-role:'+databaseRole])).rows;
  if(principals.length>1)throw Error('Ambiguous trusted provisioning principal');
  if(principals[0]?.status==='revoked')throw Error('Trusted provisioning principal is revoked');
  const principalId=principals[0]?.id||(await c.query("INSERT INTO app.service_principals(name,kind,credential_secret_ref,status,scope_manifest) VALUES('Local identity provisioning','operator',$1,'active',$2) RETURNING id",['postgres-role:'+databaseRole,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
  let initial=false;
  if(!userId){
   if(!platformCandidate&&((await c.query('SELECT 1 FROM app.local_auth_bootstrap LIMIT 1')).rows.length||(await c.query('SELECT 1 FROM app.users LIMIT 1')).rows.length))throw Error('Initial setup is already closed; select an existing user explicitly');
   userId=(await c.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES($1,'active','en',1) RETURNING id",[displayName.trim()])).rows[0].id;initial=!platformCandidate;
  }
  const old=(await c.query('SELECT id,username,version FROM app.local_credentials WHERE user_id=$1 FOR UPDATE',[userId])).rows[0];
  const user=(await c.query("SELECT id FROM app.users WHERE id=$1 AND status='active' FOR UPDATE",[userId])).rows[0];
  if(!user)throw Error('An existing active user is required');
  if(preserveExistingLogin&&!old)throw Error('An existing local credential is required for password reset');
  if(old&&name!==null&&old.username!==name)throw Error('A credential reset cannot rename an existing username');
  const row=old?(await c.query("UPDATE app.local_credentials SET salt=$2,verifier=$3,must_change=true,disabled_at=NULL,expires_at=clock_timestamp()+interval '24 hours',version=version+1,updated_at=clock_timestamp() WHERE id=$1 RETURNING id,version",[old.id,derived.salt,derived.verifier])).rows[0]
   :(await c.query("INSERT INTO app.local_credentials(user_id,username,salt,verifier,must_change,expires_at) VALUES($1,$2,$3,$4,true,clock_timestamp()+interval '24 hours') RETURNING id,version",[userId,name,derived.salt,derived.verifier])).rows[0];
  if(initial)await c.query('INSERT INTO app.local_auth_bootstrap(user_id) VALUES($1)',[userId]);
  await c.query('UPDATE app.users SET security_version=security_version+1,version=version+1,updated_at=clock_timestamp() WHERE id=$1',[userId]);
  await c.query('UPDATE app.sessions SET revoked_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE user_id=$1 AND revoked_at IS NULL',[userId]);
  await c.query('DELETE FROM app.local_password_changes WHERE credential_id=$1',[row.id]);
  await appendAudit(c,settings,{principalId,action:initial?'identity.local_bootstrap':platformCandidate?'identity.platform_candidate_issue':'identity.local_credential_issue',resourceId:row.id,resourceType:'local_credentials',correlationId:crypto.randomUUID(),safeChanges:{temporary:true,expires_in_hours:24,role_assignment:false,authority:'trusted_database_owner'}});
  await c.query('COMMIT');return{userId,credentialId:row.id};
 }catch(error){await c.query('ROLLBACK');throw error;}
}
