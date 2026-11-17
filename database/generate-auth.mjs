import fs from 'node:fs';
import {compile,foundation} from './generate.mjs';
const added=['external_identities','sessions','service_principals','platform_operator_bindings','platform_audit_records','auth_login_transactions'];
const destination=new URL('./migrations/0002_identity.sql',import.meta.url);
// Never overwrite a published migration; future changes get a new version.
const policies=`
CREATE POLICY own_membership_projection ON app.tenant_memberships FOR SELECT
 USING (user_id IN (
 SELECT s.user_id FROM app.sessions s JOIN app.users u ON u.id=s.user_id
 WHERE s.token_hash=decode(COALESCE(current_setting('app.session_hash',true),''),'hex')
 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.status='active'
 AND u.security_version=s.security_version
 ));
CREATE INDEX auth_login_expiry ON app.auth_login_transactions(expires_at);
CREATE INDEX auth_login_requester ON app.auth_login_transactions(requester_hash,created_at);
CREATE INDEX sessions_user_expiry ON app.sessions(user_id,expires_at);
`;
fs.writeFileSync(destination,compile(added,{existing:foundation})+policies,{flag:'wx'});
console.log('Created immutable identity migration.');
