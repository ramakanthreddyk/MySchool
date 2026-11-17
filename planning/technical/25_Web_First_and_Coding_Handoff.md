# 25 — Web-first delivery and coding handoff

13 October 2026 · All target modules, delivered in stages.

## Readiness verdict

This pack supports a bounded synthetic-data implementation slice with GPT assistance. Catalogue coverage is not proof of correctness. Independent standards parsing, SQL migrations, domain reviews and observed runtime tests remain necessary. Do not request the whole ERP in one prompt.

Remaining choices: pinned runtime/framework/toolchain, identity/provider selection, supported devices/locales, and applicable D01–D32 approvals. Provider wire formats and jurisdiction-specific rules must be specified before their affected integrations. Unrelated synthetic slices can proceed.

## Web-first requirements

Deliver responsive browser staff/family interfaces first. Phone use does not require native mobile. Dense tables need labelled cards or controlled horizontal scrolling; required actions cannot depend on hover. Preserve labels, validation, focus order, accessible errors and safe conflict drafts. Clear private data on context switch/logout/revocation.

All 200 UI contracts inherit the proposed 360 CSS px through desktop, 200% zoom, portrait/landscape, touch and keyboard baseline. Verify login, context selection, attendance, family views, uploads, approvals and recovery on desktop and iOS Safari/Android Chrome. CLIENT.web/D13 must pin supported versions, screen readers, locales/RTL needs, devices and measured performance budgets before release claims. Include representative school size and slow-network tests; desktop screenshots alone cannot close UI tasks.

First delivery is online-first. Avoid persistent private browser caches. Responsive layout does not imply offline support. PWA installation, push and offline queues are optional decisions. Attendance-only offline remains subject to D30/R4 trust, expiry and reconciliation gates.

## Mobile portability

Use one versioned backend API, owner/domain services and database. Separate typed transport/serialization and pure validation from browser components. Isolate cookies, navigation, storage, files and device operations behind client adapters. Backend authorization, field masking, calculations and workflow transitions remain authoritative.

Later native clients reuse HTTP contracts and portable logic where practical; web components are not automatically native components. A separate decision must define provider-supported native login/redirect/logout, secure token storage, deep links, lifecycle/network recovery, uploads/camera permissions, push consent, accessibility and compatibility testing. Never assume the browser session adapter works on native. New backend requirements follow ordinary contract/change review. Clients never connect directly to the database.

## First coding queue

1. CLIENT.stack: record language/runtime, web/API framework, SQL migration tooling, exact supported versions, lockfiles, tests and deployment topology. Follow document 19's modular monolith. Framework selection is currently open. BASE.contracts installs independent OpenAPI parsing and SQL validation.
2. Foundation login/isolation/RBAC/onboarding: select minimum DB/API/UI tasks for L01–L09, two tenants/two schools, operator and zero-membership branches. An isolated identity test adapter supports fixtures; it does not establish real provider acceptance.
3. Core setup/enrolment prerequisites, then F06 attendance: teacher marks/submits, registrar corrects, family sees authorised projection; wrong school/role/revoked relation fails. Derive exact dependencies from the task ledger. Resolve applicable gates before real use.
4. Evaluate desktop/phone, stale versions, retries, direct API denial, logout and context switching. Record actual evidence before expanding R1 and later stages.

Select a dependency-closed migration slice. Create tables before cyclic constraints; don't install all 286 tables merely to satisfy a count.

## Session protocol

This is a historical workflow proposal. For current work, read [STATUS](../../STATUS.md), [AGENTS](../../AGENTS.md), and the current [feature-gap inventory](../brain/FEATURE_GAPS.md); then inspect the relevant contracts and tests. Pin the bounded slice and observable outcome before editing.

Implement SQL constraints, owner services, authorization, API and UI together. Generate typed clients from approved OpenAPI rather than duplicating DTOs. The resource catalogue never authorizes unsafe generic CRUD. Use document 21 synthetic fixtures and review access/migrations independently.

Run relevant runtime tests and planning validators. Update status without fabricating completion. At handoff record task IDs, changed files, actual commands/results including failures, safe artifacts, blockers and exact next action. Refresh the snapshot only after reviewing the contract delta. Regeneration preserves progress; changed specs require re-evaluation.

Next-session prompt:

> Read STATUS.md and AGENTS.md. Implement the requested bounded slice. Read its canonical contracts and acceptance first. Preserve unrelated work. Use synthetic fixtures until applicable approvals exist. Verify actual behavior, record outcomes in STATUS, and do not mark work done without evidence.

## Change control

Record reason/decision ID, affected DB/API/UI/guard/task IDs, migration/backfill implications, authorization/compatibility impact, acceptance updates, checks and reviewer. Retain historical mappings for renamed/removed IDs. Keep old client contracts until an explicit compatibility/migration window permits removal.

MEMORY.checkpoint applies throughout implementation. Hashes detect drift; reviewers establish truth of artifacts. Named domain/security reviewers and applicable gates remain required. No plan guarantees zero future gaps.
