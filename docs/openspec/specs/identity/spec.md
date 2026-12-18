# Identity specification

Common OIDC/session/CSRF/logout/header and test requirements are inherited from the
[platform authentication contract](https://github.com/javanix-portal/infrastructure/blob/main/docs/contracts/application-platform-v1.md#shared-authentication-requirements)
and [development standards](https://github.com/javanix-portal/infrastructure/blob/main/docs/standards/development.md#identity-data-and-ui).
This specification owns the application's account model and data lifecycle. The REST shape is api/openapi.yaml;
app-specific public paths/CSP/settings are in docs/infra-contract.md and the runtime configuration.

### Requirement: Account provisioning
The application SHALL map a validated IdP sub to one app-owned user and an oidc credential. First login SHALL
publish UserCreatedEvent once and create the sample tree.
Returning login SHALL use the same user and refresh profile metadata without reseeding. Disabled users SHALL not authenticate.

#### Scenario: First and returning login
- WHEN the same validated sub signs in twice
- THEN one app user exists, the creation event is published once and user changes to sample data survive

### Requirement: Current user abstraction
Domain modules SHALL obtain the acting user only through the published `CurrentUserProvider` (user id), resolved from the security context on every call, and SHALL NOT read user or credential storage. A user that no longer exists or is disabled SHALL be treated as not authenticated; with no user the provider SHALL signal not-authenticated, mapped to a 401 problem response.

### Requirement: Current user endpoint
`GET /api/v1/me` SHALL return the user id, display name (the IdP `name` claim, falling back to `preferred_username`) and avatar URL (the `picture` claim, nullable). It SHALL carry no settings.

#### Scenario: Anonymous
- WHEN `GET /me` is called without a session
- THEN the response is 401 problem `unauthorized`

#### Scenario: Name fallback
- WHEN the IdP profile has no `name`
- THEN `displayName` is the `preferred_username`

### Requirement: Users and credentials
A user SHALL be modelled separately from its credentials; a credential SHALL be unique by (type, external id) and currently only of type `oidc` (the schema CHECK allows nothing else), whose external id is the IdP `sub`. Credential `data` SHALL hold only identity metadata (login, name, avatar URL), never a token. A user with `disabled_at` set SHALL NOT be able to log in and existing sessions SHALL stop authenticating (401). The skills user id SHALL be the application's own id, never the IdP `sub`.

#### Scenario: No auto-linking
- WHEN a new credential has a profile matching an existing user
- THEN it is not linked automatically

#### Scenario: Credential type
- WHEN a credential of any type other than `oidc` is inserted
- THEN the database rejects it

### Requirement: Account data export and deletion
A signed-in user SHALL be able to export all own data (`GET /api/v1/me/export`, JSON assembled from modules' export contributors, never including session data) and delete the account (`DELETE /api/v1/me`, 204, every user-owned row cascaded, session ended, permanent).

#### Scenario: Export
- WHEN the user requests the export
- THEN the response is 200 with a JSON file of only that user's data

#### Scenario: Delete account
- WHEN the user deletes the account
- THEN every row of the user is gone and later requests with the old session are 401
