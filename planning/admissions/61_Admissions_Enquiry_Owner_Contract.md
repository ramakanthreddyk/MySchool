# Admissions enquiry owner: unreleased contract

The `enquiries` table installed by migration 0023 remains private. Its generic catalogue operations are not executable routes. This contract records the engineering defaults following the user's “do what is needed” response; it does **not** approve a jurisdiction, retention period, consent basis or a public collection form.

Jurisdiction is now India. The binding engineering baseline and primary sources are in [document 63](63_India_Admissions_Data_Protection_Baseline.md). India does not provide a universal statutory admissions-enquiry retention number; a school-approved maximum cap and purpose-end condition remain necessary. This contract does not permit an unverified staff attestation to stand in for consent or verifiable parental consent.

The private consent-evidence source-owner contract is [document 64](64_India_Admissions_Consent_Evidence_Owner.md). It is deliberately separate from an enquiry and from publication/guardian proof types.

The first intake mode is staff-entered only. A school-specific, independently approved `admissions.enquiry` D11 policy must be effective and bound to the exact school. Its closed `admissions_enquiry_v1` profile requires an explicit jurisdiction country/subdivision, retention duration, `staff_only` mode and consent-evidence requirement. The parser is in `backend/admissions/policy.mjs`; no sample value from tests is a product default. Its preflight also requires exactly one effective, audited `admissions_enquiries` retention version, a current independent reviewer, a future review date and the same duration. `backend/privacy/retention.mjs` only checks these prerequisites; it does not issue approvals or execute expiry.

Before releasing `enquiries_list/view/create/edit`, implement and verify:

1. A real consent-evidence source and attribution path for the applicant or authorized representative. Staff-entered timestamps or checkbox attestations alone do not establish proof. Require collection purpose and source provenance, with no public intake or unsolicited contact channel.
2. A retention owner that pins the approved profile/version to each enquiry, calculates expiry using the school's applicable policy, executes expiry/redaction with legal-hold handling and auditable outcomes, and makes policy changes safe for existing records. Migration 0045 installs the canonical retention-policy and legal-hold tables privately; it does not release either owner or a deletion worker. The read-only admissions hold predicate blocks broad, exact and malformed live holds; its category transaction lock must also be taken by future hold writers. No expiry worker may treat this predicate alone as permission to erase. Closing an enquiry is not erasure.
3. School-scoped staff same-binding action/view and separate restricted-contact clearance, current MFA for writes, hard denials, active school and policy checks. No admissions role is auto-assigned by catalogue eligibility.
4. Forward-only narrow SQL privileges and version-checked owner writes; transactional history, audit, declared events and closed id/version retry receipts. Unknown status changes and other-school references must stay physically blocked.
5. Canonical closed request/read projections, typed client/route parser and responsive staff list/detail/create/edit controls with access-loss private-state disposal. Public form and applicant self-service remain separate future decisions.
6. Isolated signed-HTTP/database and desktop/phone tests for consent proof, policy withdrawal, expiry/legal hold, other-school/restricted-contact denial, version conflicts, replay after source revocation and source-owner prerequisites. Then review the exact contract delta before any brain snapshot refresh.

The missing jurisdiction and retention choice is not filled with an engineering guess. Until a school has a reviewed policy and the evidence/retention owners above, applicant contact collection remains unavailable.
