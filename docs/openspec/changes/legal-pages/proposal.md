# Change: legal-pages

Skill Tree links to the portal's shared privacy policy and terms (widgets `PortalLegalLinks` and `AboutGroup appsUrl`, fed by the portal `apps.json`). Texts and facts: `infrastructure/portal/README.md`, section "Legal pages". Builds only against a newer `@javanix-portal/widgets` release.

Owner decisions (2026-12-11): no cookie banner, no analytics; GitHub avatars not proxied; links come from `apps.json`; `GET /api/v1/portal` is public (the sign-in screen needs `appsUrl`) and returns only `appsUrl`.
