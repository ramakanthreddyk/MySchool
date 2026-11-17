# 24 — Implementation tasks and end-to-end evaluation

13 October 2026 · All target modules · Durable tracking baseline; partial implementation results in document 28.

## How to follow this plan

Use [implementation-tasks.json](../contracts/implementation-tasks.json) as the authoritative task/progress register. Each task has a stable ID, owner role, optional named assignee, dependencies, precise targets, acceptance criteria, required evidence, specification hash and completion review. Generated card/flow status is a projection of that task. Do not independently edit progress in schema/UI/card files.

| Task family | Count | Purpose / completion requirement |
|---|---:|---|
| `BASE.*` | 12 | Contracts, identity, isolation, RBAC, transactions/audit, retry/jobs, objects, clients, providers, migration, recovery and release infrastructure |
| `DEC.D01`–`DEC.D32` | 32 | Actual applicable policy decisions; dated option/authority/examples/effective scope, never fake blanket approval |
| `DB.<table>` | 288 | Migration and observed evidence for every column, key, FK, typed reference, owner/history/index/sensitivity rule |
| `API.<operationId>` | 1,147 | Typed HTTP/owner implementation, guards/relations/permissions and positive/negative/replay/conflict outcomes |
| `UI.<screenId>` | 200 | Staff/family/platform/public/auth routes and shared components; exact API consumers and route/action/field guards |
| `GUARD.G-*` | 15 | Independent adversarial proof of session, context, role, relation, field, capability, policy, state, retry, object, operator, token, provider and job boundaries |
| `E2E.F01`–`E2E.F24` | 24 | Full login-to-feature journeys, actor handover, normal/failure/correction behavior and logout/replay |
| CLIENT / MEMORY | 5 | Stack, responsive web, portability, optional mobile gate and session memory |
| **Total** | **1,723** | **Partial identity/foundation evidence recorded; full task acceptance remains pending** |

The count is fine-grained traceability, not 1,723 independent projects or a delivery estimate. Implement coherent vertical slices; mark their child tasks complete only when the corresponding evidence exists. Dependencies govern completion, not an instruction to serialize every developer action. SQL FK cycles are handled by table/column creation followed by named constraints and controlled seed/binding phases; they must not become cyclic task completion dependencies.

## Login-to-feature chain

```mermaid
flowchart TD
  A[Anonymous entry] --> B[Configured provider login and callback]
  B --> C[Verified local identity and current session]
  C --> D{Current authorized context}
  D --> E[Tenant and school/entity selection]
  D --> F[Explicit platform operator workspace]
  D --> G[Bounded family/student/payer context]
  D --> H[No membership: safe contact/onboarding route]
  F --> I[Verified first-tenant onboarding]
  I --> E
  E --> J[Current access/capability projection]
  G --> J
  J --> K[Guarded UI action and typed API]
  K --> L[Owner transaction and constraints]
  L --> M[Audit / outbox / job as applicable]
  M --> N[Authorized completion and published projection]
  N --> O[Correction / revocation / archive checks]
  O --> P[Logout and replay denial]
```

The operator who verifies onboarding is not impersonated as the first owner. That owner signs in independently. Global catalogue actions use global operator scope/audit; school actions require current local membership and record relationships. Applicant, payer and document tokens have separate bounded proof paths. Provider callbacks authenticate signed ingress, not a school session. None of these exceptions grants a general tenant read/write interface.

[end-to-end-flows.json](../contracts/end-to-end-flows.json) contains L01–L09 and ordered API steps for F01–F24. Each step names its API task, guards and eligible actor/principal; approvals hand over to the independently authorized reviewer. Each feature includes every relevant table/API/UI dependency, its decision gates, acceptance example A01–A24 and negative/failure exits. Complex workflows retain their detailed P/M/S/E specifications in documents 02–04/12; ordered operation lists are journey coverage, not an instruction to execute mutually exclusive branches together.

## Delivery batches

| Batch | Build and evaluate | Exit evidence |
|---|---|---|
| Foundation | BASE contracts/identity/isolation/RBAC plus global/tenant audit and controlled onboarding | Invalid login/callback/session/role/tenant cases fail; zero-membership/operator branch and bounded first owner work |
| R1A | F01–F06 core identity/register/academic/staff/attendance slices | Two tenants and two schools, dated assignment/revocation, capacity/backdating and correction evidence |
| R1B | F07–F08 plus F10 receipts and essential F23 import/export | Accountant-approved examples, duplicate/late/unknown provider results, allocation/refund races, cash/settlement reconciliation |
| R1C | F09/F10/F11 plus family projections | Draft secrecy, exact-version approval, immutable publication/revisions, current-recipient notices and family/payer isolation |
| R2 | F12/F13/F15 | Offer handoff, restricted cases, public moderation/consent removal, website/domain exit |
| R3 | Advanced F04/F05/F09, F14/F16–F20 | Selected timetable/support/workforce/learning/stock/library/safety-service concurrency, confidentiality and continuity scenarios |
| R4 | F21, enterprise F22/F23/F02 and group workflows | Payroll unknowns, journal/period controls, source-authority sync, SSO/recovery and selected offline scope |
| Commercial / operation / closure | F24, BASE release/recovery and governance closure | Approved packages/grace/run-off, protected continuity, current-state restore, export/holds and safe exit |

