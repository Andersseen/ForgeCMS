# 115 — Volt UI 1.6 adoption and the reusable admin dashboard

- **Status:** in-progress
- **Author:** agent draft
- **Date:** 2026-12-18
- **Branch:** `feat/forge-1-7-volt-admin-platform`
- **Affected packages/apps:** `@forge-cms/admin`, `apps/www`, `apps/demo-aesthetics`, `apps/tiny-project`, `apps/performance-baseline`, `scripts/verify-angular-compat.mjs`

## Context / Why

Roadmap V2-03 (Forge Admin Platform) calls for graduating app-local admin pages into the reusable package. The only dashboard lives in `apps/www` and cannot be reused; it also shows invented numbers (the "Published" card is the total, "100% of total" is a constant, Media Files is a literal 0, "Modified recently" is a string, database progress divides by 10, "Healthy"/"Online" are defaults, and several buttons do nothing). First-party apps pin three different Volt UI versions (1.0.1, 1.1.0) while 1.6.0 is published.

**Release boundary at start:** `origin/main` = `cab4787` (1.6 implementation merged), npm `latest` is still 1.5.0 on all twelve packages, Version Packages PR #144 (1.6.0) is open. 1.7 therefore branches from `main` but must not merge before 1.6 is published.

## Goal

A consumer can mount a truthful, permission-aware, bilingual dashboard from `@forge-cms/admin` with one route helper, the default navigation links to it only when it is mounted, and first-party apps build on Volt UI 1.6.0 without narrowing any public peer range.

## Non-goals

- A Media Library, API-key issuance, generic settings storage, workflow/review engine, activity log, page builder.
- Migrating to the experimental Quartz backend; depending on unreleased Volt UI source.
- Redesigning the public website; changing Angular/Analog versions.
- Narrowing `@voltui/components` peer `^1.0.1`.

## Design

### Public API (additive)

```ts
forgeAdminDashboardRoutes(): Routes              // [{ path: 'dashboard', loadComponent }]
ForgeAdminDashboardComponent                     // selector forge-admin-dashboard
loadDashboardSummary(api, collections, signal?)  // pure data loader, reusable/testable
mountedAdminDestinations(routeConfig)            // { dashboard, analytics }
adminNavFor(basePath, labels?, mounted?)         // new optional 3rd parameter
```

### Metrics: only what the backend can state

Counts come from `listDocuments(slug, { limit: 1, status? }).meta.totalDocs` — never from `docs.length` and never by downloading a collection. A collection with `drafts: true` costs two requests (published, draft; total = their sum, status being binary); one without costs one. There is no aggregate endpoint and none is added (read access is enforced per collection by the existing list endpoint, so every number is already authorized). Failure of any count shows "Unavailable", not 0, and withholds the totals that would otherwise under-report. Published/Drafts cards appear only if some collection has drafts. No health, storage-usage, recent-activity or review-queue figure is shown: nothing measures them.

### Capability-aware navigation

The layout reads its own route's `children` (through path-less groups) and the default nav adds **Dashboard** and **Analytics** only if those routes are mounted, under the configured `basePath`. Explicit `ForgeAdminConfig.nav` is never touched. With nothing optional mounted the nav is byte-identical to 1.6. Collections and Users are unchanged (Users stays `adminOnly`; hiding is presentation, the server authorizes). A destination behind an unloaded `loadChildren` is invisible to this check; such hosts list it in `nav`.

### i18n

All strings go through `AdminMessages` (en, es); no new language, no runtime Glossa.

### App-local corrections (`apps/www`)

- `/admin` renders the reusable dashboard; the fake local page and its three orphan helper components are deleted.
- Media: removed the inert Upload/Storage buttons, hover-only inert view/delete, non-filtering filter buttons and search, and the constant-based "storage usage" bar.
- API: removed GraphQL and Webhooks entries (no such routes), disabled buttons and the placeholder empty state; lists only mounted REST routes.
- Settings: removed the disabled "Danger Zone"; added an honest note that stored preferences are not yet enforced.

### Volt UI

First-party apps and the admin devDependency move to `1.6.0`. The public peer stays `^1.0.1`. Compatibility tuple `current` now uses 1.6.0 and a new `admin-22-volt-1.6` tuple pins Angular 22 + Volt 1.6.0; `admin-min` (1.0.1) and `admin-22-min` (1.3.2) are unchanged. Quartz stays out.

## Implementation plan

- [x] Volt UI versions + lockfile + compat tuples
- [x] Dashboard component, summary loader, routes, i18n (en/es)
- [x] Mounted-route detection + `adminNavFor` + layout wiring
- [x] App-local dashboard/media/API/settings corrections
- [x] Unit + rendered tests
- [ ] Gates (lint, typecheck, test, build, api baseline, docs:verify, e2e, a11y) and consumer qualification
- [ ] Changeset, STATE, REFERENCE, SUPPORT, README, roadmap evidence

## Test plan

`dashboard-summary.test.ts` (metadata-derived counts, no-drafts, partial failure → unavailable, abort), `dashboard.component.test.ts` (rendered: totals, polite loading status, error + Retry, Spanish), nav tests (mounted detection, basePath, unchanged default). Existing a11y/i18n source-scan suites must pass unmodified.

## Acceptance criteria

1. The dashboard never displays a number not derived from `meta.totalDocs`; an unavailable count is labelled, never 0.
2. `adminNavFor('/admin')` is unchanged; Dashboard/Analytics appear only when mounted.
3. No enabled inert control remains on the app-local media, API, settings pages.
4. `@voltui/components` peer range unchanged; first-party apps on 1.6.0.
5. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green; API baseline updated.

## Open questions

None.

## Outcome

_Filled at close-out._ Remaining V2-03 work (not in this minor): media library, API keys, persisted/enforced settings, recent-activity with real timestamps, draft deep-link (the workspace status filter is not URL-addressable), review workflow.
