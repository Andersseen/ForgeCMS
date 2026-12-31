# 131 — forgecms.dev counts its visits with Forge Analytics

- **Status:** implemented; the two secrets were added on 2026-12-31
- **Author:** agent, chosen by the maintainer
- **Date:** 2026-12-31
- **Branch:** `claude/forge-web-own-analytics`
- **Affected packages/apps:** `apps/www`, root `wrangler.toml`. No `packages/*` change.

## Context / Why

The site presented Forge Analytics and measured itself with a self-hosted Umami whose version, configuration and retention were never verified, as its own privacy notice said.

## Goal

The site uses the product it describes, and the privacy notice can state exactly what is stored and for how long.

## Non-goals

Removing the consent notice, unique visitors, sessions, events, moving the old Umami figures, changing the packages.

## Design

- **Server:** `POST /api/analytics/collect` and `GET /api/analytics/summary` follow the recipe of the Analytics guide. The collector also drops any path that is not a public page (`public-path.ts`, shared with the browser). The site id is a constant. The summary needs an admin.
- **Browser:** `SiteAnalyticsConsentService` sends one request per public page, only on `forgecms.dev`, after a yes and without Do Not Track. It does not use `ForgeAnalyticsTracker`, which counts from its creation and cannot be paused, so it cannot follow a choice withdrawn during the visit.
- **Consent:** a yes given to Umami does not carry over: that visitor is asked again. A no stays a no.
- **Data:** the `ANALYTICS` binding writes to the `forgecms_site` dataset. Previews have no binding and write nothing. Cloudflare keeps the data for three months.
- **Admin:** `/admin/analytics`, in the navigation for admins. It shows paths, referring hosts and countries, never a person. The production database never had the published demo account (spec 132).

## Acceptance criteria

- [x] Nothing is requested before the visitor allows it, and no request goes to another host.
- [x] The admin, unknown paths and extra fields are never stored.
- [x] The three privacy notices describe Forge Analytics.
- [x] Without the secrets the dashboard says that analytics is not configured.

## Open questions

- The Umami server can be switched off by the maintainer once its old figures are not needed.
