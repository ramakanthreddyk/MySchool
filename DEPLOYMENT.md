# Deploy MySchool to staging

Release from `origin/main`. Merge reviewed changes into main first. A GitHub merge alone does not run these CLI releases. **Both targets below serve staging.** Railway calls the environment `production`, and Vercel calls the stable release for this project `--prod`. Check the project names before using either command.

| Component | Target | Configuration |
| --- | --- | --- |
| Browser app | Vercel project `myschool-staging`, root `.` | [vercel.json](vercel.json) runs [npm run build:vercel](scripts/build-vercel.mjs) |
| API | Railway project `MySchool-staging`, environment `production`, service `myschool-api` | [Railway IaC](.railway/railway.ts) starts `node backend/start.mjs` |
| Data | `Postgres` in the same Railway project and environment | Separate runtime and migration credentials |

The original `kind-strength` database is outside this deployment. Keep local development on its own `.env.runtime`. The optional jobs service is not deployed. If provisioned separately, set its start command to `node backend/jobs/start.mjs`. Keep it separate from the API health check.

## Railway API configuration

Install development dependencies with `npm ci --include=dev` at the repository root. The TypeScript configuration is an API-only partial. It leaves Postgres, its volume and all service variables unmanaged. Keep the Railway Config File field empty. The API startup command runs migrations and verifies grants before readiness.

1. Check `railway status` and `railway config migrate status` for MySchool-staging.
2. Run `railway config plan --environment production --verbose`. Expect no drift for a normal code release. For infrastructure edits, review the plan for unintended changes before applying.
3. For reviewed infrastructure changes only, run `railway config apply --environment production`. This may start a deployment. Verify the plan again and check which code revision is running before uploading code.
4. Use the API deployment steps below for code releases. Check the new deployment logs for the migration count and test readiness through both the API and the frontend.

## Automatic deployment status

The Railway source points to GitHub main. Pushes still require a Railway project member with GitHub contributor access and the Railway GitHub App installed for MySchool. Check that the API has a deployment trigger for main after authorizing. Vercel requires a GitHub login connection and repository access. Connect the existing project to MySchool, with main as the production branch. The repository limits Vercel Git builds to main.

Until a push creates a matching deployment on both providers, use the manual steps below. Compare each provider’s deployed commit to the main SHA before treating a release as complete.

The API runs pending SQL migrations at startup under a PostgreSQL advisory lock. It verifies checksums, grants and runtime history before listening. Look for “Database migrations verified” in the new deployment logs. A failure blocks startup. Keep published migrations immutable and add a new numbered migration for changes. No GitHub database password is needed.

## Release from an existing checkout

1. Check the branch, working tree and linked projects. The CLIs upload local files, including eligible uncommitted changes. Review unexpected files before uploading. Record the commit and previous successful deployment IDs in the release notes.

   ```sh
   git status --short --branch
   git fetch origin main
   git switch main
   git merge --ff-only origin/main
   release=$(git rev-parse origin/main)
   echo "$release"
   stage=$(mktemp -d)
   git archive "$release" | tar -x -C "$stage"
   railway status
   node -p "require('./.vercel/project.json').projectName"
   vercel project inspect myschool-staging
   ```

   If links are missing, use `railway login` and `railway link` to select the existing staging project and environment. Use `vercel login` and `vercel link` to select the existing staging project. Stop if the targets differ from the table. Vercel had no Git repository connected on 21 December 2026. A branch push alone will not publish this frontend.

2. Deploy the API first for backend or schema changes. Check Railway’s deployment history for an existing deployment of this revision before uploading. No default service was linked, so name it explicitly.

   ```sh
   railway up "$stage" --path-as-root --service myschool-api --environment production
   ```

   Wait for a healthy deployment. Check the API service’s public domain in Railway Networking and open `/health/ready` there. Expect HTTP 200. The configured health check allows 300 seconds. If readiness fails, keep the previous frontend live and inspect the startup stage in Railway logs.

