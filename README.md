# MySchool

MySchool is a school operations application. This README is the short setup guide; use [STATUS.md](STATUS.md) for current project state and operating rules.

## Start here

- [Staging deployment](DEPLOYMENT.md) — Vercel, Railway, PostgreSQL migrations and rollback.
- [STATUS.md](STATUS.md) — current state, test database truth, next work and documentation index.
- [AGENTS.md](AGENTS.md) — repository workflow, database and security rules.
- [Documentation map](planning/README.md) — useful references grouped by application area, runbooks, generated contracts and archived history.
- [Feature gaps](planning/brain/FEATURE_GAPS.md) — implementation inventory and known gaps; verify current claims against STATUS.
- [Manual test journeys](planning/guides/71_Manual_Testing_and_User_Journeys.md#myschool-manual-testing-and-user-journeys) — browser walkthroughs and prerequisites.
- [Shared UI components](frontend/COMPONENTS.md) — current component and styling conventions.

## Local development

Requires Node.js 22.20.0 or later in the 22.x line and an existing PostgreSQL 16+ database. Configure `.env.runtime` using [.env.example](.env.example) as the template. Copy the template only if `.env.runtime` is missing. Set `DATABASE_URL` to the restricted runtime role and `MIGRATION_DATABASE_URL` to the migration owner for the same TEST database. Keep credentials in `.env.runtime`.

From the repository root:

```powershell
npm ci
npm run dev
```

Open <http://localhost:5173>. The runner starts the backend on port 3000, waits for readiness, then starts the frontend on port 5173. Ctrl+C stops both processes it created. A healthy existing pair is reported instead of launching duplicates. Occupied or inconsistent ports produce an error; the runner never chooses spare ports.

Use the matching test-account pair from `.env.runtime`: `TEST_USERNAME` / `TEST_PASSWORD` for Platform Admin, or the `_ORGADMIN`, `_STAFF`, `_PARENT` pairs for those roles. Blank role credentials must be configured before using that account. Never guess passwords or reset accounts during startup.

Startup applies pending migrations to the configured test database before the backend listens. It does not seed users or change passwords/roles. The migration connection is used only by trusted owner commands. To reload configuration, stop the existing server tasks and run `npm run dev` again.

In VS Code, run **MySchool: Start frontend and backend** (the default build task). It calls the same `dev` command.

Useful existing commands:

| Task | Command |
|---|---|
| Migrate configured database | `npm run db:migrate` |
| Start frontend and backend | `npm run dev` |
| Run the backend alone when needed | `npm start` |
| Run the frontend alone when needed | `npm run web` |
| Explicitly reset an existing configured test account | `npm run auth:setup -- --test-user <platform\|orgadmin\|staff\|parent>` |
| Run the automated API, database-fixture and unit suite | `npm test` |
| Run browser tests | `npm run test:browser` |
| Run the school operations and Family browser smoke tests | `npm run test:browser:smoke` |
| Parse the API contract | `npm run contracts:parse` |
| Regenerate the API client after an OpenAPI change | `npm run client:generate` |

Provisioning and deployment checks can write privileged or persistent data. Read the safety rules in [STATUS.md](STATUS.md) before using those commands. A successful startup or test run is not production acceptance.

`preview:manual` remains a compatibility alias for `dev`; it uses the same ports and environment. Keep new local workflows on these existing scripts rather than adding another launcher.

## Verification and release

Run tests when requested. The regular browser tests start their own isolated fixtures and use installed Chrome. Set `BROWSER_EXECUTABLE` to the full executable path if Chrome is outside the default Windows install location. Real PostgreSQL cases are opt-in and use the configured TEST connections. Record fixture, configured-account and deployed-environment results separately in [STATUS.md](STATUS.md#current).

For a release decision, use the evidence and open checks in [STATUS.md](STATUS.md#next) and the operating requirements in the [Production operating model](planning/product/13_Production_Operating_Model.md). `npm run deploy:check` can apply migrations to its configured target. Its output covers infrastructure and an anonymous API response. Release sign-off requires authenticated journeys and deployment/recovery evidence.
