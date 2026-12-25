# Security policy

## Reporting a vulnerability

Please do not report security vulnerabilities in public issues. Use GitHub's
**Report a vulnerability** flow on this repository to send a private report.
Include affected files or versions, impact, and reproducible steps where safe.
Avoid including secrets or data from real infrastructure.

## Project security boundaries

The current application is a local, read-only scenario preview. It does not
authenticate users, run agent commands, access cloud accounts, or manage
production infrastructure. Do not expose it as a production service.

Future agent execution must not run untrusted commands on the API host. Any
sandbox or provider integration requires a reviewed threat model, explicit
opt-in, least-privilege credentials, bounded resources, and tests before it is
enabled.
