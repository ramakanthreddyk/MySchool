# 23 — Re-audit: records → APIs → RBAC → UI → evaluation

> Historical review. Counts, test results and next steps below describe the dated checkpoint. Use [STATUS](../../../STATUS.md) for current work and the [documentation map](../../README.md) for retained specifications.

13 October 2026 · All target modules · Specification audit, not runtime certification.

## Conclusion

The previous structural checks were insufficient to support a blanket “no gaps” statement. This pass found and corrected concrete authorization, authoring, routing, onboarding and tracking gaps. The resulting plan has no detected **structural coverage gaps** across the inventoried records, interfaces, routes and task dependencies. It does not prove that future software has no defects or that an unspecified market/provider policy is approved.

The implementation plan now covers **286 tables, 3,277 columns, 955 foreign-key relationships, 20 non-FK UUID identities/references, 1,147 API operations, 200 UI route/component contracts and 24 feature journeys**, with **1,716 implementation/approval/evaluation tasks**. Every item links to an owner task and required evidence. All tasks remain planned; no production capability or real runtime evaluation is claimed.

The original end-state inventory remains 282 tables. Four explicitly justified support records are added: command requests, import batches, import rows and **platform audit records**. The last is required because global identity/catalogue/operator changes cannot safely be attributed to an arbitrary school tenant. It is not another school business module.

## Findings corrected in this pass

| ID | Gap found | Corrected specification / enforcement check |
|---|---|---|
| V01 | Accounting/controller templates appeared in salary-field grants because feature F21 grouped Payroll and Accounting. | Owner-specific role sets; salary clearance limited to payroll roles. Validator rejects accountant salary access and accounting roles on payroll screens. |
| V02 | Grouped Media/Website, Procurement/Inventory and Boarding/Meals reused overly broad template lists. | Eligible roles and approvers separated by authoritative owner; role templates never automatically receive every catalogue permission. Actor/scope/relationship still checked for every action. |
| V03 | Tenant administration and platform catalogue screens were generated as school routes. Global catalogue endpoints also demanded a school membership. | Explicit tenant/entity/school/platform areas and guards. Global plan APIs use `/api/v1/platform/...`, current operator bindings and global audit; the school-facing offered-plan projection is separate. |
| V04 | Children, attendance, balances and results APIs lacked explicit family UI consumers; infrastructure/public consumption was mostly prose. | All family screens and shared/public/provider consumers are mapped. Every API must have an actual route/component/service consumer; orphaned consumption fails validation. |
| V05 | Generic input schemas exposed accepted/submitted/uploaded actor IDs and immutable snapshots. | Actor/approval timestamps and snapshots removed from authoring DTOs; owner derives them. Validator rejects reintroduced actor/snapshot inputs. Explicit target user IDs in verified binding/onboarding commands remain bounded targets, not fake authors. |
| V06 | Navigation had no exact current permission/capability projection; tenant/school choice exposed only UUIDs; global operators had no school-independent branch. | `access_context` with authorized labeled schools/entities, membership tenant labels, explicit operator roles in self identity, operator workspace and separate offered-plan projection. Server authorization remains independent of UI snapshots. |
| V07 | Logout/replay behavior had no explicit local API contract. | `POST /api/v1/me/logout`; current session revocation and provider logout contract. `/me` may not recreate a revoked session. L09 and the API task require replay-denial evidence. |
| V08 | First-tenant creation required a tenant membership that could not exist yet. | Operator-only verified `platform_onboard` creates organisation, bounded first owner and audit atomically. Global key/review uniqueness and request hashes prevent duplication. Generic tenant-scoped organisation creation is removed; existing owner configuration remains scoped. |
| V09 | Supplementary APIs omitted common error/version/key declarations; numeric DTO regexes admitted values beyond SQL precision. | Error envelopes and required human-write headers completed; fixed currency lengths and decimal/bigint boundaries declared. Column cards include exact SQL/DTO bindings; validators and task acceptance cover type/null/range/precision behavior. |
| V10 | JSON/table references were counted but non-FK UUID semantics were not classified. | Every non-FK UUID has an explicit typed-reference, event/correlation identity or worker-token rule. FK cards include optionality, source cardinality, tenant checks, parent keys and school/entity requirements. |
| V11 | Regeneration would replace progress and evidence with empty generated files; tasks could otherwise be marked complete without sufficient evidence. | Stable task IDs/spec hashes, preserved assignments/progress/evidence, changed-contract review invalidation and dependency propagation. Evaluation recorder requires actual reviewer/build/artifact records and complete item coverage before `done`. |
| V12 | Feature coverage lists had no ordered operation/handover journey or full task dependencies for internal tables/shared APIs. | Each feature has ordered API steps, eligible actors, independent handovers, login prefix, decision gates and failure exits. End-to-end tasks depend on all feature tables, consumed UI/common APIs and applicable approvals. |

