# Account invitations and authenticated ownership claims

Implementation slice: 20 October 2026, after document 46. Four operations implement invitation create/list/revoke and authenticated self-claim, with responsive staff and account forms. Declared inventory: 54/291 tables, twenty migrations, 74/1155 operations and twelve partial staff modules. Migration 0020 is prepared, not applied. All nineteen prior SQL files are preserved. Functional/database/browser tests remain deferred by user instruction.

## Scope and current authority

An invitation permits a current authenticated tenant member to submit a pending account ownership claim. It does not establish identity, bind a guardian account, create a user/membership/role, enable a channel or grant purposes/portal access. The claimant must already have a current active membership through an independently authorized owner; this flow cannot bootstrap membership. Verified contact matches are not account proof.

Creation requires an active actual guardian and an exact current independently verified contact/proof under that guardian. A current organisation safeguarding reviewer binding must cover guardian account-invite/view/personal and contact personal permissions; related-school denials win. Actual MFA/strong authentication, the current account-invite entitlement/capability and an independently approved organisation `registry.guardian_account_invitations`/D11 policy are required. A separately provisioned current evidence principal must hold the exact operation permission, account-invite capability and organisation scope. No authority is automatically assigned.

The closed D11 selected option has exactly five fields:

| Field | Bound |
|---|---|
| schema_version | 1 |
| profile | guardian_account_invitation_v1 |
| lifetime_minutes | Integer 15–1440 |
| max_pending | Integer 1–5 per actual guardian |
| required_auth | mfa or strong |

Existing policy workflow, current independent approver, scope/effective/review checks apply. These definitions are not production approvals. Migration 0020 declares the two permission keys and account-invite capability with guardian-view dependency only; it assigns no role, entitlement, plan, membership or policy.

## Invitation source, code and authenticated claim

`guardian_account_invitations` privately retains immutable guardian/contact/proof IDs and versions, issuer membership/session hash, token hash, origin command and finite expiry. Token codes derive from a private purpose-separated HMAC and immutable invitation/command identity. Only hashes are persisted; create retries return the original code/expiry after current source authorization and never extend its lifetime. A key change cannot remint an old code through replay. Keep the existing HMAC key available for in-flight recovery; explicit revocation, expiry and issuer-session loss govern redemption.

The issuer's original actual session remains a prerequisite. A narrowly granted server helper rechecks the session hash, active user/member, security version, expiry/revocation and original MFA/strong level without exposing sessions to the evidence database role. Redemption then checks the issuer's current organisation role, personal permissions, capabilities, D11 policy pins and actual guardian/contact/proof versions. Logout, suspension, source change or approval drift denies the invitation. Its displayed expiry is an upper bound; the issuer session can end usability earlier.

The claimant submits only the opaque code and explicit confirmation, with a stable request key. The current authenticated session supplies the actual user and membership; request-authored account IDs are not accepted. Actual MFA/strong and the approved authentication level are required. Issuer and claimant must be different users, even across memberships. Exactly one claimant is recorded. The result contains invitation ID/version only, with no guardian/contact names, values, IDs or issuer labels. A pending claim is not independent identity verification.

Claimed user/membership/time/command are immutable. Tenant FKs, current owner command attribution, original live issuer session and source checks guard commits. Registry-root serialization also prevents reassignment of either an issuer or claimant membership to a different account after any retained invitation. Status/expiry/access-version changes remain governed by their existing owners. No binding table is written.

## Revocation, receipts and privacy

Authorized staff can list at most 100 retained invitations for the actual guardian and explicitly revoke pending or claimed invitations. The bounded projection contains only invitation ID/version/status/expiry, with no claimant identity or code. Revocation remains possible after source guardian inactivation or issuer-session loss, using the revoker's own current authority/policy. Creation and redemption still require an active guardian. Revocation invalidates the pending claim; it does not revoke an account binding because this owner creates none.

Creation pins guardian If-Match; revocation pins invitation If-Match. Self-claim checks the pending row under lock and accepts no client If-Match or membership ID. Every mutation uses a stable key/request hash, private immutable typed policy/reason intent and registered closed id/version receipt. Invitation/claim state, command receipt, audit and event commit atomically. Exact replay reauthorizes current source/actor/policy and emits no repeated effects; claimed, revoked or expired codes cannot be reused as a fresh claim. Retained quota is 100 invitations per guardian/1000 per tenant plus the approved live pending bound.

Staff controls select a verified contact and show the generated code for manual sharing through an approved process. No email, SMS or external message is sent. Current members can enter a code in their selected organisation workspace without staff role permissions; only the bounded authenticated self-claim owner runs. Codes, reasons and request identities stay in view memory and POST bodies, never URLs, browser history or local storage. View/context/access/session changes clear and abort private state. The existing theme and school-facing messages remain.

## Evidence and next owner

Static syntax, independent OpenAPI and structural contract/DAG checks are retained under `planning/brain/evidence/account-invitations-static-*`. Exact canonical contract review precedes snapshot refresh. Existing migration/table/readiness/receipt fixtures were maintained but not executed. No migration, functional/database/provider/scanner/browser test ran for this slice; no new passing runtime checkpoint or broad task completion is claimed.

Final acceptance must cover tenant/source/contact/proof mismatches, related-school denials, new permission/capability provisioning, issuer session/role/policy revocation, guardian inactivation with cancellation, same-user claims across memberships, membership reassignment races, expired/revoked/already-claimed codes, concurrent claims/revokes, quota bounds, exact/changed/lost-response retries, immutable SQL state/receipts, 19-to-20 upgrades and desktop/phone private-state clearing.

Next: a separately reviewed owner must inspect the pending claimed account and collect exact independent identity evidence, then create the canonical guardian account binding with immutable proof attribution and current source/version checks. A token, session, contact match or pending claim alone cannot approve identity or assign access. Purpose grant/revoke and narrow portal children follow; retained-proof renewal/access and controlled membership onboarding remain separate. Provider selection stays deferred.
