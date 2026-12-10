#!/bin/sh
# Skill-specific chart checks: the values schema must hold the app's contract. Generic checks (lint, kubeconform,
# forbidden kinds) are the portal's reusable workflow, or ../internal-ci/scripts/ci/chart-static.sh locally.
# Usage: deploy/ci/chart-checks.sh [chart dir] [values file]
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
chart=${1:-$root/deploy/chart}
values=${2:-$chart/ci/values-ci.yaml}

# the CI values themselves must render, or every rejection below would pass for the wrong reason
helm template skills "$chart" -f "$values" >/dev/null

# expect_reject <label> <helm --set argument>
expect_reject() {
  if helm template skills "$chart" -f "$values" --set "$2" >/dev/null 2>&1; then
    echo "values schema accepted $1" >&2
    exit 1
  fi
  echo "rejected as expected: $1"
}

expect_reject "replicaCount=2" replicaCount=2
expect_reject "an empty ingress.host" ingress.host=
expect_reject "an empty database.host" database.host=
expect_reject "an empty database.existingSecret" database.existingSecret=
expect_reject "an empty auth.idp.issuer" auth.idp.issuer=
expect_reject "an empty auth.idp.clientId" auth.idp.clientId=
expect_reject "an empty auth.idp.existingSecret" auth.idp.existingSecret=
expect_reject "an issuer with a trailing slash" auth.idp.issuer=https://idp.example.com/
expect_reject "an internalUrl with a trailing slash" auth.idp.internalUrl=http://idp.example.com/

# the keys of the shared libraries (com.javanix.portal:identity): the IdP settings are portal.auth.idp.*, the client secret
# is a mounted file of that name, and nothing of it is an env var or in the ConfigMap
rendered=$(helm template skills "$chart" -f "$values")
printf '%s\n' "$rendered" | grep -q 'path: portal.auth.idp.client-secret' || { echo "the client secret is not mounted as the file portal.auth.idp.client-secret" >&2; exit 1; }
printf '%s\n' "$rendered" | grep -qE 'skills\.(auth|portal)|SKILLS_' && { echo "an old skills.* key is still rendered" >&2; exit 1; }
printf '%s\n' "$rendered" | grep -qiE 'client-secret:|CLIENT_SECRET' && { echo "the client secret appears as a value or an env var" >&2; exit 1; }
echo "ok: shared-library keys rendered, secret only as a file"
