# MySchool

MySchool is a school operations application. This README is the short setup guide; use [STATUS.md](STATUS.md) for current project state and operating rules.

## Start here

- [STATUS.md](STATUS.md) — current state, test database truth, next work and documentation index.
- [AGENTS.md](AGENTS.md) — repository workflow, database and security rules.
- [Documentation map](planning/README.md) — useful references grouped by application area, runbooks, generated contracts and archived history.
- [Feature gaps](planning/brain/FEATURE_GAPS.md) — implementation inventory and known gaps; verify current claims against STATUS.
- [Manual test journeys](planning/guides/71_Manual_Testing_and_User_Journeys.md) — browser walkthroughs and prerequisites.
- [Shared UI components](frontend/COMPONENTS.md) — current component and styling conventions.

## Local development

Requires Node.js 22.20.x and PostgreSQL. Configure the existing `.env.runtime`; if it is missing, copy `.env.example` to `.env.runtime` and fill in the values. All local application commands use this one file. Never overwrite an existing runtime file or place credentials in source.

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
| Run unit tests | `npm test` |
| Run browser tests | `npm run test:browser` |
| Parse the API contract | `npm run contracts:parse` |

Provisioning and deployment checks can write privileged or persistent data. Read the safety rules in [STATUS.md](STATUS.md) before using those commands. A successful startup or test run is not production acceptance.

`preview:manual` remains a compatibility alias for `dev`; it uses the same ports and environment. Keep new local workflows on these existing scripts rather than adding another launcher.
