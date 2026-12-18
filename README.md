# Skill Tree

Personal development trees with groups, tasks, dependencies and status transitions.

Spring Boot modular monolith with a React frontend. Exact dependency versions belong to the build files;
frontend Node version is in frontend/.node-version. Backend integration tests require Docker.

```bash
(cd backend && ./gradlew test)
(cd frontend && npm ci && npm run lint && npm run typecheck && npm test -- --run && npm run build)
(cd frontend && npm run api:lint)
```

npm installation requires access to the shared widgets package; follow [local development](docs/dev-notes.md) before installing.

| Document | Purpose |
|---|---|
| [Local development](docs/dev-notes.md) | Setup, local run and manual checks |
| [Specifications](docs/openspec/specs/) | Behaviour and acceptance scenarios |
| [API](api/openapi.yaml) | REST contract and generated-code source |
| [Design](docs/design/design-system.md) | App-specific UI decisions |
| [Platform parameters](docs/infra-contract.md) | Deployment names, resources and exceptions |
| [Deployment](docs/runbooks/deploy.md) | App-specific operations |
| [Roadmap](docs/ROADMAP.md) | Scope and order of future work |
| [Open work](docs/ROADMAP.md) | Remaining work and verification |
| [Contributor instructions](CLAUDE.md) | Code/spec workflow and local constraints |

Shared [portal contracts and standards](https://github.com/javanix-portal/infrastructure/blob/main/docs/README.md),
[release process](https://github.com/javanix-portal/internal-ci/blob/main/docs/release.md) and
[dependency updates](https://github.com/javanix-portal/internal-ci/blob/main/docs/dependencies.md) are maintained by their owners.

License: GNU AGPL v3 or later; see [LICENSE](LICENSE).