F24 can be introduced earlier if sold; a manually operated pilot may defer the commercial engine. Grouped feature IDs do not require buying both submodules: Payroll and Accounting, Website and Media, Boarding and Meals retain distinct owners/capability keys/roles. Later modules remain gated without making unrelated ready slices unusable.

## Evidence required to close an item

For a DB task, evidence coverage must name **every column ID**, **every FK ID** and **every logical reference ID** in that table's review inventory. Demonstrate valid/invalid values, required/null/default behavior, type/precision/enum/length, foreign/scoped reference acceptance/rejection, immutable state and authorized read/export/retention. A table screenshot alone is insufficient.

For an API task, coverage names every guard and applicable evaluation case in its operation record. Verify actual response and owner effects, not only HTTP status. Wrong tenant/school/entity, role/relationship/field masking, invalid input, stale state/version, duplicate and changed key, unknown provider result and job crash cases apply where specified. Public/token/provider interfaces use their dedicated proof cases; they are not treated as ordinary membership endpoints.

For a UI task, cover every consumed operation, guard and loading/empty/error/conflict/revocation state. Test deep links, refresh, context switch, interrupted network, disabled capabilities, narrow family/public projections, keyboard/mobile behavior and unauthorized field/action absence. A hidden button alone does not establish API security.

For an end-to-end task, all dependencies must be reviewed complete, login prefix and feature acceptance case must pass, and every referenced operation must have evidence. Run A01–A24, applicable X001–X100 and mandatory C01–C12 with the deterministic fixture in document 21. Apply privacy/safety/finance policy decisions as approved; synthetic fixture approval is not a substitute for live approval.

Every record includes task ID/current spec hash, immutable tested build or policy-review version, environment, scenario IDs, explicit expected/actual outcomes, artifact links, current canonical contract hashes, reviewer and UTC review time. Store observed evidence in [evidence-register.json](../contracts/evidence-register.json). The tracker checks declared evidence structure and coverage; reviewers and CI must establish that artifacts are real and results are truthful.

## Recording actual implementation evidence later

Prepare a reviewed JSON evidence file using the schema described in the evidence register. Evidence coverage keys are `column_ids`, `relation_ids`, `logical_reference_ids`, `api_cases`, `guards`, `operation_ids` and `scenario_ids` as applicable. Use stable canonical contract hashes: DB needs implementation-schema/field-policy; API needs OpenAPI/RBAC/route guards; UI needs modules-ui/route guards; E2E needs schema/OpenAPI/modules-ui/route guards. Do not hash progress or derived-status files.

```powershell
# Record passing, failing or blocked observed evidence without marking complete.
node ./planning/contracts/Record-Evaluation.cjs ./reviewed-evidence.json

# Complete only after the recorder confirms passing evidence, current hashes,
# required item coverage and all dependencies reviewed done.
node ./planning/contracts/Record-Evaluation.cjs ./reviewed-evidence.json --complete

# Refresh derived cards/flows while preserving assignments, progress and evidence.
node ./planning/contracts/Build-Implementation-Contracts.cjs
node ./planning/contracts/Validate-Delivery-Plan.cjs
```

`reviewed-evidence.json` is a future file produced from actual implementation/review results; none has been fabricated here. Recorder writes are limited to the task/evidence files after validation. Failed/blocked results are retained; changed specifications invalidate stale completion to `needs_review`. Regeneration preserves assignments, current progress and evidence, and retains retired generated tasks rather than discarding their history. Do not call the finalizer directly; use the builder pipeline.

## Release rule

Permitted task statuses are planned, in_progress, blocked, needs_review and done. `done` requires current reviewed passing evidence, full required coverage and done dependencies. The validator rejects missing evidence, stale hashes, cyclic/missing dependencies and unreviewed completion. No open critical isolation, authorization, money, privacy or safety failure can be accepted through a checkbox. Only the applicable approved scope/policy/provider/recovery gates and observed release evidence authorize activation.

The task plan is complete as a traceable baseline. Real providers, jurisdictions, named decision owners and executed software results remain explicit requirements in the register. Coverage completeness and production correctness are evaluated separately.
