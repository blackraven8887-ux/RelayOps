# Contributing to RelayOps

Thanks for helping build safer, reproducible infrastructure simulations.

## Before opening a change

- Keep scenario evaluation deterministic and side-effect free.
- Never execute untrusted agent commands on the host or connect to real cloud
  infrastructure by default.
- Clearly distinguish fixtures and modeled previews from real telemetry,
  measured outcomes and benchmark results.
- Update tests and `DEVELOPMENT_STATUS.md` when behavior or project status
  changes.
- Keep architectural additions proportional to a demonstrated requirement.

## Local checks

Run the API tests with `cd api` followed by `python -m pytest`. For dashboard
changes, run `npm run lint` and `npm run build` from `web/`.

## Pull requests

Describe the behavior changed, how it was tested, and any safety or operational
impact. Do not include credentials, real infrastructure identifiers or
sensitive incident data.
