# Deploy Skill Tree through the portal

Skills is installed with plain Helm (`helm upgrade --install`) from the OCI chart built from `deploy/chart`, on the portal's single-node k3s. There is no GitOps controller: the portal dropped Argo CD on 2026-12-02 (portal `docs/runbooks/infrastructure.md`). This runbook says what is manual and how to check and roll back. Contract: `docs/infra-contract.md` (section numbers below refer to it); design: `docs/openspec/changes/portal-integration/design.md` section 6. Database: `docs/runbooks/db-restore.md`; memory numbers: `docs/footprint.md`.

Names: release `skills`, namespace `skills` (always pass `-n skills`, the release name differs), Deployment `skills`, image `ghcr.io/davydov-vyacheslav/skills`, chart `oci://ghcr.io/davydov-vyacheslav/charts/skills`.

Limits, true everywhere: one node, one app replica, no HA; every deploy, node reboot and k3s upgrade is a short outage (the `Recreate` strategy stops the old pod first); the recovery point of the data is whatever the portal's CNPG backups give (none configured as of 2026-12-03, `db-restore.md`). Nothing here is run by an agent; the commands are written for the owner. Never put a token, secret or key on a command line, in the repository or in this file.

## 0. First release, step by step

One pass, in this order. Items 1 to 3 are the portal's prerequisites (section 2) and block item 8.

1. Portal repo: P1 to P5 and P7 done (IdP end-session fix, client `skills`, namespace `skills` with both labels, database `skills` in the `persistence` namespace with Secrets `pg-skills` and `skills-db`, sealed `skills-oidc`, production values, DNS, certificate).
2. The widgets package `@javanix-portal/widgets` (repository `javanix-portal/ui-widgets`) is public, so any job token reads it; CI passes its own `github.token` as `NODE_AUTH_TOKEN`. No access grant is needed (a private package of the organization could not be granted to this repository anyway).
3. Before the first push, check that every action SHA pinned in `.github/workflows/ci.yml` exists: `git ls-remote https://github.com/<owner>/<action> <tag>`.
4. Commit everything, push `main`, wait for the first CI run (`ci.yml`); fix what it shows. Do not tag a red `main`.
5. Write the notes under `## [Unreleased]` of CHANGELOG.md and merge them to `main`.
6. Release: Actions > `release` > Run workflow (`minor`), merge the pull request it opens. The merge makes the annotated tag `vX.Y.Z`; CI builds the image, smoke-tests it and pushes the image and the OCI chart `charts/skills:0.1.0`.
7. GitHub, profile, Packages: make `skills` (image) and `charts/skills` (chart) public. A package created by CI is private; the symptom is `ImagePullBackOff` or `401` on `helm pull`. Check: `docker buildx imagetools inspect ghcr.io/davydov-vyacheslav/skills:0.1.0`.
8. Install (section 4) with the production values, then the post-deploy checks (section 5). Note the amd64 memory reading (`kubectl -n skills top pod`) in `status.md` of the change.
9. Rollback and failed first install: section 6. A first install that dies before Flyway leaves an empty database, so just fix and rerun section 4.

## 1. Who does what

| Step | Who |
|---|---|
| Tag `vX.Y.Z` on `main` (first tag `v0.1.0`) | made from the merged pull request of the Release button (Actions > `release`, guide `internal-ci/docs/release.md`) |
| Build and push the image `ghcr.io/davydov-vyacheslav/skills:X.Y.Z` | CI on the tag (`ci.yml`, task C2; never run on GitHub yet) |
| Package and push the OCI chart with `--version X.Y.Z --app-version X.Y.Z` | CI on the tag (task C2, `release` job; until then section 3) |
| Make both GHCR packages public: image `skills` and chart `charts/skills`, in GitHub package settings, Change visibility (once, after the first tag has pushed them; CI cannot do it, same as rwx) | owner |
| Install the version (section 4) | owner by hand for now; CI or ansible later (open) |
| Create the Deployment, Service, Ingress, ConfigMap, NetworkPolicy | Helm |
| TLS certificate for the host | cert-manager, when the portal has it (open) |
| Database, role, `pg-skills` and `skills-db` Secrets, namespace `skills` and its labels | the portal (sealed in production) |
| The client registration `skills` and the sealed `skills-oidc` | the portal's IdP side |
| Post-deploy checks, rollback decision | owner (sections 5 and 6) |

## 2. What must exist first (first deploy only)

State on 2026-12-03: none of this is done; each item is a portal prerequisite of the change (P1 to P7 in `tasks.md`). Do not deploy before all hold.

