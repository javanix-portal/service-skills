# App and platform contract

What the Skill Tree application (this repo, chart `deploy/chart`) needs from the platform it runs on, and what it offers to it. The platform is the owner's portal (`/Users/davs/dev/temp/proj-javanix-portal`, `infrastructure/`): k3s on one OVH VPS, Sealed Secrets (no Argo CD since 2026-12-02), one CloudNativePG cluster, the OIDC identity provider (IdP) and the `portal-lib` chart. Skills is a consumer: it runs only on the portal, locally in the portal's k3d and in production alike. Design and decisions: `docs/openspec/changes/portal-integration/` (design sections 2, 6 and 7; spec delta `platform`). Modelled on the contract of `service-rwx` (version 2).

Status: version 1, written 2026-12-03 for the change `portal-integration`. The contract states what skills needs, not that the portal already provides it. Items marked "open" are portal-side prerequisites that do not exist yet (P1 to P7 of the change's `tasks.md`) or decisions not taken. Values named here are chart value keys (`deploy/chart/values.yaml`). A breaking edit bumps the version and is announced in the change that makes it.

Names used throughout: application and chart `skills`, Helm release `skills`, namespace `skills`, image `ghcr.io/davydov-vyacheslav/skills`, OCI chart `ghcr.io/davydov-vyacheslav/charts/skills`, database and role `skills`, IdP client id `skills`, source repository `https://github.com/davydov-vyacheslav/javanix-skills`. The namespace is `skills` by the owner's decision of 2026-12-03 while everything else keeps the singular name of the design; the Helm release (`skills`) and the namespace (`skills`) therefore differ, and `-n skills` is never optional.

## 1. Who owns what

| Concern | Skills (this repo) | Portal |
|---|---|---|
| Namespace `skills` | uses it, never creates it | creates it with the labels `portal.dev/db-access=true` and `portal.dev/idp-client=true` (with the namespace; the local `up.sh` does it for rwx today, open: P3 adds skills) |
| Deploy | chart, image and CI that publish them | installs the chart with `helm upgrade --install`, version pinned (owner by hand, CI or ansible later; open: who, P7) |
| Database, role, backups, restore | consumes one database | the CNPG cluster `postgres` in namespace `persistence` (section 2) |
| Identity | OIDC client, no passwords, no other login | the IdP and the client registration `skills` (section 3) |
| Secrets | references Secrets by name, never holds values | creates them (Sealed Secrets in production, `up.sh` locally) |
| Ingress controller, class, TLS | an `Ingress` from values | the controller, DNS, cert-manager and the `ClusterIssuer` (open: not written yet) |
| Metrics, logs, traces | emits them (section 6), management port 8081 | collects them (the stack is the portal's; no `ServiceMonitor` here) |
| App switcher list | reads `apps.json` (section 4) | hosts `apps.json` |
| Image and chart | published to GHCR by CI, one version number | pulls them (both packages public) |

Cluster specifics (ingress class, ClusterIssuer, namespace labels) are chart values, never templates.

## 2. Database

The database is the portal's CNPG cluster: one database and one login role per app, not schemas. For skills both are named `skills`, created by the entry `{name: skills, passwordSecret: pg-skills}` in the `databases` list of the portal's `postgres` chart (local and production; open: P4). The role owns its database. Host `postgres-rw.persistence.svc.cluster.local`, port 5432, database `skills`: chart values `database.host`, `database.port`, `database.name`, not secret.

Schema: `public` of database `skills`. Skills has no `db.schema` property and none is added. Flyway's history table, the migration tables and the Spring Session tables all live there.

| Object | Where | Keys | Used for |
|---|---|---|---|
| Secret `pg-skills` | namespace `persistence`, type `kubernetes.io/basic-auth`, label `cnpg.io/reload=true` | `username`, `password` | read by the portal's `postgres` chart to create the role; never mounted by skills |
| Secret `skills-db` | namespace `skills` (value `database.existingSecret`) | `username`, `password` | mounted into the pod as files `spring.datasource.username` and `spring.datasource.password` (section 3.2) |

Both hold the same password. Locally `up.sh` creates both (`ensure_db_secret skills pg-skills skills skills-db`, open: P5); in production both are Sealed Secrets (open: P4, P7).

Access: the portal's NetworkPolicy lets only the CNPG cluster's pods, the operator namespace and namespaces labelled `portal.dev/db-access=true` reach 5432. Without the label on `skills` the pod cannot connect (symptom: a connection timeout at startup).

Connection rules:
- No pooler. Hikari pool size is a value (`database.poolSize`, default 4); the JDBC URL is rendered from host, port and name and holds no credential and no `currentSchema`.
- Flyway runs at startup with the same role. `V001` is edited in place until the first deploy, so a database from before that may be dropped and recreated (`DROP DATABASE skills WITH (FORCE)` and `CREATE DATABASE skills OWNER skills` as `postgres`, the role and its Secrets survive); from the first deploy on migrations are append-only.
- PostgreSQL is 17 in the portal (`ghcr.io/cloudnative-pg/postgresql:17`); no extension is needed. Tests keep Testcontainers with real Postgres and never use this cluster.
- Tree mutations lock the user's root row in the database; this works across connections and would work across replicas, but the chart still pins one replica (section 9).

Backups and restore are the portal's. As of 2026-12-03 the portal's `postgres` chart configures no backup (portal `TODO.md`), so the node's volume is the only copy. Stated limits: single node, no HA, downtime on reboot accepted, and an RPO and a recovery method that are the portal's to define (skills promises no number). Skills has no backup job and no bucket. Runbook: `docs/runbooks/db-restore.md`.

## 3. Identity and secrets

### 3.1 IdP client contract (portal prerequisites P1 to P3)

Skills is a confidential OIDC client of the IdP (Spring Authorization Server, GitHub as its only upstream): authorization code flow with PKCE, scopes `openid profile`, no refresh token, no `email`. Registration, one per environment, client id `skills` (the registration key is never renamed):

| Setting | Value |
|---|---|
| client authentication | `client_secret_basic` |
| grant types | `authorization_code` only |
| redirect URIs | `https://<skills-host>/api/v1/auth/oidc/callback`; locally also `http://skills.localhost:8080/api/v1/auth/oidc/callback` (bootRun on the host; not `localhost`, rwx uses it) and `http://skills.localhost:9000/api/v1/auth/oidc/callback` (skills inside k3d) |
| post-logout redirect URI | `https://<skills-host>/` (locally the matching host URLs) |
| proof key | required (PKCE) |
| consent | not required |
| client secret | stored `{bcrypt}` under key `skills` of the IdP's `auth-server-clients` Secret (production, sealed; locally `{noop}` created by `up.sh`); skills holds the plain value in `skills-oidc` |

The login, the session and the security headers are not code of this repository: they come from the portal's shared libraries `com.javanix.portal:identity` and `com.javanix.portal:web` (change `shared-libraries`, resolved without credentials from `https://javanix-portal.github.io/shared-java-libs/maven`), which is why the settings below are `portal.*` and not `skills.*` (the environment variables are `PORTAL_AUTH_IDP_ISSUER` and so on). `portal-lib`'s `springAppVolumes` is given the prefix `portal` for the secret file.

URLs the app is given (chart values, rendered into the ConfigMap as `portal.auth.idp.*`, the keys of the shared library `com.javanix.portal:identity`; issuer, client id and secret are required at startup, a blank value or a trailing slash fails startup):

| Value | Property | Meaning |
|---|---|---|
| `auth.idp.issuer` | `portal.auth.idp.issuer` | the public issuer, equal to the ID token `iss`; the browser is sent to `<issuer>/oauth2/authorize`, and `<issuer>/connect/logout` is the end-session endpoint |
| `auth.idp.internalUrl` | `portal.auth.idp.internal-url` | optional; base for the server-side calls (`/oauth2/token`, `/oauth2/jwks`) when the issuer is not reachable from the pod; empty means the issuer |
| `auth.idp.clientId` | `portal.auth.idp.client-id` | `skills` |

There is no OIDC discovery: the app starts while the IdP is down, and an IdP outage blocks sign-in only (a skills session lasts 30 days, rolling). The endpoint paths are the Spring Authorization Server defaults, which the IdP must not override.

Claims skills reads from the ID token (userinfo is not needed):

| Claim | Required | Use |
|---|---|---|
| `sub` | yes | the only identity key (`credentials.external_id`, credential type `oidc`) |
| `preferred_username` | yes | login, display fallback; a token without it fails the sign-in |
| `name` | no | display name (open: the IdP emitting it is to be verified, P1) |
| `picture` | no | avatar URL; a GitHub avatar, so the CSP `img-src` allows `avatars.githubusercontent.com` |

Logout is RP-initiated: `POST /api/v1/auth/logout` ends the skills session and returns the end-session URL with `id_token_hint` and the post-logout redirect. The IdP must end its own browser session there and tolerate an `id_token_hint` whose authorization row it already deleted (it deletes them after about a day), otherwise a user with a day-old session meets an IdP error page. This is IdP prerequisite P1 (open, shared with rwx) and is required before the first deploy.

### 3.2 Secrets

| Secret (namespace `skills`) | Keys | Chart value | Mounted as file |
|---|---|---|---|
| `skills-db` | `username`, `password` | `database.existingSecret` | `spring.datasource.username`, `spring.datasource.password` |
| `skills-oidc` | `client-secret` | `auth.idp.existingSecret` | `portal.auth.idp.client-secret` |

### 3.3 Rules

- Secrets are mounted as files (`/secrets`, mode 0440, imported with `spring.config.import=configtree:/secrets/`), never env vars, never in values files or the ConfigMap. The chart renders no Secret; the CI values contain no credential. Future key material (a later security phase) arrives the same way, as a file named after the Spring property.
- Non-secret settings are values rendered into the ConfigMap (`application.yaml`, loaded through `SPRING_CONFIG_ADDITIONAL_LOCATION=file:/config/`): `database.*`, `auth.idp.*` (without the secret), `portal.appsUrl` (`portal.apps-url`), `ingress.host`. Anything that decides a bean at AOT time (endpoint exposure, conditionals) is in the classpath `application.yaml`, never only here.
- Production secrets are Sealed Secrets in the portal repo (encrypted with the controller's key, safe in git); locally `up.sh` generates them. Nobody pastes a secret into a runbook, a shell history line, a log or a ConfigMap.

## 4. `apps.json`

The switcher in the shell (wide screens only) reads a static public JSON file, `{"version": 1, "apps": [...]}`, schema in the widgets package (`ui-widgets/docs/apps-json.md`). The portal hosts it; skills only reads it.

| Need | Detail |
|---|---|
| URL | public, given at deploy time as `portal.appsUrl` (served to the SPA by `GET /api/v1/portal`); empty means no switcher |
| fetch | `GET`, `Accept: application/json`, no cookies, so no authentication |
| CORS | `Access-Control-Allow-Origin: *` when its origin differs from skills |
| entries | `rwx` and `skills`, each with `id`, `name`, `url`; `icon` optional (a letter tile without it), a square `https` image on the same public origin as `apps.json` (the CSP `img-src` gains that origin only when `appsUrl` is set) |
| cache | no service worker exists yet; when phase 4 adds one it must not cache it (the widgets keep their own last-good copy in `localStorage`) |

Open (P7): the origin that hosts `apps.json` and the icons does not exist yet.

## 5. Ingress, TLS, forwarded headers

Values (the chart renders them through `portal-lib`'s ingress):

| Value | Meaning |
|---|---|
| `ingress.enabled` | default true |
| `ingress.className` | `ingressClassName`; empty means the cluster default class |
| `ingress.host` | the public host, required (production `skills.<domain>`, local `skills.localhost`) |
| `ingress.annotations` | free-form, controller specifics (the chart ships none) |
| `ingress.tls.enabled`, `ingress.tls.secretName` | adds the `tls` block (default secret `skills-tls`) |
| `ingress.tls.clusterIssuer` | name of a `ClusterIssuer`; adds `cert-manager.io/cluster-issuer` |

What the app needs from the ingress: HTTPS termination with `X-Forwarded-Proto` and `X-Forwarded-Host` (`server.forward-headers-strategy=framework` is set; the OIDC `redirect_uri`, the post-logout URI and the `Secure` session cookie derive from them); no path rewriting; request bodies up to 1 MB; it must not override `Cache-Control`. Only port 8080 is behind the Ingress.

The HTTP to HTTPS redirect is not the chart's: it is the platform's, and it is required, because a plain-HTTP request carrying `X-Forwarded-Proto: http` builds an `http` `redirect_uri` that the IdP rejects (open: portal item, P7). The app trusts forwarded headers from anything that can reach 8080, so only the ingress controller may (NetworkPolicy, section 7). The platform's ingress must also strip or overwrite any `X-Forwarded-*` and `Forwarded` headers sent by clients, because the logout `post_logout_redirect_uri` is built from them.

## 6. Pod, ports, probes and observability

One pod, replicas 1 (`values.schema.json` rejects more). Image runs as uid 10001 with a read-only root filesystem (an `emptyDir` of 64Mi on `/tmp`), no capabilities, `RuntimeDefault` seccomp, no service account token (all from `portal-lib`). Resources are values; the numbers are the measured ones (arm64 k3d, 2026-12-03: request 288Mi, limit 352Mi). The JVM flags are defined once in the image (`JAVA_TOOL_OPTIONS` of `deploy/Dockerfile`); the chart value `javaOpts` is empty and, when set, replaces the whole variable (an operator escape hatch that must restate every flag).

Management port: the chart sets `MANAGEMENT_SERVER_PORT=8081` (from the `extraPorts` entry named `management`, `internal: true`: a container port, no Service port); the actuator moves there, open on that port and never behind the Ingress. Only the `health` probe groups and `prometheus` are exposed; `info` is not (`GET /api/v1/info` serves the version).

| Aspect | Contract |
|---|---|
| management port | 8081, container-only |
| probes | startup and readiness `/actuator/health/readiness`, liveness `/actuator/health/liveness`, all on `management` |
| public exposure | `/actuator/*` is 404 on the public port 8080 |
| metrics | `/actuator/prometheus` on 8081; reachable by a scraper only from the namespace set in `networkPolicy.monitoringNamespaceLabels` (empty by default: nobody; local values set `kubernetes.io/metadata.name: monitoring`) |
| update strategy | `Recreate` (`strategy.type`) |

What the app emits regardless of the port:

| Signal | Contract |
|---|---|
| Metrics | Prometheus text: JVM, process, HTTP server, Hikari; every series tagged `application=skills` and `version=<app version>`; no business metrics |
| Logs | one JSON object per line on stdout, Elastic Common Schema (`logging.structured.format.console=ecs`); no secrets, tokens or user-entered text above DEBUG |
| Traces | not implemented; no OTLP endpoint in the chart |
| Build info | `GET /api/v1/info` (unauthenticated) carries version and commit; the UI shows the version at the bottom of Settings |

No `ServiceMonitor` or dashboard is part of this chart (non-goal of the change). Until the platform collects, `kubectl logs`, `kubectl top` and the probes are the observability.

### Response headers, request limits

- Every response carries a `Content-Security-Policy` (`default-src 'self'`; `script-src 'self'`; `style-src 'self' 'unsafe-inline'`; `img-src` with `data:`, the avatar CDN and the origin of `portal.appsUrl`; `font-src 'self' data:`; `connect-src 'self'` and the same origin; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`) and `Referrer-Policy: no-referrer`. The only hosts in it are `https://avatars.githubusercontent.com` and the `apps.json` origin, so the platform's ingress must not add or replace these headers.
- A request body above `portal.limits.max-body-bytes` (1 MiB, the shared library) is answered 413 before the security chain; per-user limits (`skills.limits.max-items` 1000, `max-edges` 3000, the app's own) answer 422 `limit_reached`. The numbers are application properties (`PORTAL_LIMITS_MAX_BODY_BYTES`, `SKILLS_LIMITS_MAX_ITEMS` and so on), not chart values; a rate limit per client is the ingress's.
- The session cookie's `Max-Age` is `spring.session.timeout` (30 days from sign-in).

## 7. Labels, selectors, network

- Objects carry the `portal-lib` labels: `app.kubernetes.io/name` (the chart name `skills`), `app.kubernetes.io/instance` (the release, `skills`), `app.kubernetes.io/version`, `app.kubernetes.io/managed-by`. Every object is named after the release. The Service port is `service.port` of `portal-lib` (80), the container port 8080.
- One NetworkPolicy, app only (`networkPolicy.enabled`, default true): ingress on 8080 from the namespace selected by `networkPolicy.ingressControllerNamespaceLabels` (default `kubernetes.io/metadata.name: kube-system`, where k3s keeps Traefik), and on the management port from `networkPolicy.monitoringNamespaceLabels` when set. No `appClientsNamespaceLabels`: nothing calls skills in-cluster. Egress is open (the IdP, Postgres). Kubelet probes are not filtered. Postgres rules belong to the portal's `postgres` chart.
- Namespace `skills` needs two labels: `portal.dev/db-access=true` (database, section 2) and `portal.dev/idp-client=true` (the IdP's NetworkPolicy lets only such namespaces call its token and JWKS endpoints in-cluster; this is what `appClientsNamespaceLabels` of the IdP chart selects, open: P3 verifies it; rwx's contract does not list the label). Without the second label a pod using `auth.idp.internalUrl` cannot exchange the authorization code.

## 8. Image and chart

`ghcr.io/davydov-vyacheslav/skills` (`image.repository`), one image with the frontend inside, linux/amd64 only. Tags: `X.Y.Z` and `X.Y` on a release tag `vX.Y.Z`, no `latest`, nothing is pushed from `main` or a pull request. The chart is published as an OCI chart to GHCR (`oci://ghcr.io/davydov-vyacheslav/charts/skills`) with `--version X.Y.Z --app-version X.Y.Z`, so one number pins chart and image (the image tag defaults to `Chart.appVersion`); the production bump is that one number (a manual edit first; who runs it is open, P7). Both packages must be public: a package GitHub creates on first push is private, and an `ImagePullBackOff` is the symptom (open: P6). The chart depends on `portal-lib` 0.2.1, published by the portal as the public chart `oci://ghcr.io/davydov-vyacheslav/charts/portal-lib`; `helm dependency build` pulls it and `Chart.lock` pins the digest. The platform's `chart-static` workflow checks the chart in CI.

## 9. Constraints the platform must respect

- Replicas 1: the owner's decision for the small node together with `Recreate`. (The code has no scheduler and no in-memory rate limiter, sessions are in Postgres and tree mutations lock in the database, so nothing in it forbids more; the schema does.)
- Migrations are append-only from the first real deploy; before it `V001` is edited in place and a development database may be wiped, a production one never.
- A PostgreSQL major upgrade is the portal's operation on its cluster; skills is told in advance and re-checks readiness afterwards.
- The IdP is a dependency of sign-in only. Its signing key and issuer must be stable (open: P1, P7); a lost key does not end skills sessions.
- Single node, no HA, downtime on a node reboot or k3s upgrade accepted. Memory limits of all apps must fit the 8 GB node together (`resources` in `deploy/chart/values.yaml`).

## 10. Relation to the portal

This repo is a consumer. The portal repo owns the sealed Secrets, `envs/<env>` values, the database entry, the IdP client registration, DNS, certificates, the node and the release process (the Release button of `service-skills`). Skills owns the app, the chart, the image and its CI, the runbooks for deploying and checking skills (`docs/runbooks/`), and this contract. A change to a section here is a change to the matching file in the portal repo and is announced in the OpenSpec change that makes it.

The IdP's account-deleted notice arrives on the client's back-channel logout URI (`idp.backchannel-logout-uris.skills`).
