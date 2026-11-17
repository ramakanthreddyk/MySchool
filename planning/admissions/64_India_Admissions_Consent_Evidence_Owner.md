# India admissions consent-evidence owner

This contract implements the prerequisite in documents 61 and 63. It is a private foundation: it does not release an enquiry route, public form, runtime grant, provider integration, or direct database access for browsers.

## Why a separate owner is required

`enquiries.consent_recorded_at` is only a legacy timestamp. It has no notice version, stated purpose, representative verification, withdrawal state, independent review, immutable source record, or binding to a retention decision. It cannot prove consent.

Existing guardian-link/contact/account evidence cannot be reused by type or by matching a name/contact value. It may only be referenced by the future owner after it proves the exact current school, subject, purpose, representation and verification status. Publication consent is a different purpose and must never authorize admissions collection.

## Private record model

Forward migration `0049_admissions_consent_evidence.sql` adds a tenant-forced-RLS `admissions_consent_evidence` record, with no direct runtime table grants. Its record is separate from an enquiry because consent must be accepted and verified before applicant data is persisted.

Required immutable/effectively immutable facts:

- exact school and India admissions-purpose identifier;
- approved notice revision and policy/binding/version digest;
- opaque subject binding digest, generated server-side from the sealed collection intent rather than a raw name, email, phone number or identity-document number;
- representative role (`self`, `parent`, `lawful_guardian`) and verification method;
- consent decision/time and the reviewer/verification source; and
- status transition history: `pending` → `verified` → `withdrawn` or `expired`.

For `parent` and `lawful_guardian`, `verified` requires a clean restricted evidence object reviewed by a different authorized user and a Rule 10-compatible adult/authority path. A generic staff attestation, contact match, installed guardian link, or unverified upload cannot meet the predicate. Provider-backed virtual-token/DigiLocker verification remains unavailable until a provider is selected; the owner must fail closed rather than emulate it.

The physical record permits exactly one evidence-object attachment while it is `pending`; that attachment is immutable from verification onward. This avoids a circular dependency between creating the private consent target and associating its restricted upload. Forward migration `0050_admissions_consent_evidence_upload.sql` extends the existing upload association with an admissions-consent source and makes all four source types mutually exclusive.

## Owner invariants

1. Only current same-binding authorised staff with MFA and a separately approved India admissions-consent policy may create/review/withdraw a record; review cannot be performed by its source author.
2. A consent request carries a closed purpose and notice revision. It cannot be repurposed or reused for marketing, portal access, account binding, guardian authority, payment responsibility, or publication.
3. The command is idempotent, version checked and transactional: source lock, policy check, record/history, HMAC audit, declared event and closed receipt commit together. Replay rechecks present authority and evidence state.
4. Withdrawal is effective immediately for collection. Existing enquiry data is not automatically deleted: its pinned retention policy, legal-hold predicate and auditable expiry/redaction owner decide the subsequent outcome.
5. The future enquiry owner accepts only a current `verified` consent record tied to the same school, exact purpose and collection digest, plus a current effective retention-policy version. It stores only the consent-record ID and policy pin, never a consent document in its read DTO.

## Sequencing

1. Completed in source only: add the private canonical table and physical source/immutability guards through forward migration 0049.
2. Partially completed in source only: physical exact upload association is installed by forward migration 0050. The private owner now has create, attach, verify and withdraw methods, but only storage/manifest-focused tests cover this foundation; its withdrawal method still needs isolated current-authority/retry/transition fixture coverage. Add the trusted evidence-transport path only after a dedicated admissions source-authority adapter and profile are designed.
3. Add retention-policy and legal-hold owners, then expiry/redaction.
4. Only then release the staff-only enquiry create/list/view/edit commands and responsive consumer.

The implementation-first testing deferral has ended. Before any route/UI release, cover adult and child consent, independent review, withdrawal, policy/evidence revocation, cross-school denial, stale version/replay, legal hold and access-loss disposal. Existing focused evidence currently covers only migration/manifest/RLS/upload-source shape, not end-to-end owner acceptance.

`backend/admissions/consent.mjs` now supplies the closed India-only consent-policy profile parser required by that future owner. It does not make a policy effective, create a record, accept an object, or authorize collection.

`approvedIndiaAdmissionsConsentPolicy` now binds that parser to an independently approved, exact school-scoped D11 `admissions.consent` policy. It remains a prerequisite only; it does not release collection.

Forward migration `0051_admissions_consent_owner_eligibility.sql` declares the private owner permissions/capabilities without assigning any role, entitlement or runtime table privilege.

## Transport boundary discovered in Gate 0

`backend/objects/transport-service.mjs` originally supported only guardian-link, guardian-contact and guardian-account-invitation source authorities. Its reserve/source/finalize path derives the authenticated membership, retention category, content policy, replay digest and current owner version from those concrete sources. Admissions is now admitted only through its dedicated adapter; it does not fall through to guardian authorization.

The reviewed transport boundary defines the exact staff principal, school scope, India consent policy profile, retention category, allowed content types/byte limit/object cap/upload lifetime, authority digest, retry identity, clean-scan provenance and private receipt/read projection. The shared dispatcher maps all four concrete source FKs to their matching authority adapters and fails closed for an unsupported/no-source binding; focused dispatch tests prove admissions has no guardian fallback and the guardian branches retain their adapters. Full reservation/upload/scan/download integration, real storage/scanner provenance and public release remain separate work.

The closed `india_admissions_evidence_transport_v1` parser now exists in `backend/admissions/consent.mjs`, and `approvedIndiaAdmissionsEvidenceTransportPolicy` requires an exact school-scoped D11 `admissions.evidence_transport` policy. Its content types, byte/object/scan limits, upload/download lifetime, auth level, retention category, scanner engine and signature version have no defaults. This is an adapter prerequisite only: it does not create a transport branch or release any applicant-data path.

`backend/admissions/evidence-authority.mjs` now implements that private adapter. It locks and accepts only a pending, unattached consent record at an eligible school; resolves both current exact school policies; checks the record's consent policy/binding/notice pin; requires current MFA/strong staff create authority; and binds the source digest to the record, school, both policies and the restricted evidence principal. It maps only the reviewed transport profile into the generic transport shape.

The adapter is now dispatched by the existing restricted object-transport service for the `admissions_consent_evidence` source type. Its reserve, source, upload-finalize, scan-complete and download paths therefore re-run the adapter, compare the persisted authority digest and owner version, and use the admissions profile for retention, object-count, scan and token-lifetime checks. The three guardian source branches are unchanged. This does not add an OpenAPI operation, typed client call, new HTTP route, UI, role/capability assignment, policy approval or applicant enquiry collection: it only permits the existing internal restricted transport configuration to resolve this fourth physically gated source when every current prerequisite exists.

Focused source-authority/policy and private-owner fixtures pass for this code slice. They cover create policy pins/exact replay, attach and independent-verify clean-proof transitions/exact replay, self-review denial, withdrawal authority loss/stale version/exact retry/terminal state, and closed id/version receipts. They also corrected the pre-replay state-check ordering in attach/verify, which otherwise made a committed same-key retry fail. These checks do not establish a full object-transport integration journey, real scanner/storage provenance, or a public release.
