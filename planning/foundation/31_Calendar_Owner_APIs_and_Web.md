# Calendar owner APIs and responsive web

Status: twelve additional CRUD endpoints and three responsive modules implemented with isolated fixture acceptance. Tables/columns/FKs are unchanged from document 30; 33 tables/seven immutable migrations are installed. Calendar/year/school activation, finance posting and real deployment acceptance remain gated.

The implementation extends the existing setup owner service and generated client rather than creating another CRUD/audit/retry implementation. Academic capabilities and owner module are derived from canonical operations (`academic-structure`, F04). Assignments remain tenancy/F01. Calendar roles are the registered academic_head/teacher templates; general owner metadata permission does not substitute for academic permission. Runtime gains selected calendar/assignment columns only; it cannot update status, tenant, parent IDs or assignment category.

All twelve operations use browser session cookies, CSRF for writes, action and view capabilities, same-binding action/field scope, hard denials, current authority locks, scoped quotas/dependencies, SERIALIZABLE retry transactions and If-Match. Term school scope is resolved through the actual academic year. Assignment scope resolves both campus/school and entity; one current supported organisation binding must cover both parents. Separate school/entity grants cannot be combined, and specific campus/entity hard denials still apply.

Authoring policy adapters use separate independently reviewed effective policy/workflow records:

| Owner surface | Policy key | Decision reference | Restricted adapter mode |
| --- | --- | --- | --- |
| General metadata | setup.metadata | D01 | metadata_only_v1 |
| Draft calendar/terms | setup.calendar | D09 | draft_calendar_v1 |
| Future assignments | setup.campus_accounting | D06 | future_assignments_v1 |

These restricted adapter modes are technical gate inputs, not invented real business approvals. Startup creates none. Production reviewers must reconcile and approve them against the actual domain decision records before supplying a pinned workflow/policy. Approval validation retains the existing exact payload envelope, independent requesting/approving users, current owner approver binding, content version, effective/review dates and current-time checks. D01 metadata approval alone cannot authorize D09/D06 writes.

Calendar authoring creates draft only. Active/closed calendar edits, term changes under an active year and reassignments need later impact commands. School timezone changes are blocked when a non-draft year is retained. Assignment creation/editing is future-dated in campus timezone; an existing current/past assignment cannot be moved forward to escape history protection. Campus/entity/category are immutable here. Database commit constraints still reject parent/child date violations and overlapping assignment intervals, rolling back audit, event and retry receipt as well.

Requests validate exact date strings, leap dates, positive bounded integers and nullable endpoints against canonical DTOs. PostgreSQL JSON row projections keep date-only values as YYYY-MM-DD, avoiding driver timezone conversion. Derived scope fields never leave the server. Calendar events/audits use their actual owner/module and contain minimal IDs/version/state; assignments do not invent a status column. No-op/replay behavior remains shared with metadata setup.

Web routes match the canonical school routes for academic-years, terms and campus-accounting-assignments. Generated DTO/routes/field metadata preserve number/date types and immutable references. Term selectors consume academic_years_list; assignment selectors consume campuses_list/accounting_entities_list, now explicitly mapped as UI consumers. Read permissions on those APIs control labels. The UI includes reference loading/retry, date validation feedback, draft-preserving conflict reload, guarded deep links/refresh, expired-session clearing/sign-in, logout clearing and stale-response suppression. Mobile is the same responsive web/API flow; native auth/provider acceptance remains separate.

Observed coverage: all new create/edit/list/view endpoints, exact/changed retries, stale versions, failed deferred-commit rollback, owner attribution, independent policy gates, wrong role/tenant/school, dual-parent composition rejection, current/active edits, date/integer types and immutable SQL columns. Chrome desktop/360px phone covers all modules, selectors, reference failure/retry, invalid dates, version conflict, refresh/deep denial, session revocation/relogin and logout. Immutable checkpoint artifacts/source digests provide actual results; broad task completion and independent release review are not asserted.

Next: explicit academic-year/school activation prerequisites and owner commands. Evidence-object access, future scheduling, approved domain choices and downstream usage/history impact must exist before enabling activation. Then registry/enrolment and attendance dependency closure. Preserve migrations and prior evidence.
