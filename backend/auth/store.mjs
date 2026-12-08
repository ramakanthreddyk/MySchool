import {testParentContext} from '../config.mjs';
import {hash,seal,unseal,auditDigest} from './crypto.mjs';
import {appendAudit} from './audit.mjs';
import {accessContext} from '../access/context.mjs';
export class AuthError extends Error {constructor(code,status=401){super(code);this.code=code;this.status=status;}}
export async function transaction(pool,work){const c=await pool.connect();try{await c.query('BEGIN');const value=await work(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
export function authStore(pool,settings){
 async function actor(c,token,{revoked=false}={}){
  const row=(await c.query('SELECT s.id AS session_id,s.user_id,s.auth_level,s.revoked_at,s.logout_key_hash,s.expires_at,(s.expires_at>now()) AS unexpired,s.security_version,u.security_version AS current_security_version,u.status,u.locale,s.local_password_version FROM app.sessions s JOIN app.users u ON u.id=s.user_id WHERE s.token_hash=$1',[hash(token)])).rows[0];
  if(!row||row.status!=='active'||row.security_version!==row.current_security_version||(!revoked&&(row.revoked_at||!row.unexpired)))throw new AuthError('UNAUTHENTICATED');
  return row;
 }
 async function membershipRows(c,who,token){
  await c.query("SELECT set_config('app.session_hash',$1,true)",[hash(token).toString('hex')]);
  return(await c.query("SELECT m.tenant_id,m.id AS membership_id,m.status,o.name AS tenant_name FROM app.tenant_memberships m JOIN app.organisations o ON o.id=m.tenant_id WHERE m.user_id=$1 AND m.status='active' AND m.effective_from<=now() AND (m.effective_to IS NULL OR m.effective_to>now()) AND o.status IN ('onboarding','active') ORDER BY m.id LIMIT 101",[who.user_id])).rows;
 }
 return {
  tenantTx:(tenant,work,{serializable=true}={})=>transaction(pool,async c=>{
   if(serializable)await c.query('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
   await c.query("SELECT set_config('app.tenant_id',$1,true)",[tenant]);
   await testParentContext(c);
   await c.query("SET LOCAL statement_timeout='5s'");
   await c.query("SET LOCAL lock_timeout='2s'");
   return work(c);
  }),
  withActor:(token,work,{serializable=false}={})=>transaction(pool,async c=>{if(serializable)await c.query('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');return work(c,await actor(c,token));}),
  accessContext:(token,tenantId)=>transaction(pool,async c=>accessContext(c,await actor(c,token),tenantId)),
  begin:({state,browser,requester,verifier,nonce,returnPath})=>transaction(pool,async c=>{
   await c.query('SELECT pg_advisory_xact_lock(187442,3)');
   const requesterHash=auditDigest({purpose:'login-rate',address:requester},settings.auditKey);const count=(await c.query("SELECT count(*)::int AS n FROM app.auth_login_transactions WHERE requester_hash=$1 AND created_at>now()-interval '5 minutes'",[requesterHash])).rows[0].n;
   if(count>=20)throw new AuthError('RATE_LIMITED',429);
   // Operational login state has no school records; bound storage to five-minute TTL.
   await c.query('DELETE FROM app.auth_login_transactions WHERE expires_at<=now()');
   await c.query("INSERT INTO app.auth_login_transactions(state_hash,browser_hash,requester_hash,sealed_request,encryption_key_id,return_path,expires_at) VALUES ($1,$2,$3,$4,$5,$6,now()+interval '5 minutes')",[hash(state),hash(browser),requesterHash,seal({state,verifier,nonce},settings.encryptionKey,state),settings.encryptionKeyId,returnPath]);
  }),
  consume:({state,browser})=>transaction(pool,async c=>{
   const row=(await c.query('UPDATE app.auth_login_transactions SET consumed_at=now(),updated_at=now(),version=version+1 WHERE state_hash=$1 AND browser_hash=$2 AND consumed_at IS NULL AND expires_at>now() RETURNING sealed_request,encryption_key_id,return_path',[hash(state),hash(browser)])).rows[0];
   if(!row||row.encryption_key_id!==settings.encryptionKeyId)throw new AuthError('INVALID_LOGIN',400);
   try{return{...unseal(Buffer.from(row.sealed_request),settings.encryptionKey,state),returnPath:row.return_path};}catch{throw new AuthError('INVALID_LOGIN',400);}
  }),
  establish:({identity,token,correlationId})=>transaction(pool,async c=>{
   if(identity.issuer!==settings.issuer||!Number.isFinite(identity.expiresAt?.getTime())||identity.expiresAt<=new Date())throw new AuthError('INVALID_LOGIN',400);
   const authLevel=identity.authLevel??'basic';if(!['basic','mfa','strong'].includes(authLevel))throw new AuthError('INVALID_LOGIN',400);
   const user=(await c.query("SELECT u.id,u.security_version FROM app.external_identities e JOIN app.users u ON u.id=e.user_id WHERE e.issuer=$1 AND e.subject=$2 AND u.status='active'",[identity.issuer,identity.subject])).rows[0];
   if(!user)throw new AuthError('ACCOUNT_NOT_LINKED',403);
   const expiresAt=new Date(Math.min(identity.expiresAt.getTime(),Date.now()+settings.sessionSeconds*1000));
   const row=(await c.query("INSERT INTO app.sessions(user_id,token_hash,provider_session_ref,issued_at,expires_at,security_version,auth_level) VALUES ($1,$2,$3,now(),$4,$5,$6) RETURNING id",[user.id,hash(token),identity.providerSession?hash(identity.issuer+'\0'+identity.providerSession).toString('hex'):null,expiresAt,user.security_version,authLevel])).rows[0];
   await appendAudit(c,settings,{userId:user.id,action:'identity.login',resourceId:row.id,correlationId,authLevel});return{expiresAt};
  }),
  me:token=>transaction(pool,async c=>{
   const who=await actor(c,token);const memberships=await membershipRows(c,who,token);if(memberships.length>100)throw new AuthError('CONFLICT',409);
   const identity=(await c.query('SELECT * FROM app.current_session_identity($1::bytea)',[hash(token)])).rows[0];
   if(!identity)throw new AuthError('UNAUTHENTICATED');
   const roles=(await c.query('SELECT DISTINCT role FROM app.platform_operator_bindings WHERE user_id=$1 AND effective_from<=now() AND (effective_to IS NULL OR effective_to>now()) ORDER BY role',[who.user_id])).rows.map(r=>r.role);
   const passwordAvailable=settings.localEnabled?(await c.query('SELECT app.local_has_credential($1::bytea) AS available',[hash(token)])).rows[0].available:false;
   return{user_id:who.user_id,display_name:identity.display_name,username:identity.username,locale:who.locale,membership_ids:memberships.map(m=>m.membership_id),platform_roles:roles,auth_level:who.auth_level,password_available:passwordAvailable};
  }),
  memberships:token=>transaction(pool,async c=>{const rows=await membershipRows(c,await actor(c,token),token);if(rows.length>100)throw new AuthError('CONFLICT',409);return rows;}),
  requireTenant:(token,tenantId)=>transaction(pool,async c=>{
   const who=await actor(c,token);await c.query("SELECT set_config('app.tenant_id',$1,true)",[tenantId]);
   const member=(await c.query("SELECT m.id FROM app.tenant_memberships m JOIN app.organisations o ON o.id=m.tenant_id WHERE m.tenant_id=$1 AND m.user_id=$2 AND m.status='active' AND m.effective_from<=now() AND (m.effective_to IS NULL OR m.effective_to>now()) AND o.status IN ('onboarding','active')",[tenantId,who.user_id])).rows[0];
   if(!member)throw new AuthError('NOT_FOUND',404);return member.id;
  }),
  logout:({token,key,correlationId})=>transaction(pool,async c=>{
   const who=await actor(c,token,{revoked:true});const digest=hash(who.session_id+'\0'+key);
   // Local sign-in records password proof. OIDC sessions may lack the optional sid claim.
   const result={oidcSession:who.local_password_version===null};
   if(who.revoked_at){if(!Buffer.from(who.logout_key_hash||[]).equals(digest))throw new AuthError('UNAUTHENTICATED');return result;}
   const changed=(await c.query('UPDATE app.sessions SET revoked_at=now(),logout_key_hash=$2,updated_at=now(),version=version+1 WHERE id=$1 AND revoked_at IS NULL RETURNING id,version',[who.session_id,digest])).rows[0];
   if(!changed){const current=await actor(c,token,{revoked:true});if(!Buffer.from(current.logout_key_hash||[]).equals(digest))throw new AuthError('CONFLICT',409);return result;}
   await appendAudit(c,settings,{userId:who.user_id,action:'identity.logout',resourceId:who.session_id,correlationId,authLevel:who.auth_level,beforeVersion:changed.version-1,afterVersion:changed.version});
   return result;
  })
 };
}
