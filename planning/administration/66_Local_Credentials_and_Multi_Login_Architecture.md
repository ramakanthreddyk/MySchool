# Local credentials and multi-login architecture

The platform-operator → reviewed school administrator → scoped school-user/student handoff is now specified in [document 69](69_Platform_to_School_Administrator_Handoff.md). That handoff makes first-time account issuance and local MFA explicit prerequisites; the first local-password slice below does not claim them.

## Goal

Add school-managed username/password access without changing the existing user, membership, role, scope, capability, policy or tenant hierarchy. A person may later authenticate with a local credential, an OIDC identity (including Google), or a verified phone provider identity; all resolve to the same existing `app.users` record and current access is still evaluated from memberships and bindings.

## Security decisions

- Passwords are never stored, logged, returned, audited or recoverable. The server stores a salted, memory-hard verifier only.
- An administrator may issue a temporary password, but it is immediately marked `must_change`; it is valid only for a bounded setup window and is revoked after a successful password replacement.
- Local credential sign-in is rate-limited by requester and normalized identifier, records only safe outcome metadata, creates the existing cookie-backed session, and invalidates active sessions whenever a password is issued, changed, disabled or reset.
- A password alone establishes `basic` assurance. Sensitive existing owners continue to require their existing MFA/strong gates. Local MFA (TOTP/passkey) must be enrolled before an administrator can exercise those protected owners through local sign-in.
- Reset and credential issue are narrow, current-authority commands. They must require the current authorised administrator, exact target user/member, MFA/strong assurance, capability/permission and scoped hard-denial checks; no role, membership, policy, approval, guardian link or account binding is created by credentials.
- Username identity is a global, canonical, case-normalized identifier. Phone identifiers are separate verified identities; raw phone values are not treated as credentials or proof merely because they are entered.
- Google sign-in remains a standard OIDC provider configuration. Phone sign-in needs a separately reviewed SMS/voice provider and verified number-binding lifecycle; neither is faked locally.

## Dependency order

1. Forward-only local-credential/login-attempt/one-time-bootstrap schema with RLS, no public grants and migration coverage.
2. Local password verifier, throttling, login, forced change, session/audit integration and desktop/phone consumer. Existing OIDC remains available when configured.
3. Local MFA enrollment/challenge and recovery governance. Until then, local-password users cannot use existing MFA/strong school-owner actions.
4. Scoped school credential-administration owner/API/UI for existing, authorised identities/members. It can issue a temporary password or reset a credential, never reveal one.
5. Reviewed one-time server-side initial-operator bootstrap, with an explicit deployment secret and expiry. It creates no school, membership, role, policy or approval except the explicitly reviewed initial platform operator binding; it is disabled after use.
6. Provider adapters: Google through OIDC; phone only after provider and evidence/anti-enumeration/number-change policy approval.

## Explicit non-goals in the first local-password slice

- No default shared school password, browser-side credential storage, self-registration, SMS, Google configuration, password recovery by email, role assignment, tenant membership creation or staff/guardian identity proof.
- No weakening of the existing strong/MFA gates, tenant RLS, current scope checks, access-version revocation or audit chain.

## Acceptance evidence

- Isolated SQL verifies forced RLS, no ordinary runtime table grants, normalized uniqueness, verifier-only storage and session invalidation.
- HTTP tests cover valid/invalid login without account enumeration, throttling, lockout expiry, forced change, changed-password replay denial, logout and current membership/access revocation.
- Browser desktop/phone tests cover local login, forced password change, access loss, logout and no password persistence in DOM/storage/logs.
- OIDC regression remains green; the same user can use either configured identity without merging or changing their authority.
