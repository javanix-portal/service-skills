# Changelog

The version of a release is its git tag (`vX.Y.Z`), made when the pull request of the Release button (Actions > release) is merged; write the notes under `## [Unreleased]`; the history before `v0.1.0` is in git.

## [Unreleased]

- **Account lifecycle comes from the shared identity library 0.3.0.** The app keeps only a minimal `users` row (id, timestamps, `disabled_at`) behind `PortalAccountStore`; sign-in, the sign-up event, account deletion, erasure on the IdP's notice, the current user and the shared parts of `DELETE /api/v1/me` and `GET /api/v1/me/export` are the library's. `users.id` is now the UUID the IdP issues as OIDC `sub`, and the `credentials` table is gone from `V001__initial_schema.sql` (edited in place: there is no production deployment yet). Display name and avatar come from the current login session instead of stored data. Signing in again after deleting the account gives the same id with fresh defaults.
- Disabling an account takes effect within 5 seconds (`portal.security.account-cache-ttl`), because an active account is trusted for that long between requests; deleting an account still ends its sessions at once.

## [0.2.6] (2026-12-12)

- The sign-in screen and Settings (About) link to the portal's privacy policy and terms (from the portal `apps.json`); `GET /api/v1/portal` is now public.
- "Delete account" is portal-wide with a single confirmation (the app's dialog, which says it covers RWX, Skill Tree and Pin-map and that export is per app): the app sends `POST /account/delete` (CSRF header) instead of calling `DELETE /api/v1/me`, then follows the returned redirect (or `/`). On failure nothing was deleted: the dialog stays open with "Could not delete the account" and a retry is possible.
- The app's data is erased when the identity service reports the portal account deleted (back-channel notice).

## [0.2.5] (2026-12-11)

- No changes were recorded for this release.

## [0.2.4] (2026-12-11)

- No changes were recorded for this release.

## [0.2.3]

### Changed
- **Settings page unified with the other portal apps** (shared grouped components of `@javanix-portal/widgets`, needs the release after 0.3.4, 0.4.0): the Account block is gone (the header profile menu has who is signed in and Sign out from 768 by 480; phones get a Sign out row at the end), the Back link shows only on phones, and the groups use the grouped list style.
- The app icon is `frontend/public/icon.svg` (a tile, also the browser tab icon) and the portal's `apps.json` points at it on this app's origin; `favicon.svg` is gone. Skill Tree keeps the blue accent.

## [0.2.1]

### Added
- **Single sign-out (OIDC Back-Channel Logout, receiving side).** Signing out of any portal app now ends this app's session too: the identity provider posts a signed `logout_token` to `POST /api/v1/auth/oidc/backchannel-logout` and every session of that user is ended, so another app can no longer stay signed in as the previous user. Comes with `com.javanix.portal:identity` 0.2.0 (was 0.1.3); the sign-in now indexes the session by the IdP subject. **Sessions created before this version are not ended by it**: sign in again once.
- Chart: the NetworkPolicy admits the identity provider's namespace (`networkPolicy.appClientsNamespaceLabels: kubernetes.io/metadata.name: idp`) so its server can reach that endpoint.

### Changed
- The signed-in user (`/me`) is asked again whenever the tab regains focus, so a session that ended elsewhere takes the page to the sign-in screen without a reload (until now only a failing request did).
- The sign-in screen shows the session-ended notice (the text existed but was never displayed).
- Frontend: `@javanix-portal/widgets` 0.3.2 -> 0.3.4. The sign-in screen pieces come from it (`SessionEndedNotice`, `SignInLink`, `SIGN_IN_PATH`), the local `sessionEnded` module is gone. The address the server returns on sign-out is now checked (`safeRedirect`): only http(s) or a path of this origin is followed.

### Fixed
- The avatar loads a picture sized to its tile instead of the full-size GitHub image, shows the letter tile while it loads and retries a failed load once, so it no longer stays a letter until the page is refreshed (widgets 0.3.3).

## [0.2.0]

The tree screen rework (change `ux-rework`, `docs/openspec/changes/ux-rework/`): navigation, panels, menus and graph editing, and four new domain rules.

### Added
- Navigation: in the shell sidebar the root is the topmost flat entry, then one entry per branch (colour dot, name, count of active tasks, overdue spoken for assistive technology), then Settings. It replaces the "Skill Tree" entry and the branch filter chips. A click moves the camera (animated, reduced motion respected) and selects. Where the shell is not shown (below 768 by 480) the branch list stays as a drawer.
- Breadcrumbs over the map (root > branch > group > item), each crumb moves the camera.
- Root, branch and group panels list their children one level down ("Contains"); the root panel has an "In progress" block (overdue first, then by deadline). Predecessors and successors of a task are links.
- Context menus for root, branch, group, task and arrow: right click, long press, the Menu key or Shift+F10. Opening a menu selects the object (on a phone it only rings it, the sheet would cover the map).
- Dependencies are selectable: a click on an arrow selects it (`?edge=<predecessor>,<successor>`, restored on reload). Its panel shows From and To as links and Delete; its menu shows "From A to B" and Delete. The two ends of the selected arrow can be dragged to another task (rewiring: the new edge is added first, the old one removed, the new one is taken back if the removal fails).
- Linking tasks by dragging from a task onto another (a hold of about 400 ms first on touch); dropping on empty space opens the new-task form bound to the source.
- "New dependent task": creates a task and its edge in one request. "Create" closes the dialog, "Create and add next" keeps it open with the new task as the next source, so a chain is typed in a row.
- Reopen: a `done` or `archived` task goes back to `active` while none of its successors has started (`started_on` kept, `closed_on` cleared); otherwise 409 `reopen_blocked_by_successors` names the blocking successors. The action sits in the panel and in the menu, disabled with the reason shown.
- Login page: a faded, read-only preview of the sample tree behind the card (static client fixture, lazy chunk, hidden from assistive technology, off with reduced transparency).
- Site icon (`frontend/public/favicon.svg`, from the brand mark, dark mode aware).
- Hover feedback on links, rows and buttons (there was none), and a `success` colour token for add actions.

### Changed
- A finished task (`done`, `archived`) keeps its dates: a changed deadline, start or close date is 409 `terminal_node_frozen` (before: 400 for the deadline). The deadline field is hidden when editing a closed task; to correct a date, reopen, edit, close again. The date-correction dialog is gone.
- Removing an edge between tasks has no condition any more, closed ends included (an edge added by mistake between finished tasks can be undone). When it is the last incoming edge of the task, the server puts back the entry edge from its parent group in the same transaction, so the task never loses its way to the root. `last_incoming_edge` now answers only for removing that entry edge when it is the last one.
- Detail panels share one layout: the kind of the object is a tooltip on its icon (with an accessible name) instead of text; the parent link and the "..." button are gone (breadcrumbs and the context menu replace them); the close button is smaller (the hit area is still 44 px); Delete is red and the add actions are green; Start, Done, Archive and Reopen are icon-only with a tooltip.
- A branch's name and colour are edited in one Edit dialog; the colour no longer shows in the view of a branch or group. The Rename and Change colour dialogs are gone.

### Fixed
- The context menu of the selected arrow did not open: the handles of the selected arrow sit on top of it and cover most of a short one, and a right click (or ctrl-click) on a handle started a drag instead. Only the primary button drags an end now, and a click on a handle counts as a click on its arrow.

### Documentation
- `CLAUDE.md`: node status chain (reopen), status transitions and edge changes rewritten to the rules above; the delta specs and the task list of `ux-rework` carry the scenarios and the open items (real-device touch, handle size, screen readers, the ux review).
