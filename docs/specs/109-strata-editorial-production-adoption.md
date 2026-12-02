# 109 — Strata RC adoption and a usable editorial application

- **Status:** in-progress (implemented and locally verified; no deployment, no observation)
- **Author:** agent, maintainer-requested (2026-12-02)
- **Branch:** `feat/strata-editorial-production-adoption`
- **Affected:** `consumers/strata-editorial`, `.github/workflows/strata-editorial*.yml`, docs. **No `packages/*`
  change, no changeset, no npm publish.** Strata is untouched and remains an optional integration.

## Context / Why

Strata published `1.0.0-rc.0` (qualified, GO). Its GA catalog still needs a real consumer adopted through a ForgeCMS
PR, hosted CI on the adopted revision, a real deployment, ≥ 14 days of observation (≥ 7 on persistent Node) and a
deployed migration/rollback. Spec 102's consumer was an integration proof on the pre-RC baseline.

## Goal

Move the isolated consumer to the exact RC tuple and ForgeCMS 1.1.0, apply the S-1/S-2 migrations, and make it a
usable editorial application, with deployment preparation and an honest evidence ledger.

## Non-goals

Rewriting ForgeCMS around Strata; making Strata a ForgeCMS dependency; upgrading the monorepo; touching any existing
production target; deploying or creating infrastructure; claiming observation, deployment or GA evidence.

## Decisions

1. **Origin (S-1).** `EDITORIAL_PUBLIC_ORIGIN` → `registerControllers({ publicOrigin })`; guard + native H3 routes use
   it; missing ⇒ mutations refused; Cloudflare embeds it at build time (plugins init before any request, bindings
   are per request) and the build fails without it.
2. **Typed factories (S-2).** Factory-required overload, constructor parameter property, no casts.
3. **Lifecycle** in `EditorialService` (Local API, `overrideAccess: false`); author = session, status only via its
   own route, delete = ForgeCMS admin-only rule; refusals on invisible posts are indistinguishable from not-found.
4. **UI.** Conventional Angular screens for workspace/editor; Server Components + islands only for article/preview.
5. **Admin reuse.** Peers resolve on the tuple; mount at `/studio` deferred (not attempted this cycle).

## Acceptance criteria

- [x] `verify:tuple` prints `RC TUPLE: 1.0.0-rc.0`; lockfile integrities equal the candidate; one Angular.
- [x] S-1/S-2 migrated with regression tests (trusted origin, spoofed headers, missing origin, malformed value).
- [x] Full lifecycle in a real browser on Node and local workerd/D1; axe WCAG 2 A/AA; 360 px no overflow.
- [x] Negative controls: viewer/anonymous/cross-origin/other-editor writes refused; admin-only delete.
- [x] Local suites: unit 26, leaks 6, node 44, e2e 12, upgrade 12, workerd 35, e2e:workerd 12.
- [ ] Hosted CI green on the PR head, then on adopted `main` (maintainer merge required).
- [ ] Mount the official admin at `/studio`.
- [ ] Structured diagnostics, 1.1 auth tuning review, Node vs SC performance comparison.
- [ ] Authorized real deployment, deployed rollback, ≥ 14-day observation (maintainer-owned).
