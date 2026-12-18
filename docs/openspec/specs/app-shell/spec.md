# app-shell specification

Delivered by change `app-shell-ui` (archived, phase 1); the shared shell, the IdP sign-in and the About rows come from change `portal-integration` (phase 3, NOT archived, see its `status.md`).

## Status
Implemented and covered by frontend tests (jsdom): login link, logout flow with `redirectUrl`, widgets shell with the collapsible icon rail (state in `localStorage` key `skills.sidebar`), phone without chrome, modal sheet with the shared reference-counted inert helper. NOT done: the `ux-reviewer` pass (F5: 360 to 1280, en/ru/uk, light and dark, keyboard, VoiceOver, safe areas, the remount on a breakpoint crossing) and any check on a real device or the real portal `apps.json`. Visual and layout claims below are therefore tests-only, not reviewed.

## Requirements

### Requirement: Login page
The SPA SHALL show a signed-out visitor only a login page with one "Sign in with GitHub" button that navigates to `/oauth2/authorization/github`. A `/login?error` return SHALL show one generic failure message.

#### Scenario: Signed-out visit
- WHEN `GET /me` returns 401
- THEN only the login page is shown

#### Scenario: Failed login
- WHEN the browser returns to `/login?error`
- THEN one generic failure message and the sign-in button are shown

### Requirement: Language of system text
The UI language SHALL be the stored user locale once settings are loaded, and the device locale (`en`, `ru`, `uk`, English fallback) before that, on the login page and when settings fail to load. The language SHALL affect only system text and `Intl` formats; data entered by the user SHALL NOT be translated. Server errors SHALL be shown by translating their `code`.

#### Scenario: Russian device, signed out
- WHEN the device locale is `ru-RU` and nobody is signed in
- THEN the login page is in Russian

#### Scenario: Choose language
- WHEN the user selects `uk` in Settings
- THEN the UI switches to Ukrainian at once without reload and `PATCH /settings` stores it

#### Scenario: User data stays as typed
- WHEN the language changes
- THEN titles and details entered by the user are unchanged

### Requirement: Settings screen
Settings SHALL show, in order: Account (name, avatar or initials, Sign out), Language and timezone, About, Account data. On a wide screen the content column SHALL stay narrow and centered inside the shell's main area. Language and timezone SHALL remain the application's own controls.

#### Scenario: Sign out
- WHEN the user taps Sign out
- THEN the logout flow of `identity` runs and the login page is shown after the browser returns from the IdP

#### Scenario: Sign-out fails
- WHEN the logout call fails
- THEN the user stays signed in with an error message and can retry

### Requirement: Timezone detection
The client SHALL send the device timezone automatically only while the stored zone is the default `UTC` and the device zone differs, and SHALL NOT overwrite another stored zone. After the user explicitly chooses `UTC` on a device it SHALL NOT auto-detect on that device.

#### Scenario: First sign-in
- WHEN a new user (stored zone `UTC`) opens the app on a device in `Europe/Kyiv`
- THEN the stored zone becomes `Europe/Kyiv`

#### Scenario: Stored zone is kept
- WHEN the stored zone is `Europe/London` and the device zone is `Asia/Tokyo`
- THEN nothing is sent

#### Scenario: Explicit UTC
- WHEN the user selects `UTC` on a device in `Europe/Kyiv` and reopens the app
- THEN the stored zone stays `UTC`

