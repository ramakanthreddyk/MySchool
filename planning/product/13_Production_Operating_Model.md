# 13 — Production operating model and complete lifecycle

These are requirements for future production readiness, not evidence of a running production system. Recovery/performance values in document 06 remain proposed until validated. Readiness requires the evidence described here, not just completed screens.

## Accountable operating roles

Product owns scope and policy consistency; school data owners approve school records; finance owns money/reconciliation rules; safeguarding/health reviewers own authority and safety processes; engineering owns validated domain contracts; security owns access/threat review; operations owns deployment, recovery and incidents; support owns authorised diagnosis/handover. Assign named primary and backup people and agreed coverage before launch.

Platform operations cannot change student charges to fix a platform billing issue. Support cannot create guardian authority by impersonating a parent. A production incident mitigation retains actor, reason, scope, expiry and retrospective review.

## Environment and release requirements

1. Separate development, staging, provider sandbox and production credentials/data. Controlled pilot environments use only approved data and retention.
2. Document chosen runtime, database, identity, storage, queue, monitoring and providers with maintenance/support responsibility and patch policy. Versions are selected/verified at implementation, not invented in this plan.
3. Use reproducible environment configuration, least-privilege service identities, encrypted transport/storage and managed secrets. Secret/key rotation has overlap, verification and recovery procedures.
4. Release checks cover domain scenarios, isolation, permissions, financial invariants, provider contracts, accessibility and realistic load. Use synthetic tenant checks where appropriate without exposing production data.
5. Database changes use compatible expansion → backfill → validation → activation → eventual cleanup. APIs/events/workers remain compatible during mixed-version deployment. Failed backfill is resumable and tenant-scoped.
6. Release approval names owner, affected tenants, migration/runtime risk, maintenance notice, monitoring, rollback/roll-forward and go/no-go evidence. Destructive migration requires separately verified recoverability.
7. Rollback cannot undo provider payments or erase later domain activity; financial/issued records use forward correction. Feature rollout gates do not replace subscription entitlements or user permissions.
8. Confirm health checks, worker readiness, tenant context, event schema compatibility and receipt/document templates after release. Incident threshold breaches pause rollout and trigger the owned recovery procedure.

## Database, queue, storage and cache failure rules

| Failure | Required behaviour | Recovery evidence |
|---|---|---|
| DB unavailable or uncertain commit | Do not claim success; client checks idempotent operation status before resubmitting | One domain effect; no duplicated payment/enrolment |
| DB failover/replica lag | Money, capacity, revocation and state transitions use authoritative consistency; label/report stale reads | No stale replica approval or fund overallocation |
| Queue unavailable | Domain/outbox transaction remains authoritative; backlog visible | Bounded ordered replay with no duplicate external effects |
| Worker crash during provider call | Persist checkpoint/source key; resolve unknown provider outcome before retry | Recovered final status without duplicate charge/refund/send |
| Object upload succeeds, DB link fails | Quarantine/orphan lifecycle; do not expose unattached objects | Safe retry/cleanup and reconciliation |
| DB restored before objects | Do not offer broken documents as issued/downloadable without status | Manifest-based object/version verification and repaired references |
| Cache unavailable/stale | Bypass performance cache safely; security checks remain authoritative | No wider access or wrong balance from cache |
| Provider webhook flood | Verify, bound resource use, durably accept legitimate outcomes, rate-limit abuse | Reconciled provider records and backlog visibility |
| Search/projection unavailable | Authorised limited source fallback or explicit degraded status | No cross-tenant index fallback or silent stale totals |
| Regional outage | Invoke agreed recovery routing/residency plan; prevent concurrent writers | Achieved RPO/RTO, tenant/financial reconciliation |

External effects require durable source identities and attempt status. At-least-once processing remains the assumption. Deduplication retention covers provider replay, historical import and restored-backup horizons; expiring keys must not allow old money events to repost.

## Recovery and backup lifecycle

Inventory database, objects/versions, identity configuration, encryption keys, DNS/domains, secrets references, deployment config and provider merchant mapping. Backups are encrypted, access-restricted, monitored and protected from routine accidental destruction; restoration requires separately controlled authority.

Restore into isolation → verify integrity/schema → reconcile DB and object versions → reapply erasure/holds/revocations and current security settings → rebuild projections safely → reconcile post-backup external transactions → suppress already delivered messages → controlled reopening → owner sign-off. Provider money received after backup is reconciled from source, not discarded or blindly replayed.