## Authoritative inspection artifacts

| Need to inspect | Artifact | What it records |
|---|---|---|
| Every table/column/type/default/key | [implementation schema](../../contracts/implementation-schema.json) and [review inventory](../../contracts/schema-review-inventory.json) | Original fields plus justified additions; explicit column cards, SQL/DTO bindings, constraints, classification, retention, foreign and typed references |
| Record ownership and writes | [table traceability](../../contracts/table-traceability.json) | Root, child/internal writer and allowed parent/source operations; no general child write interface |
| HTTP contracts/types | [OpenAPI](../../contracts/openapi.json) | Methods, paths, input/output allowlists, errors, limits, headers, guard/consumer metadata |
| API role/scope/relation | [RBAC matrix](../../contracts/rbac-matrix.json) and [operations](../../contracts/operations.json) | Eligible role/principal policies, current relationship rules, exact permission/capability and evaluation cases |
| API consumption | [API consumption](../../contracts/api-consumption.json) | Every API's caller(s), route/component/service kind, guarded relationship and request/response models |
| UI routes and guards | [route guards](../../contracts/route-guards.json) and [UI catalogue](../../contracts/modules-ui.json) | Tenant/entity/school/platform/family/public surfaces, login/operator routes, variants, actions and failure states |
| Lifecycle, JSON and events | [workflows](../../contracts/workflow-contracts.json), [payload registry](../../contracts/payload-registry.json), [events](../../contracts/events.json) | Allowed/conditional transitions, bounded owner payloads, atomic producers, ordering and recovery |
| Whole feature journeys | [end-to-end flows](../../contracts/end-to-end-flows.json) | Nine login/context/completion/logout steps and ordered journeys for all 24 features, including actor handover and negative exits |
| What must be implemented/evaluated | [task register](../../contracts/implementation-tasks.json) and [evidence register](../../contracts/evidence-register.json) | Dependencies, targets, acceptance, current status, assignment, contract hash and reviewed runtime evidence |

## Duplication policy

Duplicate table/column names, operation IDs, normalized method/path combinations, permission keys, route/task IDs and missing typed references are rejected. Each authoritative record has one owner. Parent-filtered and module-root read endpoints are intentional differently scoped views over the same records; they do not create another ledger or another writer. DTO variants share named schema references and are bound to their operation/field context; equivalent shapes do not grant equivalent access.

Repeated common database columns are explicit conventions, not duplicated business truth. Calculated balances/stock/metrics are derived from authoritative postings, movements and approved definitions. UI clients reuse one operation implementation rather than manually recreating network contracts for each screen. Any proposed new table/API/route requires the same inventory/task/consumer/evidence chain before sign-off.

## What the checks establish

The schema validator checks names, keys, nullability, FK existence/types/target uniqueness, tenant composite keys and RESTRICT rules. The implementation validator checks schema references, module/screen/action/permission coverage, JSON slots and lifecycle states. The delivery validator adds API consumers/guards, role isolation, authoring protection, UUID/card coverage, task DAG, complete login/feature journeys and evidence requirements. The independent negative suite deliberately introduces failures and checks that they are rejected; it also tests progress/evidence preservation using in-memory fixtures.

These checks do not execute SQL, implement RLS, authenticate a real person, call a provider, test a browser, or prove business-policy correctness. SQL migrations, OpenAPI standards tooling, chosen-provider certification and application/database concurrency/security/load/restore results are mandatory implementation evidence. Applicable D01–D32 approvals remain explicit tasks and live activation gates.

## Login security reference

The planned provider integration uses authorization code with PKCE S256, bound state/nonce/issuer/audience and a pinned maintained SDK; it avoids implicit/password grants and arbitrary redirects. Validate the actual chosen adapter against [OAuth security BCP, RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html), [PKCE, RFC 7636](https://www.rfc-editor.org/rfc/rfc7636.html) and [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html). Provider selection, supported claims/session binding and logout/recovery behavior remain D04/D29 activation evidence.
