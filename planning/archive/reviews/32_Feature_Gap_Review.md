# All-module implementation gap review

> Historical review. Counts, test results and next steps below describe the dated checkpoint. Use [STATUS](../../../STATUS.md) for current work and the [documentation map](../../README.md) for retained specifications.

14 October 2026. Scope: all 24 target groups, responsive web first, optional mobile using the same APIs later.

The target inventory is structurally consistent: 288 tables, 3305 columns, 959 foreign-key relationships, 1147 operations, 200 routes/components and 1723 tracked tasks. These numbers describe the target, not a completed application. Runtime inventory currently contains 33 tables, 29 API operations and six partially implemented setup screens. Missing operations number 1118. Authentication SDK routes and health checks are separate from canonical business operations.

Run `npm run plan:audit` after each module change. [The readable report](../../brain/FEATURE_GAPS.md) compares each module with executable inventory. [The JSON report](../../brain/feature-gaps.json) lists missing table, operation and screen IDs, shared operations, portal screens, and outstanding task dependencies/acceptance. Runtime declarations are explicit; the report does not infer implementation from generated contracts or mark tasks done. Current API code still requires approved scope/capability/policy records to permit effects.

## Gaps fixed in this change

- The planned searchable lists had no UI search controls. All six setup lists now consume the existing scoped `q` filter and contract-generated status choices, with clear/reset, filtered empty states and pagination retaining the filter. Search input is bounded and cannot widen school context.
- Contracted read APIs were used only to prepare editing. Added independent read-only detail pages, with safe text rendering, authorized parent labels, a back action, eligible editing, loading/failure/retry states and refreshable detail links. Missing/forbidden parents disclose no raw IDs. A school detail link cannot display a record from another parent school.
- List/detail parsing was duplicated between server and browser. One parser derives the six released route families from generated metadata, validates UUID structure and supplies the server shell, account context and module selection. Unimplemented command paths are not accepted as detail routes.
- Activation tasks named general guards but lacked concrete prerequisite edges and acceptance. The builder now pins real policy/workflow/calendar/term/campus/entity/assignment, capability and commercial records; clean authorized evidence; durable scheduled owner jobs; school-timezone dates; version/replay/atomicity and retained-history checks. Academic-year activation follows school activation. School readiness uses a valid draft calendar rather than requiring an already active year, avoiding circular activation. Independent validator negatives detect missing evidence, scheduling or workflow requirements.
- Document 30 mixed a historical database-only checkpoint with the current owner implementation. It now labels the historical boundary and points to document 31.

## Execution order and remaining acceptance

1. Implement the activation prerequisite closure: versioned clean object authorization, fenced scheduled owner execution and exact approved domain policy formats. Lock current primary records; never invent a price, purchase, named approver or approval. Future-effective activation must remain draft until due execution revalidates all prerequisites. Optional evidence must be resolved through real owner permissions. Unknown rules fail closed.
2. Implement school and academic-year activation owner commands, with cookie/CSRF transport, same-binding action/view authority, exact released capability, If-Match, durable retry identity and atomic owner/audit/outbox/job effects. Evaluate absent/foreign/expired prerequisites, status/parent changes, timezone boundaries, stale workers, two concurrent activations and crash/replay. Runtime cannot gain generic status UPDATE access.
3. Complete registry/enrolment and guardian authority, then workforce/academic placement prerequisites and attendance. Carry approved collection/retention and relationship rules into SQL, typed APIs, field projection and web guards. Personal data and family access are not implied by a household link.
4. Continue the remaining module tasks in their dependency graph: fees/payments/documents, assessment/communication, admissions/parent service/media, learning/procurement/library/transport/boarding/health, then payroll/accounting/reporting/integrations/commercial expansion. Each module needs its own owner constraints, adapters, decision gates and observed end-to-end acceptance; generic CRUD is insufficient.
5. Validate real PostgreSQL contention/TLS/migration/restore and the selected identity/provider contracts when supplied. Provider selection remains deferred by the user. Production readiness needs independent module acceptance and applicable named decisions; fixture results are not production approvals.

## Observed verification

Full existing regression suite plus initial audit/routing tests passed: 31 groups. Final focused audit/routing/frontend checks passed: five groups. All three browser scenarios passed on desktop and 360px phone; final setup rerun additionally covers filtered empty results, status/reset, detail refresh, forbidden tenant and missing record. Schema/contracts/DAG/brain checks, independent OpenAPI parsing and 15 positive/negative planning cases passed. Existing task progress/evidence was preserved: 64 in progress, 13 need review, 1646 planned, zero done.

Evidence is under `brain/evidence/feature-gap-*`. Reviewed contract delta: `operations.json` and `workflow-contracts.json` only; the activation task specifications changed while remaining planned. No migration, installed table count, route contract, schema/DTO contract or target count changed. The navy/lavender/off-white theme and school-facing language preference remain binding for later screens.
