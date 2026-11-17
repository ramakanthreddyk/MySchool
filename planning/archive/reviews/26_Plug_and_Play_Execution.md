# 26 — Configured deployment and execution progress

> Historical review. Counts, test results and next steps below describe the dated checkpoint. Use [STATUS](../../../STATUS.md) for current work and the [documentation map](../../README.md) for retained specifications.

This records the initial foundation checkpoint. [Document 27](../../foundation/27_Identity_and_Tenant_Foundation.md) records the subsequent identity migration and current counts.

## Deployment contract

Database target is an existing dedicated PostgreSQL 16+ database. A schema owner URL installs immutable incremental migrations. When that owner has CREATEROLE, `npm run db:setup` provisions a restricted runtime login and saves generated secrets in ignored `.env.runtime`. Managed providers that deny role creation require separately supplied owner/runtime URLs. The application cannot manufacture server privileges from a connection string.

Backend startup applies migrations under the owner, grants readiness metadata access to the runtime role, rejects runtime superuser/BYPASSRLS/table-owner access and starts the listener. Startup failures do not print URLs/passwords. Database readiness is separate from process liveness. Domain endpoints stay denied until login and policy owners are implemented. No fixtures or first school owner are auto-created in an external database.

Frontend uses public BACKEND_URL at runtime, with backend WEB_ORIGIN configured to the exact browser origin. No DB secrets reach frontend configuration. A reverse proxy/TLS and supported identity provider remain deployment gates. Supplying URLs does not replace those requirements.

## Ordered implementation

| Step | Current outcome | Next proof |
|---|---|---|
| Database foundation | Five-table dependency-closed migration, checksums, migration lock, tenant RLS | External PostgreSQL migration/lock/restart/TLS and full column evidence |
| SQL catalogue | All 286 target tables and 955 FKs execute in embedded PostgreSQL tests | Incremental feature migrations and owner invariants; no blanket DB completion |
| Backend connection | Startup/migration/runtime-role checks, health endpoints and fail-closed API boundary | Selected identity provider, login/session/logout, scoped owner services |
| Web connection | Responsive connectivity shell and runtime backend URL | Browser/device evaluation and authenticated module UI |
| First feature | Not implemented | Setup/enrolment prerequisites, then F06 attendance vertical slice |

Runtime uses Node 22.20+, ESM, native HTTP, pinned node-postgres and SQL files. The first web shell uses browser modules/CSS and a Node static server; framework selection for richer modules can be revisited through ADR-003 without changing backend contracts. PGlite is test-only, not the external-server driver. Package lock pins transitive dependencies. Typed feature clients remain BASE.client work; the shell is not that completed client.

Transactions use a single checked-out connection and transaction-local tenant context, following [node-postgres transaction requirements](https://node-postgres.com/features/transactions). Restricted runtime access is essential because superuser and BYPASSRLS bypass tenant policies, as documented in [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html). Tenant RLS alone does not provide school/entity/field/action authorization; those remain owner/API policy work.

## Actual test boundary

Six automated groups cover configuration, HTTP readiness/CORS/denial, restricted grants, migration replay/tampering, FK/enum/date/version/uniqueness, tenant read/write denial and transaction-context clearing, full target DDL, and frontend runtime configuration/static asset boundaries. OpenAPI also passes an independent standards parser.

Full DDL testing exposed checks that mixed executable SQL and prose; the builder now splits complete clauses, retains cross-record prose as owner invariants and translates timetable minute bounds into a SQL predicate. No invariant is discarded to make SQL pass.

Docker daemon and external PostgreSQL are unavailable here. Advisory-lock concurrency, real network/TLS credentials, provider behavior, restoration and visual browser behavior remain unverified. Partial passing evidence is recorded with tasks in_progress; none is falsely completed.
