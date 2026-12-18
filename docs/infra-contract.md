# Skills platform parameters

Inherits [application/platform contract v1](https://github.com/javanix-portal/infrastructure/blob/main/docs/contracts/application-platform-v1.md)
and [shared platform requirements](https://github.com/javanix-portal/infrastructure/blob/main/docs/contracts/application-platform-v1.md#verification).
This file supplies service-specific parameters and exceptions. Common ownership, database, OIDC, secret,
ingress and telemetry rules are defined once in infrastructure. Historical contract versions remain in Git history.
The executable names and pins are in deploy/chart/values.yaml, Chart.yaml/Chart.lock and deploy/local/values-local.yaml.
Platform readiness: [infrastructure README](https://github.com/javanix-portal/infrastructure) and its TODO;
service verification/open work remains in this repository's TODO/ROADMAP and OpenSpec changes.

| Parameter | Value |
|---|---|
| Chart, release, namespace, database, role, OIDC client | `skills` |
| Database Secret | `skills-db` (`username`, `password`) |
| OIDC Secret | `skills-oidc` (`client-secret`) |
| Platform database credential Secret | `pg-skills` in `persistence` |
| k3d origin | `http://skills.localhost:9000` |
| Host bootRun origin | `http://skills.localhost:8080` |

Register each origin with `/api/v1/auth/oidc/callback` and its root as the post-logout redirect.
Register the back-channel logout/account-erasure URI in service-idp for this client.

## Service-specific behaviour

- Pool size defaults to 4; no alternate schema setting. Tree mutations lock the user's root row.
- Replicas remain 1 by the chart's small-node policy, even though sessions and tree locks are database-backed.
- Public GET `/api/v1/info`; other API access follows the shared identity configuration.
- Measured arm64 k3d soak on 2026-12-03: median 267 MB RSS, highest 269 MB; request 288Mi, limit 352Mi.
  Recheck on amd64 after deployment; do not treat these historical measurements as a new verification.
- No extra external provider egress beyond IdP/PostgreSQL. No app-specific CSP additions.
- Legal/account-deletion UI behaviour is in the legal-pages change and the portal README.
- Local command/environment details: [dev-notes](dev-notes.md). Service rehearsal: [k3d runbook](runbooks/k3d-rehearsal.md).
