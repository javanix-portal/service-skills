# Skills deployment

Use the [common deployment procedure](https://github.com/javanix-portal/infrastructure/blob/main/docs/runbooks/deploy-application.md).
Application names/Secrets and resource settings: [platform parameters](../infra-contract.md).
Runtime chart inputs: deploy/chart/values.yaml and deploy/local/values-local.yaml.

## App-specific checks

- Verify /api/v1/info reports the released version and /api/v1/me is protected.
- Sign in and create/edit/transition a tree task; reload and check persistence. Confirm account export and isolation with disposable users.
- The historical arm64 footprint is in the platform parameters; remeasure on the actual deployment architecture.
- [Local k3d rehearsal](k3d-rehearsal.md) remains the app-specific acceptance checklist.

Database recovery: [app checks](db-restore.md). Release mechanics are maintained in [internal-ci](https://github.com/javanix-portal/internal-ci/blob/main/docs/release.md).
