# 27 — Identity and tenant foundation

Provider choice is deferred by the user. Configurable OpenID Connect replaces a fixed vendor choice; production never loads the fixture adapter. Unconfigured login stays visibly disabled; partial configuration fails startup.

## Implemented boundary

Managed code flow uses S256 PKCE, state, nonce, issuer/audience/expiry and asymmetric JWKS signatures through [openid-client](https://github.com/panva/openid-client). Browser secrets remain HttpOnly cookies; the DB stores only session hashes. Encrypted login transactions are consumed atomically before token exchange, so callbacks remain single-use across restarts/replicas. This follows [OAuth security guidance](https://www.rfc-editor.org/rfc/rfc9700.html).

Existing active users link by verified issuer/subject. There is no email matching, automatic enrolment/membership/owner creation. `/api/v1/me` reports current memberships and independently dated platform roles. Membership lists expose only the actor's current memberships and permitted organisation lifecycle. Expiry, suspension and security-version changes deny protected requests.

Logout requires exact approved Origin, custom header, idempotency key and an empty body. It atomically revokes the local session and appends global HMAC audit. Same-key replay keeps one logout event; old-cookie `/me` remains denied. Optional provider logout follows [RP-initiated logout](https://openid.net/specs/openid-connect-rpinitiated-1_0.html). Actual provider-wide termination/backchannel behavior remains a selected-provider acceptance requirement.

Tenant checking denies nonmembers. Authorized access-context requests return explicit 501 until scoped role/school/entity/field/capability projection is implemented. Membership alone never authorizes school actions. Auth level stays basic; no MFA or privileged operator action is claimed.

## Database change

Migration 0001 is unchanged. Migration 0002 adds external identities, sessions, service-principal references, operator bindings, global audit and auth_login_transactions. Eleven tables are installed incrementally. The target overlay now has **287 tables, 3,290 columns and 955 FKs**, with **1,722 tracked tasks**. The added login table is internal operational state, with no public CRUD.

Login state includes hashed browser/state bindings, a keyed requester hash, encrypted PKCE/nonce, key ID, approved return path, expiry and consumption timestamp. Five-minute TTL and per-requester limits bound normal use; ingress throttling remains necessary for distributed traffic. Runtime can append/read audit but cannot update/delete it. No fixture user or operator is seeded into external databases.

The own-membership SQL projection resolves current session/user authority without arbitrary tenant assignment. It does not replace school/entity/action/field checks. Explicit global identity permissions belong to the trusted server role; browser DB access remains forbidden.

## Web and contracts

Responsive login/session/organisation selection use the configured backend. Current memberships are rechecked; private UI clears on logout/refresh/context change. Request generations prevent stale asynchronous responses from repopulating data after logout. No tokens or membership caches enter localStorage.

Identity DTO types/routes are generated from canonical OpenAPI. Browser transport uses credentialed requests and logout headers. The three implemented identity operations explicitly declare cookie sessions; other bearer APIs remain future work. [auth-web.json](../contracts/auth-web.json) pins adapter routes, proof/storage/cookie requirements and limitations; brain drift checks and identity-task hashes include it.

## Validation and next slice

SQL/HTTP/provider-fixture tests cover signatures, issuer/audience/nonce/expiry, state/browser, PKCE failure, callback replay, unlinked/zero-membership users, dated operator roles, tenant denial, membership/security revocation, encrypted/expired/rate-limited state, logout CSRF/idempotency/audit and migrations. Browser tests exercise desktop/360px phone login, own tenant display, membership revocation, HttpOnly storage, overflow and logout using signed-token fixtures. This is separate from real provider/network/TLS acceptance.

Next: scoped RBAC/access-context and controlled onboarding, then setup/enrolment and attendance. External PostgreSQL, provider selection, MFA/recovery/backchannel, audit anchoring/independent review and complete field/capability guards remain gated. No broad task is marked done from partial results.
