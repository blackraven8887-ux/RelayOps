# Architecture and technical risks

## Proposed architecture

RelayOps is a monorepo with independently runnable application boundaries:

- `web/`: Next.js App Router, React and TypeScript for the operator dashboard.
- `api/`: FastAPI and Pydantic for the versioned HTTP API. Scenario resolution
  lives in a pure Python domain module and is independent of HTTP and storage.
- The dashboard separates its landing page, operations sections, profile and
  settings into distinct routes. Login/logout are explanatory UI only;
  authentication is not configured or simulated.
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

The current vertical slice is narrower than the target architecture. Its single
implemented scenario resolves a checked-in dependency graph and returns a
deterministic impact preview. Experiment records are stored locally in SQLite.
There is no queue, cloud integration, agent runtime, policy executor, or real
telemetry. The UI calls the local API and keeps its live process health on the
Scenarios route, separate from synthetic incident previews shown in
Experiments and Results. No external Public API is configured or monitored.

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
identifies itself as a preview and explicitly says no action was executed.

`POST /api/v1/experiments` stores the preview and timestamp locally in SQLite.
The experiment list/detail and safety-report endpoints read those records. The
safety report describes the execution boundary: no agent commands or external
infrastructure actions were performed, and agent runtime is not applicable
because it is not implemented. The stateless preview endpoint remains available
and does not write a record.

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
| Account UI is mistaken for real authentication | Login is disabled until a real OAuth provider, callback validation and secure server-side session storage are configured. |
| Dependency ranges drift or supply-chain risk grows | Dashboard lockfile is checked in; Python transitive dependencies are not locked yet. Add automated dependency/security updates and a Python lock before deployment. |
| Planned architecture adds operational complexity too early | Database, broker, containers and adapters are deferred until a tested use case requires them. |

## Next architectural milestone

Add one additional deterministic failure scenario behind the same scenario
contract, with focused tests for its topology and impact path. Keep it local and
read-only; do not add infrastructure execution, external providers or
benchmark claims in that milestone.
