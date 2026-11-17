# Local password sign-in — first implementation

## Current status — 2026-10-28

This document records the first local-password slice and its original test evidence. The current source also has local authenticator MFA, reviewed school staff-login issue and limited same-school password reset, plus an unrun trusted platform-operator bootstrap command. These later features and their live prerequisites are tracked in [the platform-to-school handoff](69_Platform_to_School_Administrator_Handoff.md) and the newest [HANDOFF](../archive/HANDOFF.md). Railway's last verified state is 51 migrations; source migrations 0052–0057 are not applied there. The original results below predate those later features.

Local username/password authentication uses the existing user/session/membership system. OIDC remains independently configurable. Signing in never assigns school roles or grants membership.

## Trusted local setup

```powershell
npm run auth:configure
npm run auth:setup
```

The first command enables local authentication and generates independent random server keys in the existing ignored `.env.runtime`; it prints no keys. The second prompts for a username, display name and hidden temporary password, using the trusted `MIGRATION_DATABASE_URL`. Its initial-account path runs once and requires an empty user directory. It creates no organisation, school, membership, role, policy or platform-operator binding.

For an existing active user, issue/reset a temporary credential explicitly:

```powershell
npm run auth:setup -- --user-id EXISTING_USER_UUID
```

To reset an account without re-entering its existing username:

```powershell
npm run auth:setup -- --user-id EXISTING_USER_UUID --preserve-existing-login
```

This reset mode requires an existing local credential and preserves its username; it cannot issue a new credential. An existing username cannot be renamed by reset. Resets revoke old sessions. Provisioning is attributed to a database-owner operator principal with an empty business-authority manifest, rather than falsely attributing a reset to its target user.

Restart the backend after configuration and open `http://localhost:5173/`. A temporary password expires in 24 hours and must be replaced before a workspace session is issued. The replacement proof is a one-use, ten-minute HttpOnly cookie pinned to credential and user security versions. The user can return to sign-in after an uncertain response.

## Security and contract

- Usernames are globally unique, normalized ASCII identifiers of 3–64 characters. A numeric phone ID is only a username; it does not establish telephone ownership or SMS authentication.
- Passwords use 32-byte random salts and `scrypt` (`N=131072`, `r=8`, `p=1`, 64-byte verifier), with at most two derivations per process. See [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt) and [Node crypto](https://nodejs.org/docs/latest-v22.x/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback).
- New passwords require 15–128 characters, NFC normalization and a different value from the previous password. A small common-password rejection list is included; it is not a complete breached-password service.
- Persistent HMAC requester/identifier buckets limit attempts before expensive verification: 20 per address/five minutes and ten per identifier/fifteen minutes. Invalid credentials use a generic response. Stored buckets contain no raw username or address.
- Password replacement atomically updates the verifier, advances account security version, revokes previous sessions, consumes challenges, issues a basic session and appends HMAC audit. Audit failure rolls back all effects. Completion rechecks current account/credential state under locks.
- Credential tables force RLS with no ordinary runtime table grants. Only closed helpers are granted when local authentication is configured. Historical identity and worker grants remain independent of migration 0052.
- Browser passwords are cleared on success/failure/context loss and never enter local storage, generic DTOs, command receipts, audit payloads or logs. HttpOnly cookie, Origin and custom-header protections are preserved.

| Operation | Closed input | Result |
| --- | --- | --- |
| `GET /auth/status` | None | Enabled/local/OIDC flags |
| `POST /auth/password/login` | `username`, `password` | Required change or signed-in status; secret only in HttpOnly cookie |
| `POST /auth/password/change` | `new_password` and one-use replacement cookie | New basic session |
| `POST /api/v1/me/password` | Current session, `current_password`, `new_password` | Rotated basic session; old sessions revoked |

These three credential proofs require reauthentication after uncertain results and do not store reusable command receipts. The delivery validator pins this exception to the exact three operations/paths; other owner writes retain idempotency/version rules. DTOs/routes are generated from the canonical definitions.

Forward migration 0052 adds four private global tables. Four operations including status are counted in inventory. The canonical upload-owner builder also removes the unused `object_uploads.view.restricted` declaration after hiding its source-proof fields, resolving review 67's structural-validator failure without inventing a role or granting authority.

## Remaining scope at the first implementation checkpoint

At this checkpoint, local passwords established basic assurance. School-admin credential management in the web UI, local MFA, recovery, independent identity/membership bootstrap, verified phone/SMS login and Google provider configuration were separate owners. The initial account could sign in but needed a reviewed membership/role workflow to obtain school access. Family-history SQL and deep-link defects from review 67 were open at this checkpoint; see the current status above for later work.

Observed test results: 153/153 serial automated checks, 16/16 clean sequential desktop/phone browser scenarios, independent OpenAPI parse, structural validators and 34 delivery-plan cases pass on the unchanged source seal recorded in the latest [HANDOFF](../archive/HANDOFF.md). All prior 51 migration hashes remain unchanged. Preserve published SQL and use forward migrations for later corrections.

At this checkpoint an isolated disposable preview used ephemeral PGlite and created no real school data. Automatic approval review blocked applying 0052 to the configured Railway database and restarting the existing backend without explicit authorization for that remote mutation. The later source now includes migrations through 0057; consult the newest HANDOFF before any database or service action. No real initial account was created by this checkpoint.
