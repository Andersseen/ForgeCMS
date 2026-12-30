# @forge-cms/demo-aesthetics — Lumea Aesthetics

A marketing site for a fictional skin & body clinic, built entirely on ForgeCMS. It exists to answer
one question the rest of the repo cannot: **what breaks when you build a real site with this?**

The answer is written up in [docs/DEMO-FINDINGS.md](../../docs/DEMO-FINDINGS.md). Every workaround in
this app is marked `FINDING n` in a comment pointing back to it. Spec:
[039](../../docs/specs/039-real-world-demo-app.md).

> **The app was built first with no changes to `packages/*`** — the point being that gaps stay
> visible as app-side workarounds instead of quietly disappearing into the CMS. Later specs fixed
> most findings. [Spec 071](../../docs/specs/071-0.7-consolidation-and-dogfood-refresh.md)
> (2026-09-28) re-dogfooded the app against ForgeCMS 0.7 and deleted every workaround current Forge
> replaces. What is left in here still marked `FINDING n` is either something the CMS still does
> not do, or a deliberate retention explained where it is marked (finding 4). The current status of
> every finding (closed / demo-only / intentional 1.0 limit / post-1.0) is the table at the top of
> DEMO-FINDINGS. Spec [094](../../docs/specs/094-v1-product-showcase-polish.md) (2026-10-14) polished
> the demo for the 1.0 candidate without touching any package.

## Run it

```bash
pnpm install && pnpm build          # packages must be built first (tsconfig maps to dist/)
pnpm dev:demo                       # http://127.0.0.1:5174
```

Sign in at `/login` (the clinic's own branded page; `/admin` redirects there when you are signed
out):

| Role               | Email                    | Password     |
| ------------------ | ------------------------ | ------------ |
| Admin              | `demo@lumea.clinic`      | `lumea-demo` |
| Editor (frontdesk) | `frontdesk@lumea.clinic` | `lumea-desk` |

Data lives in the in-memory adapters locally, so **it resets on every reload** — the seed
([`src/server/api/seed.ts`](src/server/api/seed.ts)) reruns automatically. With a D1 binding
(`env.DB`) it persists and the seed becomes a no-op.

## What to look at

| Path                          | Why it is interesting                                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `/`                           | Rendered from a `blocks` field, not a fixed template. Reorder the blocks in `/admin` and the page changes.            |
| `/?lang=es`                   | The **EN / ES switch**. The "From the clinic" notice is a localized collection read per locale (see below).           |
| `/services/:slug`             | Composite fields (`array` benefits/FAQs, `group` aftercare) plus relations and uploads.                               |
| `/booking`                    | The only public **write**. Allowed by the collection's own `access.create`, not by the route.                         |
| `/journal`                    | `drafts: true` in action — the unpublished post is invisible here and 404s by slug.                                   |
| `/admin`                      | `@forge-cms/admin`'s layout, cookie session and guard; custom navigation; content and staff pages are package routes. |
| `/admin/collections/bookings` | The booking inbox, including the request you just sent from `/booking`.                                               |
| `/admin/collections/notices`  | Edit one notice in English, switch the locale control, edit it in Spanish: the values stay separate.                  |
| `/admin/media`                | Uploads through the typed client (`uploadFile`) to R2.                                                                |
| `/admin/analytics`            | **Experimental** Forge Analytics. Real traffic, or an honest "not configured" / "no visits" state — never fake data.  |

## Localization (EN / ES)

`notices` is the demo's one localized collection (`locales: ['en', 'es']`, spec 094). Only top-level
`text` / `textarea` fields are localized (`title`, `message`, `linkLabel`); the slug, link target and draft
status are shared. It is a **new table**, so no deployed row is reinterpreted: an existing scalar value is
never read as a locale map. `GET /api/site/notices/:locale` (only `en` / `es`; anything else is 404) reads
through the Local API as an anonymous visitor, so a draft notice never appears in either language. The
language lives in the URL (`?lang=es`) and nowhere else, so it survives navigation and cannot leak between
requests. The rest of the site is deliberately English: this shows Forge localization, it is not an i18n
framework. Existing deployments get the two seed notices once, additively, by `ensureNotices` (it writes
only while the table is empty).

## How it is wired

