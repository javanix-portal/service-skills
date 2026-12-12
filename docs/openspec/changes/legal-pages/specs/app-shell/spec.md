# app-shell specification (delta: legal-pages)

## MODIFIED Requirements

### Requirement: Login page
The login page SHALL, in addition, show links to the portal's privacy policy and terms of use below the sign-in button when the portal `apps.json` (its `portal` object) gives both addresses, and none otherwise. The app SHALL NOT serve legal text.

#### Scenario: Both addresses
- WHEN `apps.json` has `portal.privacyUrl` and `portal.termsUrl`
- THEN the sign-in card links to them

### Requirement: Settings screen
The About group SHALL, in addition, show a Privacy Policy and a Terms of Use row for each of those addresses that exists.

#### Scenario: Rows
- WHEN `apps.json` has both addresses
- THEN About has both rows

## ADDED Requirements

### Requirement: Public portal settings
`GET /api/v1/portal` SHALL be readable without authentication (the sign-in screen needs `appsUrl`), SHALL return only `appsUrl` and SHALL create no session for an anonymous call. The app SHALL set no analytics, advertising or third-party script and show no consent banner (only `SESSION`, `XSRF-TOKEN` and interface preferences).

#### Scenario: Anonymous
- WHEN an anonymous client calls `GET /api/v1/portal`
- THEN the response is 200 with `appsUrl` and no other field
