# Independent account identity evidence and binding

Implementation slice: 20 October 2026, after document 47. Three operations add private claimed-account cases, independent evidence candidates and the actual account-binding command. Responsive controls reuse generated routes/types and the restricted evidence transport. Declared inventory: 55/292 tables, twenty-one migrations, 77/1158 operations and twelve partial staff modules. Migration 0021 is prepared, not applied; all twenty earlier SQL files remain unchanged. Functional/database/browser testing remains deferred by user instruction.

## Current source and private authority

A current organisation safeguarding reviewer binding must cover guardian bind-account/view/personal, contact personal and separate `guardians.view.account` clearance. Every actual related-school denial still wins. Actual MFA/strong, current bind-account capability and a separately provisioned current evidence principal with the exact operation permission/capability/organisation scope are required. Forward definitions assign no roles, entitlements, policies or memberships. Ordinary web and activation-worker credentials gain no binding writes.

Private cases derive only from the actual guardian's claimed invitations. Pending review rechecks the original live issuer session, current issuer role/capability/invitation policy pins, exact guardian/contact proof versions, actual current claimed user/member and immutable claim command. No request-authored user or membership ID is accepted. The account label is a separately authorized projection of that actual account's display name, not identity proof. Provider references, session data and ordinary account tables remain private. Cases are bounded to 100; existing confirmed bindings can be identified as recorded after the invitation's original review window ends without replaying a binding effect.

Identity evidence has its own exclusive immutable `object_uploads.guardian_account_invitation_id` FK. A link/contact object cannot substitute. The source digest pins invitation, guardian/contact, claimed member/user/security versions, claim command, evidence approval and principal. Current `registry.guardian_account_evidence`/D11 uses the existing closed `guardian_evidence_v1` profile. Its selected organisation policy binding must be membership-unbound so uploader and independent reviewer consume the same approved source. Actor-specific evidence policy equivalence remains gated. The compatibility quota `max_objects_per_link` applies per claimed invitation.

The claimed account cannot upload its own identity evidence through this staff owner. An authorized issuer may collect evidence; the deciding reviewer must differ from issuer, claimant and uploader users, including across memberships. Account candidates require finalized restricted clean evidence/current scanner provenance and an actual reviewer download audit after the latest scan.

## Explicit independent identity review

The additional current independent organisation `registry.guardian_account_binding`/D11 selected option has exactly six fields:

| Field | Bound |
|---|---|
| schema_version | 1 |
| profile | guardian_account_binding_v1 |
| method | independent_document_review |
| maximum_claim_age_minutes | Integer 1–1440 |
| maximum_evidence_age_days | Integer 1–30 |
| required_auth | mfa or strong |

These fields define the engineering gate, not a seeded business approval. Existing independent current approver/workflow, scope/effective/review checks apply. The reviewer must independently assess identity under that approved process and explicitly attest `confirm_identity=true`, with a reason and separate identity evidence. Scanner cleanliness, account display name, contact matching, possession of a code and authenticated self-claim do not automate identity approval. Provider choice remains deferred.

The command pins the claimed invitation If-Match and stable key. It creates only a new exact canonical `guardian_user_bindings` pair with server verification time, plus immutable private `guardian_binding_proofs` containing source/account versions, identity object, verifier and command. Existing active or revoked pairs cannot be overwritten, renewed or reactivated. Binding/proof/private policy-pinned intent, audit, declared event and closed binding id/version receipt commit atomically. No user, membership, role, channel permission, purpose grant or portal access is created.

Exact replay reauthorizes the pending source/reviewer/policies and current clean proof, checks the original command/policy/proof/one-version binding and adds no repeated effects. That replay remains bounded by the original invitation/issuer/claim review window. A current private case view can confirm a recorded binding afterward. An already reviewed binding is not automatically removed when the original invitation or issuer session later expires; downstream purposes/access need their own current owner checks.

## SQL safeguards and actor history

Forward SQL 0021 adds forced-RLS immutable binding proof and the third exclusive upload source. Deferred guards require exact current claimed account/source versions, original live issuer, separate clean identity object, independent actual verifier, completed binding command and reviewer download. Legacy bindings already present on upgrade remain intact; new inserts need their proof owner. Binding verification/status mutation and bound-invitation cancellation are physically gated pending their separate lifecycle owner. Invitation list exposes a `revocable` flag so invitation permission cannot cancel an already bound account.

Uploader attribution now uses the original upload-command actor and requires the uploader membership still match it. This also hardens existing contact/link review services. New registry-root serialization and a membership identity guard prevent retained evidence uploader accounts from being reassigned, alongside the existing issuer/claimant guards. Ordinary membership status/expiry/access changes remain governed by their existing owners. Unattributed or reassigned legacy evidence cannot approve a relationship/account through these owner paths.

## Web, evidence and remaining work

Private account controls show the actual signed-in account label with its limited meaning, collect separate identity evidence and require download plus an explicit independent identity attestation. Stable body/key and source ETag survive uncertain retries in memory. Confirmed results refresh the recorded case. IDs, files, labels, reasons and request state abort/clear on view/context/access/session loss. The existing navy/lavender/off-white theme and school-facing messages remain.

Static syntax, independent OpenAPI and structural contract/DAG artifacts live under `planning/brain/evidence/account-binding-static-*`; exact contract review precedes snapshot refresh. Migration/table/readiness/receipt fixtures were maintained but not executed. Direct legacy binding SQL fixtures require reviewed-owner setup or a pre-0021 legacy upgrade baseline; no compatibility pass is claimed. No migration, runtime, provider, storage/scanner or browser test ran for this slice; no new passing checkpoint or broad task completion is claimed.

Final acceptance must cover account-label clearance and related-school denials, issuer/claimant/uploader independence across memberships, original issuer/source/account-version drift, claim/scan time limits, object-source substitution, actual download/identity attestation, concurrent binding/cancellation, old revoked pairs, uploader account reassignment, exact/changed/lost-response retries, immutable SQL proof/owner guards, legacy fixture/20-to-21 upgrade preservation and desktop/phone private-state clearing.

Next: binding revocation/renewal with permanent purpose invalidation, purpose grant/revoke and narrow portal children. Retained proof renewal/access, controlled membership onboarding and channel permission remain separate. Placement/enrolment history, overlap, capacity and retained-usage owners remain before attendance. Actual deployment approvals/principals and final all-module verification remain open.