Document platform-wide recovery and individual-tenant recovery. Tenant recovery must not revert other tenants, duplicate globally linked accounts or restore old guardian authority. Restore drills include a stale event, late payment, revoked grant and missing object. Record actual loss window, reopening time and unresolved exceptions.

## Observability and operational queues

Track request success/latency by safe dimensions, DB saturation, lock conflicts, tenant-safe rate limits, event age, worker queue age, poison events, payment unknowns, settlement mismatches, receipt/render failures, missing attendance, delivery failures, revoked publication removal, connector lag and backup/restore health.

Every alert has threshold/window, primary/backup owner, severity, runbook and escalation. Logs avoid private content, credentials, full payment details and unrestricted student IDs. Correlation links operator evidence without leaking another tenant to school-facing pages.

Exception queue records: tenant, owner module, source/reference, classification, current state, due time, allowed recovery actions, permission, attempts, reason and resolution evidence. Manual retry/reconcile/compensate commands use domain validation, not raw database editing. Exceptions can transfer ownership with acknowledgement.

## Security and abuse operations

Document account compromise, session theft, credential stuffing, privilege escalation, cross-tenant queries, public form spam, upload malware, malicious spreadsheet data, notification abuse and provider forgery. Design CSRF protection where applicable, secure browser/session behaviour, strict input/output handling, least-privilege network paths and upload quarantine based on chosen stack.

Public content/links must never inherit authenticated private-cache entries. Downloads check tenant/resource and permitted sensitivity; highly sensitive content requires mediated authority checks or a formally bounded link model. Changed phone/email/account linking requires independent verification and notices to existing verified channels where appropriate.

Security response: detect → contain scoped sessions/principals/data paths → preserve safe evidence → assess impact → remediate → verify → notify under validated obligations → review. Debt-related restriction and security quarantine have different reasons and restoration rules.

Audit review covers support/emergency access, high-risk grant changes, guardian restrictions, merchant/bank changes, published corrections, finance approvals and unusually large exports. Tamper evidence and retention are designed before production, including operator-access controls.

## Vendor and provider lifecycle

Before enabling a vendor: verify contract/data scope, residency, operational capability, sandbox evidence, retry/signature rules, outage contacts, cost/quota model and exit/export path. Store secrets outside school configuration. Payment card details remain with the approved provider; the platform stores only necessary permitted references, not raw credentials/card secrets.

Rotation/change: verified owner approves → stage/test new connection → dual overlap only where safe → cutover with merchant/source identity rules → reconcile old pending outcomes → retire old credentials. Subscription, payment, GPS, messaging, storage and SSO vendors each need their own exit plan. Switching a provider does not rewrite historical references or abandon pending refunds.

## Scale, fairness and platform costs

Declare peak login/start-of-day attendance, fee reminder bursts, exam publication bursts, webhook load, export volume and file sizes. Budget worker pools, job concurrency, query bounds, object lifecycle and provider quotas. Heavy reports and imports have tenant fairness; a large school cannot starve safety/financial outcomes for others.

Capacity review triggers: sustained latency/backlog target breaches, large tenant onboarding, new module/provider, region change and cost threshold. Measure before splitting services. If extracting a module, retain ownership, transaction/compensation guarantees and event compatibility; do not introduce distributed financial inconsistency casually.

## Continuous school lifecycle

Onboarding includes configuration, migration, role verification, scenario walkthrough, staff/family training, support contacts and contingency rehearsal. Year transitions revisit roles, guardian contacts, progression, service assignments, fees and templates. Annual review validates dormant accounts, retained data, subscriptions, vendor settings and legal/policy changes for the chosen market.

Closures include student/staff handover, service cancellation, loan/stock assets, outstanding balances/refunds, domain routing, record export, active cases, consent removal and retention holds. Export is machine-readable plus original/issued objects and a versioned manifest with scope/provenance. Verify receipt before final closure; closing a school/campus does not close the whole tenant automatically.

Tenant contract termination: verify authority → restrict new commitments → finish or explicitly hand over obligations → export and acknowledge → revoke connectors/domains appropriately → archive under terms → apply retention/holds → purge/anonymise approved categories → record closure evidence. External provider/account ownership and unpublished private records have explicit handover/disposal.

## Final production readiness evidence

Each enabled module needs: approved policy choices, validated data/permissions/contracts, migration reconciliation, happy/failure/concurrency scenarios, continuity/archive/reactivation cases, user training, support/runbook ownership, recovery/load evidence and school acceptance. All critical unresolved money, safety, privacy or isolation risks block activation. Modules not yet ready remain unpurchased/unactivated, without blocking independently ready capabilities.
