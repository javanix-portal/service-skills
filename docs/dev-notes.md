# Local development

Follow the [shared local workflow](https://github.com/javanix-portal/infrastructure/blob/main/docs/runbooks/local-development.md) for k3d, database forwarding,
loading the ignored environment file, frontend embedding and disposable database reset.

| Parameter | Value |
|---|---|
| App/database/client | skills |
| Environment template | deploy/local/.env.example |
| Backend URL | http://skills.localhost:8080 |
| Full k3d URL | http://skills.localhost:9000 |
| bootRun | ./gradlew bootRun |

- Tree mutations lock the root row; after a development reset the next sign-in creates a new sample tree.
- Recheck phone pinch/sheet/safe-area behaviour, screen readers and (once implemented) standalone-PWA login on real devices.

Use frontend/.node-version and the backend toolchain; npm registry setup is owned by
[ui-widgets](https://github.com/javanix-portal/ui-widgets/blob/main/README.md#install-github-packages). Backend tests use Docker/Testcontainers and do not require k3d.
