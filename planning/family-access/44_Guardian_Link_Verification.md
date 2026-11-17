# Independent guardian-link verification

Implementation slice: 20 October 2026. This adds `guardian_links_verify` and a bounded `guardian_links_evidence_list` projection. It does not activate a link, verify a contact, bind an account, grant purposes or expose a family portal. Declared inventory: 52/289 tables, seventeen migrations, 65/1150 operations and twelve partial staff modules. Migration 0017 is prepared, not applied; migrations 0001–0016 are unchanged. Functional/database/scanner/browser testing remains deferred by user instruction.

## Current authority and independent decision

The existing actual student/guardian source resolver and same-binding link verify/view/personal plus both-parent personal rules remain authoritative. Related-school hard denials win. A school reviewer cannot manufacture access to an unlinked guardian. The actor needs a safeguarding reviewer binding and actual MFA/strong session. A separate trusted evidence credential and current tenant principal must carry the exact `guardian_links.verify` permission, `students.guardian_links.verify` capability and actual source scope. Backend startup creates none of these authorities.

The current independently approved scoped `registry.guardian_evidence`/D11 policy remains required. Verification additionally requires an independently approved scoped `registry.guardian_link_verification`/D05 policy. Its closed selected-option profile has exactly these five fields:

| Field | Bound |
|---|---|
| schema_version | 1 |
| profile | guardian_link_verification_v1 |
| school_states | Nonempty unique subset of draft, active |
| relationships | Nonempty unique subset of parent, guardian, carer |
| maximum_evidence_age_days | Integer 1–90 |

These describe the engineering contract; they are not a seeded approval. Existing policy workflow, current independent policy approver, scope, effective date and review date checks apply. An explicitly deciding safeguarding reviewer approves the link command independently of source authorship and evidence upload. No fictitious generic workflow/job is created.

The deciding user must differ from every retained link create/edit actor and from the evidence uploader's actual user, even if that user has another membership. A completed attributed source create must exist; unattributed legacy links need a separate reviewed migration. Only checked evidence bound to the exact current pending source, source/parent/policy/principal digest and finalized immutable object is eligible. Current approved retention, MIME, size, engine and signature-database rules are rechecked. The latest scan must be clean, nonfuture and within the D05 maximum age. A download access audit by the deciding user after that scan is required; a URL issuance alone is insufficient. Human judgement remains the reviewer's responsibility.

## Owner transaction and retries

The exact request contains `reason` and `evidence_object_id`, with source If-Match and stable Idempotency-Key. It locks current authority/source/object and checks all prerequisites before changing pending to verified. It writes the existing authority evidence and verifier fields, increments the link version, retains the reason in the private typed command intent, and commits registered owner history, audit, event and closed id/version receipt together. It never returns proof/verifier IDs in an ordinary staff DTO.

Forward SQL 0017 freezes retained proof attribution. New proof requires a pending-to-verified version increment, exact finalized clean source binding, independent uploader/source author, attributed source creation, completed verification command and deciding-user download audit. All other status transitions stay physically gated until their reviewed owners arrive. Ordinary web and activation-worker credentials gain no verification writes; only the explicit evidence grant gains selected source columns.

Same-key retries reject changed input and reauthorize current source, reviewer/principal, both policies and current clean proof. A replay is valid only for that verified version and the same retained evidence/verifier. The pre-verification source version is reconstructed only for matching the immutable upload digest; parent or evidence policy changes still invalidate it. Replays emit no repeated history/event. After verification the pending evidence transport stops serving this source; later retained-proof access needs its own reviewed owner.

## Responsive reviewer flow

Pending link detail offers a separate reviewer section. The private candidate API returns at most twenty eligible checked object references with type, size and scan time, without storage metadata, uploader labels or tokens. Source authors cannot load this decision flow. The reviewer downloads evidence, records a reason and explicitly verifies the link. Lost-response retries keep the same key and body; a confirmed result reloads the current link. IDs, files, tokens and reasons stay in memory and clear on removal, access loss, logout or context changes. Existing navy/lavender/off-white styling and school-facing messages remain.

## Evidence and next owners

Static syntax, OpenAPI, contract and dependency checks are recorded under `planning/brain/evidence/guardian-verification-static-*`. Exact contract changes are reviewed before refreshing the brain snapshot. These checks establish no runtime checkpoint or policy approval. No database migration, real evidence/scanner request, functional test or browser test ran for this slice.

Final acceptance must cover independent-user negatives across memberships, creator/editor exclusion, legacy attribution, wrong tenant/link/source version, related-school denies, revoked actor/principal/policy, scan provenance/age, audited-download requirement, concurrent verification, source edits, exact/changed/lost-response retries, corrupt receipts and immutable proof/status SQL, 16-to-17 upgrade preservation and desktop/phone state clearing.

Next are actual contact verification with its own exact contact evidence source and immutable proof attribution, then independent account proof, link activation/restriction/revocation, purpose grant/revoke and narrow portal children. Placement/enrolment history, overlap, capacity and retained-usage owners remain before attendance. Provider selection stays deferred.
