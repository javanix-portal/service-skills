# Skill Tree roadmap

Current tree rules and implemented UX updates are in the capability specs/ux-rework change; they are not repeated here.
Shared architecture/development/build policy lives in infrastructure documentation.

## Existing baseline and release work

Identity/settings, the tree and map UI are implemented. The portal-integration change tracks deployment/rehearsal
and the ux-rework change tracks its remaining UX/review work. Their tasks/status files own detailed completion evidence.
The app remains a modular monolith; deployment-specific parameters are in infra-contract.md.

## Next scope

4. **PWA and offline**: installable PWA, IndexedDB cache with a mutation outbox, idempotent writes (ids already client UUIDs), version-based conflicts. Notes from phase 3: the service worker must not intercept `/api/`, `/actuator`, `/oauth2/` or the cross-origin `apps.json`; PWA icons replace the interim logo ; the IndexedDB name uses the skills user id, not the IdP `sub`; logout by full navigation releases the open handle; an expired IdP session never affects the outbox, only the app session; the iOS standalone sign-in hop through the IdP is the riskiest device check; re-measure the footprint after the phase.
5. **Later, unscheduled**: moving items between parents, deadline reminders and push, node-to-node edges across branches in the UI beyond chains, statistics.
