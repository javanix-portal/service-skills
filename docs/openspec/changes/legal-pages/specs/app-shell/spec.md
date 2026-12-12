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

### Requirement: Account deletion is portal-wide
"Delete account" SHALL ask for confirmation in a dialog that is the only confirmation. Its text (en, ru, uk) SHALL state that the deletion covers the whole Javanix portal (RWX, Skill Tree, Pin-map), not just this app, and cannot be undone; that "Export my data" exports only this app's data, so each app in use should be exported before deleting; and that the deletion happens right after confirming, after which the user is taken to the portal page. On confirmation the SPA SHALL NOT call `DELETE /api/v1/me`; it SHALL send one `POST /account/delete` (same origin, session cookie, CSRF header `X-XSRF-TOKEN` from the `XSRF-TOKEN` cookie), which the shared identity library answers with 200 `{"redirect": <url>|null}` after the identity provider has erased the identity. On success the SPA SHALL navigate to the redirect when it is an http(s) or same-origin URL, otherwise to `/`, and keep the dialog busy until the page unloads, so a second tap does nothing. On any non-2xx answer or network failure (nothing was deleted) the SPA SHALL re-enable the dialog, keep it open and show "Could not delete the account. Nothing was deleted; try again." (en, ru, uk). The app's data is erased by the provider's account-deleted notice (see identity).

#### Scenario: Confirmed with a redirect
- WHEN the user confirms and the answer is 200 with a redirect URL
- THEN exactly one `POST /account/delete` with the CSRF header was sent, no other app API call is made, and the browser navigates to the redirect

#### Scenario: Confirmed without a redirect
- WHEN the answer is 200 with `redirect` null (or an unsafe URL)
- THEN the browser navigates to `/`

#### Scenario: Second tap
- WHEN the user taps confirm again while the request is in flight or after success
- THEN nothing more happens (the confirm button stays disabled)

#### Scenario: Failure
- WHEN the answer is non-2xx (for example 502 `idp_unreachable`)
- THEN the dialog stays open with the error text, the confirm button is enabled again, and a retry sends a new request

## ADDED Requirements

### Requirement: Public portal settings
`GET /api/v1/portal` SHALL be readable without authentication (the sign-in screen needs `appsUrl`), SHALL return only `appsUrl` and SHALL create no session for an anonymous call. The app SHALL set no analytics, advertising or third-party script and show no consent banner (only `SESSION`, `XSRF-TOKEN` and interface preferences).

#### Scenario: Anonymous
- WHEN an anonymous client calls `GET /api/v1/portal`
- THEN the response is 200 with `appsUrl` and no other field