1. The IdP is reachable on its public HTTPS issuer, has a stable signing key, ends its session on logout and tolerates a stale `id_token_hint` (P1), and hosts `apps.json` with CORS `*` if the switcher is wanted.
2. Client `skills` is registered with the production redirect and post-logout URIs and a bcrypt secret (P2), and `skills-oidc` (key `client-secret`, the plain value) is sealed in namespace `skills`.
3. Namespace `skills` exists with the labels `portal.dev/db-access=true` and `portal.dev/idp-client=true`, and database `skills`, role `skills` and the Secrets `pg-skills` and `skills-db` exist in production (P3, P4; locally `up.sh` does it once P5 is done).

```sh
kubectl get namespace skills --show-labels
kubectl -n skills get secret skills-db skills-oidc
```

4. A production values file for the chart (`ingress.host`, `ingress.className`, `ingress.tls.*`, `auth.idp.issuer`, `portal.appsUrl`, optionally `networkPolicy.monitoringNamespaceLabels`), a kubeconfig for the VPS on the machine that installs, DNS A record of the host, certificate issuer (P7). Where the production values file lives is not decided; it holds no secret.
5. `portal-lib` is published as `oci://ghcr.io/javanix-portal/charts` (repository `shared-helm-charts`) (public); otherwise `helm dependency build` cannot fetch it (section 3).
6. A first version tag exists and the image package is public:

```sh
docker buildx imagetools inspect ghcr.io/davydov-vyacheslav/skills:<X.Y.Z> | head -5
```

Expected: the manifest with `Platform: linux/amd64`. `denied` or `unauthorized` means the package is private or the tag was never pushed (P6).

7. The HTTP to HTTPS redirect is configured on the platform (contract section 5). Without it a plain-HTTP request builds an `http` `redirect_uri` that the IdP rejects.

## 3. Interim: packaging the chart by hand

Until CI publishes the chart (task C2), the owner packages it by hand from a checkout of the tag:

```sh
VERSION=<X.Y.Z>
git checkout "v$VERSION"
PKG=$(mktemp -d)
helm dependency build deploy/chart
helm package deploy/chart --version "$VERSION" --app-version "$VERSION" -d "$PKG"
helm registry login ghcr.io -u <github-user> --password-stdin   # paste a token with write:packages at the prompt, never in the shell line
helm push "$PKG/skills-$VERSION.tgz" oci://ghcr.io/davydov-vyacheslav/charts
```

Expected: `Pushed: ghcr.io/davydov-vyacheslav/charts/skills:<X.Y.Z>`. A packaged chart carries `portal-lib` inside it, so the installer does not need the library repository for this chart. Make the `charts/skills` package public once. This section disappears when CI does it.

## 4. Deploy and bump

The version pin is the only thing that changes between deploys: the chart `version`, the chart `appVersion` and the image tag are one number, `X.Y.Z`. Never `edge`, never a moving tag.

1. Install the version. The kube context must be the VPS (check `kubectl config current-context`); the values file is the production one (section 2, item 4):

```sh
helm upgrade --install skills oci://ghcr.io/davydov-vyacheslav/charts/skills --version X.Y.Z \
  --namespace skills -f <production values file> --wait --timeout 5m
```

To bump, run the same line with the new `X.Y.Z` (in the portal repo this is the one-line version edit, a manual step first). Before a bump that adds a migration, check what the portal's backup gives and take the backup the portal documents (section 6): without one the upgrade is not reversible. Did the new version carry a migration: `git diff vOLD vNEW --stat -- backend/src/main/resources/db/migration`; empty means none.

2. Watch it (`--wait` already blocks until the Deployment is ready):

```sh
helm list -n skills
kubectl -n skills rollout status deploy/skills --timeout=180s
kubectl -n skills get pods
```

Expected: the release `deployed`; `deployment "skills" successfully rolled out`; one pod `1/1 Running`, restarts 0. The first start runs Flyway against the empty database.

If it does not come up:

```sh
kubectl -n skills describe pod -l app.kubernetes.io/instance=skills | tail -30
kubectl -n skills logs deploy/skills --tail=50
```

Typical: `ImagePullBackOff` (package private or tag missing); `CrashLoopBackOff` with a blank-property message for `portal.auth.idp.*` (values or the `skills-oidc` Secret missing); `password authentication failed` or a connection timeout (`skills-db` differs from `pg-skills`, or namespace `skills` lacks `portal.dev/db-access=true`); a pod that runs but cannot sign anyone in with the IdP logs showing a timeout on the token call (namespace lacks `portal.dev/idp-client=true`, or `auth.idp.internalUrl` is wrong); the pod `Running` but not `Ready` (probe path or the management port, contract section 6); an `OOMKilled` restart (memory limit, `docs/footprint.md`).

## 5. Post-deploy checks

1. Readiness and version. The actuator is on the management port 8081, not through the Ingress (contract section 6), so health is read by port-forward; the version is served by the public `GET /api/v1/info`:

```sh
kubectl -n skills port-forward deploy/skills 8081:8081 >/dev/null & sleep 2; curl -s localhost:8081/actuator/health/readiness; echo; kill %1
curl -s https://<host>/api/v1/info; echo
kubectl -n skills get deploy skills -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
```

