# Contributor instructions

Read [portal development standards](https://github.com/javanix-portal/infrastructure/blob/main/docs/standards/development.md)
and [local review rules](docs/REVIEW_LESSONS.md). Shared rules are maintained centrally.

## Workflow and sources

- English in code/docs/specs; no emoji in docs or commits. Change the OpenAPI contract/spec before behavioural code.
- Current requirements: docs/openspec/specs. Proposals/deltas/tasks: docs/openspec/changes. Completed changes remain in changes/archive as history.
- [README](README.md) is the command/documentation entry point; [OpenSpec context](docs/openspec/project.md) maps capabilities.
- Application code is under backend/src/main/java/com/javanix/skill; frontend/src/api/schema.d.ts is generated and must not be edited.
- Resolve ambiguities in a requirement explicitly. Review rules needing an exception must be discussed and recorded.

## Local constraints

- Tree rules: [tree spec](docs/openspec/specs/tree/spec.md) and implemented [ux-rework changes](docs/openspec/changes/ux-rework/specs/tree/spec.md). Keep reopen, terminal-date freeze and edge-removal semantics aligned with api/openapi.yaml.
- Tree mutations lock the user's root row. The schema is the Flyway DDL; do not duplicate table columns in docs.
- Map interaction/layout: tree-ui spec and docs/design/design-system.md. Phone, pinch and screen-reader verification belongs in the open UX tasks.

## Verification

Backend: run the README checks; narrow a run with ./gradlew test --tests '*ModulesTests' from backend/.
Integration tests use the shared testkit and isolated Testcontainers, never the developer database.
Frontend commands are in frontend/package.json. Signed-in local runs and required environment values are in docs/dev-notes.md.
Chart-specific checks are in deploy/ci; shared checks/versioning/image smoke belong to internal-ci.
A change to shared security, generic errors or testkit belongs in shared-java-libs and is consumed through a version bump.

Shared Claude roles: [product agents](https://github.com/javanix-portal/infrastructure/blob/main/docs/agents.md).
