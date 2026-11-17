# Programme, grade and draft-section owners

19 October 2026. Adds the twelve existing list/view/create/edit operations for programmes, grades and sections, plus three responsive school modules. Forward migration 0015 adds no tables; installed closure remains 51 tables across fifteen migrations. Runtime inventory is 58/1147 operations and twelve partial staff modules. All 24 target groups remain in scope. This slice has no runtime acceptance checkpoint: the user deferred full automated/browser tests until final integration.

## Authority and policy

The actual programme supplies section school scope. It is a derived read-only `school_id` in the section DTO, never a new database column or submitted field. Grade school/programme and section programme/grade/year/campus must agree. Owner action/view use one current scoped binding and both current capabilities. Parent selectors separately require current list/view access to the actual parent; their hard denials remain effective. Reads mask parent IDs when the corresponding current source view is unavailable. Client-side visibility is advisory; backend checks current sources again.

Writes require an independently approved current scoped `academics.placement_setup` policy, decision D09, with a closed `selected_option` JSON profile:

```json
{
  "schema_version": 1,
  "profile": "placement_setup_v1",
  "school_states": ["draft", "active"],
  "max_programmes": 20,
  "max_grades_per_programme": 20,
  "max_sections_per_grade": 50,
  "max_section_capacity": 40
}
```

These values illustrate the required shape, not an approved school policy or seeded defaults. Each bound must be an integer from 1 through 1000; school states must be a distinct nonempty draft/active subset. The policy reader checks independent current approval, exact content/version, scoped binding, effective/review dates and optional clean policy-bound evidence. Quotas additionally honor current capability limits, count retained rows and serialize creation counts. No approval, subscription or role is created by startup.

## Owner effects

Programmes and grades start as active configuration; this does not activate a school, enrol a child or approve progression. Sections start draft. School/code/programme/grade/year/campus identity is immutable through these owners. `parallel_allowed` is fixed false pending its reviewed D10 owner. Positive capacity and nullable positive progression sequence are bounded to 1000; school policy may impose a lower capacity. Sections require active programme/grade/campus and a draft or active year in the same school. Ordinary section edits require draft status.

Migration 0015 freezes placement identities and prevents capacity/progression edits once relevant downstream owner tables are installed; real retained-usage adapters must replace these conservative gates alongside enrolment/progression owners. New constraints are NOT VALID on upgrade to retain legacy rows; they enforce every new/updated row. Legacy rows are not silently normalized or deleted. Published migrations 0001–0014 are unchanged. The web runtime receives selected academic columns only; status, parent reassignment and parallel writes remain outside ordinary updates, and workers receive no new academic grants.

Current authorization/policy precedes retry replay. Closed registered receipts contain only original id/version, including after later record versions. Same-key changed input conflicts. Existing-version mismatches return 412. No-op patches retain the owner version and emit no repeated audit/event. Owner mutation, HMAC audit, registered event and command receipt share one SERIALIZABLE transaction; current source/actor/policy are rechecked before completion.

## Responsive web and contracts

The generated typed client and shared route parser serve list/detail/new/edit routes under each school. Search/status filters and bounded cursors bind actor/filter/current visible projections. Programme/grade/year/campus selectors use explicitly mapped parent operations; grades filter to the selected programme. Forms pin immutable parents, use typed booleans/nullable integers, retain lost-response retry keys and conflict drafts, reject wrong-school deep links and clear on access loss. Parent IDs are rendered as authorized labels or unavailable text. The existing navy/lavender/off-white theme is reused.

Canonical changes live in `academic-setup-contracts.cjs`, the finalizer's parent consumers/events and the receipt builder. Generated contracts are regenerated through the full builder, with existing evidence/progress retained and changed specifications moved to needs_review. Runtime inventory is an implementation declaration, not evidence that the new routes pass acceptance.

## Remaining work and deferred verification

Section activation/retirement, parallel placement, actual enrolment approval/apply/history/overlap/capacity and retained-usage owners remain open. Restricted evidence still needs concrete current source owners, minimum SQL/principal grants, retry/events and contracted token/URL transport. Guardian contact/link/account proof, purpose/portal and later modules remain open; attendance follows actual enrolment owners.

Final verification must cover scoped positive/negative APIs, denied parent selectors and projection, school/campus mismatches, policy review/revocation, retained quotas, parallel/identity/status SQL denials, no-op/exact retry/version conflicts, transactional audit/event rollback, fourteen-to-fifteen upgrade and all desktop/phone forms/deep links/access-loss/logout paths. Existing readiness/migration/registry/receipt fixtures are maintained for the new contract but are not executed in this slice. No behavior or production acceptance is claimed from source inspection.

Observed static evidence: [source review](../brain/evidence/academic-setup-static-review.json) records 28 changed/new JavaScript files passing syntax checks, successful academic-module loading without database/network access, fourteen unchanged published SQL hashes, matching inventory and no drift against the refreshed reviewed snapshot. Structural contract and DAG checks pass. [Exact contract review](../brain/evidence/academic-setup-contract-review.json) retains nine changed contracts and 228 JSON value deltas; the twelve reconstructed pre-change hashes exactly match the prior reviewed snapshot. None of this executes migration 0015 or proves API/browser behavior.
