# Guardian link activation, restriction and revocation

Implementation slice: 20 October 2026, after document 45. Three existing commands now have owners and responsive controls: `guardian_links_activate`, `guardian_links_restrict`, `guardian_links_revoke`. Declared inventory: 53/290 tables, nineteen migrations, 70/1151 operations and twelve partial staff modules. Migration 0019 is prepared, not applied. All eighteen prior SQL files remain unchanged. Functional/database/browser tests remain deferred by user instruction.

## Current authority and policy

The actual immutable student and guardian supply scope and parent authorization. One current organisation safeguarding reviewer binding must cover action/view/personal and both parents' personal permissions. Related-school hard denials win. Organisation authority is deliberately required so revoking the last school relation cannot remove the deciding actor's own source authority halfway through the transaction. School-only lifecycle execution remains gated. Actual MFA/strong, current action/view capabilities and a separately provisioned current evidence principal with exact lifecycle permission/capability/source scope remain required. No role, principal or approval is created automatically.

Current independently approved scoped `registry.guardian_link_lifecycle`/D05 uses a closed five-field profile:

| Field | Bound |
|---|---|
| schema_version | 1 |
| profile | guardian_link_lifecycle_v1 |
| school_states | Nonempty unique subset of draft, active |
| relationships | Nonempty unique subset of parent, guardian, carer |
| maximum_proof_age_days | Integer 1–365 |

These are engineering contract fields, not approved production settings. Existing policy workflow, independent current approver, scope, effective date and review date checks apply. The policy's state/relationship/proof-age conditions gate activation. Restriction/revocation can invalidate a link even when its parent state, proof or date window no longer qualifies for activation; current actor and lifecycle policy authority are still required.

## Transitions and permanent purpose invalidation

Activation permits verified to active only. The guardian must be active, the student nonmerged, and the current school-local date within the link's inclusive interval. Exact immutable upload/source version, retained evidence/verifier attribution, completed verification owner, current parent/evidence-policy/principal digest, finalized restricted clean object and latest scan provenance/age are required. The current D11 evidence policy is independently resolved; engine/signature database, content/size/retention and authentication bounds are rechecked. Activation does not create an account binding, purpose grant or portal access.

Restriction permits verified/active to restricted. Revocation permits pending/verified/active/restricted to revoked. Both permanently revoke every unrevoked purpose grant for that link, including future grants. Each grant increments its access version and row version, with its own registered audit/event. The link transition, all grant invalidations, private policy-pinned reason, owner audit/event and closed id/version receipt share one serializable transaction. A retained bound limits each command to 1000 grants and fails without partial effects above that limit. Restricted or revoked links cannot be restored by these commands; a later reviewed renewal owner must not revive old grants.

Forward SQL 0019 replaces only the status gate through a new migration, preserving immutable evidence/verifier attribution. Its deferred guard requires the exact versioned completed lifecycle command, exact clean proof for activation, and zero unrevoked grants at restriction/revocation commit. Ordinary web/activation-worker grants gain no writes. The explicit evidence grant gains only selected purpose-revocation columns; account/purpose creation stays gated.

## HTTP, replay and responsive controls

Requests contain only `reason`, source If-Match and stable Idempotency-Key. Deferred scheduling and authored evidence replacement are not accepted. Private typed intent pins the lifecycle policy ID/version/hash/binding. Exact replay reauthorizes current actor/principal/lifecycle policy, checks saved policy pins and the exact resulting link version/status, and confirms permanent grant invalidation for restriction/revocation. It returns the committed receipt without repeating effects. An activation replay acknowledges the already committed transition; it does not rerun activation or grant access. Later source/access projections must evaluate their own current proof, date and authority requirements.

Pending/verified/active/restricted detail shows only applicable advisory actions. The backend remains authoritative. Responsive controls preserve one reason/action/key across uncertain retries, reload after confirmed success and abort/clear on context/view/access/session loss. No routine database or connection diagnostics are shown. The existing navy/lavender/off-white theme remains.

## Evidence and remaining work

Static syntax, independent OpenAPI and structural contract/DAG checks are retained under `planning/brain/evidence/link-lifecycle-static-*`. Exact canonical delta review precedes snapshot refresh. Existing migration/readiness fixtures were maintained but not run. No migration or functional/scanner/storage/browser test ran for this slice; no new runtime checkpoint or broad task completion is claimed.

Final acceptance must exercise organisation versus school scope, shared-school denials, lost current authority/principal/policy, exact source/digest/proof drift, school timezone interval boundaries, retained scan provenance/age, invalid transitions, concurrent grants and lifecycle commands, all/future grant revocation, access-version invalidation, transaction rollback, exact/changed/lost-response retries, immutable proof/SQL owner guards, 18-to-19 upgrades and desktop/phone state clearing.

Account binding still needs separate invitation, authenticated ownership claim and independently reviewed identity proof owners. There is currently no account-binding command in the canonical catalogue; a verified contact match cannot assign a membership or establish account ownership. Then implement purpose grant/revoke and narrow portal children. Provider selection remains deferred. Placement/enrolment history/overlap/capacity/retained-usage owners remain before attendance.
