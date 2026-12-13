# Local platform administrator access

## Deployment update — 30 October 2026

The configured database now has migrations 0059–0062, applied after a rollback-
only migration/grant preflight. Backend startup and the existing seeded school
login were checked against PostgreSQL. Three PostgreSQL tests passed, including
rolled-back local platform browser onboarding and employee identity checks;
their synthetic approvals are not real reviewer provisioning. Profile contract
consumer/audit inconsistencies were also corrected. Independent reviewer setup,
factor recovery, owner concurrency and complete deployment acceptance remain open.
The checkpoint below records the earlier state before this application.

## Current checkpoint — 29 October 2026

Forward migration 0061 connects the existing platform account, reviewed
onboarding and profile owners to the private session-bound assurance helper.
It also corrects the PostgreSQL profile-list text projection. The application
and UI use a preliminary assurance check and recheck the SQL owner. Local
bootstrap now permits a completed distinct candidate only with a trusted owner,
completed sponsor, active authenticator and installed migration; it grants a
24-hour operations binding, not reviewer authority. These migrations have not
been installed on the designated database.

In a rolled-back Chrome/PostgreSQL test, a synthetic operator changed a
temporary password, enrolled TOTP, issued a distinct school administrator
login, and that administrator changed its temporary password. An unreviewed
request was denied; a separate synthetic security-review fixture then allowed
onboarding, owner membership and same-key replay. Expired MFA cleared private
form state; the form was also checked at phone width. Five focused
bootstrap/MFA/provider-owner tests and a separate signed-provider desktop/phone
browser test passed. The PostgreSQL fixture, review and migrations were rolled
back. The browser test did not use the real bootstrap command and the security
review was synthetic: neither is real reviewer approval.

The local-only independent security-reviewer provisioning and factor-loss
recovery processes are not implemented or validated. Canonical and generated
API/RBAC/consumer descriptions still contain strong-only wording and must be
reconciled before release; the existing inventory schema mismatch also remains.
Concurrency, full phone local login, interactive trusted CLI, actual independent
review and persistent deployment remain unverified. Do not treat this synthetic
journey as release acceptance.

## Historical plan and earlier blocked checkpoint

29 October 2026. User direction: username/password must be the primary path,
with OIDC an optional parallel provider. The existing local login already uses
server-side password verification and opaque HttpOnly session cookies; a JWT is
not necessary to avoid OIDC. Local password plus authenticator currently yields
`mfa`, while platform operations require recent `strong` provider assurance.
An initial platform operator bootstrap also requires an external identity.
Consequently turning OIDC off alone does not produce usable platform-admin
credentials or permit organisation onboarding.

## Implement in dependency order

1. Configuration: support explicit `OIDC_ENABLED=false` without deleting the
   optional OIDC adapter; local auth remains independently configurable.
   **Source written, untested.** Existing auto-detection remains when the flag
   is absent. No configuration or running environment was modified.
2. Define a platform-specific local MFA authorization policy: require an active
   verified local password and enrolled authenticator, current recent MFA
   verification, the exact current platform binding and an independent trusted
   bootstrap sponsor. Basic password sessions must not pass. Do not relabel
   local MFA as global `strong` or thereby unlock unrelated strong-only owners.
   The current session record does not establish that an `mfa` session began
   with a local password: local authenticator helpers can also operate on other
   eligible sessions. Add transactionally recorded, revocable session-specific
   password and factor provenance before authorizing the local path.
   **Source prepared:** forward migrations 0059 and 0060 record session-bound
   password/factor versions and recent verification, and add an ungranted
   platform-only assurance primitive. A synthetic PostgreSQL check passed inside
   a rolled-back transaction. Existing platform owners do not use the helper,
   and these migrations are not installed on the designated test database.
3. Implement the trusted local-operator bootstrap with exact target and expiry,
   transactional audit, single-use closure and no implicit organisation,
   membership, policy or reviewer creation. Preserve the existing external
   identity option and provide a controlled factor-loss recovery design.
   **Partially prepared, not available:** the trusted bootstrap now distinguishes
   external and local targets and checks a completed local credential and active
   authenticator under locks. The local branch deliberately refuses to create a
   binding while the platform owners are closed. The CLI refuses it before
   connecting, so the one-time bootstrap cannot be consumed prematurely.
   `auth:prepare-operator` can prepare an explicitly confirmed distinct
   unprivileged candidate against the trusted owner database, after a completed
   local sponsor; it creates no role or review and runs no migrations.
4. Add a forward migration after the latest shipped migration to update the
   platform-specific SQL owners for account issue, reviewed organisation
   onboarding, and profile operations. Recheck current session, recent MFA,
   local credential/factor and platform binding inside each transaction; retain
   separate reviewed owner and current independent reviewer requirements,
   version checks, idempotency, audit and revocation. Preserve all shipped SQL.
5. Update server and UI platform gates, bootstrap guidance, canonical operation
   contracts and typed consumers together. Provide clear reauthentication and
   expiry behavior; OIDC must continue as a parallel path.
6. Before release, use isolated synthetic fixtures to prove local password-only
   denial, MFA success and expiration, replay and factor/session revocation,
   cross-role and independent-review denials, audit rollback, concurrent retries,
   OIDC regression and a desktop/phone operator-to-reviewed-owner journey. Also
   verify real PostgreSQL behavior and the controlled recovery process. Test
   approvals never become live business approvals.

No live account, role, policy, migration or deployment has been created by this
plan. Platform-local onboarding remains unavailable until the remaining owners
and their evidence are completed.

## Browser checkpoint — 29 October 2026

Chrome against the user-designated PostgreSQL test database completed synthetic
local password replacement and TOTP enrollment. The platform operator binding
was a test-only fixture. The onboarding form remained unavailable, and profile
listing, administrator account issue and reviewed onboarding returned 403.
All fixture data and the temporarily applied migrations were rolled back.
Consequently this is a confirmed blocker, not a successful end-to-end platform
administrator journey. See [STATUS.md](../../STATUS.md#current) for subsequent Platform Admin verification.
