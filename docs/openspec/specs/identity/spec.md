# Identity specification

Common OIDC/session/CSRF/logout/header and test requirements are inherited from the
[platform authentication contract](https://github.com/javanix-portal/infrastructure/blob/main/docs/contracts/application-platform-v1.md#shared-authentication-requirements)
and [development standards](https://github.com/javanix-portal/infrastructure/blob/main/docs/standards/development.md#identity-data-and-ui).
This specification owns the application's account model and data lifecycle. The REST shape is api/openapi.yaml;
app-specific public paths/CSP/settings are in docs/infra-contract.md and the runtime configuration.

### Requirement: Account provisioning
The application SHALL map a validated IdP sub to one app-owned user and an oidc credential. First login SHALL
publish UserCreatedEvent once and create the sample tree.
Returning login SHALL use the same user without reseeding; the display name and avatar come from the current login session, not from stored data. Disabled users SHALL not authenticate.

#### Scenario: First and returning login
- WHEN the same validated sub signs in twice
- THEN one app user exists, the creation event is published once and user changes to sample data survive

### Requirement: Current user abstraction
Domain modules SHALL obtain the acting user only through the shared library's `CurrentUserProvider`, resolved from the security context and local lifecycle row at most once per request, and SHALL NOT read user or credential storage. A user that no longer exists or is disabled SHALL be treated as not authenticated; with no user the provider SHALL signal not-authenticated, mapped to a 401 problem response.

### Requirement: Current user endpoint
`GET /api/v1/me` SHALL return the user id, display name (the IdP `name` claim, falling back to `preferred_username`) and avatar URL (the `picture` claim, nullable). It SHALL carry no settings.

#### Scenario: Anonymous
- WHEN `GET /me` is called without a session
- THEN the response is 401 problem `unauthorized`

#### Scenario: Name fallback
- WHEN the IdP profile has no `name`
- THEN `displayName` is the `preferred_username`

### Requirement: Local user identity
The service SHALL use the UUID in the configured portal IdP's OIDC `sub` as `users.id` and as the owner key in service tables. The local `users` row SHALL contain only service-owned lifecycle state (`created_at`, `updated_at`, `disabled_at`), not a copy of profile or credential data. The IdP SHALL own credentials and profile data. The configured issuer is the portal's single IdP; OIDC subjects from different issuers are not interchangeable. A user with `disabled_at` set SHALL NOT be able to log in and existing sessions SHALL stop authenticating (401).

#### Scenario: First sign-in
- WHEN a user signs in through the configured portal IdP
- THEN the local owner row is created with `id` equal to the UUID in the OIDC `sub`

### Requirement: Account data export and deletion
A signed-in user SHALL be able to export all own data (`GET /api/v1/me/export`, JSON assembled from modules' export contributors, never including session data) and delete the account (`DELETE /api/v1/me`, 204, every user-owned row cascaded, session ended, permanent).

#### Scenario: Export
- WHEN the user requests the export
- THEN the response is 200 with a JSON file of only that user's data

#### Scenario: Delete account
- WHEN the user deletes the account
- THEN every row of the user is gone and later requests with the old session are 401
