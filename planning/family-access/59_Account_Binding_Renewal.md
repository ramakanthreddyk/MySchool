# Active guardian account proof renewal

Implementation contract confirmed 23 October 2026. Renewal is limited to an
existing **active** guardian/account binding. It must re-establish the exact
same guardian and claimed membership/user relationship; an account identity
change requires a separately reviewed lifecycle and is outside this owner.

## Required source and review

The applicant account must submit a fresh, live account invitation for the
same guardian and exact current membership/user. The invitation retains the
existing issuer, verified-contact, source-version and claim checks. Renewal
requires its exact invitation version and the current binding version.

A separate restricted identity-evidence object is required. It must use the
claimed invitation as its only source, have current clean scanner provenance,
and be downloaded by the deciding reviewer after the latest scan. The reviewer
must differ from the invitation issuer, claimant and uploader, and explicitly
attest that identity was independently reviewed. Labels, contact matches and
account possession alone do not establish identity.

The owner requires current same-binding organisation safeguarding renewal,
view and personal/contact clearance, separate account-label clearance, actual
MFA/strong authentication, current capability, exact trusted evidence
principal and a separately approved current D11
`registry.guardian_account_renewal` policy. Its closed technical profile is
`schema_version: 1`, `profile: guardian_account_renewal_v1`,
`method: independent_document_review`, bounded
`maximum_claim_age_minutes` (1–1440),
`maximum_evidence_age_days` (1–30), and `required_auth` (`mfa` or `strong`).
The profile and permission definitions do not assign a role, principal,
policy, capability grant or approval.

## Atomic effect and irreversible revocation

The command appends one immutable proof-generation row and advances only the
active binding's `verified_at` and `version`. A stable idempotency key, exact
binding If-Match, invitation version, source versions, policy pins, evidence,
reviewer, command, audit and event are checked and committed atomically.
Retries reauthorize the same source and policy and return the closed id/version
receipt without repeating effects.

Renewal never changes `guardian_id` or `membership_id`, changes status, accepts
a revoked binding, restores purpose grants, or creates new purpose/portal
access. Revocation remains permanent for the binding and its existing purpose
grants. Forward migration 0039 adds the private generation table and owner
guards; migrations 0001–0038 are immutable.

## Responsive consumer and evidence boundary

The account review screen may distinguish a fresh claim matching an active
binding from an unbound account claim. It offers renewal only through the
separate current renewal permission/capability. The typed API returns no member,
user, evidence, verifier, policy or provider identifiers. Private labels,
evidence selection, reason and uncertain request state are disposed on
permission, session, context or view loss. School-facing errors remain
non-diagnostic.

Renewal remains unreleased until migration/RLS, active/revoked/source-mismatch
and retry tests, the actual invitation-to-proof HTTP/database journey, and
responsive desktop/phone behavior pass together. Test-only synthetic proof
fixtures are not acceptance evidence for the prior verification journey.
