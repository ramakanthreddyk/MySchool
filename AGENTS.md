# MySchool agent rules

Start at [STATUS.md](STATUS.md). It holds the current state, the database truth, the test login location, the next task and the doc index. Read it before acting, and update it before finishing.

## Scope and workflow

- Work on the feature the user asked for. Finish that slice before starting another.
- Run tests only when the user asks for them. Otherwise say they were not run.
- Do not create new docs, summaries or logs unless the user asks. Record progress in [STATUS.md](STATUS.md).
- Reuse existing scripts listed in [package.json](package.json). Do not add a second script for the same job.

## Standard local workflow

- Start the application with `npm run dev` from the repository root. It runs the existing backend and frontend scripts together; Ctrl+C stops processes it started.
- `.env.runtime` is the single local source for database configuration, service ports/origins and test accounts. Do not load `.env`, invent credentials or pass a different database URL for routine work.
- The standard web address is `http://localhost:5173`; the backend is `http://localhost:3000`. Change ports/origins together in `.env.runtime` only when explicitly needed. Never silently select spare ports or launch a separate preview stack.
- If `npm run dev` reports that the application is already running, use it. To reload environment changes, stop the existing tasks and use `npm run dev` again. Do not kill unrelated processes.
- `npm start` and `npm run web` are the canonical individual services used by the combined runner, not alternative launch implementations. `preview:manual` is only an alias for `dev`.
- Test accounts come from `TEST_USERNAME` / `TEST_PASSWORD` (platform) or matching `_ORGADMIN`, `_STAFF`, `_PARENT` pairs in `.env.runtime`. Do not guess a role's username or use the platform account for school operations.
- Only when explicitly resetting a test login, use `npm run auth:setup -- --test-user <platform|orgadmin|staff|parent>`. It resolves the existing user from the configured username and reads the temporary password from the same file. Never invent a user ID or reset a password just to get past a failed sign-in.
- Keep isolated automated fixtures separate from the real configured test accounts. Run tests only when requested; startup never seeds, resets accounts or changes role assignments.

## Database

- Target database: `DATABASE_URL` in `.env.runtime`. This is the test database.
- The test database may be tested, migrated, seeded, reset and deleted without asking.
- Any other database needs the user's approval first.
- Schema changes go in new forward migrations under [database/migrations](database/migrations). Do not edit a migration file that has been applied to a non-test database.

## Credentials and secrets

- Test logins are `TEST_USERNAME` and `TEST_PASSWORD` in `.env.runtime`.
- Keep secrets only in `.env*` files, which are git-ignored. Never print or copy them into code, docs or chat output.
- Database credentials are used only by trusted server processes and owner commands.

## Code

- Preserve the navy, lavender and off-white theme.
- School users must not see routine connection, database or backend diagnostics.
- Reuse the generated typed client and route parser. Do not add a parallel client.
- Clear private client state on logout, access loss and context change.
- Owner writes, history, audit and events are transactional, with scoped authority and version checks.
- Add a JSDoc or docstring to every new function. Comments explain why, not what.
- Do not confuse generated contracts, installed tables or partial screens with completed features.