Expected: `{"status":"UP"}`, a version equal to X.Y.Z, and `ghcr.io/davydov-vyacheslav/skills:<X.Y.Z>`.

2. HTTPS and the certificate:

```sh
kubectl -n skills get certificate
curl -sI https://<host>/ | head -3
echo | openssl s_client -connect <host>:443 -servername <host> 2>/dev/null | openssl x509 -noout -issuer -subject -dates
```

Expected: certificate `READY True` (if cert-manager issues it), `HTTP/2 200`, a Let's Encrypt issuer that is not `(STAGING)`, the host as subject.

3. Forwarded headers and the sign-in redirect (contract section 5):

```sh
curl -s -o /dev/null -D - https://<host>/oauth2/authorization/idp | grep -iE '^(HTTP|location)' | grep -ioE '^HTTP[^ ]* [0-9]+|redirect_uri=[^&]*'
curl -s -o /dev/null -w '%{http_code}\n' https://<host>/api/v1/me
curl -s -o /dev/null -w '%{http_code}\n' https://<host>/actuator/health
```

Expected: `HTTP/2 302` and a `redirect_uri` equal to `https://<host>/api/v1/auth/oidc/callback` (percent-encoded or not); `401` for `/api/v1/me`; `404` for `/actuator/health` (the actuator is not on the public port). A `redirect_uri` starting with `http` means `X-Forwarded-Proto` is not reaching the app.

4. Sign in, in a browser on `https://<host>`: sign in through the IdP (GitHub behind it); a new user lands on the tree with the English sample; open Settings (the version is at the bottom), change the language and reload (still signed in, language kept); create a node and move it to `active`; sign out (you are sent to the IdP, then back to the skills sign-in screen, and a new sign-in asks the IdP again); sign in once more. Check the logs for errors and that no token or secret is in them:

```sh
kubectl -n skills logs deploy/skills --since=10m | jq -r 'select(.["log.level"]=="ERROR" or .["log.level"]=="WARN") | .message' | head
```

Expected: nothing or known warnings.

5. NetworkPolicy (8080 from the ingress controller namespace only). The HTTPS request of step 2 is the allow case. The deny case, from a throwaway pod in an unrelated namespace (the Service port is 80, the container port 8080):

```sh
kubectl create namespace np-probe
kubectl -n np-probe run np --rm -i --restart=Never --image=busybox:1.37 -- wget -qO- -T 3 http://skills.skills.svc.cluster.local/; echo "exit=$?"
kubectl delete namespace np-probe
```

Expected: a timeout and a non-zero exit. A response means the CNI does not enforce the policy.

6. Memory: `kubectl -n skills top pod` against the request and limit in `deploy/chart/values.yaml` (measured on arm64: soak median 267 MB, highest 269 MB; note the amd64 figure).

## 6. Rollback and failed upgrades

Migrations are append-only from the first real deploy, so an older image cannot run against a schema a newer image migrated (Flyway refuses to start). Rollback is pinning the previous version, as long as no migration ran:

- The new version never became ready and ran no migration (the pod died before Flyway, an image pull, a missing value): pin the previous version by running section 4 with the old `X.Y.Z` (or `helm rollback skills -n skills`). Read `kubectl -n skills logs deploy/skills --previous` for `Migrating schema` lines first; if there are any, treat it as the next case.
- The new version ran a migration and is wrong: do not roll back the image. Roll forward (fix, tag `vX.Y.Z+1`, deploy it), or restore the data from before the upgrade (`db-restore.md`, with the downtime and the data lost since the backup) and pin the old version.
- A change made by hand with `kubectl` is overwritten by the next `helm upgrade`; change the chart or the values instead.
- To end up on a known value of the memory limit or flags without a rebuild in an emergency, set `javaOpts` in the values file (it replaces the image's whole flag set, so restate all of it) and bump; remove it again once a fixed image exists.

Until the first real deploy `V001` is edited in place and a development database may be dropped and recreated; after it, never.

## 7. Upgrades of the platform

Owned by the portal (k3s, cert-manager, CNPG, the IdP): skills is affected as follows. A k3s upgrade or node reboot stops everything for minutes (accepted); the volume of the database stays. After any platform change run section 5 steps 1 to 3 and the sign-in of step 4. An IdP restart or outage blocks sign-in only; signed-in users keep their skills session (30 days, rolling).

## 8. Open points

- CI packaging and push of the OCI chart (task C2) (the release itself is the Release button now).
- Who installs in production: the owner by hand, a CI job on the tag, or ansible (owner question; CI would need a kubeconfig secret). The first-deploy runbook details wait for the first tag (task C6).
- Backups of the CNPG cluster: until they exist, the first deploy has no recovery point.
- The IdP end-session behaviour (P1) and the origin hosting `apps.json` (P7).