```
src/server/api/collections.ts   12 collections: hooks, function-based access, drafts, blocks, uploads
src/server/api/runtime.ts       ForgeCmsRuntime<ServerEnv, DemoCollections>: the typed Local API
src/server/api/mappers.ts       typed CMS documents → the public view models in src/shared
src/server/api/seed.ts          realistic content, written through the Local API
src/server/routes/api/site/*    purpose-built endpoints — the Local API, no HTTP hop
src/server/routes/api/v1/*      the generic CRUD handlers from @forge-cms/runtime
src/app/pages/site/*            the public site
src/app/app.routes.ts           /admin: package content/users routes + clinic pages, all guarded
src/app/pages/admin/*           the clinic-specific admin pages (dashboard, media, settings, API)
src/tests/content-model.test.ts the content model driven through the typed Local API
```

The interesting file is [`src/server/routes/api/site/home.get.ts`](src/server/routes/api/site/home.get.ts):
five collections composed into one payload, with access control and draft rules applied, in one
server-side call each — the thing [ROADMAP.md](../../docs/ROADMAP.md)'s thesis is about.
[`src/server/api/service-detail.ts`](src/server/api/service-detail.ts) shows the query side:
`findOne` by slug and a database-side `containsValue` filter for "staff who perform this treatment".

Every site endpoint calls the Local API with `overrideAccess: false, user: null`, so the public site
is subject to exactly the rules an anonymous HTTP caller would hit rather than trusting itself.

**Why the public site does not call `CmsApiService` directly.** It could — the Angular client
expresses every query this site makes, and the admin uses it. But each public page needs several
collections at once. Composing them on the server means one request per page, the same access rules
as an anonymous visitor, and a small view model instead of raw documents (internal fields never leave
the server). That is the architecture this demo recommends, not a workaround.

## Conventions worth knowing

- **Tests live in `src/tests/`, not next to the code.** Nitro bundles everything under `src/server/**`
  into the worker, so a `*.test.ts` there drags `vitest` into the server bundle and the API crashes
  on the first request.
- The public pages are rendered on the server in the production build; `/admin` and `/login` are not.
  `SiteApiService` reads `/api/site/*` in process during a render (`server/middleware/site-read.ts`)
  and hands the values to the browser with the page. `pnpm dev` stays client-only, so check rendering
  with `pnpm build:demo && pnpm e2e:demo:ssr` (finding 2).
- Seeded images are static SVGs in `public/images`; uploads go through the storage adapter and are
  served back by `routes/api/media/[...key].get.ts`, a thin wrapper over the runtime's `handleFile`.
- `e2e/` gives each spec file its own write-throttle bucket (`e2e/visitor.ts`); otherwise a full
  local run trips the demo's own 12-writes-a-minute guard.

## Deployment

CI publishes this app to its own Cloudflare Pages project, `forge-cms-demo`, on every push to `main`
(the `deploy-demo` job in [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)). It reuses the
`CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` secrets `apps/www` already uses, and creates the
project on the first run. `apps/www`'s landing dialog links straight to it.

[`wrangler.toml`](wrangler.toml) binds a **D1 database** (`forge-cms-demo`) and an **R2 bucket**
(`forge-cms-demo-media`), both created once with:

```sh
pnpm exec wrangler d1 create forge-cms-demo
pnpm exec wrangler r2 bucket create forge-cms-demo-media
```

The binding **names** are what matter: `getServerRuntime` picks `D1DatabaseAdapter` only when
`env.DB` exists and `R2StorageAdapter` only when `env.BUCKET` does, and falls back to the in-memory
adapters otherwise — silently. A renamed binding therefore looks like a working deploy that forgets
everything between cold starts.

### Schema changes on the deployed demo

- **Fresh database:** `syncSchema()` creates every table on the first request. The seed then runs
  once, because it checks for an existing `site_settings` row.
- **Safe additive changes** (a new optional field, a new collection, a new index) are applied on the
  next cold start, in one transaction.
- **Anything else** — a removed or renamed field, a type change, a new required field on a table with
  rows — makes `syncSchema()` throw `SchemaDriftError` (since `0.8.0`). The Worker then answers 500 on every API route rather than serving a half-matching
  schema. Run `runtime.planSchema()` against the production D1 before deploying such a change; see
  [docs/SCHEMA-UPGRADES.md](../../docs/SCHEMA-UPGRADES.md).
