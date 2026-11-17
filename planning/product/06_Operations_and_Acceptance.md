# 06 — Operations and acceptance

## Migration and cutover flow

**Actors:** school data owner, migration operator, registrar, finance reviewer. **Owner:** Integration orchestration; domain modules validate writes.

1. Inventory existing systems/files, authority, quality, volume and permitted data use.
2. Agree templates, field mappings, code translations, required history and unsupported data treatment.
3. Stage restricted files; scan/validate and preserve original source references.
4. Produce a dry-run report: duplicate candidates, invalid relationships, date/currency errors, missing contacts and balance mismatches.
5. Resolve exceptions with school owners; trial import into an isolated pilot environment under appropriate data controls.
6. Reconcile student/enrolment counts, guardian grants, financial totals and sampled history/documents.
7. Agree freeze window, final delta, go/no-go owners, fallback and communication.
8. Commit approved batches with stable source keys, then verify and hand over exception lists.

Default import is validated all-or-nothing within bounded batches; any allowed partial import must be explicitly selected with row-level outcome reporting. After operational activity begins, rollback is a planned compensating process, not deletion of imported records and dependent payments.

**Acceptance:** rerun does not duplicate records; balances reconcile by entity/currency; unresolved rows are visible; source data remains traceable; guardian access is not automatically activated from an unverified spreadsheet.

## Privacy and data lifecycle

| Category | Planning treatment | Policy still required |
|---|---|---|
| Login/security | Minimum identity data, restricted session/access evidence | Session retention and recovery evidence |
| Student/enrolment | Dated history, scoped export, corrected identity provenance | Retention after leaving, lawful access/erasure |
| Guardian/authority evidence | Restricted evidence; relationship data separated from public contacts | Verification, dispute and evidence retention |
| Finance | Immutable postings and correction trail | Accounting retention, disclosure and legal holds |
| Assessment/documents | Published snapshots and revisions | Alumni availability and expiry |
| Health/support | Strict field/record access and access logging | Purpose, authority, retention and emergency access |
| Media/public content | Consent coverage, revocation and controlled removal | Public-use authority and private retention |
| Communications/cases | Separate content, delivery and acknowledgement evidence | Channel purposes, quiet hours and content retention |
| Backups/audit | Controlled access, integrity and bounded retention | Deletion propagation, restore handling and legal hold |

For each category assign a data owner, purpose, collection minimum, residency requirement, retention trigger, export format, deletion/anonymisation method and hold override. Request flow: verify requester → identify scope/authority → review conflicts/holds → approve response → execute/export → record evidence. One global login user's request cannot delete another tenant's school obligations.

Restore procedure must reapply pending erasure/restriction records before restored data becomes accessible. Production data must not enter ordinary development; any exceptional pilot environment needs explicit controls and ownership. Jurisdiction-specific policy validation remains a gate, not a compliance claim.

## User experience and accessibility

Design flows for registrar bulk work, teacher quick register entry, finance reconciliation and family mobile use. Define supported browsers/devices and the accessibility standard/level for release one. Validate keyboard navigation, focus, screen-reader labels, contrast, error recovery and document accessibility with representative users.

Choose interface languages, translation ownership, local number/date formatting, timezone display and report fonts. Preserve names in their original scripts. Make statuses and pending failures understandable; never show success before the authoritative operation completes.

**Proposed R1 connectivity scope:** online writes with clear connection status, draft recovery where safe and idempotent resubmission. Full offline registers/payments are deferred. Sensitive drafts need protected storage and expiry; never cache unrestricted school data on shared devices. Define a manual contingency process for outages before pilot use.

## Reliability and operating targets

Targets below are proposed planning values requiring capacity/cost validation; they are not current guarantees.

| Dimension | Proposed initial target / decision |
|---|---|
| Availability | 99.5% monthly for authenticated core operations; define maintenance and outage measurement |
| Interactive latency | p95 under 2 seconds for agreed ordinary reads/writes at declared pilot load; excludes large exports/provider latency |
| Data recovery | Database RPO ≤15 minutes, RTO ≤4 hours; document/file consistency and object recovery must meet the agreed recovery scenario |
| Background freshness | Attendance/fee operational projections within 60 seconds under normal load; stale state visible |
| Urgent revocation | Next protected request denied after authoritative revocation; remaining issued-link lifetime documented |
| Load model | Decide students, staff, active families, peak concurrent users, report size, import size and payment burst before sizing |
| Support | Decide school hours, incident coverage, escalation contacts and response targets before pilot |

Restore drills cover database, objects, encryption/key dependencies, identity configuration, jobs and policy restrictions. Queue recovery must not resend every past notice or duplicate financial actions. Record the achieved RPO/RTO and reconciliation evidence.

Runbooks need an owner for: outage, suspected tenant leak, account compromise, payment mismatch, provider outage, failed import, stuck job, consent revocation failure, backup failure and lost domain access. Incident flow: detect → contain → assess → restore/reconcile → communicate through approved channels → record corrective action.

Noisy-tenant controls cover request rates, report concurrency, upload/import bounds and job fairness. Provider outage fallback must distinguish optional notices from essential finance/safety procedures.

## Security planning gate

Document trust boundaries across browser, API, workers, database, object store, providers, public website and support tooling. Review threats for tenant leakage, role escalation, insecure guardian linking, webhook forgery, upload attacks, export leaks and stale access. Specify secret/key rotation, privileged MFA, session recovery and integration credential revocation.

Security verification must include forged scopes, guessed IDs, list counts, attachment paths, report/status polling, reused DB connections, archived modules, revoked relationships and support access. Dependency/security checks and independent review depth are selected according to pilot risk and hosting requirements.

## Acceptance evidence matrix

| Area | Required demonstrations | Evidence owner |
|---|---|---|
| Tenancy/access | Two-tenant isolation; missing context fails; scoped lists/exports; revocation; privilege ceiling | Engineering/security lead |
| Guardians | Verification, restriction, multiple households, disputed link and sibling isolation | Registrar + safeguarding reviewer |
| Lifecycle | Overlap/capacity, withdrawal, substitute expiry, departure and rollover rerun | Academic/registrar lead |
| Attendance | Unknown status, concurrent edit, missing register, correction and notification | Attendance lead |
| Finance | Partial/advance/unmatched money, duplicate/late webhook, refund failure, chargeback, settlement mismatch | School finance lead |
| Reports | Draft secrecy, moderation, grading examples, revision and document failure | Academic lead |
| Communications | Audience recheck, delivery versus acknowledgement, quiet hours, stale reminder | School communications lead |
| Migration | Dry run, rejected rows, safe rerun, reconciled balances/counts, cutover fallback | Data owner |
| Operations | Restore, provider outage, manual contingency, incident rehearsal and declared-load test | Operations lead |
| Usability | Representative staff/family tasks, accessibility and mobile/connectivity recovery | Product + pilot representatives |
| Commercial | Grace/archive view/export, dependency checks, safe reactivation, metering evidence | Product/commercial owner |

For each scenario define inputs, expected state and visible outcome, forbidden outcome, responsible reviewer and captured evidence. Critical security/financial invariant failures block pilot. Other defects need explicit severity, owner and a justified acceptance decision.
