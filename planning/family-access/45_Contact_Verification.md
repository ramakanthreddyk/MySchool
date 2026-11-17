# Independent contact evidence and verification

Implementation slice: 20 October 2026, after document 44. Adds `guardians_verify-contact`, private `guardian_contacts_evidence_list`, contact-specific restricted uploads and responsive contact reviewer controls. Declared inventory: 53/290 tables, eighteen migrations, 67/1151 operations, twelve partial staff modules. Migration 0018 is prepared, not applied. All seventeen prior migrations are preserved. No functional/database/scanner/browser testing ran; final testing remains deferred by user instruction.

## Exact contact source and authority

`object_uploads` now has exactly one immutable source: existing `guardian_link_id` or new `guardian_contact_id`. Existing link uploads retain their identities. Contact upload quota, current version, guardian version and evidence policy/principal digest are scoped to the actual contact, never a route guardian or a relationship document. `guardian_contact_proofs` retains one immutable contact/version/evidence/verifier/command association under tenant FKs and forced RLS; source fields are system-only and excluded from generic DTOs/exports.

The actual contact FK resolves an active shared guardian. A current organisation safeguarding reviewer binding must cover `guardians.verify-contact`, guardian view/personal and contact personal clearance, with current `students.guardians.verify-contact` and guardian view capabilities. All actual related-school hard denials win. School-only authority cannot verify a shared contact. Actual MFA/strong authentication and an explicitly provisioned separate evidence SQL credential/current tenant principal with exact operation permission, capability and organisation scope are required. No role, policy, principal, membership or approval is seeded.

Current independently approved organisation `registry.guardian_contact_evidence`/D11 uses the existing closed `guardian_evidence_v1` storage/scanner profile from document 43. Its compatibility field `max_objects_per_link` bounds retained objects per actual contact for this owner. Existing size/type/retention/lifetime/authentication/engine/signature/scan-attempt rules apply. Existing policy workflow, current independent approver, effective date and review date checks remain mandatory.

Verification additionally requires current independently approved organisation `registry.guardian_contact_verification`/D11. Its selected option has exactly five fields:

| Field | Bound |
|---|---|
| schema_version | 1 |
| profile | guardian_contact_verification_v1 |
| contact_kinds | Nonempty unique subset of email, phone, address |
| contact_purposes | Nonempty unique subset of communication, emergency |
| maximum_evidence_age_days | Integer 1–90 |

These are contract definitions, not approved production settings. The deciding user must differ from the exact contact creation audit actor and evidence uploader user, including across multiple memberships. Unattributed legacy contacts require a separate reviewed migration. Current exact-source finalized restricted evidence, latest clean scan/provenance, nonfuture bounded scan age and an actual deciding-user download audit after that scan are required. Link-bound evidence is rejected. A clean file alone does not establish control of a contact channel; an independent human explicitly reviews the evidence under the approved policy.

## Transaction, SQL and replay

The existing canonical command takes exactly `reason`, `guardian_contact_id` and `verification_evidence_id`; If-Match is the selected contact version, not the guardian version. It changes only server-timed contact `verified_at`, version and update time. `channel_allowed` stays false. Private typed intent pins reason, evidence and verification policy ID/version/hash/binding. Contact change, immutable proof, registered owner audit/event and closed contact id/version receipt commit atomically. No contact value or proof/verifier ID is returned in that receipt.

Forward SQL 0018 adds the exclusive contact source FK, freezes contact upload identity and proof rows, guards retained verified contact identity/time/channel, and defers exact independent clean-source/command/download attribution checks until commit. Existing legacy proof is preserved. Explicit evidence grants gain only selected contact verification columns and proof insert/read privileges; ordinary web/activation-worker credentials gain no proof writes. Unsupported channel changes and proof replacement remain gated.

Same-key retries reject changed requests, reauthorize current actor/principal and both policies, match private saved verification policy pins, reconstruct the original contact-version evidence digest, and require the exact immutable proof/current clean object. Current contact/guardian/evidence-policy drift denies replay. A verified contact stops accepting pending evidence operations; retained-proof access needs its own reviewed owner. Exact replay adds no audit/event/proof.

## Responsive controls and acceptance

The guardian contact list exposes a contact evidence section only with advisory organisation/action/personal access and actual MFA/strong authentication. Backend checks remain authoritative. The existing typed evidence/reviewer components support contact sources, bounded candidate listing, checked download, explicit reason/decision and exact lost-response retry. IDs, tokens, file contents and reasons remain in memory, abort and clear on context/view/access/session changes. Routine pages keep school-facing messages and the navy/lavender/off-white theme.

Static syntax/OpenAPI/contract/DAG evidence is retained in `planning/brain/evidence/contact-verification-static-*`; exact contract changes are reviewed before refreshing the brain snapshot. No new runtime checkpoint or broad task completion is claimed. Existing migration/table/receipt fixtures were maintained but not executed.

Final acceptance must cover tenant/guardian/contact mismatches, link/contact evidence substitution, scoped personal denials, school-only denial, same-user reviewer across memberships, missing/duplicate source attribution, revoked human/principal/policy, source-version/policy drift, scan provenance/age, actual download audit, concurrent and lost-response retries, corrupt receipts, immutable SQL proof/source rules, 17-to-18 upgrades and desktop/phone private-state clearing.

Next: actual independent account binding, link activation/restriction/revocation, purpose grant/revoke and narrow portal children. Contact verification does not enable messaging, login, account binding, consent, payer rights or portal access. Provider selection stays deferred; real deployment approvals/principals and final storage/scanner/database/browser acceptance remain open.
