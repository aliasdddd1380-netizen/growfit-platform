# GrowFit — workflow for multi-chat development

## Branch layout

- `qa/integrated-phase7.1-staging`: integrated source and acceptance testing.
- `feature/engine-calorie`: calorie/energy engine work.
- `feature/engine-schematic`: body schematic and exercise workspace.
- `feature/engine-analytics`: athlete analytics assistant.
- `feature/engine-prescription`: coach programming/prescription engine.

Each specialist chat must work only on its assigned feature branch. Do not commit directly to `main`. Merge work into staging through pull requests after tests.

## First-time setup

1. Open Actions → **Materialize GrowFit Source**.
2. Choose branch `qa/integrated-phase7.1-staging`.
3. Click **Run workflow** once. This extracts the uploaded HOTFIX2 archive into the staging branch, removes the ZIP after successful extraction, and creates the four feature branches if they do not already exist.
4. Wait for the workflow to finish, then open the Codespaces tab from the Code menu and create a Codespace on `qa/integrated-phase7.1-staging`.

## Live preview

The dev container forwards port 8010 and opens it in a browser when the app starts listening. After the Codespace is ready:

1. Open the terminal.
2. Read `README-FA.md` for the exact local startup command.
3. Run the documented command with port 8010 if the server supports a port argument.
4. Open the forwarded port 8010 from the Ports panel.

This is a development preview, not a public production deployment. Use test data only.

## Rules for the four specialist chats

At the start of each chat, provide:
- repository: `aliasdddd1380-netizen/growfit-platform`
- assigned branch from the list above
- instruction: inspect current source and existing contracts before editing; do not change other engines or shared APIs without an integration proposal.

Before merging:
- run the relevant unit tests;
- run build and backend tests if shared files changed;
- create a PR targeting `qa/integrated-phase7.1-staging`;
- run the full browser QA workflow on staging.

## Safety

- `main` remains protected from this workflow.
- Do not put production secrets, real athlete data, or live database credentials in Codespaces or GitHub Actions.
- Never force-push feature branches.