### Requirement: About and versions
Settings SHALL show the frontend version and the server version with commit (`GET /api/v1/info`, unauthenticated, nothing else), a link to the source code repository (https://github.com/javanix-portal/service-skills) and the licence name (AGPL-3.0-or-later).

#### Scenario: Versions shown
- WHEN the user opens Settings
- THEN both versions, the source link and the licence are displayed

### Requirement: Account data section
Settings SHALL offer "Export my data" (downloads the JSON from `GET /me/export`) and "Delete account" (`DELETE /me`) behind a confirmation dialog that states the deletion is permanent. A failed export or delete SHALL show an inline error and change nothing.

#### Scenario: Delete confirmed
- WHEN the user confirms the dialog
- THEN `DELETE /me` is called and the login page is shown

#### Scenario: Delete cancelled
- WHEN the user cancels the dialog
- THEN nothing is deleted

#### Scenario: Delete fails
- WHEN the confirmed delete fails
- THEN the dialog stays open with an error and the account is unchanged

### Requirement: Shared shell from md up
From 768px the signed-in app SHALL render inside the widgets `AppShell`: the header with the Skill Tree logo and name, the app switcher, the profile menu, and the left navigation, a collapsible icon rail (collapsed state kept in `localStorage` key `skills.sidebar`), with two entries, Skill tree (`/`) and Settings (`/settings`). Activating an entry SHALL change the route without a page load, keep the browser's own behaviour for modified clicks, and the current entry SHALL carry `aria-current="page"`. The shell SHALL replace the tree screen's own title bar from 768px up; the screen SHALL keep a visually hidden `h1`.

#### Scenario: Navigate on a wide screen
- WHEN the user activates Settings in the sidebar
- THEN the path becomes `/settings`, the settings screen is shown and the entry is current

#### Scenario: Open in a new tab
- WHEN the user control-clicks Settings
- THEN the browser opens `/settings` in a new tab


### Requirement: Phones keep the current screens and show no portal chrome
Below 768px the app SHALL render without the widgets header, drawer, menu button and switcher (`hideChrome`), exactly as before: the tree screen with its own header and Settings link, and Settings with Account and Sign out.

#### Scenario: Phone
- WHEN the viewport is 390px wide
- THEN no app switcher, drawer button or widgets header exists and the tree screen is as specified by `tree-ui`

#### Scenario: Resize across the breakpoint
- WHEN the viewport grows from 390px to 1024px
- THEN the widgets shell with the sidebar appears on the same route


### Requirement: Tree screen in the shell
Review status: asserted by tests only; F5 is open.

On a wide screen the tree route SHALL fill the area below the header and beside the sidebar as a fixed-height, non-scrolling region (the document SHALL NOT scroll on that route; the map pans and zooms itself), with the safe-area insets applied once (by the shell). The filter chips, zoom controls, legend and detail panel SHALL behave as specified by `tree-ui`. Settings SHALL scroll as a normal page inside the shell.

#### Scenario: No page scroll on the tree
- WHEN the tree screen is shown at 1280px wide
- THEN the document height equals the viewport height and wheel events over the map zoom or pan the map

#### Scenario: Map beside the panel
- WHEN an item is selected at 1280px wide
- THEN the side panel of `tree-ui` is shown beside the map inside the region and no part of the map controls is covered by the shell


### Requirement: Modal sheet isolates the shell
While the detail sheet of `tree-ui` is open (below 1024px wide, with or without the shell), focus and assistive technology SHALL NOT reach the shell header, the sidebar or the map behind it; Escape and the scrim SHALL close it and focus SHALL return to the item.

#### Scenario: Sheet with the shell
- WHEN the sheet is open at 800px wide
- THEN Tab never lands on the header or the sidebar and the page behind is inert


### Requirement: Shell data and labels
The shell SHALL show the user from `/me` (display name, avatar). The profile menu's sign-out SHALL run the identity logout flow. The shell's strings SHALL come from the widgets `labelsByLocale` for the user's stored locale (`en`, `ru`, `uk`) and `currentAppId` SHALL be `skills`. The switcher SHALL be offered only when `GET /api/v1/portal` returns a non-null `appsUrl`, with a static fallback list containing Skill Tree itself.

#### Scenario: Sign out from the profile menu
- WHEN the user chooses Sign out in the profile menu
- THEN the logout flow of `identity` runs and the browser ends on the login page

#### Scenario: Russian locale
- WHEN the user's locale is `ru`
- THEN header, switcher and profile menu strings are Russian without clipping at 768px


### Requirement: App switcher data
The switcher SHALL read the portal `apps.json` with the widgets' own request (`GET`, no credentials) and cache; the application SHALL NOT proxy or store it. When the file is unreachable and nothing is cached, the fallback list SHALL be shown and the current app marked. A failing `apps.json` SHALL NOT block or break the shell.

#### Scenario: Portal unreachable
- WHEN `apps.json` cannot be fetched and nothing is cached
- THEN the switcher lists Skill Tree only and the rest of the shell works


### Requirement: Theme and accessibility parity
The widgets SHALL inherit the application's design tokens (`--bg`, `--surface`, `--fg`, `--muted`, `--line`, `--accent`, `--accent-fg`) in light and dark, targets SHALL be at least 44px, focus rings SHALL be visible and the skip link SHALL reach `main`.

#### Scenario: Dark theme
- WHEN the system theme is dark
- THEN the header, sidebar and menus use the dark tokens with no light flash


### Requirement: Package consumption
The frontend SHALL depend on `@javanix-portal/widgets` at an exact version (0.1.3 today; LGPL-3.0-or-later, compatible with this application's AGPL-3.0-or-later), installed from GitHub Packages with a token supplied only through the environment or a build secret; no token SHALL be committed or end up in an image layer, the image history or a CI log. Verified locally by an image build with the secret; the CI workflow has never run on GitHub.

#### Scenario: Image build
- WHEN the Docker image is built in CI
- THEN the package is installed using a BuildKit secret and the final image contains no token
