# Student identity owner APIs and web

14 October 2026. Student list/view/create/edit and responsive staff screens implemented; guardian, enrolment, duplicate/merge, user binding and full registry acceptance remain staged.

Migration 0011 adds two permission catalogue entries and the canonical prospect default on students.status. It assigns no role or user and creates no approval, membership or enrolment. Installed closure remains 49 tables, now eleven immutable migrations; target remains 288 tables/3306 columns/959 relations. Existing migrations 0001–0010 remain unchanged.

## Actual operations and fields

The four existing canonical operations students_list, students_view, students_create and students_edit are implemented through the shared cookie/Origin/custom-header/If-Match/Idempotency-Key transport. Their student owner service derives the actual registered school, current tenant membership, scoped roles, current recursively valid action/view capabilities and purchased count limits. It supports organisation/school scopes only; installing student records does not enable student/campus/guardian scopes or a portal.

Corrected a field contract gap: local_reference, legal_name, preferred_name, birth_date, gender_code and photo_asset_id are personal fields and require students.view.personal. The same actual binding must allow the action, students.view and personal clearance. Scoped hard action/view denials reject a record; personal denials mask those fields and prohibit personal collection/search. A separate role binding cannot contribute missing personal clearance, even if it also carries an unrelated denial. student_aliases.value is likewise personal and has its separate future child-read clearance. Catalogue entries declare eligibility, never actual assignments.

Read responses use the canonical maximum staff projection with inaccessible fields absent. School-filtered bounded UUID paging runs over eligible schools before limiting; personal search runs only over schools where that same list binding has personal clearance. Cursors bind tenant, initiating membership, query/status/school and currently eligible school/clearance sets. Forged/stale filter contexts fail rather than widen access. A merged target identifier is omitted if the actor cannot view its actual target school. No photo storage link is released.

Create/edit return exactly the original accepted id/version receipt and ETag. The corresponding read/list returns the current authorized record. The saved command result uses the registered schema_version/kind/typed-entries format with resource_type, resource_id and version only; replay strictly decodes those keys and bounds the saved version against the retained owner. The command receipt, audit and event contain no names, birth dates, gender or prior-name values. Changed input under the same key conflicts; an unchanged replay rechecks current source action/view/personal clearance, capabilities and approved collection profile before returning its original receipt. This also works after a later ordinary edit without returning a stale personal snapshot.

## Approved collection adapter

Writes require an actual effective scoped policy_binding to registry.identity, with decision D11, a pinned policy_versions workflow/content version and an independent currently authorized reviewer. Missing, ambiguous, stale or mismatched records deny writes. This shares the existing approved scoped policy reader with activation rather than implementing a second approval mechanism. Every referenced policy evidence object must be clean/finalized/internal under its actual approved source. A metadata-only setup approval cannot substitute.

selected_option contains this strict technical adapter profile. Values below show isolated fixture shape, not deployment choices or approvals:

```json
{
  "schema_version": 1,
  "profile": "registry_identity_v1",
  "optional_fields": ["preferred_name", "birth_date", "gender_code"],
  "school_states": ["active"]
}
```

optional_fields may contain a unique subset of the three named optional fields, including none. school_states must be a unique nonempty subset of draft/active. Required identity fields are the canonical school/reference/legal-name fields. No expressions, unknown keys, unsupported states or automatic defaults approve collection. A birth date must be a real nonfuture date in the actual school calendar timezone. Current reviewed deployment/privacy decisions and retention acceptance remain separate inputs.

## Identity/history protection

New students are prospects. The trusted web credential cannot INSERT another status or UPDATE status, school/reference/tenant/merge/photo identity columns. Ordinary editing cannot move or rename a reference; these changes belong to reviewed owner workflows. Non-null photo references remain blocked until the media owner/FK is released. Merged records cannot be edited through this service or its direct edit page.

Legal/preferred name changes retain previous nonempty values as personal student_aliases, without duplicating an already retained identical alias. Alias rows cannot be updated/deleted by the runtime. Legal-name/birth changes are blocked while verified/active/restricted guardian links or active contact authorities retain identity evidence; their future reviewed correction owners must handle the impact. Creating/editing students grants no family/guardian consent, user binding, placement, billing or child portal access.

Owner/alias effects, verifiable HMAC audit, registered minimal outbox event and id/version receipt share one SERIALIZABLE transaction. Failed event persistence rolls everything back; no-op edits preserve version and emit no repeated audit/event. Current authority is rechecked before completion. The worker credential receives no student/alias data. Web receives only tenant/student/status presence columns on guardian/contact-authority tables for dependency checks, not their raw evidence or contact values.

## UI and verification

F03.students consumes the same generated DTO/routes/client as other staff modules. Its list/detail/create/edit routes use the shared route parser and actual parent-school guard. Forms pin the selected school, keep the reference read-only, validate typed dates, preserve drafts after lost responses/conflicts and reload current versions before saving. Optional photo and merge identifiers are not presented as user-facing fields. Personal-clearance revocation closes an open form and refreshes lists to masked records; unavailable personal search is disabled. Logout/session expiry/navigation invalidate old private work. The navy/lavender/off-white preference and hidden connection diagnostics remain unchanged.

Tests cover permission composition including unrelated-denial bypass, personal masks/search, wrong tenant/school, paging/cursor context, typed/unsupported input, collection policy, quotas, stable original retries, registered JSON storage/corrupt results, version conflicts, previous-name history, verified-authority impact, CSRF/bearer/session revocation, restricted SQL grants and rollback. Real Chrome desktop/360px phone covers lost-response retry, retained conflict drafts, filters, deep create/edit/detail guards, merged-record edit denial, clearance revocation and logout. Final student-owner-typed passes 63 automated groups, five browser scenarios on both viewports, OpenAPI, contract/DAG and 18 planning cases, with unchanged source/task specifications. Ten screenshots and 13 partial evidence records are retained in HANDOFF; specification coverage or fixtures are not independent release acceptance.

Before global BASE.retry acceptance, normalize the earlier setup/activation/job bare saved results to registered profiles with explicit compatibility for old receipts and stable replays; that broad task remains incomplete. Then guardian verification and purpose grants, programme/grade/section owners, enrolment approvals/history/overlap/capacity and their retained-usage adapters before attendance. Student alias display, duplicate/merge and user-binding workflows remain explicit missing operations in the all-module inventory. Provider selection is deferred; external PostgreSQL concurrency/TLS/restore and real domain/privacy/provider acceptance remain pending.
