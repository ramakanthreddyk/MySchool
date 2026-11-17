# Whole-application review and completion plan

> Historical review. Counts, test results and next steps below describe the dated checkpoint. Use [STATUS](../../../STATUS.md) for current work and the [documentation map](../../README.md) for retained specifications.

Reviewed 24 October 2026 against the executable backend routers, responsive web mounts, 47 forward migration sources (including the later untested family-attendance slice), isolated tests and the generated feature-gap inventory. The target is all 24 groups, in dependency order. This is a code-stage review, not a live-school or production acceptance.

## What the application can do now

With configured OIDC, separately approved policies/capabilities and existing linked identities, the code supports signed sessions; reviewed first-owner onboarding; school/calendar and academic setup; bounded existing-member staff invitations and school-role grants; student/guardian collection with restricted contact/link/account proof owners; purpose grants and limited linked-child portal views; immediate enrolment transitions; attendance marking/correction; reviewed and published assessments; tuition/optional fee mapping, charges, manual payments, receipts and independent reversal. These are partial journeys, not a clean first-school-to-parent acceptance. The responsive staff and family web UI exists for these slices. Isolated fixtures proved prior flows; real provider, fresh identity/contact/link proof and real PostgreSQL concurrency are not established.

## What remains unavailable or partial

| Groups | Current executable state | Main gap before release |
|---|---|---|
| F01 Governance; F02 Access | Owner onboarding, setup, scoped roles and existing-member invitations are partial. Privacy tables are private. | Full school activation, first-time identity/membership, retention/hold owners and policy administration. |
| F03 Registry; F04 Academic structure; F05 Workforce | Student/guardian/enrolment and basic academic setup are partial; staff association comes from an existing account. | Fresh proof-to-parent journey, transfers/corrections and full employee lifecycle. |
| F06 Attendance; F07 Fees; F08 Payments; F09 Assessment | Focused school-ERP commands and responsive UI exist. | Full source-integrated acceptance, richer histories/edge cases and real-server concurrency; online checkout is not in the confirmed initial scope. |
| F10 Documents; F11 Communication; F12 Admissions; F13 Parent service | Some private tables exist; only limited parent overview is live. | Owner APIs, policy/consent/retention, typed consumers and end-to-end tests. Admissions applications/offers remain gated behind enquiries. |
| F14 Learning; F15 Media/website; F16 Procurement/inventory; F17 Library | Catalogue contracts exist; no released owner journeys. | Dependency-reviewed tables, scoped owner effects, responsive consumers and evidence. |
| F18 Transport; F19 Boarding/meals; F20 Health; F21 Payroll/accounting | No released operational journeys. | Safety/privacy/finance policy decisions and isolated owner implementation; clinical/payroll data must stay private meanwhile. |
| F22 Reporting; F23 Migration/integrations; F24 Commercial | Reporting and imports/connectors are unreleased; some commercial/integration foundations are private. | Governed projections/imports, commercial terms/billing owners, typed UI and acceptance. |

The generated inventory is **91/303 installed table declarations and 133/1,198 counted operations**. It is not a completion score: F02 has working custom access routes despite zero counted F02 catalogue operations, and installed foundations in F10–F12 are not user features. The last full automated suite passed 133/133 and all 15 desktop/phone browser scenarios passed sequentially before the new family-attendance code. By user direction, automated checks for that feature are deferred; migration 0047 and its evidence grant are not applied. A parallel browser run had three timeouts; the standard script now runs sequentially. The prior browser evidence uses isolated signed fixtures. No deployed database/server/provider or production validation exists.

## Dependency-ordered delivery

1. **Stabilize the existing school-ERP path.** Fix mismatches between staff forms and API contracts; run focused browser/API tests. Finish clean first-school, first employee identity/membership, student/guardian proof, purpose and parent journey without test-only business approvals. Verify current-authority/version and ledger behavior on isolated real PostgreSQL connections. Review the exact generated-contract drift before refreshing the brain snapshot.
2. **Complete privacy and governance owners.** Release independently reviewed retention-policy versions, legal-hold create/release, consent evidence and expiry/redaction with policy version pinned at collection. Keep applicant data closed until actual school jurisdiction and duration are approved. Do not let policy eligibility assign roles.
3. **Release admissions in source order.** Staff-only enquiry collection with evidence and retention; then applications/evaluations, offers/reservations and enrolment handoff. Public enquiry form and provider selection remain separate decisions.
4. **Complete communications, documents and family service.** Notice authoring/audience/review/delivery/acknowledgement, document issuance, broader parent portal/cases and consent controls, each with scoped recipients and access-loss clearing.
5. **Extend core teaching and operations.** Timetable/academic structure, full workforce, learning, reporting, controlled imports, media/website, procurement/inventory and library. Implement each owner only after its actual parent tables, policy, route and field projections are reviewed.
6. **Add safety- and money-heavy services last.** Transport, boarding/meals, health, payroll/accounting and commercial billing/terms, with independent policy and operational evidence. Do not infer safety procedures, prices or statutory defaults.
7. **Final delivery stage.** Configure selected provider and real database/server, apply migrations in order, run fresh end-to-end and multi-connection tests, then deploy responsive web. Optional mobile uses the same typed API after web acceptance.

Every slice needs a source-owner and field-projection review, narrow SQL/RLS grants, same-binding RBAC/capability checks, versioned transactional history/audit/events/retry, canonical typed API and responsive consumer, and isolated negative/desktop/phone tests. A table, generated operation or fixture is never counted as a completed feature by itself.

## First fix from this review

Completed: the fee-item web form no longer pre-fills currency from an unrelated visible accounting entity. Staff must enter it explicitly. The form now rejects period-containing codes and normalizes accepted lowercase codes to the owner's uppercase API grammar (`^[A-Z0-9][A-Z0-9_-]{0,31}$`). Browser coverage checks the invalid code, empty currency and persisted normalized code within the desktop/phone staff journey. The fee/payment owner semantics did not change.

Follow-up completed: the shared school-operations write helper retains its success refresh when retrying an uncertain result. The browser journey now drops the first fee-item response after the server commits, retries the identical command, then checks one persisted item and its refreshed display. This is a bounded UI reliability fix, not acceptance of the wider Phase 1 or 24-group target.
