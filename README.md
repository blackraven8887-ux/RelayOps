# RelayOps

**From Cloud Problems to Verified Actions.**

RelayOps is an open-source infrastructure incident simulation and AI agent
benchmarking platform. This repository is an early foundation, not a finished
benchmark product: it contains a deterministic, read-only scenario preview,
locally persisted experiment records and safety reports, and a dashboard for
reviewing modeled dependency impact.

> **Safety:** The current preview only evaluates checked-in scenario data. It
> does not connect to cloud providers, run agent commands, change infrastructure,
> or report real telemetry or benchmark results.

## What works today

- A FastAPI service lists the implemented scenario and resolves its affected
  dependency path from a fixed topology.
- The preview is deterministic and read-only; repeating it returns the same
  result.
- The Scenarios route reports live local RelayOps API health and can check the
  health, scenario, preview, agent, experiment and safety-report endpoints.
- Simulated incident previews are separate from live service health and remain
  available through Experiments; they never contact an external Public API.
- A public landing page and separate Overview, API Health, Agents, Experiments,
  Results, History, Safety Reports, Profile and Settings routes keep those
  areas distinct.
- Safe preview runs are saved to a local SQLite database and appear in
  Experiments, Results, History and Safety Reports.
- The Agents section accurately reports that no providers are configured and
  agent execution is disabled.
- Login and logout screens are present, but authentication is deliberately
  disabled until a real OAuth provider and secure session store are configured.
- API tests cover deterministic output, impact resolution, persistence, safety
  reporting and unknown scenarios.

Only the **public API service crash** scenario is executable. Other incident
types in the project brief remain planned, not simulated.

## Requirements

- Python 3.11 or later
- Node.js 20.9 or later and npm

The API's Python dependencies and the dashboard's npm dependencies are declared
in `api/pyproject.toml` and `web/package.json`. See
[ARCHITECTURE.md](ARCHITECTURE.md) for version ranges, boundaries and risks.

## Run locally

From the repository root, run:

```powershell
node run-dev.mjs
```

The script creates the API virtual environment, installs the API and dashboard
dependencies, and starts both services. Keep the terminal open and press
**Ctrl+C** to stop them together.

- Dashboard: `http://127.0.0.1:3000`
- API and OpenAPI UI: `http://127.0.0.1:8000` and
  `http://127.0.0.1:8000/docs`

To start either service manually, install the API with `python -m pip install
-e ".[dev]"` from `api/` and the dashboard with `npm.cmd install` from `web/`.
Run Uvicorn in `api/` and `npm.cmd run dev` in `web/`.

Open the dashboard and select **Run safe preview**. Each run stores a local
preview record; it does not execute an agent action or contact infrastructure.
Records are stored in `api/src/relayops_api/relayops-local.sqlite3` by default.
Set `RELAYOPS_DB_PATH` before starting the API to use another local SQLite
file. This is development storage, not a production database or backup
strategy. The dashboard defaults to the local API. To use another API URL, set
`NEXT_PUBLIC_RELAYOPS_API_URL` before starting Next.js. The API only permits the
two local development origins by default; configure CORS deliberately before
deploying it.

The API exposes `GET /api/v1/health`, `GET /api/v1/agents`,
`GET /api/v1/experiments`, `POST /api/v1/experiments`,
`GET /api/v1/experiments/{id}`, and safety-report routes under
`/api/v1/safety-reports`. The stateless `POST /api/v1/simulations/preview`
endpoint remains available.

## Test

```powershell
cd api
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\python.exe -m pytest
```

```powershell
cd web
npm.cmd install
npm.cmd run lint
npm.cmd run build
```

## Repository map

```text
api/       FastAPI app, scenario logic and local SQLite experiment records
web/       Next.js dashboard
ARCHITECTURE.md  Proposed architecture and technical risk record
```

The dashboard routes are `/`, `/dashboard`, `/scenarios` (live local API
health), `/agents`,
`/experiments`, `/results`, `/history`, `/safety-reports`, `/profile`,
`/settings`, `/login` and `/logout`.

Read [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) for milestone status, known
limitations, test status and the next milestone. Contribution and vulnerability
reporting guidance is in [CONTRIBUTING.md](CONTRIBUTING.md) and
[SECURITY.md](SECURITY.md).
