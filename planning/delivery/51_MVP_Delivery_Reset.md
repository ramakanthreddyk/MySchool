# MVP delivery plan — active

21 October 2026. The user restored this as the active delivery decision after briefly resuming the full catalogue. The superseded [Document 52](../archive/decisions/52_Full_Catalogue_Resumption.md) is retained as historical context only.

## Decision

Stop expanding the 292-table/1,160-operation target as though it were one deliverable. The first release is a responsive, staff-facing school operations MVP. Guardian self-service, commercial, procurement, payroll, integrations and all later specialist modules are deferred. Their contracts remain planned and must not be counted as incomplete MVP work.

The current source is first stabilised. Migrations 0015-0022 and their owner/API/UI code must be exercised together against isolated PostgreSQL fixtures before any new owner is released. Account-binding renewal is paused: it is a worthwhile safeguarding feature, but it is not on the critical path to staff records, enrolment and attendance.

## Bounded MVP

The release supports only the following staff workflows:

1. Sign in, select an authorised organisation and school context, and sign out safely.
2. Maintain school/campus/accounting metadata and an academic year/term.
3. Collect and maintain student, guardian, contact and pending guardian-link records under the existing field/scope rules.
4. Maintain programme, grade and draft section configuration.
5. Create, approve and apply a student enrolment into an eligible section, preserving dated history, overlap and capacity rules.
6. Generate, mark, submit and correct attendance for enrolled learners.
7. Search/view only the authorised staff records needed by those workflows.

The target is a dependency-closed release cap of **120 implemented HTTP operations** and no further non-MVP schema expansion. The current forward-only baseline is already 71 installed tables because the previously resumed catalogue added private foundations; they remain installed but unreleased and do not become MVP features. No new table or route is added unless it is strictly required by one of the seven workflows. Internal children, history, audit, event, policy and proof tables do not require generic CRUD APIs.

## Explicitly deferred

No new work on account renewal, purpose grants, guardian portal, payments, fees, procurement, library, transport, boarding, health, payroll, accounting, public website/media, admissions, learning, integrations, commercial or mobile clients. Existing unreleased account/evidence work remains gated and must not be marketed as an MVP capability.

## Delivery order

### 0. Stabilise before expanding

Freeze schema/API additions. Apply fresh and upgrade-path migrations through 0022 in isolated PostgreSQL, then run the relevant owner/API/browser suites for documents 41-50. Repair failures before adding product scope. Publish one source-sealed checkpoint with migration hashes, runtime results and browser evidence.

### 1. Complete the staff core

Finish only the missing enrolment and attendance owners required by the bounded workflows. Reuse current generated contracts and typed client; add forward migrations only when strictly necessary. A command must prove its source scope, policy, retry/version, audit/event and responsive consumer before it is included.

### 2. Pilot readiness

Run a representative staff journey on desktop and phone: setup, student/guardian collection, configuration, enrolment, attendance, correction, denial, conflict, context switch and logout. Resolve provider selection, deployment approval and production PostgreSQL acceptance separately; their absence prevents production release but not isolated implementation evidence.

### 3. Replan after pilot evidence

Choose the next module from observed school need. Each added module is separately budgeted with its own workflow, table/API cap and acceptance checkpoint. Do not resume the catalogue in numerical order.

## Working rules

- The 292/1,160 counts remain backlog measurements only; no progress percentage may describe them as the MVP release scope.
- Prefer a task-specific command or read projection over generated list/view/create/edit endpoints. No generic API is exposed for proof, audit, history, policy, event or internal child records.
- A feature is not "implemented" for MVP until its migrations, runtime behavior and responsive consumer are tested in the same sealed checkpoint.
- Preserve published migrations. Do not remove current source merely to meet the cap; isolate or defer unreleased routes instead.

## Evidence behind the reset

On 21 October 2026, the canonical inventory reported 292 tables, 1,160 APIs and 1,740 tasks. The feature-gap report showed 55 installed tables and 79 implemented APIs, while the newest eight migration/owner slices had only static checks. Operation distribution is 551 POST, 461 GET, 147 PATCH and one PUT across all 24 modules. This validates treating the catalogue as a roadmap rather than a single release.
