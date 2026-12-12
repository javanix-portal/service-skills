# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## State

Phases 0, 1 and 2 are done (see `docs/ROADMAP.md`; specs in `docs/openspec/specs/`: identity, settings, app-shell, platform, tree, tree-ui). Phase 3 (deploy on the portal, change `docs/openspec/changes/portal-integration/`, not archived) is partly done: Boot 4.2.0 and Modulith 2.2.0, AOT, OIDC login through the portal IdP (client `skills`; no GitHub code), logout with the IdP end-session URL, `GET /api/v1/portal`, the widgets shell (`@javanix-portal/widgets` with a collapsible rail) from 768px, chart on `portal-lib`, `deploy/Dockerfile` (jlink on alpine), `docs/infra-contract.md`. Not done or not verified: footprint (decided 2026-12-03 from arm64 k3d: soak median 267 MB, chart request 288Mi and limit 352Mi; re-measure on amd64 after the first deploy), CI never run on GitHub, nothing installed on a cluster, the ux review, the k3d rehearsal, and the portal prerequisites (IdP end-session fix, client, database entry, secrets, prod values). Remaining work by owner: `docs/openspec/changes/portal-integration/status.md`. Working end to end locally against stubs: sessions and CSRF, `/me`, export (including the tree) and delete account, settings (language, timezone), `GET /api/v1/info`, the tree (module `tree`: items, edges, status chain, deletion, per-user locking, English sample dataset) and its screen, a radial map (root in the centre, branch pills, dashed group frames, dependency arrows, branch filter chips, detail panel, create/edit, transitions, edges, single delete, branches via the root's panel), en/ru/uk UI, the test kit (`Api`, `TestUsers`, `OidcStub`). Item names are 1 to 20 characters; long text goes in a node's `details`. The map's visual reference is `docs/design/prototypes/tree-radial.html`. Next: finish phase 3, then phase 4 (PWA and offline). Unchecked on real devices: the tree screen on a phone, pinch and screen readers (planned after the first deploy). Known gaps of the map: no peek detent on the phone sheet, no list alternative to the map (see `Known gaps` in the tree-ui spec).

## Commands

- Backend (`backend/`, Gradle wrapper, JDK 25): `./gradlew test`; one class `./gradlew test --tests '*ModulesTests'`; one method `./gradlew test --tests 'com.javanix.skill.ArchitectureTests.noStandardStreams'`. `compileJava` first generates server interfaces from `api/openapi.yaml` into `build/generated/openapi`.
- Run: `./gradlew bootRun` against the portal's k3d environment (IdP and database; steps in `docs/dev-notes.md`: `infrastructure/scripts/local/up.sh`, `db-forward.sh skills`, `deploy/local/.env`, the printed `SPRING_DATASOURCE_*` exports). There is no compose stack and no mock login. This path needs the portal prerequisites P2 to P5 and has not been run end to end.
- Tests that use `@IntegrationTest` start Postgres via Testcontainers and need Docker (never the portal's database); `ModulesTests`, `ArchitectureTests` and the pure unit tests do not. `src/test/resources/application.properties` only sets `portal.apps-url`; the IdP settings come from the shared test kit (`PortalTestInfra`), and the login flow runs against its `OidcStub`. Testkit (`com.javanix.portal:testkit`, plus this app's `TestInfra` and `TestUsers`): inject `Api` and `TestUsers` (real sessions, no production bypass); every module needs a two-user isolation test.
- Frontend (`frontend/`, Node 24): `npm ci` needs `NODE_AUTH_TOKEN` (read:packages) for the widgets package (`docs/dev-notes.md`); `npm run dev` (:5173, proxies `/api` to :8080); `npm run lint`; `npm run typecheck`; `npm test -- --run`; one file `npx vitest run src/App.test.tsx`; `npm run build`. `src/api/schema.d.ts` is generated from the contract (`npm run api:gen`, run automatically by the other scripts) and git-ignored.
- Contract lint: `cd frontend && npm run api:lint`.
- Image: `docker build -f deploy/Dockerfile --secret id=npm_token,env=NODE_AUTH_TOKEN .` (needs `MANAGEMENT_SERVER_PORT=8081` at runtime, set by the Dockerfile; jlink stage and alpine runtime are in the Dockerfile; local build and rollout: `infrastructure/scripts/local/redeploy.sh`). Chart: `deploy/chart`; the chart check `deploy/ci/chart-checks.sh`; CI is the portal's reusable workflow (`.github/workflows/ci.yml` is a caller of `infrastructure/.github/workflows/app-ci.yml`; guide: `infrastructure/docs/runbooks/app-ci.md`), and the same static chart checks run locally with `../internal-ci/scripts/ci/chart-static.sh`.

## Layout

`api/openapi.yaml` (contract, source of truth for server interfaces and the TS client), `backend/` (package `com.javanix.skill`, modules `api` and `common` open, feature modules like `tree`), `frontend/` (Vite + React), `docs/` (`ROADMAP.md`, `REVIEW_LESSONS.md`, `openspec/`, `design/`), `deploy/` (Dockerfile, chart, ci, local), `.claude/agents/` (architect, backend-dev, frontend-dev, ui-designer, ux-reviewer, code-reviewer). Flow: proposal -> spec delta (+ OpenAPI change) -> tasks -> implementation -> review, under `docs/openspec/`. `ArchitectureTests` enforces the inherited review rules (`docs/REVIEW_LESSONS.md`). Persistence: JPA first (entities, derived queries, JPQL, `@Lock`, `@Modifying`); no native queries or `JdbcClient` in main code, and in tests only to assert a schema constraint.

## Product

Skill Tree: a personal-development skill tree. Pillars (directions: sport, certifications, soft skills, projects) are columns; branches grow from them; leaf nodes are things to do.

- Node kinds: **group/branch** (no status, only structure) and **node** (completable unit).
- Node status chain: `not_started` -> `active` -> (`archived` | `done`); a terminal node (`done` or `archived`) can go back to `active` (reopen) while none of its successors has started. `active` is allowed only when all predecessors are `done`.
- A node may have a deadline and free-form details; the dates it became active, done or archived are stored.
- Example: Sport -> Aikido (sequential 1-4 dan), Running (sequential 5-10-21-42 km, each with an optional deadline or completion date).
- Dependencies: sequential chains inside a branch plus links between branches.

## Stack (decided)

Modular monolith: Spring Modulith modules, OpenAPI-first contract, one image serving the built frontend. Roadmap and phases: `docs/ROADMAP.md`.
- Backend: Java 25, Spring Boot 4.2, Gradle Kotlin DSL, Spring Modulith, PostgreSQL + JPA + Flyway. OpenAPI-first: `api/openapi.yaml` is the contract; server interfaces and the TS client are generated.
- Frontend: React + TS + Vite, Tailwind, TanStack Query, built to static assets served by the Spring jar (one image).
- Legal: privacy and terms URLs come from the portal `apps.json` (`portal` object); no cookie banner, no analytics (owner decision); "Delete account" is portal-wide with one confirmation, the app's dialog (the UI sends `POST /account/delete` with the CSRF header and follows the `{redirect}` answer; the shared library has the IdP delete the identity, a non-2xx means nothing was deleted and the dialog stays open with an error; the IdP's back-channel notice -> `AccountService.erase` erases the app data; `DELETE /api/v1/me` stays as an API endpoint, unused by the UI); see `docs/openspec/changes/legal-pages/` and `infrastructure/portal/README.md`.
- Auth: multi-user, through the portal IdP only (OIDC, client `skills`; the IdP does the GitHub hop, this repo has no GitHub code, credential type `oidc`). Every user-owned table has `user_id`, every query is scoped, cross-user access returns 404, each module has an isolation test.
- Deploy: Helm chart on `portal-lib` (namespace `skills`, release `skills`), image `ghcr.io/davydov-vyacheslav/skills` from `deploy/Dockerfile`, database `skills` on the portal's PostgreSQL cluster. Shell: `@javanix-portal/widgets` (GitHub Packages). Repository: https://github.com/davydov-vyacheslav/javanix-skills.
- Offline-first PWA (IndexedDB cache + mutation outbox, idempotent writes with client UUIDs), delivered as a later phase.

