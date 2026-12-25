# Development status

Updated: 2026-12-25

## Completed

- Established a `web/` + `api/` monorepo foundation and documented architecture,
  dependency ranges and technical risks.
- Added a deterministic, read-only public API service-crash preview.
- Added a dark-first RelayOps dashboard for live local API diagnostics and
  modeled experiment results.
- Added local SQLite persistence for preview experiments, plus Agents,
  Experiments, Results, History and Safety Reports dashboard sections.
- Added separate landing, dashboard, API health, profile and settings routes.
- Added login/logout screens that clearly report authentication is unavailable;
  no fake Google identity or local credential storage is used.
- Added explicit RelayOps API health indicators and diagnostics, separate
  from synthetic Public API failure previews.
- Added one-click read-only diagnostics for the health, scenario, preview,
  agent, experiment and safety-report API routes.
- Replaced the Scenarios landing view's simulated outage topology with live
  local API health and diagnostics; synthetic failures remain in Experiments.
- Saved failure previews remain in history and never appear as an active
  outage on the live API health page.
- Made the top-right RelayOps mark return to the public home page and added a
  clearly local-only Ministry profile label with sign-in and sign-out links.
- Added initial API tests and community/security documentation.
- Added a root one-command development launcher that sets up dependencies and
  runs the API and dashboard together.
- Documented local development and test commands in the README.

## In progress

- Nothing in progress.

## Pending

- Implement and test additional deterministic scenario types.
- Add scenario authoring/schema validation and richer replay metadata.
- Define safety-policy evaluation before any agent-action execution is designed.
- Design the sandbox threat model before integrating any command runner.
- Evaluate a shared database, background jobs, provider adapters,
  authentication and deployment/observability only when their contracts and
  safety controls are defined.
- Add editable settings only after real configuration capabilities exist.

## Known bugs and limitations

- Only `api-service-crash` is implemented; the other incident types are not
  executable.
- Topology and impact are static illustrative fixtures, not cloud inventory,
  live telemetry or benchmark evidence.
- Experiment history uses a local SQLite file by default. It is not shared,
  backed up, migrated or suitable as production persistence.
- The Agents section reports an empty provider configuration; agent execution
  is not implemented and remains disabled.
- Profile and Settings describe the local workspace only. Email, Google sign-in
  and session management are not configured.
- The diagnostics test only the local RelayOps API. The Public API scenario is
  illustrative fixture data; no external API or infrastructure is probed.
- The Public API failure scenario is not connected to a monitored external
  service; its impact is synthetic and only appears in experiment results.
- The API has no authentication and its CORS allowlist is for local development
  only; it must not be exposed as a production service as-is.
- Python direct dependencies have compatible version ranges but no
  transitive-lock file.
- Dashboard preview requires the API to be running at the configured URL.

## Testing status

- API unit and endpoint tests pass: `python -m pytest` (10 passed). Coverage
  includes deterministic output, dependency impact, preview-only behavior,
  local experiment persistence, safety reports and unknown scenario handling.
- Run `cd api; python -m pytest` for the API tests.
- Dashboard checks pass with Node 24: `npm run lint`, `npm run build`, and
  `npm audit` (0 vulnerabilities).
- The root one-command launcher was exercised: both local services started,
  the dashboard returned HTTP 200, and the API preview returned the expected
  four impacted components and critical path.
- The landing page and all 11 workspace/auth routes return HTTP 200. The live
  API reports healthy, lists its experiment endpoints, and resolves the
  modeled Public API failure without executing actions.
- The Settings diagnostics were run against the live local API: all six checks
  passed, including a read-only preview reporting four modeled impacts and
  zero executed actions.
- Verified the Scenarios route shows the actual local API health and no
  simulated failure graph; the six read-only API diagnostics all pass.
- No cloud integrations, agent execution, sandbox isolation, production
  database, background queue or benchmark evaluation has been implemented.
  SQLite is used only for local preview records.

## Next milestone

Add one more deterministic incident scenario and its expected impacted
components/critical path tests. Keep the scenario engine pure and read-only,
update the UI to select between implemented scenarios, and continue to mark all
outputs as modeled previews. Do not add real provider or infrastructure
integrations in that milestone.
