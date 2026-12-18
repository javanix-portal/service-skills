# Skills recovery checks

Backup/recovery ownership, prerequisites and the validation sequence are defined once in
[platform database recovery](https://github.com/javanix-portal/infrastructure/blob/main/docs/runbooks/database-recovery.md).
This app has no separate backup job or recovery promise.

- Database/role: skills; namespace/deployment: skills; app credential Secret: skills-db.
- Schema is public. Validate the existing user tree, edges, task states/dates and settings.
- Verify Flyway validation, sign-in for an existing user, and isolation from a second user. Use the app image matching the recovery point or a schema-compatible newer one.
- A new empty development database receives a sample tree after the next sign-in; that does not prove a backup restore.

For a disposable local reset, use [local development](../dev-notes.md); a reset is not recovery.