## Other decided conventions

i18n en/ru/uk (the user's locale is fixed at sign-up from Accept-Language and stored per user; before sign-in the device locale applies). There is no Docker Compose; the chart is built on `portal-lib` for the portal's k3s (written, never installed). Flyway `V001` is edited in place until the first deploy, append-only after. No emoji in docs and commits. Security baseline (change `security-hardening`, same as pinmap): a full Content-Security-Policy and `Referrer-Policy`, a 1 MiB request body limit (413 `payload_too_large`), per-user limits `skills.limits.*` (422 `limit_reached`), a whitelist for the logged OAuth error code; the login, the session, the security headers, the problem handling and the body limit are not code of this repository any more: they come from the portal's shared libraries `com.javanix.portal:identity`, `com.javanix.portal:web` and (tests) `com.javanix.portal:testkit` (change `shared-libraries`; the settings are `portal.*`; a fix to that code goes to `infrastructure/shared` and a new library version, `infrastructure/docs/runbooks/publish-java-libs.md`).

## Product rules beyond the graph

- The UI language affects system text only; user-entered data (titles, details) is never translated. Server errors carry a `code`, the client translates it.
- Items (branches, groups, nodes) have no user-defined order: siblings by creation time, chain nodes by their edges.
- Only branches (direct children of the root) have a colour; everything below inherits it read-only.
- A new user gets a sample tree, always in English (no i18n for it, titles at most 20 characters); afterwards its titles are ordinary user data.
- Branch management (create, rename, colour, delete) lives on the tree screen at the root, not in settings.

## Data model (tables)
`tree_item` (common: id, user_id, created_at, kind, parent_id, title 1..20 characters, version), `tree_node` (nodes only, with user_id: status not null, deadline, details, `started_on`, `closed_on`; the API still exposes `completedOn` and `archivedOn`, derived from `closed_on` and the status), `tree_branch` (branches only, with user_id: colour not null), `tree_edge`. The subtype tables carry `user_id` too, tied to `tree_item` by a composite FK `(item_id, kind, user_id)`, so the database enforces the same owner. A group is a `tree_item` without a `tree_node` row. Every tree mutation first locks the user's root row (`TreeService`, `ItemService.lockTree`).

## Domain design constraints

- Dependencies must not be baked into the tree shape. Store them as explicit predecessor -> successor edges between nodes (chains are just ordered edges, branch-to-branch links expand to or reference edges), with cycle rejection. Today's UI only needs chains and branch links, but arbitrary node-to-node edges must be addable later without rewriting the core.
- Status transitions and "may become active" are domain rules enforced on the server, not in the UI.

## Decisions on the model

Structure
- There is one root per user: the center the pillars (sport, certifications, soft skills, projects) grow from. Group nesting below it is arbitrary depth (root -> pillar -> branch -> sub-branch ...): a self-referencing parent, no fixed level count. Groups have no status.
- Dependencies are directed edges (predecessor -> successor) forming a DAG; cycles are rejected.

Edge invariant, checked on every edge creation and status change (server side). For each edge `u -> v`:
- `v` is `active`, `done` or `archived` => `u` is `done` (an active task never has an unfinished predecessor).
- `v` is `not_started` => `u` is anything except `archived`.
- `archived` has no outgoing edges: it is a dead end ("tried, did not work"), nothing depends on it.

Status transitions
- `not_started -> active`: explicit user action, allowed only if all predecessors are `done`. Never computed.
- `active -> done`: allowed (predecessors are `done` by the invariant).
- `active -> archived`: the only way into the archive (not from `not_started`). Rejected while the node has successors; the user is told to either delete the successors or rewire their edges manually. No automatic edge deletion.
- Reopen: `done -> active` and `archived -> active`, allowed only while every successor is `not_started` (started successors are reported; an archived node has none, so it is always reopenable). `started_on` is kept, `closed_on` is cleared. This is the only way out of a terminal status; there is no other transition out of `done` or `archived`.
- A terminal node (`done`, `archived`) is frozen: its dates (deadline, started, closed) do not change (409 `terminal_node_frozen`). Title, details and predecessors (edges, under the edge rules) stay editable. To correct dates: reopen, edit, close again.

Edge changes
- Creating an edge that violates the invariant is rejected (e.g. an unfinished predecessor cannot be added to an `active` node). `done -> done` edges are allowed (history correction).
- Rewiring = add the new edge, then remove the old one.
- An edge between tasks may be removed always, whatever the statuses of its ends (an accidental `done -> done` edge can be undone). The path to the root is the stored entry edge from the node's parent group: when the removed edge was the node's last incoming edge, the server restores that entry edge, so the node becomes an entry node again (an `active` node stays `active`). Only the entry edge itself, when it is the last incoming edge, is not removable (409 `last_incoming_edge`): removing it would put it back. Removal cannot violate the edge invariant.

Deletion
- A node without successors can be deleted; its edges go with it. Several nodes can be deleted in one request (validated and applied atomically as a whole).
- A node with successors can be deleted only with an explicit `recursive` flag, and only if its subtree (the node plus all transitive successors) has no edges to or from nodes outside that subtree. Otherwise the request is rejected and the offending edges are reported. Deleting a group follows the same check.

- A group is a status-less, always-satisfied predecessor of its entry nodes (nodes without predecessors). The path to the root runs root -> group -> entry node -> ... over dependency edges; removing an edge is allowed only if the successor keeps another such path.
- `done` and `archived` nodes are deleted by the same general deletion rules, no special case.

Terminology and shape (owner's examples; "branch" = top-level direction under the root, below it groups nest freely, a node may hang directly under a branch or any group):
```
sport (branch) - aikido (group) - 1 dan - 2 dan - 3 dan - 4 dan            (chain of nodes)
sport (branch) - running (group) - 5 km - 10 km - 21 km
soft skills (branch) - languages (group) - english (group) - B1 - B2 - C1
soft skills (branch) - languages (group) - spanish (group) - A1
soft skills (branch) - diction (node, directly under the branch)
```
Entry nodes here: 1 dan, 5 km, B1, A1, diction. Cross-branch dependencies are ordinary edges between nodes.

## Open questions (resolve and record before implementing the affected part)