- Such a change is applied with a reviewed migration (`runtime.runMigrations()`, spec 072), run from
  a deploy/maintenance script against a backed-up database, never at Worker startup.

That is also why clinic settings are still a one-row `site_settings` **collection** rather than a
global (finding 4). A global is a new `_global_site_settings` table: sync would create it safely, but
empty, while the edited settings stay in the old table. Moving that row is a data migration. The
mechanism exists since spec 072 (M02), but running it against the deployed D1 is a production
operation that needs a backup first, so it has not been done yet; the backup/restore runbook it needs
is [docs/BACKUP-RESTORE.md](../../docs/BACKUP-RESTORE.md) (M03, spec 073).

The production secret matters too: since spec 069, a build without an `AUTH_SECRET` of at least 32
bytes refuses to start.

## Running in public without going bankrupt

The demo publishes its own admin password, so anyone can write to it. Everything below lives in this app —
`getServerRuntime` is a deployment, not a CMS feature — and none of it is security: it is a spending limit.
Your own ForgeCMS project has none of these limits.

**Two explicit modes** (spec 098). `FORGE_PUBLIC_DEMO=1` is the **shared public demo** (set in
[`wrangler.toml`](wrangler.toml); the hosted Lumea). Unset is the **full demo**: local development, e2e and
any clone, where every dogfood operation works (create, delete, uploads, settings…). Never inferred from the
hostname or a missing secret.

**What a visitor can do in the shared demo:** sign in with the published account, browse every collection,
**edit and publish the localized Notices (EN / ES)** and see the public site change, send a booking, view
Analytics. **What is limited:** deleting, creating documents, uploading files (R2 is not written),
accounts, and editing services/staff/pages/settings. The admin says so up front
([`demo-notice.component.ts`](src/app/components/demo-notice.component.ts)); a refusal is a `403` with a
stable `data.code` (`demo_delete_disabled`, `demo_uploads_disabled`, …), exhaustion a `429`, an unavailable
budget a `503` — never a bare 500.

| Guardrail                                                                                                                       | Where                                                                                                     | What it stops                                                  |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Mutation **allowlist** (public mode): login/logout, bookings, notice updates, analytics beacons; everything else default-denied | [`demo-policy.ts`](src/server/api/demo-policy.ts) `decide()`                                              | Using the demo as a general database or object store           |
| **Global daily budget in D1** per class (`CONTENT_UPDATE`, `BOOKING_CREATE`), atomic, fail-closed, no IP stored                 | `demo-policy.ts` + migration `20261015_001_demo_budget`                                                   | Unbounded create→prune→create write volume across all isolates |
| Per-IP limiters per class (in memory, per isolate) + API read throttle                                                          | [`demo-limits.ts`](src/server/api/demo-limits.ts), [`demo-guard.ts`](src/server/middleware/demo-guard.ts) | A loop from one machine; scripts hammering admin reads         |
| Public bodies ≤ 16 KB with a declared length; uploads refused (full mode keeps ≤ 2 MB)                                          | same                                                                                                      | Oversized payloads; R2 filling up                              |
| `/api/auth/users` and signup refused                                                                                            | same                                                                                                      | Account spam, deleting the demo admin                          |
| Ceilings per collection, oldest **disposable** pruned; the seeded documents are never pruned                                    | [`demo-guards.ts`](src/server/api/demo-guards.ts)                                                         | Unbounded growth _and_ the seeded clinic being evicted         |
| Floors per collection                                                                                                           | same                                                                                                      | Emptying the treatment menu                                    |
| Public reads cached 60 s per isolate; `/api/status` does one memoised count                                                     | [`public-route.ts`](src/server/api/public-route.ts), `status.get.ts`                                      | The site and the health probe spending D1 reads                |

Every number is in [`demo-limits.ts`](src/server/api/demo-limits.ts) with the reasoning; none is a provider
price. Behind a budget outage or exhaustion the demo **fails closed** for edits/bookings and keeps serving
reads. `GET /api/demo-policy` shows the active mode and the remaining budget; the post-deploy check
(`scripts/verify-deployment.mjs demo`) proves the policy is live with an unauthenticated `DELETE` that must be
refused. Applying the budget migration to the remote D1 needs the maintainer — see
[`DEPLOYMENT-HEALTH.md`](../../docs/DEPLOYMENT-HEALTH.md).

