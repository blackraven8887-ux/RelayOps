# Architecture and technical risks

## Proposed architecture

RelayOps is a monorepo with independently runnable application boundaries:

- `web/`: Next.js App Router, React and TypeScript for the operator dashboard.
- `api/`: FastAPI and Pydantic for the versioned HTTP API. Scenario resolution
  lives in a pure Python domain module and is independent of HTTP and storage.
- The dashboard separates its landing page, operations sections, profile and
  settings into distinct routes. Auth.js provides local email/password sessions
  and optional Google OAuth; this does not authenticate direct API access.
- Current local persistence: SQLite stores deterministic preview records and
  their outputs for dashboard history. It is single-workspace development
  storage, not production persistence. Future shared persistence: PostgreSQL
  with SQLAlchemy and Alembic, introduced after the record schema and lifecycle
  are established.
- Future background work: Redis-backed task queue (Celery or a smaller
  equivalent) for bounded experiment orchestration; not needed by the current
  synchronous preview.
- Future execution: isolated, disposable Docker sandboxes with explicit
  resource/network boundaries. Agent commands must never run on the API host.
- Future provider adapters: OpenAI, Gemini, Anthropic and Ollama behind a
  provider-neutral interface. No provider SDK or credential handling exists yet.

The current vertical slice is narrower than the target architecture. Three
implemented scenarios resolve checked-in dependency graphs and return
deterministic impact previews with fixture-derived event traces and SHA-256
fingerprints. Saved runs can be replayed and linked to their source record.
Agent performance is explicitly not scored because no agent runs or outcome
evidence exist. Experiment records are stored locally in SQLite. There is no
queue, cloud integration, agent runtime, policy executor, or real telemetry.
The UI calls the local API and keeps its live process health on the Scenarios
route, separate from synthetic incident previews shown in Experiments and
Results.

## Dependencies and version policy

Direct dependencies are bounded to compatible major versions rather than pinned
to a machine-specific lockstep. Installations should be locked for deployment
once a deployment target and supported platforms are established.

| Area | Direct dependencies | Range / minimum |
|---|---|---|
| API runtime | Python | `>=3.11,<4` |
| API | FastAPI, Pydantic, Uvicorn | `fastapi >=0.115,<1`; `pydantic >=2.10,<3`; `uvicorn[standard] >=0.34,<1` |
| API development | pytest, HTTPX | `pytest >=8.3,<9`; `httpx >=0.28,<1` |
| Dashboard runtime | Node.js | `>=20.9` |
| Dashboard | Next.js, React, React DOM | `next ^16.5`; `react ^19.1`; `react-dom ^19.1` |
| Dashboard development | TypeScript, ESLint, Next ESLint config | `typescript ^5.8`; `eslint ^10`; `eslint-config-next ^16.5` |

The checked-in npm lockfile records the resolved dashboard dependency graph.
Python dependencies use bounded PEP 508 ranges in `api/pyproject.toml`; no
transitive Python lockfile is claimed yet.

## Scenario preview contract

`POST /api/v1/simulations/preview` accepts a scenario identifier and resolves
only the scenario definitions checked into the API. Dependency edges mean
"component A depends on component B." If B fails, the resolver walks reverse
edges to find dependent components. The critical path is a deterministic,
longest dependent-to-incident path, with lexical tie-breaking. The response
includes an ordered, fixture-derived event trace and a SHA-256 fingerprint of
the scenario definition and modeled result. The trace is not an agent action
log or wall-clock telemetry. The scorecard reports `not_scored` until measured
agent actions and verified outcomes exist.

`POST /api/v1/experiments` stores the preview and timestamp locally in SQLite.
`POST /api/v1/experiments/{id}/replay` recomputes the same fixture, verifies its
fingerprint and creates a new record linked by `replay_of`; mismatches are
rejected. Existing SQLite experiment tables are migrated additively to add the
replay link. The experiment list/detail and safety-report endpoints read those
records. The safety report describes the execution boundary: no agent commands
or external infrastructure actions were performed, and agent runtime is not
applicable because it is not implemented. The stateless preview endpoint
remains available and does not write a record.

There is no randomness, shell execution, provider call or mutation of external
state in the preview path. A scenario's risk label is scenario metadata, not a
measured risk score. SQLite is not a multi-user or production storage contract;
database migrations, backups and concurrent deployment behavior remain future
work.

## Implemented API surface

- `GET /api/v1/health`: real RelayOps API process health, not scenario health.
- `GET /api/v1/agents`: configured providers and execution-enabled status.
- `GET /api/v1/scenarios`: implemented scenario fixtures.
- `POST /api/v1/simulations/preview`: stateless deterministic preview.
- `POST /api/v1/experiments`, `GET /api/v1/experiments`,
  `GET /api/v1/experiments/{id}`: create and inspect local preview records.
- `POST /api/v1/experiments/{id}/replay`: verify and save a reproducible replay.
- `GET /api/v1/experiments/{id}/safety-report`,
  `GET /api/v1/safety-reports`: preview-only execution-scope reports.

## Technical risks and controls

| Risk | Current control / follow-up |
|---|---|
| Future agent-generated commands affect a host or real account | No command execution or provider credentials are present. Future execution must be isolated, opt-in, resource-limited and reviewed before any real integration. |
| A modeled result is mistaken for an observation or benchmark | UI/API label results as modeled previews; no benchmark score or live infrastructure telemetry is shown. The local API process health indicator is separate from scenario results. Preserve this distinction in future APIs and exports. |
| Scenario graph changes produce misleading impact paths | Domain resolver is deterministic and tested against a known graph; add scenario-level expected-path tests as scenarios are added. |
| API is exposed beyond local development | CORS currently allows only `localhost:3000` and `127.0.0.1:3000`; this is not authentication. Add deployment-specific auth, rate limits and explicit origin configuration before exposure. |
| Local experiment records are mistaken for durable shared data | SQLite is local-only development storage. Add schema migrations, backups, access controls and a production datastore before multi-user deployment. |
| Dashboard login is mistaken for API authorization | Auth.js sessions protect dashboard pages only; direct scenario and experiment API routes remain unauthenticated and must stay local. |
| Dependency ranges drift or supply-chain risk grows | Dashboard lockfile is checked in; Python transitive dependencies are not locked yet. Add automated dependency/security updates and a Python lock before deployment. |
| Planned architecture adds operational complexity too early | Database, broker, containers and adapters are deferred until a tested use case requires them. |

## Next architectural milestone

Define the agent action schema, safety policy and sandbox threat model before
implementing any command runner. Test the isolated execution boundary before
adding provider adapters or benchmark scoring. Keep external cloud access
disabled by default and never execute agent commands on the API host.
