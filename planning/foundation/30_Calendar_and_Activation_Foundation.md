# Calendar and school activation prerequisites

Status: database foundation and subsequent owner APIs/responsive modules implemented; see document 31 for the owner checkpoint. Activation commands remain missing. The database-only checkpoint below is historical. This document extends document 29 and grants no business approval, capability or activation.

Migration 0007 adds three existing target tables: academic_years, terms and campus_accounting_assignments. The installed dependency closure is 33 tables across seven immutable migrations. The target remains 288 tables/3305 columns/959 foreign keys. Backend startup/setup applies this migration through the existing configured migration connection. No extension, additional database or live data seed is required.

Database acceptance:

- Composite foreign keys retain tenant identity across school/year/term and campus/entity links. All three new tables have forced tenant RLS. Application runtime has no read/write grants until the owner APIs are implemented.
- Calendar dates and assignment endpoints must be finite; nullable assignment end means unbounded. Terms require positive integer sequence, unique within the academic year.
- Terms must remain inside their academic year's dates. Commit-time constraints check both child edits and inverse parent edits. Parent locks serialize relation changes; deferred validation permits valid atomic multi-row draft calendar shifts.
- Campus/category assignment date intervals are inclusive. A boundary shared by two assignments overlaps; the next valid assignment begins the following day. NULL end overlaps all subsequent assignments. Other categories/campuses/tenants are independent.
- Commit-time validation reads the final persisted row, sets/restores its owning tenant context and cannot be bypassed by changing the caller's RLS context before commit. Foreign references are checked with primary records. Real PostgreSQL multi-connection lock/serialization acceptance remains open; embedded tests do not prove contention behavior.

Next owner/API/UI requirements:

1. Implement canonical calendar/term/assignment list/view/create/edit APIs with generated DTOs, routes and fields. Calendar namespace/capability and eligible role templates differ from F01 metadata; derive them from operations.json rather than copying tenancy grants. Resolve term school via its academic year, and assignment school/entity via the campus/entity records. Cross-domain assignment writes need the reviewed dual-scope/field rules; do not compose unrelated bindings.
2. Use the existing current authority, same-binding field/action, hard-denial, capability dependency/quota, serializable retry/version and audit/event infrastructure. Extend only the reviewed policy/release descriptors; do not let the D01 metadata-only policy silently approve academic/calendar or finance policy decisions.
3. Validate dates and integer fields using the canonical authoring types, including leap dates, chronological order, containment and inclusive intervals. Return conflict/validation errors without forbidden existence disclosure. Changing a retained parent, active year dates or school calendar timezone needs downstream impact checks before release.
4. Implement explicit academic-year and school activation commands. Derive activation prerequisites from primary current approved records: calendar/terms, campus/entity assignment, access/policy and commercial capability gates. Optional evidence must resolve a real authorized owner object; future effective dates need scheduled owner execution. Missing infrastructure stays gated. Never activate through generic PATCH or by declaring a row present.
5. Add responsive relation selectors and route/action guards, meaningful loading/empty/error states, unchanged-key retries, If-Match conflicts, draft-preserving version reload and logout/context clearing. Test all paths on desktop/phone with isolated approved fixtures. Update evidence and brain after implementation; do not reset existing task progress or declare broad tasks done from SQL-only evidence.

Database checkpoint tests exercise containment failures in both directions, atomic valid/invalid calendar shifts, finite dates, sequence uniqueness/positivity, foreign tenant relationships, inclusive/open-ended assignment overlap, atomic interval correction, runtime grant denial and altered RLS context at commit. Subsequent owner API/UI routes and selected column grants are implemented in document 31; school/year activation remains unimplemented.