3. Publish the frontend from the same reviewed checkout. For frontend-only changes, first confirm that the current API supports the change.

   ```sh
   mkdir -p "$stage/.vercel"
   cp .vercel/project.json "$stage/.vercel/"
   (cd "$stage" && BACKEND_URL=https://myschool-api-production.up.railway.app npm run build:vercel && vercel deploy --prebuilt --prod --yes)
   ```

   Open the stable domain under the Vercel project’s Domains settings. Confirm `/health/ready` returns HTTP 200 there too. Sign in with an authorized staging account, complete MFA when prompted, reload the dashboard and sign out. If only the Vercel check fails, check the build-time API origin and redeploy the frontend.

## Configuration and migrations

- **Vercel** needs `BACKEND_URL` in the Production scope. Use the Railway API’s public HTTPS origin without a path, query or credentials. The build writes static assets and routing to `.vercel/output`. The browser uses the same origin for `/api/v1/*`, `/auth/*` and `/health/*`. Rebuild after changing the upstream origin. Keep database and server secrets out of Vercel.
- **Railway API** uses `WEB_ORIGIN` for the stable frontend origin, `BACKEND_PUBLIC_URL` for the public backend and `HOST=0.0.0.0` with the provider’s `PORT`. Preserve existing authentication, encryption and audit settings in Railway Variables. Review [server configuration](backend/config.mjs) and [authentication configuration](backend/auth/config.mjs) before changing them.
- **Postgres** uses a restricted, non-owner `DATABASE_URL` and a privileged `MIGRATION_DATABASE_URL` for the same database. [API startup](backend/start.mjs) checks the roles and target, applies pending migrations, updates grants and compares migration history before listening. No separate local migration command is needed for a normal hosted release. Never switch the runtime to the owner login to bypass a startup error.
- **Schema changes** belong in new [forward migrations](database/migrations). Verify a restorable backup before risky changes. Keep changes compatible with the previous API during rollout. On a fresh database, verify INR and School Core capability definitions before onboarding. Earlier staging setup required separate reference provisioning. See [current status](STATUS.md#current).

## Recovery and maintenance

- Frontend regression — promote the previous working deployment in the same Vercel project, then check readiness through the frontend.
- API regression — inspect the failed startup stage and migration history first. Redeploy the previous Railway release only if it supports the resulting schema. A code rollback does not undo database migrations. Use a reviewed forward fix for schema issues. Keep the database and volume intact.
- Build failure — [package.json](package.json) requires Node 22.20 or later within 22.x. Vercel project settings reported 26.x on 21 December 2026. Check the actual build log for the effective version and build command before changing settings.

## Repeatable staging checks

1. Before deploying, confirm the linked targets above. Find the stable alias with `vercel inspect <deployment-url>`. Use the alias for sign-in because the API checks the browser origin.
2. Keep the staging test account file in the operator’s private workspace under `outputs/MySchool-logins.env`, outside this checkout. Use the current saved pair for each role. Keep the enrolled authenticator separate. Never upload either file or put values in release notes. For a missing role, record the gap and ask for an existing fixture before issuing access.
3. For each account, sign in, verify the expected landing page, reload, then sign out and check that Back cannot restore private content. Never reset a password or disable MFA to complete a check.

| Existing account | Browser checks |
| --- | --- |
| Platform Admin | Complete MFA. Open organisations, school plans and access profiles. Confirm both staging organisations are visible. |
| Sponsor | Check the assigned workspace. With no memberships or operator roles, expect no organisation workspaces. |
| Maple admin | Select each school. Check school status, setup, calendar, students, guardians, enrolments, staff, attendance, marks, timetable and fees. Compare school filters after switching. |
| Sandbox admin | Check the empty school list. Confirm Maple data is absent. |

4. For a populated, active school with existing staff and family accounts, follow the [cross-role journeys](planning/guides/71_Manual_Testing_and_User_Journeys.md#cross-role-workflows). Empty lists alone cannot verify a teacher taking attendance, publication of marks or a parent seeing the correct child.
5. Record the commit, deployment, role, browser or API, result and first failed step. Use synthetic records only. Keep identifiers, screenshots of private data and secrets out of the repository.

### Linux regression checks

Use a clean checkout with no hosted environment variables. Run the following from the repository root with the supported Node version. The browser fixtures otherwise default to a Windows executable.

```sh
npm ci
npx playwright install chromium
export BROWSER_EXECUTABLE="$(node -p "require('playwright-core').chromium.executablePath()")"
test -x "$BROWSER_EXECUTABLE" && npm test
test -x "$BROWSER_EXECUTABLE" && npm run test:browser
```

These suites use isolated fixtures. Run the live checklist separately. If a test times out selecting Tenant A, inspect the fixture sign-in and organisation picker before attributing the result to the feature being tested.

## Platform Admin retention

[Migration 0131](database/migrations/0131_platform_admin_retention.sql) was applied to staging on 21 December 2026. Keep it in every later API build. A build missing an applied migration fails the startup history check. For a rollback, retain the migration files and revert the relevant application changes.

The migration protects the user and assignment of every permanent operations grant. It creates no accounts and stores no passwords. The initial 24-hour bootstrap remains temporary. A fresh database still requires the trusted bootstrap and an explicitly approved permanent grant. MFA, account suspension and expiry remain available. Rotate credentials through the approved account flow. Never remove access protection to troubleshoot a login.

To check staging after a release, sign in with the Platform Admin account, complete MFA, open the organisation list and sign out. Zero school memberships are expected for a platform-only operator. A sponsor is a separate account. If the admin cannot sign in, check account status, credential expiry, MFA and effective role dates. The guard does not restore dropped databases or replace backups.

## Where to find staging data

Open Railway → MySchool-staging → production → Postgres. The database is `railway`. The default schema `public` was empty at migration 0131. Select `app` for application tables and `app_meta` for migration history and protected operators. If the table browser only displays the default schema, use a PostgreSQL client connected to the same service with the following read-only queries. Keep the service private.

```sql
BEGIN READ ONLY;
SELECT current_database(), current_schema();
SELECT schemaname, count(*) FROM pg_tables
WHERE schemaname IN ('app','app_meta','public') GROUP BY schemaname;
SELECT count(*) AS users FROM app.users;
SELECT count(*) AS local_logins FROM app.local_credentials;
SELECT count(*) AS protected_grants FROM app_meta.protected_platform_admins;
SELECT count(*) AS organisations FROM app.organisations;
SELECT status, count(*) FROM app.schools GROUP BY status;
SELECT count(*) AS applied, max(name) AS latest FROM app_meta.migrations;
COMMIT;
```

On 21 December 2026 the API and migration targets matched the same service, database and environment. All 131 migration names and checksums matched the branch. An empty default schema is not a reason to seed, reset or recreate the database. The login table stores password verifiers. Avoid selecting or exporting credential rows.

## School setup and verification after migration 0136

Use the deployment branch. On an existing installation, let backend startup apply migrations and refresh role grants. Do not run fresh setup against an existing database. Fresh setup now creates the restricted runtime role before the migrations that grant it access. It was tested on a disposable PostgreSQL 16 database. Managed environments still need pre-provisioned owner and runtime credentials.

1. In School setup, create a campus, a draft academic year and terms within that year. Activate the school first if needed, then activate the year.
2. Open Terms, choose Activate on each draft and select Confirm activation. Check Active in the list. Draft terms cannot be activated before their year.
3. Add a programme and class. Under Classes & sections, use Add section, save, then View sections. Choose Activate and confirm. These two actions require edit and academic year activation authority. No database update is needed.
4. Enrol a student into an active section, approve and apply. Select Billable when testing fees. Check the fee preview before creating charges. Record only synthetic payments in staging.
5. After a staff member changes the temporary password, enable School Teacher in Staff & roles and assign it. Assign a class and subject. Save periods and weekly requirements, review the generated timetable and save it.
6. Submit a register and enter marks as the teacher. Have the administrator review and publish. Compare the two reports.
7. Create a guardian, a school-scoped Parent login and a guardian link. Open the link as Organisation Admin, match the child and account, enter a reason, and confirm. The independent verification status may remain Pending. Check the separate Parent access confirmation and sign in as Parent to verify. Students have no separate login.
8. Eligible Complete owners can send in-app notices from student details. Check delivery to the correct child and exclusion from sibling and unrelated accounts. Verify attendance, published results, reports, fee statements and receipts.

The North staging walkthrough added Section B, a 2027–28 calendar, a synthetic sibling and two test receipts totalling INR 10. No money moved. Do not duplicate these records on a repeat walkthrough.
