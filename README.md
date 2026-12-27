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

> **Project status — in active development.** This repository currently provides
> a local prototype for exploring one modeled API-service-crash scenario with
> read-only impact previews, local experiment history, safety checks and a
> dashboard. The broader platform—including more scenarios, isolated AI agents,
> provider integrations and benchmark scoring—is planned and not implemented
> yet. See [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) for verified progress,
> limitations and the next milestone.

## What works today

- A FastAPI service lists the implemented scenario and resolves its affected
  dependency path from a fixed topology.
- Three deterministic, read-only fixtures are implemented: public API service
  crash, database connection exhaustion and failed API deployment. Repeating a
  preview returns the same modeled impacts.
- Saved runs include an ordered fixture-derived event trace and a SHA-256
  fingerprint. Replaying a saved run creates a linked record and checks that
  the scenario output still matches.
- Agent performance is explicitly **not scored**: no agent has executed actions,
  so there is no measured benchmark result.
- The Scenarios route reports live local RelayOps API health and can check the
  health, scenario, preview, agent, experiment and safety-report endpoints,
  beside an illustrative dependency map and modeled blast-radius preview.
- Simulated incident previews are explicitly labeled and separate from live
  service health; they never contact an external Public API.
- The site root opens the sign-in screen first. Overview, Scenarios, Agents,
  Experiments, Results, History, Safety Reports, Profile and Settings remain
  separate workspace routes.
- The Overview automatically runs six read-only local checks and shows one
  consolidated report in Status chat; users can rerun checks with a message.
- The Scenarios topology canvas supports zoom, drag, add/delete/rename and
  dependency-link editing. Canvas edits are local and do not alter the fixed
  scenario fixture used by preview calculations.
- Safe preview runs are saved to a local SQLite database and appear in
  Experiments, Results, History and Safety Reports.
- The Agents section accurately reports that no providers are configured and
  agent execution is disabled.
- Email/password account creation and sign-in use the local API account store;
  passwords are hashed with scrypt. Local email ownership is not verified and
  there is no email reset service, so use a unique RelayOps password.
- Google OAuth sign-in is implemented with Auth.js, requests Google's account
  chooser, and accepts only verified Google emails. It remains disabled until
  the Google OAuth client ID and secret are configured.
- Once the Auth.js secret and trusted-host setting are configured, dashboard
  routes require an email or Google session. The dashboard never collects a
  Google password.
- The profile uses the verified Google name and email. An optional
  `RELAYOPS_OWNER_EMAIL` can set a local owner label; role-based admin actions
  and authenticated API access are not implemented.
- The Overview status chat runs six read-only local API checks on entry and for
  each message, returning one consolidated report. Browser speech input and
  read-aloud are optional; selected files remain local and are not uploaded or
  inspected.
- API tests cover deterministic output, impact resolution, persistence, safety
  reporting and unknown scenarios.

Only the three listed fixtures are implemented. CPU, memory, disk, container,
network and other incident scenarios remain planned, not simulated.

## Roadmap

The next work is to expand and validate the scenario catalog, then define the
agent action format, safety policy and sandbox threat model before any agent
code can execute. Provider adapters and side-by-side agent comparisons come
after the isolated execution boundary is tested. Scenario authoring and
shareable scenario packs can follow once the scenario schema is stable.
Benchmark scores will remain unavailable until agent actions and outcomes can
be measured and independently checked.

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

### Configure email/password accounts

From `web/`, copy `.env.example` to `.env.local`, generate `AUTH_SECRET` with
`npx.cmd auth secret`, and set `AUTH_TRUST_HOST=true`. Restart both local
services. The Create Account page accepts valid email addresses and passwords
of 12–128 characters, then signs the new account in and opens the dashboard.
Account records share the local API SQLite database; passwords are stored as
scrypt hashes. Email addresses are not verified, and password reset/email
delivery is not configured. Use a unique RelayOps password, not your Gmail
password. Keep `.env.local` private and uncommitted.

### Configure Google sign-in

1. In Google Cloud Console, create an OAuth client for a web application and
   configure the consent screen. While the consent screen is in testing, add
   the intended Google account as a test user.
2. Add these authorized redirect URIs:
   `http://localhost:3000/api/auth/callback/google` and
   `http://127.0.0.1:3000/api/auth/callback/google`.
3. Add the client ID as `AUTH_GOOGLE_ID` and client secret as
   `AUTH_GOOGLE_SECRET` in `web/.env.local`, then restart the dashboard. Keep
   the client secret private; never commit or share it.
4. Optionally set `RELAYOPS_OWNER_EMAIL` to the exact verified Google email
   that should receive the local owner label. This label does not grant
   additional permissions; role-based authorization is not implemented.

Until the Auth.js secret is configured, email sign-in and workspace routes are
disabled. The Google button remains disabled until its OAuth client is set up.
Scenario and experiment API routes remain unauthenticated and must stay local;
dashboard sign-in does not secure them.

Open **Scenarios** and start a safe preview. Each run stores a local preview
record; it does not execute an agent action or contact infrastructure.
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
`/settings`, `/login`, `/create-account` and `/logout`.

Read [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) for milestone status, known
limitations, test status and the next milestone. Contribution and vulnerability
reporting guidance is in [CONTRIBUTING.md](CONTRIBUTING.md) and
[SECURITY.md](SECURITY.md).