**Optional owner follow-up (not done):** an application can only refuse a request after the Functions
runtime has started. Put the demo on a custom subdomain of a Cloudflare zone and add a zone rate-limiting
rule on `/api/*` write paths to reject abuse earlier. `*.pages.dev` has no such rule — do not assume one.

## Forge Analytics (experimental, spec 057)

This app is the dogfood target for [Forge Analytics](../../docs/specs/057-cloudflare-analytics-foundation.md)
— a privacy-minimizing, Cloudflare-first pageview analytics module. It is opt-in and does not affect
`apps/www` or `apps/tiny-project`.

- **Collection**: [`app.config.ts`](src/app/app.config.ts) adds `provideForgeAnalytics({ enabled:
true })`; a first-party tracker beacons `POST /api/analytics/collect` on load and on every SPA
  navigation (only the entry pageview includes `referrer` — it doesn't change across a session).
- **Storage**: the `ANALYTICS` binding in [`wrangler.toml`](wrangler.toml) writes to a Cloudflare
  Analytics Engine dataset. No binding → the collector silently no-ops (`NoopAnalyticsWriter`) instead
  of failing the public site.
- **Reading**: `/admin/analytics` (admin-only) reads `GET /api/analytics/summary`, which needs
  `CLOUDFLARE_ACCOUNT_ID`/`CLOUDFLARE_ANALYTICS_TOKEN` — copy
  [`.dev.vars.example`](.dev.vars.example) to `.dev.vars` to test it locally, or set them as Pages
  secrets in production. Missing either one renders a "not configured" state, not an error.
- No unique visitors, cookies, or persistent identifiers — see the spec for the exact fields collected
  and deliberately not collected.

## Tests

- `pnpm test:demo` — the content model through the typed Local API: access, drafts, hooks, the
  service-detail queries (`findOne`/`containsValue`), typed-registry compile checks and the demo
  limits.
- `node --test scripts/agent-dogfood.test.mjs` — the experimental **Agent Kit as development tooling**:
  the local read-only MCP server is pointed at this project and must detect Forge, Angular, Analog,
  Vite, the Cloudflare D1/R2 profile, the admin, localization and the Analytics wiring with no doctor
  error. No LLM, no network. `@forge-cms/agent` is never a dependency of this app.
- `pnpm e2e:demo` (Playwright, dev server) covers:
  - the public journeys: home, treatment detail, journal and a post, a booking that lands in the
    staff inbox, and a not-found treatment;
  - auth: the guard redirect with `returnUrl`, the cookie session, and logout that really signs out;
  - content: create a draft treatment in the package editor, publish it from the list, see it on the
    site;
  - media: upload and serve a file;
  - localization: the EN / ES switch reads real per-locale content and never shows the draft notice;
  - the admin at phone width;
  - signup.
- `pnpm e2e:demo:public` (Playwright against the same dev server with `FORGE_PUBLIC_DEMO=1`, port 5175)
  covers the shared-demo profile: the policy endpoint, sign-in and the up-front notice, EN/ES notice
  edit → public site, every refused mutation with its code, an oversized body, and the booking budget
  failing closed while reads keep working. No Cloudflare account is needed.

## Still worked around here

These are real gaps, each marked `FINDING n` in the code (details in
[DEMO-FINDINGS](../../docs/DEMO-FINDINGS.md)):

- `site_settings` as a collection (4 — retained on purpose; moving the deployed row is a backed-up production operation);
- no email on booking (6);
- richtext flattened to paragraphs, no renderer (7);
- `blocks` rows cast at the render site (16);
- no hook access to the CMS, hence `runtime-ref.ts` (23);
- `date` typed as `Date` but written and read as strings (24);
- money as `number`, zone-less appointment times (3);
- copied auth route files (11);
- reading the site's own API during a render needs a small middleware (2).

## Not included

Browser automation for the analytics tracker/dashboard specifically — `e2e/` does not drive a real
pageview through `/api/analytics/collect` end-to-end (see spec 057's Test plan: that needs a real
Analytics Engine dataset, not something CI can provision).
