# Development status

Updated: 2026-12-26

## Completed

- Established a `web/` + `api/` monorepo foundation and documented architecture,
  dependency ranges and technical risks.
- Added three deterministic, read-only scenarios: public API service crash,
  database connection exhaustion and failed API deployment.
- Added ordered fixture-derived event traces, SHA-256 run fingerprints and
  linked experiment replay that rejects mismatched saved outcomes.
- Added an explicit not-scored agent scorecard state; no benchmark score is
  reported until an agent actually runs and its outcome can be verified.
- Added a dark-first RelayOps dashboard for live local API diagnostics and
  modeled experiment results.
- Added local SQLite persistence for preview experiments, plus Agents,
  Experiments, Results, History and Safety Reports dashboard sections.
- Added a sign-in-first root, dashboard, API health, profile and settings routes.
- Added a separate Create Account page and email/password sign-in using local
  account records with salted scrypt password hashes.
- Added Auth.js Google OAuth with a verified-email check, account-selection
  prompt, JWT sessions and sign-in/sign-out actions.
- Gated workspace routes behind an authenticated session and route successful
  sign-in and registration to the dashboard.
- Workspace identity comes from either the local account or verified Google
  profile; RelayOps never asks for a Google password.
- Added an optional owner email allowlist label; it does not grant admin
  permissions because role-based actions are not implemented.
- Added explicit RelayOps API health indicators and diagnostics, separate
  from synthetic Public API failure previews.
- Added one-click read-only diagnostics for the health, scenario, preview,
  agent, experiment and safety-report API routes.
- Updated the Scenarios view to pair live local API health and diagnostics with
  an illustrative dependency map and modeled blast-radius preview.
- Saved failure previews remain in history but do not activate on page load;
  the red target appears only during an explicitly run simulation.
- Made the top-right RelayOps mark return to the public home page and added
  sign-in and sign-out links.
- Replaced the workspace's simulation-environment header badge with the live
  RelayOps API status indicator.
- Added an Overview status chat that runs six read-only local checks and returns
  a consolidated report, with browser voice input/read-aloud and a local-only
  file picker.
- Added automatic read-only checks and a status report when Overview opens;
  saved scenario experiments are not started automatically.
- Added a local topology editor with zoom, drag, add/delete/rename, dependency
  links and reset controls.
- Added initial API tests and community/security documentation.
- Added a root one-command development launcher that sets up dependencies and
  runs the API and dashboard together.
- Documented local development and test commands in the README.

## In progress

- Google OAuth sign-in is wired but not active until a Google OAuth client,
  client secret and trusted callback URLs are configured in Google Cloud
  Console. Email/password auth uses a generated local `AUTH_SECRET`.

## Pending

- Implement and test the remaining planned deterministic scenario types.
- Add scenario authoring/schema validation and shareable scenario packs after
  the scenario contract is stable.
- Define safety-policy evaluation before any agent-action execution is designed.
- Design the sandbox threat model before integrating any command runner.
- Add provider adapters and side-by-side agent comparison only after the
  isolated execution boundary is tested.
- Evaluate a shared database, background jobs, authenticated API access and
  deployment/observability only when their contracts and safety controls are
  defined.
- Add editable settings only after real configuration capabilities exist.

## Known bugs and limitations

- Only `api-service-crash`, `database-connection-failure` and
  `deployment-rollout-failure` are implemented; CPU, memory, disk, container,
  network and other incident types are not executable.
- Topology and impact are static illustrative fixtures, not cloud inventory,
  live telemetry or benchmark evidence.
- Experiment history uses a local SQLite file by default. It is not shared,
  backed up, migrated or suitable as production persistence.
- The Agents section reports an empty provider configuration; agent execution
  is not implemented and remains disabled.
- Local email/password accounts do not verify email ownership or support
  password reset. Do not reuse a Gmail password; this auth flow is for local
  development and is not ready to expose publicly.
- Google sign-in requires OAuth client credentials; none are configured in
  this checkout, so only that button remains disabled.
- Scenario and experiment API routes remain unauthenticated. Dashboard
  sessions do not protect direct API access; keep the API local.
- The optional owner email match changes only a profile label. Admin
  permissions and role-based API authorization are not implemented.
- The diagnostics test only the local RelayOps API. The Public API scenario is
  illustrative fixture data; no external API or infrastructure is probed.
- The status chat is deterministic rather than an AI assistant. Browser voice
  recognition may depend on browser/provider support; picked files are not
  uploaded or analyzed.
- Topology changes are in-memory illustrative edits; preview calculations still
  use the original fixed scenario fixture.
- The three incident fixtures are not connected to monitored external
  services; their impacts are synthetic in previews and experiment results.
- Event traces replay fixture-derived calculation steps, not agent action logs
  or wall-clock observations. The scorecard stays not-scored until agent
  execution and outcome evidence exist.
- Account registration/login API routes are intended for the local app; other
  scenario and experiment API routes have no authentication and the CORS
  allowlist is for local development only.
- Python direct dependencies have compatible version ranges but no
  transitive-lock file.
- Dashboard preview requires the API to be running at the configured URL.

## Testing status

- API unit and endpoint tests pass: `python -m pytest` (19 passed). Coverage
  includes deterministic scenario impacts and fingerprints, event traces,
  linked replay, legacy database migration, preview-only behavior, local
  account creation and login, duplicate emails, invalid passwords, persistence
  and safety reports.
- Run `cd api; python -m pytest` for the API tests.
- Dashboard checks pass with Node 24: `npm run lint`, `npm run build`, and
  `npm audit` (0 vulnerabilities).
- Latest dashboard lint and production build pass.
- With OAuth settings absent, the Google sign-in option remains unavailable;
  a real Google OAuth round trip remains untested because client credentials
  are not configured.
- The root one-command launcher was exercised: both local services started,
  the dashboard returned HTTP 200, and the API preview returned the expected
  four impacted components and critical path.
- Email/password registration/login and session route protection are covered by
  API tests and a local Auth.js session configuration; Google OAuth still needs
  client credentials for an end-to-end round trip.
- Isolated integration verification created a local test account, completed an
  Auth.js credentials session, and reached `/dashboard`; the test database was
  separate from the user's local account database.
- The Settings diagnostics were run against the live local API: all six checks
  passed, including a read-only preview reporting four modeled impacts and
  zero executed actions.
- Verified the Scenarios route shows the actual local API health and all six
  read-only diagnostics pass; its graph is neutral until a preview is run.
- Verified the Overview status chat by sending a text request and running all
  checks; both reports returned six passing checks and zero executed actions.
- Verified the attachment menu exposes "Browse this PC." Microphone permission
  and speech recognition were not exercised during validation.
- Topology editing controls have not been exercised in a browser; validation
  covers the production build and route responses only.
- No cloud integrations, agent execution, sandbox isolation, production
  database, background queue or benchmark evaluation has been implemented.
  SQLite is used only for local preview records.

## Next milestone

Write and review the sandbox threat model and action-policy contract before
implementing any agent runtime. After the execution boundary is independently
tested, add a provider-neutral adapter and evidence-based agent comparisons.
Continue to keep external cloud access disabled by default and never execute
agent commands on the API host.
