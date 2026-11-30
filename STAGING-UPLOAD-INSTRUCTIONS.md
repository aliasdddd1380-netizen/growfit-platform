# GrowFit staging branch — upload and browser QA

This branch is isolated from `main`. Do not merge it into `main` until the staging checks pass and the owner approves.

## One required upload

Upload the integrated project archive to the repository root with this exact filename:

`GrowFit-Integrated-Phase7.1-Schematic-Timer-UTF8-HOTFIX2.zip`

Use GitHub's web UI:
1. Open the repository and select branch `qa/integrated-phase7.1-staging`.
2. Choose **Add file → Upload files**.
3. Upload the ZIP above without renaming it.
4. Commit directly to `qa/integrated-phase7.1-staging`.

The repository is private. The ZIP is about 9.5 MB and GitHub's browser upload supports this size.

## What happens after upload

The GitHub Actions workflow `.github/workflows/growfit-browser-qa.yml` runs automatically. It extracts the ZIP, builds the application, runs the energy-engine tests, schematic/workspace tests, backend tests, and the Chromium browser QA runner.

The browser QA runner uses a temporary SQLite database and a temporary local server. It does not use the production database.

## Safety

- The `main` branch is not changed by this workflow.
- No production credentials or secrets should be added to the ZIP.
- Do not merge the staging branch until test reports have been reviewed.
- Browser test results and screenshots are uploaded as a workflow artifact for 14 days.
