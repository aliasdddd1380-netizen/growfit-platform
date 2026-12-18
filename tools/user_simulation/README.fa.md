# GrowFit User Simulation (GUS)

## Scope
This package extends the existing GrowFit QA Engine. It creates 100 persistent synthetic accounts in an explicitly isolated Staging SQLite database:
- 70 students
- 28 coaches
- 2 administrators

It then issues short-lived test sessions and exercises all 100 protected identities concurrently. Existing Playwright browser QA remains the source of truth for UI workflows; this first tranche adds deterministic account provisioning and concurrent authenticated API simulation.

## Hard safety gate
No command in this package may target Production. Before seeding, the operator must:
1. Run it on the Staging host/Codespace, not the production host.
2. Set `GROWFIT_ENV=staging`.
3. Set `GROWFIT_DB_PATH` to the Staging SQLite database explicitly.
4. Create a marker file whose exact contents are `GROWFIT_STAGING_ONLY` in the same directory as the Staging database, then set `GROWFIT_STAGING_MARKER` to its absolute path.
5. Set `GROWFIT_SIM_SECRETS` to a path outside the Git repository.

The scripts refuse to run if any gate is missing. They never infer a database path and never fall back to the application's default database.

## First-time setup (on Staging host only)
```bash
export GROWFIT_ENV=staging
export GROWFIT_DB_PATH=/absolute/path/to/staging/growfit.sqlite3
printf 'GROWFIT_STAGING_ONLY' > /absolute/path/to/staging/.growfit-staging-marker
export GROWFIT_STAGING_MARKER=/absolute/path/to/staging/.growfit-staging-marker
export GROWFIT_SIM_SECRETS="$HOME/.growfit-user-simulation/accounts.private.json"

python tools/user_simulation/seed_accounts.py
python tools/user_simulation/issue_sessions.py
python tools/user_simulation/run_concurrency.py --base-url https://YOUR-STAGING-HOST --users 100
```

The `--base-url` must be the exact HTTPS Staging origin. Production hosts and loopback hosts are rejected. The script also requires `GROWFIT_SIM_ALLOWED_HOSTS` to contain the exact Staging hostname (comma-separated if needed).

## Account lifecycle
- Account identities and passwords are created once and persisted in a private mode-0600 manifest outside the repository.
- Re-running the seeder is idempotent: it verifies the existing manifest and accounts rather than generating duplicate accounts.
- Test sessions are generated per run and stored in a separate private file next to the manifest.
- The concurrency runner logs out all sessions in a finally block. If the process is interrupted, rerun `issue_sessions.py` to replace prior test sessions; the old sessions expire naturally at the configured TTL.
- Synthetic accounts explicitly accept the current privacy policy with source `qa-simulation-seed`. No real user data is copied.

## Initial concurrency workload
All 100 sessions execute authenticated identity reads at the same time:
- 98 role-specific `/api/v1/auth/me` requests (coach/student)
- 2 administrator `/api/v1/admin/me` requests

The runner records status, latency, HTTP errors, expected role, observed role, and cleanup results. It writes timestamped JSON and HTML reports under `qa-reports/user-simulation/` and a `latest` pair. It does not write passwords or session tokens to reports.

## Planned follow-up increments
1. Browser workflows for coach/student/admin using isolated browser contexts.
2. Coach-student relationship graph and cross-role collaboration workflows.
3. Training plan create/send/receive/archive and workout execution.
4. Messaging, privacy, profile, assessment, and admin lifecycle workflows.
5. Mixed read/write concurrency, race-condition checks, and controlled k6 load profiles.
6. Security negative tests and regression comparison against previous runs.

Do not raise concurrency beyond 100 or run destructive scenarios until Staging capacity, backup/restore, and data-reset procedures have been verified.
