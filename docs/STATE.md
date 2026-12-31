# STATE — Current implementation status

> **Last updated: 2026-12-31 (spec 132 — the first administrator of forgecms.dev, branch `claude/forge-web-first-admin`).** The production database had no users, so nobody could sign in. Two secrets, `FORGE_ADMIN_EMAIL` and `FORGE_ADMIN_PASSWORD`, create one administrator while there are none. No `packages/*` change.
>
> _Previous updates (history kept as written):_
>
> **2026-12-31 (spec 131 — forgecms.dev counts its visits with Forge Analytics, branch `claude/forge-web-own-analytics`).** Umami is gone from `apps/www`. Counting still needs a yes, whoever accepted Umami is asked again, and the privacy notice states what is stored and for how long. `/admin/analytics` needs two Cloudflare secrets before it shows figures.
> No `packages/*` change. 1.14.1 was released to npm on the same day. **Not verified:** the hosted dataset, until the first deploy.
>
> _Previous updates (history kept as written):_
>
> **2026-12-30 (spec 130 — a shorter home page with the real product, same branch).** The drawn panels are gone: every picture and the video come from a running admin (`pnpm --filter @forge-cms/www capture:stills` and `capture:video`). The home page has six sections (a seventh, who is behind the project, waits for the maintainer's text and photo) and its code has two switches that change the admin's screenshot. Packages, Agent Kit, Analytics and the roadmap have their own pages in the three languages.
>
> _Previous updates (history kept as written):_
>
> **2026-12-30 (spec 129 — the website after the second audit, branch `claude/forge-web-second-wave`).** `apps/www` reads its version from `packages/core/package.json` and its build fails without notes for the current minor; docs search, the Angular guide in Spanish, working section links, 12 px minimum and AA contrast checked with axe, a one-line analytics
> notice on phones, and a check of the commands on `forgecms.dev` after each deploy. The clinic demo renders its public pages on the server (`pnpm e2e:demo:ssr`). `i18n:pull` no longer stops a deploy because Glossa lacks a new key. No `packages/*` change.
>
> **2026-12-30 (spec 128 — the editor's dead ends, branch `claude/forge-1-14-1-fixes`, 1.14.1 candidate; nothing published).** From the second audit: an undeclared `locale` is a `400`; an upload collection needs its file over HTTP and in **New**; the generic list of an auth-managed collection is read-only and links to Users;
> alternative text is asked for; a row's title opens the document. The Angular quickstart mounts Media and Users, and its browser journey uploads an image and creates a second user. The daily quickstart job had never followed the Angular page: its runner is now pinned to `ubuntu-24.04`.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-24 (CI: version pull requests pass the changeset check, branch `claude/forge-ci-version-pr-changeset`).** `check-changesets.mjs` accepts a generated stable "Version Packages" pull request, decided by content: it consumes changesets, moves the whole family one release step and changes only versions and changelogs.
> GitHub still holds the workflows of a bot pull request until a maintainer approves them. No `packages/*` change.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-24 (spec 127 — serve requests without inspecting the schema, branch `claude/forge-1-14-register-without-sync`, 1.14 candidate; nothing merged or published).** Optional `registerCollections()` on `DatabaseAdapter` and `AuthAdapter`; `ForgeCmsRuntime.init()` calls both,
> so a Worker whose tables exist needs no `syncSchema()` per start. `syncSchema()` is unchanged and stays the only drift check. The bundled apps still sync at startup. **Not verified:** hosted D1 (local workerd only).
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-23 (specs 122 to 125 — a new user reaches a usable admin, 1.13 candidate: 1.12.0 was published while this was in progress; four pull requests, nothing merged or published).**
> **122** (`claude/forge-1-12-admin-styles`): `@forge-cms/admin/styles.css`, compiled and limited to elements of the admin; no Tailwind needed. **123** (`claude/forge-1-12-api-defaults`): HTTP lists without `limit` answer 50 documents (behaviour change), `limit=0` is the same on every
> adapter, the router takes `upload` and serves files, `_storageKey` never leaves the server. **124** (`claude/forge-1-12-quickstarts`): the Angular quickstart targets Analog 3 / Angular 22 / Vite 8 with one route, the server one compiles with TypeScript 7, `quickstart-latest.yml` follows both daily with `@latest`,
> and there is one recommended entry. **125** (`claude/forge-1-12-coherence`): the default sidebar links only mounted routes, `versions.autosave` warns that it does nothing, public texts lose spec numbers and the deployment hostname. Drafts beside the published version are only designed (spec 126, for 2.0).
> **Not verified:** hosted Cloudflare, `scripts/staging/journey.mjs` after its `_storageKey` change, the daily job on GitHub, and `consumers/strata-editorial`, which can load the stylesheet only once it is published. Gate results are in each pull request.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-23 (spec 121 — structured content, localization and exact decimals, branch `feat/forge-1-12-structured-content-localization`, 1.12 candidate; nothing published).** Branched from `main` `b667e00` (1.11.1).
> **Added (additive, no migration):** literal `blocks` are a union by `blockType` with `UnknownBlock` for stored rows whose block is gone; `localized` on top-level `richtext` and on `text`/`textarea` inside a `group`, with locale writes that merge; `defineField.decimal` (exact strings, equality queries only); admin inputs, previews and comparison for all three in English and Spanish; client `locale` for globals, previews and `documentResource`; `runStructuredContentContractTests`, run on InMemory, libSQL and local D1.
> **Still refused:** relations and uploads inside composites; localized fields inside `array`/`blocks`; ordering, `contains` and sort on decimals. **V2-06 is not complete**; see docs/roadmap/v2/MILESTONES.md. **Not verified:** hosted Cloudflare (local workerd only) and human screen-reader tests. Gate results are in the pull request.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-22 (spec 120 — security, reliability and production hardening, branch `fix/security-hardening-1.11.1`, 1.11.1 candidate; nothing pushed, merged or published).**
> Audit of 1.11.0 (`61fbf64`). **Fixed, each with a regression test that fails on 1.11.0:** nested field access (group/array/blocks, globals, relations, versions); version history confidentiality; `access.create`
> queries enforced on the final document; first-administrator bootstrap in every guide, example and fixture through `handleBootstrapAdmin`, and public signup kept closed until it has happened when the router has both;
> one query semantics on InMemory, libSQL and D1 with typed `400`s; localized titles in the admin; Analytics link only for administrators. Regression suites: `access-hardening.test.ts` (InMemory + libSQL),
> `packages/cloudflare/test/workers/access-hardening.test.ts` (local D1), the shared query contract suite, demo and tiny-project browser tests. **Known and documented, not changed:** an `access.update` query is
> checked against the stored document only; `null` sorts last on InMemory but first (ascending) on SQLite. **Gates (local, Node 22):** lint, typecheck, unit tests, build, format, `check:api`, `docs:verify`, `docs:verify:consumers`, `test:cloudflare`/`libsql`/`s3`/`upgrade`/`coverage`/`performance`, the `www`, demo and tiny-project browser suites (Chromium) and `release:certify` (**CERTIFIED** on `9f93953`) pass. Not every browser run passed first time: demo and tiny-project each had failures on a machine short of memory, and one tiny-project failure (a missing row in the users list) is unexplained; it did not recur in five later full runs. On Node 24 `upload-security.test.ts` reports an unhandled rejection, also on `61fbf64`. **Not verified:** real Cloudflare D1/R2 (local workerd only) and human screen-reader tests; `test:stability` was not run.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-22 (pull request previews, branch `ci/pr-previews`).** `preview.yml` deploys `apps/www` for each same-repository pull request to `https://pr-<number>.forge-cms.pages.dev`; `[env.preview]` in `wrangler.toml` keeps previews off the production D1 (in-memory data). No `packages/*` change. See docs/DEPLOYMENT-HEALTH.md.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-22 (CI: npm approval only for a new version, branch `ci/npm-approval-only-on-release`).** `ci.yml` splits the release into `release-plan` (version PR and decision, no approval) and `release` (publishes, behind `npm-release`, skipped when no version changed). No `packages/*` change. See the 2026-12-22 amendment in docs/specs/108.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-20 (spec 119 — rich-text and media authoring, branch `feat/forge-1-11-richtext-media-authoring`, 1.11 candidate, nothing published).**
> **Release boundary:** `main` = `3a85b1e` (1.10 implementation #151 and Version Packages #152 merged). During this work npm `latest` was first **1.9.0** (1.10.0 unpublished, so nothing was merged); re-checked on 2026-12-20, `latest` is now **1.10.0** on all twelve packages. `origin/main` had not moved, the branch already contains it, and the only pending changeset is this one (minor, fixed group), so no reconciliation was needed. 1.11.0 is not published; merging and publishing need the maintainer's approval. **Added (additive, no migration, stored format unchanged):** core `forge-richtext-1` profile helpers, link policy `checkRichTextHref`, render model, iterative `isRichTextContent` (a 100 000-deep tree no longer overflows), `richtext({ media: { collection } })` (runtime refuses a non-upload collection at startup); angular copies of the helpers (byte-identical, parity- and behaviour-tested) and `<forge-rich-text>` (no `innerHTML`); admin ProseMirror editor (lazy chunks), link and image panels, safe paste, protected blocks for unknown content, JSON view, preview rendering; testing `RICHTEXT_FIXTURES`. **Verified locally:** unit/rendered tests; every fixture round-trips byte-for-byte (create, Local API, REST, preview, update, versions, restore) on InMemory, libSQL, local D1 + R2 in workerd; image references across an S3 (Garage) restart; keyboard journey on Chromium and Firefox with axe (WCAG 2 A/AA) on two editor states (link panel with an error, editor with content; default viewport, light), a no-overflow check at 390/768/1440/1920, and screenshots at those widths in light and dark (`apps/tiny-project`); styled screenshots checked in `apps/www` (temporary local field, not committed) — which caught and fixed squeezed toolbar glyphs; bundle vs `main`: initial JS +9 B, list route chunk smaller, editor 30.8 KB and engine 231.7 KB lazy, total-JS budgets re-baselined with evidence and both chunks hard-gated (spec 089 procedure). **Gates (local, first attempts recorded in spec 119 and the PR):** format, lint, typecheck, tests, `check:api`, `docs:verify`, `audit:published`, `test:cloudflare`/`libsql`/`s3`/`upgrade`/`coverage`/`performance`, `test:stability --profile ci`, all five e2e suites and `release:certify` (**CERTIFIED** on `5695cad`) pass; a disposable Estética PM clone (`43c4a34`) typechecks, tests and builds with the packed candidate as with its locked 1.3.0. **Regression recorded:** the `apps/www` production build peaks 3.5 % higher than on `main` and no longer fits V8's default 2,240 MB heap on a 9.9 GB host (builds with `--max-old-space-size=4096`; script unchanged). **Not verified:** WebKit (cannot start on this Linux host), a human screen-reader pass, the Estética PM consumer's own e2e, the 1.8/1.9 admin browser-journey gaps (V2-03/V2-04 stay Planned). V2-05 stays Planned (partial). See docs/specs/119.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-20 (spec 118 — advanced editorial authoring, branch `feat/forge-1-10-advanced-authoring`, 1.10 candidate, WIP, nothing published, no PR yet).**
> **Release boundary:** `main` = `3f1ed13` (1.9 implementation and Version Packages #150 merged); npm `latest` is still **1.8.0**, so 1.9.0 is unpublished and this branch must not merge before it is. **Implemented and unit-tested (additive, opt-in):** `admin.visibleWhen` (`eq`/`ne`/`in`/`isSet`, sibling scope in collection/group/array row/block, validated at `defineCollection`/`defineGlobal`; presentation only — hidden values are kept and submitted, server validation/access unchanged); relation chips get an **Open** link (new tab, real mount path, "Unavailable document" when the batched lookup omits an id); `forgeAdminContentRoutes({ preview })` editor Preview of unsaved values via the existing preview endpoint (latest-wins, abortable, text-only rendering, optional per-collection renderer via `FORGE_ADMIN_PREVIEW`); history and preview are `@defer` chunks (size effect **not yet measured**).
> **Not done yet:** full quality gate on this branch, spec 118 document, REFERENCE/ADMIN-PLATFORM/LIMITATIONS/MATRICES docs, API baseline update, performance before/after, browser/packed-consumer/Cloudflare/Estética PM certification, accessibility screenshots. V2-03 and V2-04 are therefore **not** marked shipped.
>
> **Last updated: 2026-12-21 (official website refresh for 1.11, branch `feat/www-1-11-refresh`).** `apps/www` and the roadmap inventory only (no `packages/*`, no changeset). The site states 1.11.0; the landing hero is sized from the viewport height so the fire always ends on the fold (above the analytics choice while it is open); the roadmap inventory gains the status **Available** plus `releases`/`delivered` (V2-01 Shipped, V2-02…05 Available, V2-06 Next); new docs pages `whats-new`, `rich-text`, `editorial-workspace`. Public pages now share one shell (`public-shell.component.ts`), so the header stays mounted between routes, with view transitions (`page-transitions.ts`); docs articles load through `docs-content.ts` because Analog 2.x's `injectContent` never closes its pending task in the browser, which left heading links and scroll restoration dead on docs pages. **Before deploying:** 1.11.0 must be npm `latest`, and the en/es/uk catalogs of this branch must be published in Glossa, because the deploy refuses a key set that differs from `contract.generated.ts`.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-19 (spec 117 — editorial workspace and recovery, branch `feat/forge-1-9-editorial-workspace`, 1.9 candidate, nothing published).**
> **Release boundary:** `main` = `c057fa4` (1.8 implementation merged); npm `latest` is **1.7.0**; the 1.8.0 Version Packages PR is open, so this branch must not merge until 1.8.0 is published. **Added (all additive):** URL-addressable list state, schema-aware server-side filters, opt-in host columns plus a local column chooser, browser-local saved views, bounded permission-aware bulk publish/unpublish, and document history with comparison and a revision-guarded restore in `@forge-cms/admin`; `CmsApiService` version methods; an optional `Forge-Expected-Updated-At` precondition on restore; `versions: true` in collection descriptions; `runEditorialQueryContractTests`. **Fixed:** with access enforced, a `where`/`sort` on a field the caller cannot read was an oracle for hidden values and is now refused (`INVALID_QUERY`). **Verified locally:** unit and rendered tests; a 300-document contract on InMemory, libSQL and local D1 (workerd); Playwright on Chromium and Firefox; axe (WCAG 2 A/AA) and a no-overflow check at 390/768/1440/1920 on Chromium. **Not verified:** WebKit, packed consumers, the 1.8 Media/API-key/Settings pages in a browser or consumer (V2-03 stays Planned), screenshots, performance numbers. See docs/ADMIN-PLATFORM.md and docs/specs/117.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-18 (spec 116 — media library, API-key administration and settings, branch `feat/forge-1-8-admin-platform`, 1.8 candidate, nothing published; PR #146).** Branch merged with `main` `4bb9555` (PR #145, the 1.7 dashboard, merged; **1.7.0 not yet published** — npm `latest` is **1.6.0**). Added (all additive, opt-in): runtime `routes.apiKeys` (`/auth/api-keys` list/create/get/revoke, optional delete; admin-only, CSRF, bounded, host-approved scopes, whitelisted projections, secret only in the create response) and `GET /v1/globals`; angular client methods; admin lazy `forgeAdminMediaRoutes`, `forgeAdminApiKeyRoutes`, `forgeAdminSettingsRoutes`, `forgeAdminPlatformNav`, en/es. Tested: runtime handler suite (9), admin component suites (24), existing suites green. **Not done / not verified:** packed-consumer qualification (Node+libSQL+S3, Cloudflare D1/R2, Analog 3, minimal consumer, Estética PM checkout), browser E2E and screenshots, axe, performance/bundle measurement, coverage/stability gates beyond lint/typecheck/test/build, hosted CI; the layout's automatic navigation now also shows Media / API keys / Settings when their default-path routes are mounted (`mountedAdminDestinations`), unit-tested only, not browser-verified; globals have no optimistic concurrency. V2-03 stays **not shipped**. See [ADMIN-PLATFORM.md](ADMIN-PLATFORM.md).
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-18 (spec 115 — Volt UI 1.6 adoption and the reusable admin dashboard, branch `feat/forge-1-7-volt-admin-platform`, 1.7 candidate, nothing published).**
> **Release boundary:** `main` = `cab4787` (1.6 implementation merged), npm `latest` is still **1.5.0** and the 1.6.0 Version Packages PR (#144) is open, so this branch must not merge until 1.6.0 is published. **Added (additive):** `forgeAdminDashboardRoutes()` / `ForgeAdminDashboardComponent` / `loadDashboardSummary` — counts come only from `listDocuments(..., { limit: 1, status? }).meta.totalDocs`, an unloadable count shows "Unavailable" (not 0) and withholds totals, no health/storage/activity figures; the default navigation adds Dashboard and Analytics only when their routes are mounted under the layout (`mountedAdminDestinations`; explicit `nav` untouched, unchanged when nothing optional is mounted). `apps/www` now uses the reusable dashboard and drops its fabricated metrics, inert Media/API/Settings controls and GraphQL/Webhook claims. Volt UI 1.6.0 in all first-party apps and the admin dev build; peer stays `^1.0.1`; new `admin-22-volt-1.6` compat tuple. **Verified locally:** build, lint, typecheck, format, `check:api`, `docs:verify`, new unit/rendered tests; `pnpm test` had two first-attempt timeouts under load (`runtime/machine-auth-integration`, `demo-aesthetics/client-site-scenario`) that pass alone in under a second. **Browser:** `e2e:tiny-project` 27 passed; `e2e:www` first run 84 passed / 4 failed — three admin sign-in timeouts under load (pass alone) and one real Volt 1.6 change: a single-select `volt-toggle-group` is now `role="radiogroup"` (was `group`), so `landing.spec.ts` queries `radiogroup` (the checked-radio assertions are unchanged); the landing specs then pass. **Not verified / not done:** `release:compat` (the harness cannot run here: its temp project hits `ERR_PNPM_IGNORED_BUILDS` under a newer local pnpm, also for the pre-existing `admin-22-min` tuple, and `@angular/build@22.3.4` is not in the registry), `certify`/SSR/Cloudflare/S3/upgrade/performance/stability, Playwright a11y on Firefox/WebKit, before/after screenshots and bundle comparison, the `estetica-pm` consumer, Glossa for public strings (none changed). V2-03 stays **Planned**; remaining: Media Library, API keys, enforced settings, recent activity with real timestamps, URL-addressable draft filter, review workflow.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-17 (spec 114 — developer adoption and admin completion, branch `feat/forge-1-6-adoption-admin-completion`, 1.6 candidate, nothing published).**
> **Published truth:** npm `latest` is **1.5.0** on all twelve packages (verified 2026-12-17), GitHub release `v1.5.0`; 1.4.0 was versioned but never published and is not backfilled. **What 1.5.0 did not contain** (and this
> branch adds, all additive): the rest of the admin catalogue (list, editor, users, pickers, rich text, request errors, sign-up, status filter, and Spanish text for server validation codes via
> `AdminMessages.fieldError`), `ForgeAdminConfig.editor.width: 'wide'`, a fix for server field errors that stayed on the old row index after Move up/down/Remove, denser compact rows (actions on the field line from
> `sm`), `resolveCloudflareEnv` and an env-aware `routes.bootstrap.secret` in `@forge-cms/runtime/h3`, the `release:ssr:analog3` stage and `docs/ANALOG-CLOUDFLARE.md`.
> **Certified (local, packed tarballs):** Angular 22.3.3 + Analog 3.2.0 (`vite-plugin-nitro` → Nitro 2/`nitropack`, H3 1.15.11) + Vite 8.4.4 + Wrangler 4.175.0 on local workerd + local D1: API routes, auth, CSRF,
> revisions, size limit, disabled endpoints, first-admin bootstrap, cold-start SSR. **Cold-start finding:** an internal Analog page-server load has no `event.context.cloudflare` (context keys `_nitro, matchedRoute, nitro,
params`) while `globalThis.__env__` is populated; `resolveCloudflareEnv` covers it. **Browser-verified** (Playwright, Chromium): wide editor at 390/768/1440/1920px (no horizontal overflow, Save/Cancel in viewport,
> Escape, focus trap), eleven-row compact pricing array (edit, keyboard reorder, error follows the row, save, reload), Spanish journey with axe WCAG 2 A/AA on login, list, editor, users and a no-English-leak
> check. **Real consumer (disposable clone of `estetica-pm` `43c4a34`, Node 24, pnpm 10.11):** strict typecheck, Analog production build with prerender and its 18 unit tests pass with published `1.5.0` and with the packed
> candidate; its 14 `routes/api` files + `http.ts` (~300 lines) are replaceable by one route. **Not verified / not done:** the consumer's own e2e and D1 reads (no fake data set up), Nitro 3/H3 2, a remote Cloudflare
> deployment, aborted request bodies inside workerd, onboarding time (V2-02 stays **Planned**, nothing timed), the analytics screen stays English, Angular 21 qualification of the new admin behaviour beyond the
> existing unit/compat gates, and the Glossa `roadmap.status.Shipped` key (V2-01 stays **Next**; needs authorized Glossa access). Next: add the Glossa status keys, then measure onboarding time with an independent developer.
>
> _Previous updates (history kept as written):_

> **Last updated: 2026-12-17 (spec 113 completion slice, branch `feat/forge-1-5-completion`, PR to `main` not yet opened).** **Correction to the entry below:** PR #141 was merged into `main` (`072d8f6`, hosted CI green) before this slice; Version Packages PR #142 (1.5.0) is open and must not be merged until the maintainer decides; npm still serves **1.3.0**, 1.4.0 is unpublished. This slice (additive; extends the existing `forge-1-5-admin-editorial` changeset): the admin catalogue (`en`/`es`) now also covers the collection list (columns, status, sorting, pagination, actions), the document editor and form (title, save/cancel, conflict, session and read-only messages, leave/discard dialogs), the users workspace (roles, hints, errors), the relation and upload pickers, the rich-text editor and request errors (`describeAdminError(error, catalogue?)`, English default). `ForgeAdminConfig.editor.width: 'default' | 'wide'` widens the create/edit dialog (route data; `ForgeCollectionFormComponent` `width`/`heading` inputs). Admin unit tests pass (277); not browser-verified at 390/768/1440px. **Still not done:** analytics dashboard stays English; Spanish/English E2E journeys; compact-array validation with the Estética PM pricing schema; Analog 3/Nitro 2/workerd H3 certification; SSR cold-start investigation; quickstart migration; Estética PM isolated run; V2-02 onboarding timing; the flaky `public-surface` `networkidle` test on `main`. V2-02/03/04 unchanged.

> _Previous update:_

> **Last updated: 2026-12-16 (spec 113 — developer onboarding and editorial UX, branch `feat/forge-1-5-developer-editorial-ux`, no PR opened from this environment; minor changeset `forge-1-5-server-foundations`, nothing published).** Release boundary: npm serves **1.3.0** for every package; **1.4.0 is versioned on `main` (`deb579c`) but not on npm**, so this branch must not merge until 1.4.0 is published or the maintainer decides otherwise. Implemented (all additive): optional `adapters.storage` for text-only configs (`AdapterSetInput`, fail-loud `NO_STORAGE`, uploads without storage refused at construction); `AuthAdapter.bootstrapAdmin` + `handleBootstrapAdmin` (installation secret, 409 once initialised, one winner among concurrent requests, no cookie unless `startSession`); `handleListUsers/CreateUser/UpdateUser/DeleteUser`; `createForgeRouter` and `@forge-cms/runtime/h3` `createForgeHandler` (users, bootstrap, signup, login-code and versions routes off unless enabled); admin: unified typed messages `en`/`es` (`ForgeAdminI18n`, `ForgeAdminConfig.locale/messages`) covering the shell, navigation, array/blocks controls, the Content home, the workspace headings/search/filter, the error state and the confirm dialog, `brand` (initial/image, sidebar), accessible Move up/down for arrays and blocks with stable row identity, opt-in `admin: { layout: 'compact' }` for scalar-row arrays. **Website version truth:** `apps/www` `CURRENT_FORGE_VERSION` and the README now show the registry-verified **1.3.0** (they said 1.0.0). **Not done:** the remaining admin screens (collection list columns/pagination, document editor, collection form, users workspace, relation/upload pickers, rich text) still use hard-coded English; wide editor presentation; Nitro/Analog 3 and workerd consumer tests (the h3 adapter is tested on a real Node HTTP server with h3 1.15 only); SSR cold-start investigation; packed-consumer qualification and the Estética PM fixture run; onboarding timing; docs/quickstart migration; hosted CI (no `gh` here). Milestones V2-02/03/04 stay unchanged.

> _Previous update:_

> **Last updated: 2026-12-16 (spec 112 — opt-in sign-in with a one-time code by email, branch `feat/login-code-email`; one minor changeset across core/auth/runtime/angular/admin, nothing published, not tagged).** `UsersCollectionAuthAdapter({ loginCode })` adds `requestLoginCode`/`verifyLoginCode` (six-digit CSPRNG codes stored as an `AUTH_SECRET`-keyed HMAC bound to the user, one pending code per user in `_forge_login_codes`, single use, expiry, attempt limit; same session as password login); core owns the `EmailSender` contract and a default email; runtime adds `handleLoginCodeRequest`/`handleLoginCodeVerify` and `DatabaseAuthThrottle` budgets for the two new actions; angular and admin gain the client methods and a "Sign in with a code" screen (en/es). Default off: no table, route or UI changes without the option. Example: `docs/examples/cloudflare-login-code`. **Not done:** `CompositeAuthAdapter` does not forward the new members; no provider adapters (host-owned by design); real-provider delivery is untested.

> _Previous update:_

> **Last updated: 2026-12-09 (CI fix, branch `fix/ci-d1-throttle-concurrent-flake`, PR #136; empty changeset, test-only).** `Stability · packed-and-profiles` failed on `main` (`bbb54ed`): the D1 test "concurrent attempts on D1 never exceed the budget" admitted 7 of 12 instead of 4. **Root cause = test bug:** its `clientKey` evaluated `Date.now()` per request, so a burst straddling a millisecond split across buckets; the key is now computed once. `DatabaseAuthThrottle` itself is unchanged. **Release state (corrects the entry below):** the 1.2.0 publish job _did_ run on `main` (`9ebca3a`) and failed with npm `E404` on `PUT` for every package — `NPM_TOKEN` is expired or lacks publish rights on the `forge-cms` scope; npm still serves 1.1.0. **Pending (maintainer):** rotate `NPM_TOKEN` in the `npm-release` environment (or set up trusted publishing), then re-run the release job.

> _Previous update:_

> **Last updated: 2026-12-08 (spec 111 — editorial safety and production hardening, branch `feat/forge-editorial-production-hardening`; runtime/angular/admin minor + agent patch changesets, nothing published).** Stale edits are refused end to end: `Forge-Expected-Updated-At` on `PUT` (`handleUpdate`), `expectedUpdatedAt` in `@forge-cms/angular` (`updateDocument`, `setDocumentStatus`, `isRevisionConflict`), and the official admin keeps typed text, announces the conflict and reloads only after confirmation. Every first-party host passes the conservative upload preset. `@forge-cms/agent` uses `zod` 4 (published closure: no high or critical advisory, nothing accepted). Editorial consumer (still published 1.1.0): executed operational rehearsal (`qualify:operations`), one-journey performance comparison (`qualify:performance`), class-only logging of escaped exceptions. Per-finding state and what is **not** done: [AUDIT-1.3.md](AUDIT-1.3.md). **Release state:** 1.2.0 is versioned on `main` (`8cb1574`) but **not published**: its `main` run failed on a flaky e2e test (fixed on this branch), so the publish job never ran. **Pending (maintainer):** publish 1.2.0 before this branch merges; `NPM_TOKEN` scope or trusted publishing; Glossa `roadmap.status.Shipped`; an editorial host and observation.

> _Previous update:_

> **Last updated: 2026-12-04 (spec 110 — security and editorial reliability, branch `feat/forge-1-2-security-editorial-reliability`; one minor changeset, 1.2.0 not published).** Runtime: bounded upload bodies, signature check, sandboxed delivery, `UPLOAD_PRESETS`, redacted hook errors, `update({ expectedUpdatedAt })`. Editorial consumer (still published 1.1.0): search/pagination in the query, stale saves refused, throttle qualified on D1. Dependencies updated in range, published-closure audit gate, `engines.pnpm` <11, packed Angular 22 journey on Node gated. Per-finding state and what is **not** done: [AUDIT-1.2.md](AUDIT-1.2.md). **Pending (maintainer):** `NPM_TOKEN` scope/trusted publishing, Glossa `roadmap.status.Shipped`, deployment and observation. **Next:** review and merge, then the Version Packages decision.

> _Previous update:_

> **Last updated: 2026-12-04 (spec 109 — Strata editorial production readiness, branch `feat/strata-editorial-production-readiness`, PR #131, since merged as `7611e8c`; hosted CI and consumer push runs green).** PR #130 is merged (`067154e`, consumer CI push run green). This follow-up changes only `consumers/strata-editorial`, its workflow and docs (no `packages/*`, no changeset): official admin at `/studio`, explicit password hashing, durable login throttle, sign out everywhere, privacy-safe diagnostics, first-admin provisioning, release/rollback tooling with retained assets, read-only probe. Local consumer lanes pass (see consumers/strata-editorial/STRATA-EVIDENCE.md). **Not run:** deployment, deployed rollback, observation, performance comparison, real Caddy/TLS. **Next:** merge, green push run on `main`, then an authorized isolated host deployed to the `production-editorial` environment.

> **Last updated: 2026-12-02 (spec 109 — Strata RC adoption + usable editorial app, branch `feat/strata-editorial-production-adoption`, PR pending).** `consumers/strata-editorial` (isolated workspace, no `packages/*` change, no changeset) now resolves the published Strata `1.0.0-rc.0` tuple and `@forge-cms/*` 1.1.0 on the RC framework tuple (Angular 22.2.7, Analog 2.9.7, Nitro 2.13.6, Vite 8.3.8, Wrangler 4.161.0, Playwright 1.65.0). S-1 (trusted `publicOrigin` from `EDITORIAL_PUBLIC_ORIGIN`, fail-closed when unset, build-time constant on Cloudflare) and S-2 (typed controller factory) are migrated with regression tests. New: protected workspace + typed-form editor, create/edit/delete endpoints over the Local API (`overrideAccess: false`, admin-only delete), `deploy/` (systemd, Caddy, env example), `strata-editorial-rollback.yml` (rehearsal classification only). **Locally verified only:** unit 26, leaks 6, Node 44, Chromium 12 (axe A/AA), upgrade 12, local workerd/D1 35 + 12. **Not done:** admin mount at `/studio` (peers resolve), hosted CI on the adopted revision, any deployment, the ≥ 14-day observation (≥ 7 on Node), structured diagnostics, performance comparison. **Next:** maintainer review/merge, then hosted CI on `main`, then an authorized isolated host (see consumers/strata-editorial/STRATA-EVIDENCE.md).

> _Previous update:_
>
> **2026-11-17 (spec 108 settings applied + lumen-icons 0.3.1; 1.1.0 single PR #127).** After maintainer confirmation:
>
> - The `Protect main` ruleset is **active**: PR-only, the 8 CI checks required (strict), no deletion or force-push, admin bypass only through a PR for the Version Packages PR.
> - The `npm-release` environment requires the maintainer's approval and allows `main` only. `release`, `publish-rc` and `finalize-rc` run in it.
> - `production` and `production-demo` are `main` only.
> - Evidence: spec 108 § Applied, and the dossier.
> - lumen-icons 0.3.1 (Angular ^21 || ^22) is published. The temporary peer exception is removed; compat 7/7 and the admin journeys pass on 21 and 22 with it.
>
> V2-01 work is complete in #127 (MILESTONES.md links the evidence). Its canonical status stays "Next" until 1.1.0 is published and a `status.Shipped` label exists in the Glossa catalogs.
>
> **Pending (maintainer):**
>
> - Move `NPM_TOKEN` into `npm-release`, or use npm trusted publishing.
> - Add the Glossa `roadmap.status.Shipped` key (en/es/uk), then flip V2-01 to Shipped and V2-02 to Next. `verify-v2-roadmap.mjs` must allow Shipped before Next.
> - Merge #127, then approve the Version Packages run that publishes 1.1.0.

> _Previous update:_

> **Last updated: 2026-11-17 (spec 108 — release governance; 1.1.0 single PR #127).** **1.0 closeout verified:** a clean build of `82e4cdb` packs 12/12 content-identical to npm `@forge-cms/*@1.0.0`; SLSA provenance names `82e4cdb` / `main` / `ci.yml` for all twelve; `npm audit signatures` 148/148; dist-tags correct; `registry:consumers --version 1.0.0` (server, angular, ssr, agent) passed. `ssr-journey` was not run locally (no Docker). L03 is now RELEASED and verified (dossier). **1.1 security review:** no critical/high/medium finding (dossier). **GitHub settings NOT applied:** the exact ruleset (`Protect main` active, 8 required checks, PR-only admin bypass for the Version Packages PR), protected `npm-release` environment (maintainer reviewer, `main` only, `NPM_TOKEN` scoped to it, or npm trusted publishing) and `production*` branch policies are written in spec 108 and await maintainer confirmation. **Next:** confirm and apply spec 108's settings; V2-01 is then complete (mark it done in the roadmap).

> _Previous update:_

> **Last updated: 2026-11-17 (spec 107 — session revocation policy; 1.1.0 single PR #127).** Optional `AuthAdapter.revokeSessions(userId)`, implemented by `UsersCollectionAuthAdapter` (bumps `_sessionVersion`), and `handleLogoutEverywhere` in `@forge-cms/runtime` (CSRF → 404 if the adapter cannot revoke → 401 → revoke → 204 + cleared cookie). The 1.x policy table (plain logout / everywhere / password change / deletion / role change / rehash / secret rotation) is in browser-auth and pinned by `session-revocation.test.ts` on InMemory + libSQL. Single-session revocation, session lists and a shorter lifetime are in `docs/roadmap/v2/2.0-NOTES.md`. **Next:** spec 108 (release governance).

> _Previous update:_

> **Last updated: 2026-11-17 (spec 106 — certified auth throttles; 1.1.0 single PR #127).** `@forge-cms/runtime` exports `DatabaseAuthThrottle` (portable, counters in `_forge_auth_throttle` of the app's own database, CAS increments, SHA-256 keys, `prune()`, `forClient()`) and `rateLimitBindingAuthThrottle` (Cloudflare Rate Limiting bindings). Tested on InMemory, libSQL and workerd + local D1 (budget N admits exactly N of M concurrent attempts; 429 before any PBKDF2). Wired: the Analog quickstart (`forClient(getRequestIP(event))`, consumer-verified), the demo on its D1 profile only (local/e2e unthrottled), browser-auth docs. Defaults unchanged. **Next:** spec 107 (session revocation).

> _Previous update:_

> **Last updated: 2026-11-17 (spec 105 — password work factor + rehash-on-login; 1.1.0 ships as ONE PR, #127, one commit per spec, one minor changeset; #128 folded in).** `@forge-cms/auth`: `passwordHashing: { iterations }` (default 100 000 unchanged; 100 000–10 000 000) and `PASSWORD_HASHING_PRESETS` (`workers` 100 000, `node` 600 000). Versioned hashes `$pbkdf2-sha256$i=…`; the default still writes the 1.0 format (rollback-safe); older hashes upgrade on the next successful login through a compare-and-set on the old hash (no session revoked; a failed write never fails the login). Measured (`pnpm bench:password-hash`, Apple M4): 100 000 ≈ 5.7 ms on local workerd / 7.5 ms Node; 600 000 ≈ 35 / 45 ms — only the default can fit Workers Free (10 ms). Rehash proven on InMemory, libSQL and workerd + local D1. Node quickstart uses the `node` preset. **Unverified:** production Workers' PBKDF2 iteration ceiling (local workerd accepts 600 000; docs say confirm on staging). **Next:** spec 106 (throttling).

> _Previous update:_

> **Last updated: 2026-11-17 (spec 104 — admin landmarks + keyboard journey, branch `feat/admin-a11y-landmarks`, stacked on #127, PR pending).** `@forge-cms/admin` shell: skip link (first Tab stop, focuses the main region without leaving the admin), `<nav aria-label="Admin">` around the sidebar, breadcrumb `<nav><ol>` with `aria-current="page"`, `role="main"` on the page region and on sign-in/sign-up through an internal `ForgeMainLandmarkDirective` that drops the role inside a host `main` (no nested-`main` regression for 1.0 hosts), focus moved to the main region when navigation strands it, single-element "Log in"/"Exit", and `tabindex="-1"` on sidebar item hosts (`[routerLink]` also matched Angular's RouterLink: a second empty Tab stop per entry, found by the new gate). Patch changeset; no API change. The packed SSR journey gains a keyboard-only step (sign in → skip link → list → edit → save → dialog trap/Escape/restore → log out) and axe scans of the editor and an open dialog; passes on Angular 22.2.6 and 21.2.10. LIMITATIONS "Admin accessibility" row removed. Upstream (Volt): `volt-sidebar-item` lacks `ariaCurrentWhenActive`. **Next:** spec 105 (password hashing + rehash).

> _Previous update:_

> **Last updated: 2026-11-17 (spec 103 — admin on Angular 22, branch `feat/admin-angular-22`, PR pending). First work item of 1.1.0 (V2-01 + Angular 22).** `@forge-cms/admin` peers widen to `@angular/{cdk,common,compiler-cli,core,forms,platform-browser,router}` `^21.2.0 || ^22.0.0`, `@babel/core` `^7.28.0 || ^8.0.0`, `lumen-icons` `^0.2.0 || ^0.3.0`; `@voltui/components` stays `^1.0.1` (1.3.2 is the first Volt release that peers 22; documented, floor not raised). Minor changeset. `release:compat` gains `admin-22-min` (22.0.0, **Babel 7.29**: Angular 22.0.x's linker is still Babel 7) and `admin-22` (22.2.6, Babel 8.1.2); all seven tuples pass (2026-11-17). The packed SSR journey is tuple-parametric (`FORGE_SSR_TUPLE`, `FORGE_SSR_PROFILES`) and now runs WCAG 2.2 A/AA axe scans on the mounted admin; `pnpm release:ssr:admin-22` (Angular 22.2.6 + Analog 2.9.7 + Vite 8 + TS 6.0, workerd + D1 + R2) and the Angular 21 journey both pass locally; new `release:certify` stage `admin-22`. **Known issue:** `lumen-icons` 0.3 is not published; 0.2 declares an Angular 21 peer, so Angular 22 strict-peer installs need one documented `peerDependencyRules` entry (report upstream). The Node half of the journey was not run locally (no Docker). **Next:** specs 104–108 (admin a11y, password rehash, throttling, revocation, release governance).

> _Previous update:_

> **Last updated: 2026-11-07 (www i18n sync — branch `fix/www-i18n-sync-glossa-language-keys`, PR #126 pending).** `apps/www` only (no `packages/*`, no changeset). After #125 merged, the `main` www deploy (run 42377317168) failed at `i18n:pull` as designed: the Glossa `forge-cms` source catalog gained `language.loading` and `language.failed` (`{$language}` variable; en/es/uk, nothing removed or changed), which no longer matched `contract.generated.ts`. The three catalogs are re-pulled and the contract regenerated; the keys are not rendered yet. `i18n:check`, `i18n:verify-remote`, www lint/typecheck/test/build pass locally. PR #125 also pinned CI to `ubuntu-24.04` (Playwright 1.60 cannot install Chromium on Ubuntu 26.04) and allowed `@emnapi` 2.0.0-alpha.3 under `@napi-rs/wasm-runtime` in the `angular-22` compat profile. **Known issues:** the runner pin is debt until Playwright is upgraded in www/tiny-project/demo-aesthetics; spec 102's follow-ups (Strata RC0 unpublished, staging and the observation period not run) are in `consumers/strata-editorial/ADOPTION-REPORT.md`. **Next:** merge #126 → confirm the `main` deploy is green; mark spec 102 done; upgrade Playwright and drop the pin.

> _Previous update:_

> **Last updated: 2026-11-07 (spec 102 — Strata real-consumer adoption, merged as PR #125, `85d5f42`).** New **independent** consumer `consumers/strata-editorial` (own `pnpm-workspace.yaml` and lockfile, **outside** the monorepo workspace; no `packages/*`, no public API, no changeset, no version change) plus a path-filtered workflow `.github/workflows/strata-editorial.yml`. An editorial desk on **published** `@forge-cms/*` 1.0.0 server packages and Strata's exact RC framework tuple (Angular 22.2.3, Analog 2.7.2, Vite 8.3.0, Nitro 2.13.4, H3 1.15.11): request-scoped Strata controller + strict Server Component both delegating to one `EditorialService` over the Local API (`overrideAccess: false`), ForgeCMS sessions/access rules/envelope unchanged, native H3 login/logout/me/health coexisting, `/ssr` failure contract, build identity, document navigation, two islands. **Strata `1.0.0-rc.0` is NOT published** (npm: 0.2.2 / 0.12.1 / 0.17.0; the RC entry PR #182 was reverted by #183 during this work): the consumer runs the published RC0 baseline and `pnpm verify:tuple` labels all evidence **rehearsal only**. In-place adoption in the Angular 21 workspace was rejected (duplicated Angular / Vite 7 catalog / admin peers `^21`). Evidence (local + hosted workflow, retries off): Node production on durable libSQL 44/44, local workerd + local D1 35/35, Chromium 9/9 on each, leak scan 6/6 with positive control, policy matrix with two mutation negative controls, upgrade → rollback 12/12. Findings: S-1/S-2 for separate Strata work (`request.url` placeholder origin on Node; `ControllerClass` typing vs README), R-1 (Nitro serves only build-time assets, stale documents fail safe), a retraction-caching bug caught and fixed in the app. **Not run:** RC tuple, deployed endpoint, operational observation (see `consumers/strata-editorial/OPERATIONAL-OBSERVATION.md`). **Next:** once Strata re-enters the RC line and publishes RC0 → switch pins → re-run; authorize an isolated staging host for the observation period.

> _Previous update:_

> **Last updated: 2026-11-02 (spec 101 — www i18n with Glossa + Etyma, branch `feat/www-i18n-glossa-etyma`, PR pending).** `apps/www` only (no `packages/*`, no public API, no changeset, no version change). The public site is served in English (unprefixed), Spanish (`/es`) and Ukrainian (`/uk`): landing, `/demo`, `/privacy`, the docs shell, and the `introduction`, `quickstart` and `small-project-guide` articles; the other 22 articles stay English-only and are linked as such (`EN` marker), never under a localized URL. Runtime: `@etyma/core`/`@etyma/angular` 1.0.0 via the documented custom-router tokens (not `@etyma/analog`: it needs Analog ≥ 2.6 and the file router, and emits `hreflang` for every locale). Catalogs: Glossa project `forge-cms` (Public Delivery enabled); `src/app/i18n/catalogs/*.json` is a generated snapshot validated by `@etyma/tooling` in every build; the deploy job runs `i18n:pull` first and fails rather than ship an incomplete locale. Prerender: 40 pages (+404); `SiteHeadService` owns `lang`/canonical/`og:*`/`hreflang` (only real translations, plus `x-default`); sitemap carries `xhtml:link` alternates; `/en/*` → 301; unknown locales and untranslated docs URLs → 404. Hydration reuses the transferred catalog (no second fetch, verified). Umami counts `/es`/`/uk` pages; consent unchanged. Glossa: locales `en`/`es`/`uk` configured (2026-11-02), all three catalogs created through the Machine API (create-only) and at 100% coverage per `analyze_translations`; Public Delivery equals the committed snapshot. Spanish/Ukrainian copy has not had native-speaker review. **Next:** merge → verify live; translate the next docs articles.

> _Previous update:_

> **Last updated: 2026-10-19 (www landing polish — PR #122 `db293bb`, follow-ups, CI recovery PR #123).** `apps/www` only (no `packages/*`, no changeset). The hero gains a glyph-ember canvas background (`hero-ember`, Angular signals/`effect`, `afterNextRender`, browser-only, pauses off-screen/hidden, one still frame under reduced motion); the V2 roadmap section is again a horizontal scroll-snap track whose prev/next arrows advance one card with a spring that drives `scrollLeft` (scrollable area stays fixed, so the ends cannot be pushed); a back-to-top button (`scroll-top`, `voltButton` icon, `angular-movement` presence/enter/exit) shows after the first screen while scrolling down and hides on scroll up; tag-like pills now share the hero badge radius (the sharp theme has no circles). **Process incident:** six of these commits (`4d69f34`…`2c131b1`) were pushed straight to `main` instead of through a PR, and the carousel's destroy hook called `cancelAnimationFrame`, which the prerender DOM lacks, so every `main` CI job failed at build; PR #123 guards it (verified locally: `pnpm build` prerender clean, `pnpm e2e:prod` 16/16). Rule restated: all work goes through a PR. **Next:** merge #123 and confirm `main` CI is green; light-mode/mobile visual pass of the new hero, carousel and back-to-top.

> _Previous update:_

> **Last updated: 2026-10-19 (www consent banner and visual polish, local).** The public analytics consent banner now applies the site's own theme tokens, uses an opaque full-width bottom bar aligned with the site layout, and includes the ForgeCMS mark. Public-site backgrounds are neutral light `#F6F7F8` and charcoal `#17181C`; surfaces, borders, code panels and browser theme colors follow each theme. Logo artwork and violet/cyan brand tokens remain unchanged. Primary actions in the hero, header and privacy controls use the same violet role; neutral surfaces remain for secondary controls, and the public viewport/content scrollbars use ForgeCMS neutrals with a violet hover instead of Volt's default blue. The showcase uses a restrained shadow, the release badge is typographic, and the mobile heading has deliberate line breaks. Browser checks cover both themes, mobile overflow, desktop consent action spacing, contrast, preserved brand accents, CTA colors, scrollbar tokens and consent persistence. No `packages/*`, API, version or changeset changes. Full quality gates and the focused landing/theme/consent Playwright suite passed; light/dark desktop and mobile screenshots were reviewed. This is a local change, not yet deployed.

> **Last updated: 2026-10-19 (spec 100 — merged as PR #119, `e7e280c`).** `apps/www` now uses a shared near-neutral, violet-balanced light/dark palette with contrast checks and synchronized browser theme colors. Added `/privacy` and a self-hosted Umami pageview integration gated by explicit consent, restricted to `forgecms.dev` public routes; query/hash, titles, referrers and non-pageview events are filtered. No `packages/*`, API, version or changeset changes. Website unit, lint, typecheck, E2E (70), production-surface E2E (16), www build, full build, format, full lint/typecheck/test, docs verification, docs consumer quickstarts and public API checks passed. `docs:verify:consumers` required access to the shared pnpm store and passed on the second run. PR and main CI suites passed, and the Cloudflare Pages deployment job reported success. Screenshot review captured both themes at 390/768/1440/1920px and demo/docs/roadmap at mobile/desktop; layout remained intact. Direct checks of `forgecms.dev` and the Umami endpoint could not resolve in this environment, so live response and production ingestion remain unverified. Controller/contact, installed Umami configuration, processing roles and retention still need owner confirmation; analytics remains opt-in. No package release was triggered by this change.

> **Last updated: 2026-10-18 (spec 099 — ForgeCMS 2.0 roadmap published in docs/site).** Added the canonical `docs/roadmap/v2/milestones.json`, product contract, ten milestone records, quality requirements, public `/docs/roadmap` article, Project sidebar group, intro/README/footer links, and a concise homepage V1-to-V2 summary. Updated current-facing 1.0 capability labels from “candidate” to “stable.” `pnpm docs:verify` now checks ten ordered IDs and matching names, summaries, and statuses across canonical, internal, and public sources. No `packages/*`, runtime, package version, or changeset changes. Evidence: format, lint, typecheck, full unit and script tests, full build, docs verification, 66 www E2E tests, and 16 production-surface E2E tests all passed. The earlier first attempts were blocked by sandbox watcher/log/loopback restrictions; the suites passed after test-only escalation. V2-01 is **Next** due to the [incomplete 1.0 post-publication closeout](1.0-RELEASE-DOSSIER.md#l03-publication-and-closeout-2026-10-18); V2-02–10 are **Planned**.

> _Previous update:_

> **Last updated: 2026-10-18 (L03 post-merge reconciliation).** PR #115 merged as `82e4cdb0448d78d937c03c57edb21ee2a9fb210a`. Despite the PR body recording publication authorization as NO, main CI run `39063229523` completed successfully: Changesets published all twelve `1.0.0` packages, the resumable publisher completed its pass, GitHub release `v1.0.0` was created at that merge commit, and the website/demo Pages deployment jobs passed. This is an authorization discrepancy; the merge happened and is not being treated as authorization for any new publish/tag action. Local frozen install, build, format, lint, typecheck, coverage and libSQL passed. Some local integration/browser/consumer checks are blocked by sandbox network, socket, file descriptor and pnpm-store restrictions; direct fresh npm metadata/tarball inspection and exact-version registry consumers remain unverified. **Publication occurred; L03 closeout verification is incomplete.** See [post-merge evidence](1.0-RELEASE-DOSSIER.md#l03-publication-and-closeout-2026-10-18).
>
> _Previous update:_

> **Last updated: 2026-10-17 (L02 readiness gate — `release/l02-readiness-gate`).** **Verdict: READY FOR L03.** `1.0.0-rc.2` re-verified on the real registry (all twelve content-identical to the certified build of `6563c94`; `latest` `0.13.4` on eleven, `rc` `1.0.0-rc.2` on all); `registry:consumers` (server, angular, ssr, ssr-journey, agent) pass; fresh `release:certify` CERTIFIED on a clean tree; stability 0 first-attempt failures; exact-main CI of PR #113 fully green. Search of all owner repositories: **Glossa is the only consumer and no maintained project uses the Angular/admin packages** (no external feedback exists; none claimed). F1 → 1.0.x patch, F2/F4 accepted, F3/F5 resolved, J3/J4 optional residual evidence (scoped operation in the dossier, not run). `apps/www`: Product nav link now shows its active state on the landing page (regression test); a Volt UI `NavigationMenu` rebuild was reverted (`role=menubar` breaks Tab order). No `packages/*` change, no version change, nothing published. Branch protection still absent (post-release recommendation). **Next: L03 (needs maintainer authorization).** Full detail: [dossier](1.0-RELEASE-DOSSIER.md#l02-readiness-gate-2026-10-17-second-independent-pass).
>
> _Previous update:_

> **Last updated: 2026-10-17 (L01 closeout + first L02 real-registry validation — `release/l02-registry-consumer-validation`, PR pending review).** **L01 is COMPLETE:** `1.0.0-rc.2` is published (2026-10-16, original SHA
> `6563c94`) under the npm `rc` tag on all twelve packages; the eleven stable packages keep `latest` `0.13.4`, `@forge-cms/agent` was first-published at `1.0.0-rc.2` and so also has `latest` `1.0.0-rc.2` (npm refuses to remove it, PR #110; it also
> carries npm's inert `0.0.0-stage` placeholder); GitHub prerelease `v1.0.0-rc.2` targets `6563c94`; finalize run `38966160941` is the accepted evidence (history: dispatch 38883295228 published but its verification hit registry
> propagation lag → PRs #109 finalize mode, #110 accept first-publication `latest`, #111 tag the original SHA). Published artifacts were compared with a clean build of `6563c94`: **all twelve content-identical** (files, executable bits, exports,
> dependencies; `pnpm registry:compare`). `CURRENT_FORGE_VERSION` stays `0.13.4`; `FORGE_CHANNELS` is now `rcPublished`/`agentPublished` = true and the site names `CURRENT_RC_VERSION` `1.0.0-rc.2` as the public RC (not stable, not shipped).
> **L02 started:** new explicit opt-in `pnpm registry:consumers --version 1.0.0-rc.2 [server|angular|ssr|ssr-journey|agent]` installs exact registry versions into fresh projects outside the monorepo (private store, strict peers, lockfile/installed-tree
> assertions) — server-only, Angular/Analog (UI create/publish/edit/unpublish, upload, session, axe, 375 px), SSR/hydration, SSR+admin+durable-file journey (Node+libSQL+S3 Garage and workerd+D1+R2) and Agent Kit all pass; the maintained
> Glossa project (server packages, TS 6, Angular 22) gives identical results on `0.13.3` and `1.0.0-rc.2` (498 unit + 47 e2e). **Findings (none blocks 1.0, no `packages/*` source change, no new candidate):** F1 admin shell has no
> `main`/`nav` landmark or skip link (also in 0.13.4; recommended 1.0.x patch or rc.3 — maintainer decision), F2 unstyled quickstart fails `target-size` (known, spec 086), F3 Turbo cache dropped the agent docs corpus on a fresh-checkout cache hit
> (**fixed**: `packages/agent/turbo.json` + test; tooling only), F4 `0.0.0-stage`, F5 registry lag. **Remaining:** a maintained consumer of the Angular/admin side, repeated clean certification runs and the observation period, remote J3/J4,
> branch protection (none today; required check names listed in the dossier) before L03. 1.0 is **not** released; `changeset pre exit` not run; nothing published by this branch. Details: [dossier](1.0-RELEASE-DOSSIER.md#l01-closeout--publication-evidence-2026-10-17).
>
> _Previous header (L01 release preflight, now historical — rc.2 has since been published):_ **Last updated: 2026-10-15 (L01 release preflight — `release/l01-rc2-preflight`, PR pending review).** Spec 098 is **merged** (PR #104, main `c2892db`, main CI ✓). Read-only truth re-checked today: npm `latest` `0.13.4` on the eleven
> existing packages, **no `rc` tag, `@forge-cms/agent` absent (E404)**, no `release-rc` run, no `v1.0.0-rc.*` GitHub release — **`1.0.0-rc.2` is NOT published**; `release-rc-verify.mjs --phase pre 1.0.0-rc.2` passes against the live registry.
> Full local matrix on the clean branch commit (format/lint/typecheck/test/build/`check:api`/`docs:verify`, `docs:verify:consumers`, `test:cloudflare`, `test:libsql`, `e2e:www`/`:prod`/`tiny-project`/`demo`/`demo:public`, `test:coverage`,
> `test:performance`, `test:stability --profile ci` with **0 first-attempt failures**, `release:certify` **CERTIFIED**, 7/7 stages incl. agent, compat, ssr, s3/Garage, upgrade) is green. **Two findings:** (1) the public demo's remote D1 does **not** have
> migration `20261015_001_demo_budget` (ledger holds only `20260930_001_media_storage_key`), so the deployed demo is failing closed (`/api/demo-policy` carries no `remaining`) while `verify-deployment.mjs demo` still said "healthy" — the verifier
> now requires a readable budget (tooling + regression test only; **no `packages/*` change**). Applying the migration needs maintainer authorization (runbook: DEPLOYMENT-HEALTH.md). (2) `@forge-cms/agent` ships a docs corpus generated from
> `docs/DEPLOYMENT-HEALTH.md` etc.; spec 098's edit to that file changed the agent tarball after rc.2 was certified on `73869eb` (agent SHA-256 is no longer the dossier's `4348…`; the other eleven reproduce except the known `runtime`/`cloudflare`
> key-order variance). rc.2 was never published, so no published bytes are affected, but the dossier's agent hash must be re-recorded from the exact published SHA. Main has **no active branch protection** (the only ruleset, "Protect main", is `disabled`).
> RC not published; L02 not started.
>
> _Previous header (spec 098, now merged as PR #104):_ **Last updated: 2026-10-15 (spec 098 — Volt UI consolidation and a bounded public demo — on `feature/spec-098-volt-demo-guardrails`, PR pending review).** Spec 097 is **merged** (PR #103, main `92a4735`, main CI ✓); that main is this branch's starting point. Spec 098 changes only
> `apps/www` and `apps/demo-aesthetics` (+ `scripts/verify-deployment.mjs`, one CI e2e step, docs): (A) the ES/EN switch and Analytics ranges are `VoltToggleGroup`, the roadmap rail is `VoltProgress`, its prev/next are `voltButton`, the Analytics bars are `VoltMeter`, Lumea's media page/dashboard use `VoltInput`/`VoltButton`/`VoltError` — marketing illustrations, the docs `<details>`, the native file picker and the clinic's public booking form deliberately stay as they are; no Angular Movement debt was found. (B) Lumea now has two explicit modes: `FORGE_PUBLIC_DEMO=1` (the hosted
> shared demo) is a default-deny **mutation allowlist** (sign in, edit/publish the localized Notices, booking, analytics; creates/deletes/uploads/accounts/other edits refused with stable codes), a **global daily D1 mutation budget** (atomic, fail-closed, no IP stored; reviewed migration `20261015_001_demo_budget`), per-class limiters, seeded documents protected from pruning and a cheap `/api/status`; unset is the full unrestricted demo (local, e2e). **No `packages/*` or `api-baseline` change, no version change; one empty changeset — the `1.0.0-rc.2` candidate's public package bytes are unchanged.** Registry truth unchanged (npm `latest` `0.13.4`, no `rc` tag, `@forge-cms/agent` absent). **Owner actions (not performed):** apply the budget migration to the remote `forge-cms-demo` D1 _before merge_ (until then the deployed public demo fails closed: edits/bookings 503), optional custom-domain WAF rule, and main branch protection is still **disabled** (record: require `Lint · Typecheck · Test · Build · Pack · E2E`, `Certify packed artifacts · durable profiles`, `Reliability · Coverage · Performance` before stable 1.0). RC not published; L02 not started.
>
> _Previous header (spec 097, now merged as PR #103):_ **Last updated: 2026-10-15 (spec 097 — ForgeCMS 1.0 motion showcase — on `feature/spec-097-v1-motion-showcase`, PR pending review).** Spec 096 is **merged** (PR #102, main `2195275`, main CI `38702979083` ✓ incl.
> Reliability · Coverage · Performance); that main is this branch's starting point. Spec 097 is **website-only** (`apps/www` + docs): the homepage gains a sticky Schema → Runtime → Angular → Admin → Deploy story, an
> asymmetric capability bento (absorbing the old Architecture section), a developer ↔ client swap, an ES/EN editor, an Agent Kit `forge-cms-agent init` terminal story, an illustrative Analytics dashboard and a layered package stack, a 0.1 → 1.0 roadmap milestone-card track ending in the
> 1.0 destination card (`/demo` steps became connected step cards; `/docs` gained an "On this page" rail, copy buttons and a release chip), all on Angular Movement 1.2.0. **No `packages/*` or `api-baseline` change, no version change; one empty (no-release) changeset for the private app — the `1.0.0-rc.2` candidate's public package bytes are unchanged.** Registry
> truth unchanged: npm `latest` `0.13.4`, no `rc` tag, `@forge-cms/agent` absent; the site keeps saying "1.0 candidate certified · Public RC next". **Next external release action:** after merge and exact-main green CI,
> the maintainer authorizes `release-rc` (SHA + `1.0.0-rc.2`) → registry verification → L02. RC not published; L02 not started.
>
> _Previous header (spec 096, now merged as PR #102):_ **Last updated: 2026-10-15 (spec 096 — Agent Kit one-command install — on `feature/spec-096-agent-init-cli`, PR pending review).** Spec 095 is **merged** (PR #101, main `db60682`). Because nothing was published yet, the
> candidate moves to **`1.0.0-rc.2`** (supersedes the never-published `rc.1`): `@forge-cms/agent` gains `forge-cms-agent init|sync|check` (merges `.mcp.json`, installs the eight stamped skills, never writes outside the project or
> through a symlink, prints the Codex snippet, `--dry-run`/`--force`) plus `installAgentKit`/`checkAgentKit`; `/docs/agent-kit` leads with it. `agent` is now gated by the coverage floors (non-ui), and extra unit/e2e coverage
> was added (`defineUsersCollection` access, `provideForgeAnalytics`, credential registry, linker transform, the Agent Kit docs page). `release:certify` CERTIFIED on rc.2; stability 0 first-attempt failures. **Not published**:
> after merge, exact-main green CI → maintainer authorizes → dispatch `release-rc` (SHA + `1.0.0-rc.2`) → verify → L02. npm `latest` stays `0.13.4`.
>
> _Previous header (spec 095, now merged as PR #101):_ **Last updated: 2026-10-15 (spec 095 — first-publication prerelease registry safety — on `fix/spec-095-first-rc-registry-safety`, PR pending review).** Spec 094 is **merged** (PR #100, main `6cf6f07`, main CI `38586044834` ✓);
> showcase polish is complete and no public package source changed. Registry truth (read 2026-10-15): npm `latest` `0.13.4` on the eleven existing packages, `@forge-cms/agent` **absent** (E404), no `rc` tag, no GitHub `v1.0.0-rc.1`.
> `1.0.0-rc.1` is still **prepared and certified, unpublished**. Before publishing, the `release-rc` verifier was found to reject both a never-published package (E404) and a package with no `latest` — it would have failed the first
> Agent Kit publication. Spec 095 replaces the scalar `latest` check with a per-package PRE snapshot (absent / stable / prerelease-only) that POST consumes (every `rc` correct, every existing `latest` unchanged, a first-published
> package must have no `latest`); tooling only — no `packages/*`, `api-baseline`, version or changeset change. RC publication remains a separate maintainer-authorized action; L02 not started.
>
> _Previous header (spec 094, now merged as PR #100):_ **Last updated: 2026-10-14 (spec 094 — ForgeCMS 1.0 product showcase polish — on `feature/spec-094-v1-showcase-polish`).** Presentation-only: `apps/www` (homepage: capabilities by value,
> localization, client-site flow, experimental Agent Kit and Analytics sections, twelve-package inventory incl. `s3`/`agent`, honest release channels in `forge-release.ts`; `/demo` "What to explore") and
> `apps/demo-aesthetics` (new additive localized `notices` collection + EN/ES switch, client-ready dashboard, honest Analytics states, declared `@angular/cdk` peer found by the Agent Kit doctor, DEMO-FINDINGS current-status table).
> **No `packages/*`, `api-baseline`, or changeset change — public RC package artifacts unaffected.** Registry truth: npm `latest` `0.13.4`, no `rc` tag, `@forge-cms/agent` unpublished; the site shows no install command for it
> and says "Coming with the 1.0 release candidate" until `FORGE_CHANNELS` is flipped after publication. Agent Kit dogfood: `scripts/agent-dogfood.test.mjs` points the MCP at `apps/demo-aesthetics`.
>
> **Last updated: 2026-10-14 (spec 092 L01 + spec 093 pre-L02 scope amendment - candidate `1.0.0-rc.1` PREPARED AND CERTIFIED, NOT PUBLISHED, on `release/spec-092-forgecms-1.0-rc`, PR #99).** ForgeCMS is **not released as 1.0**;
> npm `latest` is `0.13.4` and nothing from this branch is published. J1 is closed (private vulnerability reporting enabled). Prerelease publication is fail-closed (`--tag rc`, GitHub prerelease mode, stable-only `release` job, manual
> `release-rc.yml`). Spec 093 added the experimental `@forge-cms/agent` (read-only MCP server + skill pack; the fixed family is now **twelve** packages) and a verified Analytics onboarding recipe. The earlier `1.0.0-rc.0` was never
> published and is superseded. Candidate `1.0.0-rc.1` = `02ba1e6`; `release:certify` CERTIFIED and the matrix is in the [dossier](1.0-RELEASE-DOSSIER.md#l-l01--the-release-candidate). **Pending:** the maintainer's authorization to
> dispatch the manual RC publication, then registry verification (J11). L02 (observe `1.0.0-rc.1`, fix only defects) has not started; L03 not started.
> _Previous header (2026-10-13, R04):_ roadmap 0.12 complete (R01–R04); `0.13.3` current; no release candidate.
>
> **Last updated: 2026-10-13 (spec 091 / roadmap 0.12 R04 — consumer documentation and release dossier — COMPLETE on
> `feature/spec-091-consumer-docs-release-dossier`).** Roadmap 0.12 is **complete: R01 ✓ R02 ✓ R03 ✓ R04 ✓.** ForgeCMS is **not released as 1.0**; no release
> candidate exists. Release truth: PR #95 (R03 closeout) and PR #96 (Version Packages) are merged; main `7aa8fa3` CI `38262008765` ✓ (checks, certify, reliability,
> Pages deployments, npm release); all eleven packages are published as **`0.13.3`** (npm `latest`, GitHub release), which **includes** the R03 runtime metadata fix
> (anonymous collection/global metadata no longer lists fields nobody can read or write — names only, never values). Website `CURRENT_FORGE_VERSION = '0.13.3'`.
> R04 delivered: two executable quickstarts (`docs/examples/*`, `pnpm docs:verify:consumers`), the docs gate (`pnpm docs:verify`), `docs/REFERENCE.md`, `docs/MATRICES.md`,
> `docs/SUPPORT.md`, `docs/LIMITATIONS.md`, `docs/MIGRATING-TO-1.0.md`, `SECURITY.md`, the website pages `server-quickstart`/`angular-quickstart`/`troubleshooting`, rewritten
> README/CONTEXT/CONTRIBUTING/package READMEs, and `docs/1.0-RELEASE-DOSSIER.md`. A patch changeset covers the package READMEs (expected `0.13.4` only through a normal Version Packages PR;
> nothing is published by this branch). **Next bounded responsibility: L01 — Produce and validate a ForgeCMS 1.0 release candidate**
> ([roadmap/v1/1.0-release.md](roadmap/v1/1.0-release.md)), starting from the dossier's section L and its blocker J1 (no private vulnerability-reporting channel is enabled yet).
> _Previous header (2026-10-12, R03):_ R03 complete on `feature/spec-090-remote-staging-closeout` with the runtime patch pending and `0.13.2` current — superseded by the above; its evidence
> is in spec 090's Outcome.
> _Historical (pre-#94) header, kept for evidence:_ R03 prepared on `feature/spec-090-staging-recovery-rehearsal`; published `0.13.0`;
> PR #92 (`0.13.1`) then open; not run there: `pnpm test:s3`, `pnpm release:certify`, remote staging.
> _Previous header:_ 2026-10-10 (spec 089 / R02 — merged as PR #91 `64322dd`, main CI `38080646922` ✓).

> _Older header (R02):_
> **2026-10-10 (spec 089 / roadmap 0.12 R02 — measurable reliability and a performance baseline —
> COMPLETE on branch `feature/spec-089-measurable-reliability`, PR #91 pending review).** Roadmap 0.12: **R01 ✓ and R02 ✓;
> R03–R04 pending.** The `0.13.0` fixed family (U03) is **published** (npm `latest` and GitHub releases, CI run `38069257116`
> of `4daec40`), website `CURRENT_FORGE_VERSION` = `0.13.0`; this PR carries one **patch** changeset (offset-without-limit and
> log-redaction fixes) → expected `0.13.1`. **Next bounded responsibility: roadmap 0.12 / R03 — Rehearse deployment and
> recovery (not started).**
> _Previous header:_ 2026-10-10 (spec 088 / R01 — packed production consumers and durable profiles — merged as PR #90 `4daec40`,
> main CI `38069257116` ✓ incl. `certify` and `release`; its Version Packages PR #89 had merged first).
> _Earlier header:_ 2026-10-09 (spec 087 / roadmap 0.11 U03 — admin reuse certified, 1.0 surface frozen — merged as PR #88,
> main CI `37940209740` ✓; roadmap 0.11 is **complete**).
> _Earlier header:_ 2026-10-09 (spec 086 / roadmap 0.11 U02 — keyboard, focus and existing field interactions — COMPLETE
> on branch `feature/spec-086-admin-keyboard-focus`, PR pending; roadmap 0.11 is **not** complete: U03 pending).
> U01 (spec 085, PR #84, main CI `37826074960` ✓) and its release PR #85 (CI `37830311591` ✓) are merged; npm `latest`
> and GitHub release `v0.12.0` are published for the fixed family. U02 is patch work
> (`.changeset/admin-keyboard-focus-field-interactions.md` + `date-withtime-field-metadata.md`) → expected next release
> `0.12.1`.
> Next bounded responsibility: roadmap 0.11 / U03 — Certify admin reuse and freeze the 1.0 surface (not started).\*\*
> **How to maintain this file:** whenever you complete meaningful work, update the relevant rows,
> the "Known issues" and "Suggested next steps" lists, and the date above. Keep it a _snapshot of
> reality_, not a wishlist — if code and this file disagree, fix this file. This is the primary
> "where were we?" document for every new session.

## Measurable reliability — R02 (spec 089, 2026-10-10, complete; second packet of roadmap 0.12)

Spec: [089](specs/089-measurable-reliability-and-performance-baseline.md) (Outcome holds every table: coverage, matrix,
flakiness, performance, budgets, faults, CI, issues).

- **Release truth first.** PR #89 (Version Packages) merged, then #90 as `4daec40`; main CI `38069257116` ✓ — `certify` sealed
  `0.13.0` (11 tarballs, 323 s) and `release` published all eleven packages (npm `latest` = `0.13.0`; GitHub releases exist).
  Website `CURRENT_FORGE_VERSION` = `0.13.0`. Registry tarballs equal the CI-certified ones byte-for-byte for 9 of 11; `runtime`
  and `cloudflare` differ only in the _order_ of keys in the packed `package.json` dependency maps (identical content).
- **`pnpm test:coverage`** — per-package, source-attributed V8 coverage, gated by class (non-UI **90/90/90/85**, Angular runtime
  **85/85/85/80**), ~18 s. All eleven pass (table in spec 089). `@forge-cms/testing` was reported ~0% because the contract suites
  reach it through `dist`; now attributed. The root B04 ratchet is gone (root `vitest.config.ts` keeps only its `include`, which
  packages without a config inherit). Cloudflare **workerd** suites cannot report V8 coverage and are not counted (lower bound).
  Templates stay certified by the rendered/browser suites, not by these numbers.
- **Closed critical gaps** with behavioural tests: core validation boundaries, auth managed-delete / last-admin / fail-closed,
  runtime HTTP bounds + uploads + versions + globals + "HTTP never trusts a caller override", row-scoped delete race, cascade
  cycles, locale fallback, the concurrency harness itself. **No security or integrity branch was waived.** One justified
  unreachable branch (core `json` `value === undefined`, shadowed by an earlier return).
- **Product defects found by measuring (patch changeset):** (1) `?offset=N` without `limit` was a **500 on libSQL and D1** (SQLite
  rejects a bare `OFFSET`; InMemory served it) — fixed in both adapters + shared contract + HTTP regression; (2) a depth-1 page
  referencing **>100 distinct targets was a 500 on D1** (100 bound parameters per statement; one `id in (…)` per relation field) —
  population now chunks at 80 ids (calls = 1 + ⌈distinct/80⌉ per field, still independent of rows), workerd regression; (3)
  unexpected handler errors and storage-cleanup failures **logged the provider error/message** — now class + code only.
  Open for R03: a user-supplied `in` filter with >~95 values still exceeds D1's limit (spec 089 K3).
- **Flake:** `theme.spec.ts` reproduced at 9/200 under 8 workers, **root cause = test bug** (every page renders its own header;
  a node read after navigation was detached → `getComputedStyle` = `''`); fixed with one atomic in-page snapshot polled via
  `expect.poll` → **0/200**. A second instance of the same class surfaced on this PR's second CI run (`landing.spec.ts` showcase opacity; 2/160 locally) and was fixed identically → 0/800; a 615-execution hunt of the whole www suite found no more. CI Playwright retries now **fail the job** (`failOnFlakyTests`).
- **`pnpm test:performance`** (~53 s, local, deterministic): on-disk libSQL, 50 authors · 100 tags · 200 media · 2,000 posts,
  seeded; query / count / population / HTTP list / upload / memory / admin list render + production bundle sizes of the R01 packed
  consumers; 67 metrics, 33 hard-gated (database calls exactly, DOM nodes, bundle bytes, scaling shape, heap) against
  `scripts/quality/performance-budgets.json`; wall-clock figures are report-only. **No N+1 exists:** a depth-1 page costs
  `1 + ⌈distinct targets/80⌉` lookups per relation field plus the count — never per row. Seeded N+1 → gate red (verified).
- **`pnpm test:stability`** — critical journeys, fresh processes, retries off; full local sample all clean on first attempt
  (spec 089 table). CI runs a smaller profile.
- **CI:** new required job **`reliability`** (build → coverage → performance → stability), `release` `needs: [checks, certify,
reliability]`. R01 `release:certify` is unchanged and independent; for an RC both must pass on the same commit.
- Identity: the branch tree (`0.13.0` manifests) re-certified clean (`release:certify` ✓ 241 s); contents of every unchanged
  package equal the published `0.13.0`.

## Packed production consumers and durable profiles — R01 (spec 088, 2026-10-10, complete)

Spec: [088](specs/088-packed-production-consumers-and-durable-profiles.md) (Outcome holds the tarball hashes and versions).

- **`pnpm release:certify`** = forced build → pack the 11 public packages **once** (`scripts/certification/artifacts.mjs`;
  SHA-256 + inspected manifests → `.certification/artifacts.json`, gitignored) → every packed verifier consumes that set via
  `FORGE_CERT_ARTIFACTS` (hash re-checked on each load; standalone verifiers still self-pack through the same code) →
  seal. Refuses a dirty tree (`--allow-dirty` = not certifying); requires Docker; `--stages` = incomplete (exit 2).
- **New gate `pnpm release:consumers`:** server-only consumer (no Angular/admin in the store; first admin, CRUD,
  `overrideAccess:false`, relation, denials) + all 15 entry points (11 roots, 4 retained subpaths) resolved, every
  `api-baseline` symbol type-checked from the tarballs; browser/server import boundary of the packed JS.
- `assertCleanConsumer` guards every generated consumer; journey bundle markers extended (`passwordHash`, `_sessionVersion`,
  live S3 credentials, `packages/*/src`).
- **Evidence (local, commit `cd0dcd7`, version `0.12.1` manifests containing U03 code):** consumers · release · compat · ssr ·
  s3 (Garage `v2.4.1`: Node+libSQL+S3 and workerd+D1+R2 journeys, restart, upload/read/delete, S3 recovery) · upgrade — all
  green, 235 s. Cloudflare = **local** workerd/D1/R2, not remote staging.
- CI: new required `certify` job, `release` `needs: [checks, certify]`; the verifiers moved out of `checks`.
- Fixed: Garage fixture no longer bind-mounts from the OS temp dir (broke on Colima).
- No `packages/*` change, no changeset, no API change. **Resolved by spec 089:** #89 merged, #90 landed as `4daec40`, main CI
  `38069257116` ✓ sealed the `0.13.0` artifacts and `release` published them (npm + GitHub); R02 ✓. Pending: R03 (remote
  staging), R04 (docs/dossier), L01.

## Admin reuse and 1.0 surface freeze — U03 (spec 087, 2026-10-09, complete; closes roadmap 0.11)

Spec: [087](specs/087-admin-reuse-and-1.0-surface-freeze.md). Contract: [1.0-PUBLIC-SURFACE.md](1.0-PUBLIC-SURFACE.md).

- **Mount root:** `ForgeAdminConfig.basePath` + `forgeAdminAuthRoutes({ basePath })` (default `/admin`); breadcrumbs, default
  nav, sign-in path and the sign-in/up `returnUrl` boundary derive from it (`/studio-evil`, `/admin/…`, `//host` refused).
  Guard uses its existing `signInPath`/`forbiddenPath`. `DEFAULT_ADMIN_NAV` = Collections + admin-only Users.
- **Fixed:** route `data.config` never reached `ForgeCollectionsIndexComponent`; `collections` is `ReadonlyArray<{ slug }>`;
  `logo`/`features` deprecated no-ops. No admin code names an API URL (test-pinned).
- **tiny-project** is now mounted at `/studio` with APIs at `/api/content` + `/api/account` (Analog only routes
  `/api/**` to Nitro; literal `/content-api`/`/account-api` stay covered by the real-HTTP test). Its e2e (27 tests) adds
  shell/refresh/returnUrl/journey/role-matrix/invalidated-session certification; the packed production journey checks `/studio`.
- **Freeze:** see the policy in the surface doc; later public changes need baseline + inventory + migration + semver.

## Admin keyboard, focus and field interactions — U02 (spec 086, 2026-10-09, complete; second packet of roadmap 0.11)

Spec: [086-admin-keyboard-focus-field-interactions.md](specs/086-admin-keyboard-focus-field-interactions.md) (audit table,
design, supported field matrix, Outcome). The existing admin is now operable and certifiable by keyboard; no redesign.

- **Modals:** `ForgeModalFocusDirective` (internal) over `@angular/cdk/a11y`'s focus trap — focus enters (first field /
  safe choice), Tab and Shift+Tab stay inside, Escape cancels (inert while a U01 write is pending), close restores the
  opener or, when it is gone, the page `h1`; nested dialogs resolve outermost-first. **`@angular/cdk ^21.2.0` is now a
  declared peer of `@forge-cms/admin`.**
- **Unsaved changes:** `canDeactivate()` returns a shared promise behind a Forge confirmation (Stay / Leave without
  saving); `window.confirm` is gone from the reusable editor.
- **Errors:** native `<label for>` (Volt's `volt-label` never emitted `for` outside `ngpFormField` — every label was
  orphaned), `required` on the native control, `aria-invalid` + `aria-describedby` set on the rendered control, composite
  errors rendered, first-invalid focus (nested paths included), request-level alert inside the dialog.
- **Fixed on the way:** rows 2+ of arrays/blocks addressed row 0 (nested `@for` `$index`); duplicate ids from static
  `id` on `volt-input`; relation Enter submitted the whole form; `minRows` ignored; ISO value in a `type="date"` input.
- **`withTime`:** `FieldDescription.withTime` / `FieldMeta.withTime` (existing core option) → `datetime-local`, local
  wall-clock in, canonical ISO out. No timezone model.
- **Pickers/richtext/locales/users/auth:** named controls, status, safe errors, focus management, unknown stored block
  types kept and flagged, sole-admin reason keyboard-reachable, users real `<form>`, sign-in focus after failure.
- **Mobile:** editor card capped to `100dvh`; title and Save/Cancel fixed, fields scroll.
- **Evidence:** rendered `*.accessibility.test.ts` suites (admin 185 tests incl. U01's 103); tiny-project keyboard
  journey + axe scans, demo-aesthetics styled axe scans + 375px test. `@axe-core/playwright` 4.13.0, WCAG 2.2 AA,
  one documented exclusion (`target-size` in the unstyled tiny-project fixture only).
- **Left for U03:** custom-mount/base-path certification and the 1.0 surface freeze.

## Admin reliability — U01 (spec 085, 2026-10-08, complete; first packet of roadmap 0.11)

Spec: [085-admin-reliable-content-state.md](specs/085-admin-reliable-content-state.md). The existing reusable admin is
now dependable under ordinary failure and concurrency; no redesign.

- **Editor:** one logical save = one write ("Saving…", submit/cancel disabled); dirty clears only after success and
  before navigation; any failed save keeps values, dirty and field errors; the form is keyed by
  collection + document (create = own identity), so A → B / edit → new / X → Y start clean while same-document
  failures and reloads keep edits; the last loaded document is retained so a session expiry no longer unmounts the form.
- **Workspace:** search/status/sort/page and per-collection UI state are `linkedSignal`s on the collection slug (survive
  editor round trips, reset on collection change, stale debounce refused); mutations carry an epoch so late responses
  for another collection are dropped. Delete keeps its dialog (pending/error) until the server confirms; publish/unpublish
  is per-document pending, never optimistic.
- **Users workspace / collections index:** latest-wins loads (token + abort), single writes, form/dialog retained on
  failure, `describeAdminError` everywhere (409 text preserved), self-edit and `403` re-read the session, permission
  loss clears rows (and the form unless the session merely expired).
- **Session:** `401` → existing `ForgeAuthSession` (`expired`) → notice, Save disabled, edits kept; `403` →
  `session.refresh()`. No second auth store. Last-admin invariant remains server-side.
- **Tests:** `@analogjs/vite-plugin-angular` added to `packages/admin` devDependencies + `vitest.config.ts` so signal inputs
  render under `TestBed`; `*.reliability.test.ts` (editor, workspace, users, index; 32 new tests); tiny-project
  Playwright +4 journeys (19/19).
- **API/release:** no new exports; optional inputs `submitting`/`submitDisabled` (form), `pending`/`pendingLabel`/`error`
  (confirm dialog), `pendingIds` (list). Changeset minor → `0.12.0`. README corrected (`0.11.0`, `@forge-cms/s3` install).
- **Gates (final tree):** format, lint, typecheck, test, build, check:api, test:cloudflare/libsql/upgrade/s3, release:verify/compat/ssr, e2e www (41) / www:prod (11) / tiny-project (19) / demo (29) all ✓ — see spec 085 Outcome for cached vs executed.
- **Left for U02/U03 (U02 done in spec 086):** keyboard/focus/dialog semantics, picker interactions; U03: custom-mount
  certification and the 1.0 surface freeze.

## Deployment and recovery profiles — P03 (spec 084, 2026-10-08, complete, PR #83; closes roadmap 0.10)

Spec: [084-complete-deployment-recovery-profiles.md](specs/084-complete-deployment-recovery-profiles.md). **Two
official durable profiles**, both production-built from packed public packages and walked through auth/admin, SSR,
multipart upload, `handleFile` serving, restart, delete and isolated recovery:

- **Cloudflare:** `DB` (D1) + `BUCKET` (R2) → `D1DatabaseAdapter` + `R2StorageAdapter`. Evidence is **local** workerd
  - local D1 + local R2 (no remote Cloudflare deployment is certified or was created).
- **Portable:** `DATABASE_URL` (on-disk libSQL) + `S3_*` → `LibSqlDatabaseAdapter` + `S3StorageAdapter`, Nitro
  `node-server` with `externals.trace: false`. Certified S3 service: **Garage `v2.4.1`** only; AWS S3, B2 and Wasabi
  are configurable, not CI-certified.
- **Production never silently uses in-memory** — a policy of the `apps/tiny-project` fixture (`profile.ts`), not of
  ForgeCMS: only `import.meta.dev` may use InMemory; a production build must have exactly one complete profile or it
  refuses to start (names variables, never values; mixed Cloudflare + portable is ambiguous → rejected).
- **CI/test layout:** `pnpm test:s3` = one Garage container, stages `adapter · lifecycle · consumer · recovery ·
profiles` (`scripts/s3-fixture.mjs` is the repo-private fixture). `pnpm release:ssr` = technical SSR consumer only.
  `pnpm test:upgrade` stays Docker-free (libSQL/InMemory + local D1/R2).
- **Recovery:** `apps/upgrade-rehearsal/test/s3/backup-libsql-s3.test.ts` — historical fixtures 0.4.0/0.6.0/0.8.0 →
  upgrade → cold libSQL snapshot → keys derived from the snapshot → exact S3 objects backed up → source deleted and
  bucket emptied → restore to a new path and an isolated EMPTY bucket → full verification; plus real-S3 failure
  controls. D1/R2 lane unchanged and green. Runbook: [BACKUP-RESTORE.md](BACKUP-RESTORE.md).
- **Release truth:** website `CURRENT_FORGE_VERSION = '0.11.0'`, `s3` in the package list. npm `0.11.x` is roadmap
  0.10 — the offset is deliberate; no `0.12` is created by this packet.
- **Remaining limits:** no remote/AWS/B2/Wasabi validation, no atomic database + object snapshot (writes must be
  quiesced), no point-in-time recovery. An on-disk libSQL file needs a persistent volume.

## Portable upload lifecycle — P02 (spec 083, 2026-10-08, complete)

Spec: [083-portable-upload-lifecycle-and-access.md](specs/083-portable-upload-lifecycle-and-access.md). On-disk libSQL +
`@forge-cms/s3` + real Garage `v2.4.1` driven through Forge's own `handleCreate` (multipart), `handleFile` and
`handleDelete`: exact bytes in S3, `_storageKey` ownership, public vs protected reads (anonymous 200 / 404, staff
200, authenticated `private, no-store`), stray objects 404, MIME/size/validation parity with R2, DB failure after
put (compensated; with a failed cleanup a durable intent that `reconcileStorage()` clears), object-delete failure
(intent, reconcile, idempotent), missing object 404 vs outage/forbidden generic 500, restart persistence (new
runtime on the same file + bucket) and a two-process packed consumer. **No runtime defect found; no `packages/*`
change.** `apps/tiny-project` gained a small `media` upload collection, `GET /api/media/[...key]` and optional
`S3_*` storage selection (`src/server/api/storage.ts`, partial config throws). `pnpm test:s3` now runs three
stages against one Garage container. _(Delivered by P03 — see above; remote/AWS validation remains out of scope.)_

## S3-compatible storage adapter — P01 (spec 082, 2026-10-07, complete)

Spec: [082-s3-compatible-storage-adapter.md](specs/082-s3-compatible-storage-adapter.md). New public package
`@forge-cms/s3` (`S3StorageAdapter`, AWS SDK v3 `3.1147.0`, server-side only) implementing the unchanged
`StorageAdapter`: explicit bucket + region, optional endpoint / credentials / `forcePathStyle`, default public
URL base `/api/media` (a direct bucket/CDN base is opt-in and bypasses `handleFile` access checks). `get` returns
`null` only for `NoSuchKey`/`NotFound`; everything else rejects. `list` follows every provider page. The shared
`runStorageAdapterContractTests` is much stronger and also found a real bug, fixed in InMemory and R2: URLs for
keys containing `#`, `?`, `%` did not resolve back to the key (`getPublicUrl` now encodes per segment).
Certified provider: **Garage `v2.4.1`** in Docker (`pnpm test:s3`, a CI step) — the planned MinIO community
server/images are no longer published. AWS S3, Backblaze B2 and Wasabi are configuration examples, not
CI-certified. **Not done (P02/P03):** libSQL + S3 upload lifecycle/access/restart, S3 fault injection, backup /
restore of objects, deployment guides. Release: fixed family → `0.11.0` via the changeset; the website's
`CURRENT_FORGE_VERSION` and package cards are deliberately unchanged until it is published.

## Production SSR consumer journey — S03 (spec 081, 2026-10-07, complete)

Spec: [081-production-ssr-consumer-journey.md](specs/081-production-ssr-consumer-journey.md). Core in PR #76 (merged),
close-out (extra negative controls, docs, CI timeout) on `feature/spec-081-s03-closeout`. **Roadmap 0.9 is complete.**

- **`@forge-cms/db`:** `LibSqlDatabaseAdapter` loads `@libsql/client`/`drizzle-orm/libsql` lazily (first operation), so
  an InMemory/D1 consumer needs no Nitro/libSQL workaround (exports unchanged; `init()` no longer opens the DB; failed
  opens are not cached; concurrent first operations share one connection; `lazy-libsql.test.ts`). Patch changeset
  `lazy-libsql-client.md` → published as `0.10.2` (PR #77).
- **`pnpm release:ssr`** (`scripts/ssr-consumer/{shared,technical,journey}.mjs`): the S01/S02 technical fixture
  (unchanged assertions, no workaround) plus the journey — tiny-project's own source in a strict packed consumer:
  bootstrap → sign in → draft → draft hidden (no-JS HTML, transfer state, admin-signed-in browser) → publish → no-JS
  SSR → hydration (1 SSR read, 0 browser reads) → edit (loaded page unchanged, no push/poll) → SPA navigation (normal
  reads) → full reload (fresh SSR, 1 + 0) → server restart → unpublish. Passes on **Node `node-server` + on-disk libSQL**
  (restart on the same file) and on the **Cloudflare Pages output under local workerd + local D1** (local evidence — not
  a remote deployment). Close-out negative controls: restricted `author -> users` relation redacted (`null`), no admin
  email/id/hash/`_sessionVersion`/role/Bearer/cookie/`AUTH_SECRET` in HTML, transfer entry or hydrated DOM; no
  `SERVER_ORIGIN_REQUIRED`/JIT/NG0/native-module diagnostics.
- **Intentional libSQL on Node:** `nitro: { externals: { trace: false } }` + `node_modules` shipped beside `dist/`
  (Nitro `externals.trace`, checked in nitropack 2.13.4); documented in `/docs/ssr`, the small-project guide and
  deployment. `InMemoryStorageAdapter` is still not durable file storage — portable files are roadmap 0.10 (P01–P03).
- **CI:** `checks` timeout 20 → 25 min (measured 13.5–14 min with the journey; 11–12 before); one `pnpm release:ssr` step.
- **Next:** roadmap 0.10 / P01 — Basic S3-compatible StorageAdapter (done in spec 082).

## Safe public hydration and transfer — S02 (spec 080, 2026-10-07)

Branch `feature/spec-080-safe-public-hydration-transfer`. Spec:
[080-safe-public-hydration-transfer.md](specs/080-safe-public-hydration-transfer.md). Guide: `/docs/ssr`
("Hydration and public transfer"). (S03 is complete — see above.)

- **Release truth (verified 2026-10-07, at close-out):** npm `latest` = `0.10.2` for the whole fixed group (lazy-libSQL
  patch; S02 was `0.10.1`). The website's `CURRENT_FORGE_VERSION` says `0.10.2`.
- **API:** `collectionResource(params, { transfer: 'public' })` / `documentResource(...)`; new type
  `ForgeResourceOptions`. Default (no option) unchanged. Integrated in `createResource`, not in the
  transport; `CmsApiService`, `ForgeAuthSession` and `/me` never transfer.
- **Eligibility:** anonymous by construction — `credentials: 'omit'`, no `authToken`, and no forwarded
  `Authorization` in the render's server context; otherwise the resource constructor throws `TypeError`.
- **Key:** `forge:public:` + `[configured baseUrl, kind, C03 request key]` — identical on server and browser
  (never S01's absolute origin). **Lifetime:** server writes only a successful, current attempt into that
  render's own `TransferState`; the browser may use it for a resource's first request while the app is first
  stabilizing (shared by identical resources), then every Forge entry is removed. `reload()`, key/route/
  credential changes and full loads read normally. **Errors** are never written.
- **tiny-project:** `provideClientHydration(withNoHttpTransferCache())`; home and post pages opt in. e2e
  asserts zero browser reads, no console problem and the state payload; its helper now waits for hydration
  before typing (SSR markup is visible before the app attaches).
- **Packed consumer (`pnpm release:ssr`):** now also builds a `/public` page with an anonymous client and
  runs the built server in Chromium: HTML + parsed `ng-state` (awkward `</script>` title round-trips, no
  secrets/A/B data/errors), transferred resource 0 browser reads vs 1 for the default control (the pre-S02
  count), DOM reused, no console problems, page change/reload read, full reload fresh, injected SSR failure
  not serialized and recovered with one read, 9 concurrent anonymous/A/B `/public` renders with the same
  single anonymous entry. CI installs Chromium before this step.
- **Gates (newly executed 2026-10-07):** lint, typecheck, test (`@forge-cms/angular` 217 = +17 in
  `transfer.test.ts`/`transfer-server.test.ts`), build, check:api (only `ForgeResourceOptions` added),
  release:verify, release:compat, release:ssr (incl. the Chromium journey), e2e:www 41/41, e2e:demo 29/29,
  e2e:tiny-project 15/15. `format:check` fails only on the maintainer's globally-ignored
  `.claude/settings.local.json` (not in git; all repo files pass). **Not run / inherited:** test:upgrade,
  test:cloudflare, test:libsql — no backend, adapter, runtime or schema change (inherited from CI).
- **Findings:** libSQL/Nitro packaging workaround for the packed consumer is
  unchanged (still isolated, still open); a failed SSR read re-renders that subtree at hydration.
- **Not done (by design):** auth/session transfer, Local API bridging, event replay, S03.

## Official product website redesign (spec 079, 2026-10-05)

Implemented on `feature/spec-079-official-web-redesign` — [PR #73](https://github.com/Andersseen/ForgeCMS/pull/73), merged. Spec:
[079-redesign-official-product-web.md](specs/079-redesign-official-product-web.md).

- Official homepage now uses the logo's ink/violet/cyan palette, a large centred product hero and
  an interactive VoltUI Schema / Content / API showcase driven by one static, explicitly illustrative
  record. Angular Movement handles one entrance and user-triggered view transitions; Lumen Icons
  supplies interface symbols. No live mutation or new backend behaviour.
- Maintainer follow-up: **Home, Demo and Docs share light/dark themes**, with a VoltUI header
  selector and Lumen sun/moon icons on mobile/desktop. Explicit choices persist under the existing
  `forgecms-theme` key; system preference is the default, storage errors are tolerated and an early
  bootstrap applies the choice before Angular renders. Panels, code, footer and navigation follow
  the same palette. No package/admin implementation changes.
- Copyable install command with success/denial feedback; keyboard-operable tabs, skip link, sticky
  homepage header and mobile Escape/focus handling. Revised capabilities, Lumea invitation, packages,
  readiness and final actions. Marketing styles remain isolated from admin and docs prose.
- Website release source was updated to **0.9.3** at the time (superseded: now `0.10.0`, spec 080), verified with `pnpm view @forge-cms/core version` on
  2026-10-05; reviewed migrations no longer claim they await a patch release. Older release entries
  below remain historical evidence, not the current npm version.
- Gates: format:check, lint, typecheck, test, build and www e2e **41/41** pass. Visual inspection:
  all three showcase views and full page at 390/768/1440/1920px, reduced motion and keyboard checks;
  both themes across Home/Demo/Docs at 390/1440px.
  Initial sandboxed integration tests failed on local socket permissions; authorised rerun passed.
- Scope: `apps/www` public presentation and spec/status docs only. Packages, other apps, backend,
  dependency manifests and lockfile unchanged; no changeset or deployment.

## Request-scoped server transport and SSR identity isolation — S01 (spec 078, 2026-10-05)

Branch `feature/spec-078-request-scoped-server-transport`. Spec:
[docs/specs/078-request-scoped-server-transport.md](specs/078-request-scoped-server-transport.md). Guide:
`apps/www/src/content/docs/ssr.md` (`/docs/ssr`). (S02 and S03 were done later — see above.)

- **Problem found:** nothing in `@forge-cms/angular` had run on a server. Relative `/api/v1` cannot resolve
  without `location` (every resource errored), a server has no cookie jar (identity undefined), the C01
  credential rule fell back to `globalThis.location`, requests were not `PendingTasks` (a zoneless render
  could serialize "Loading…"), and nothing aborted a render's direct requests on teardown.
- **Design:** Angular 21.2.10's `renderApplication` builds a new platform + root injector per request
  (verified in source), so `CmsApiService`/`ForgeAuthSession`/resources are already per render. New
  `@forge-cms/angular/server` → `provideForgeCmsServer({ origin, forwardCookies?, forwardAuthorization? })`,
  resolved per render from Angular's standard `REQUEST` token: explicit validated origin (never `Host`/
  `Forwarded`), anonymous by default, listed cookies → configured origin only, `Authorization` (opt-in) →
  origin + `trustedOrigins`, no redirects followed, `authToken` + forwarding refused, a `credentials:
'omit'` client gets no forwarded cookie. Server platform: `PendingTasks`, abort on destroy, `SERVER_ORIGIN_REQUIRED` without the
  provider. The implementation sits behind an internal token (`server-token.ts`) so browser bundles that
  don't import `/server` don't contain it. No module-global request/user state; the isolate-level
  `ForgeCmsRuntime` cache is unchanged (identity per operation).
- **Linker:** `angularLinker()` now sets `ssr.noExternal` for `@forge-cms/angular`/`@forge-cms/admin` — an
  externalized, unlinked copy failed every SSR render with a JIT error (found by the packed consumer).
- **Paths:** server routes → Local API with explicit `user`/`overrideAccess: false`; Angular components →
  `CmsApiService` + `provideForgeCmsServer`. Documented, not forced either way.
- **tiny-project:** `ssr: true` (`prerender.routes: []`), real `main.server.ts` (`REQUEST` + per-render
  provider, `FORGE_SSR_ORIGIN` / dev origin), public pages on `collectionResource` with a route-level
  anonymous client (`provideForgeCms({ credentials: 'omit' })`, preserving "public pages read as
  anonymous even for a signed-in editor"); `@angular/platform-server` added. `www`/`demo` unchanged (SPA).
- **Evidence (newly executed 2026-10-05):** `server-transport.test.ts` (33, real `platformServer`, Forge
  access to `window`/`location`/`document` fails the test); `ssr-isolation.integration.test.ts` (7: real
  runtime + handlers over HTTP, anonymous/A/B by cookie and Bearer across all 6 completion orders × 3, a
  failing and an aborted render, distinct instances, Local API with zero HTTP hits; a mutation that caches
  the context globally fails 4/7); tiny-project e2e no-JS HTML; `pnpm release:ssr` (new, CI): strict packed
  Analog 2.5.2 node-server consumer, 45 concurrent anonymous/A/B renders, linked browser+server bundles,
  no server code/secret in the browser. Manual: tiny-project production build served by `wrangler pages
dev` (local workerd + D1) rendered a published post server-side.
- **Gates:** format:check, lint, typecheck, test, build, check:api (only `@forge-cms/angular/server`
  added), release:verify, release:compat 5/5, release:ssr, e2e:www 25/25, e2e:demo 29/29,
  e2e:tiny-project 14/14, test:cloudflare, test:libsql — all newly run. test:upgrade not run (no
  schema/backend change; inherited from CI).
- **Release truth (2026-10-05):** npm `latest` = `0.9.2` (published by PR #68's run; its deploy jobs failed
  on the old health timeout). PR #69's main run (37288736715) passed every job incl. both deploy gates, so
  the timeout did not recur. Version Packages PR #70 (→ `0.9.3`, the `@forge-cms/db` patch) is open. This
  branch adds a **minor** changeset for `@forge-cms/angular` (fixed group → `0.10.0`).
- **Finding (not S01):** `@forge-cms/db`'s entry statically imports `@libsql/client`, so a Node/Nitro
  consumer using only InMemory still loads native `libsql`, which Nitro's tracer misses. The packed
  consumer works around it (inline + alias); a follow-up task is suggested.
- **Not done (by design):** TransferState/hydration (S02), production journey/deployed profiles (S03),
  Cloudflare self-subrequest on a deployed project, admin SSR.

## Cold-start D1 round trips — CI deploy health gate (2026-10-05)

The post-deploy gate (`scripts/verify-deployment.mjs`, spec 075) had never passed in CI: from GitHub's
runners (Cloudflare colo IAD) `/api/status` took 13–15 s while both D1 databases live in WEUR, so every
10 s attempt timed out (from Europe it answered in 0.3–4 s, so it looked healthy locally). Cause: schema
planning on each cold isolate ran `pragma_table_info` + `pragma_index_list` + one `pragma_index_info`
per index, **sequentially, per table** (~100 transatlantic round trips).

- `packages/db/src/sqlite-schema.ts`: `inspectTables()` reads all tables in **3 queries** (`json_each(?)`
  over a JSON array of names joined with the pragma functions — verified on real D1). Pinned by
  `sqlite-schema.test.ts` (read count constant in table count). Changeset: `@forge-cms/db` patch.
- Both apps' `/api/status` run their per-collection `count()`s concurrently.
- Not done (option if far colos are still slow): Smart Placement in the two `wrangler.toml`s.

## Angular resource reliability and peer compatibility — C03 (spec 077, 2026-10-04)

Branch `feature/spec-077-angular-resource-reliability-peer-compat`. Spec:
[docs/specs/077-angular-resource-reliability-and-peer-compatibility.md](specs/077-angular-resource-reliability-and-peer-compatibility.md).
**Roadmap 0.8 (C01–C03) is complete** once this merges. Next: **roadmap 0.9 / S01** (Analog Local API +
safe public SSR/hydration) — not started.

- **Bugs found in `createResource` (fixed):** no cancellation (the C01 signal was never passed); params →
  `undefined` did not invalidate the in-flight request, which then refilled the idle resource; `value()`
  kept the previous request's result while a different one loaded (admin editor showed document A while B
  loaded — a save in that window would write A's fields to B; edit → `new` prefilled the create form);
  nothing tied results to an identity (logout / another user left the old data and let old requests
  commit); destroy left the request running. No runtime resource tests existed.
- **Resource contract (public types unchanged):** one `AbortController` per attempt, aborted by the
  effect cleanup on new params, `reload()`, idle, credential change and owner destroy; commits only while
  not aborted and under the same credential revision (so a transport that ignores abort cannot win);
  `value()` = result of the current request key under the current credentials — reset on a new key, idle,
  failure and credential change, kept on `reload()`/same-key re-run; aborts never become `error()`;
  errors are the original `ForgeApiError`; no retries. Table in the Angular guide (`#resource-contract`).
- **Credential boundary (internal `credentials.ts`, no new main-entry export):** one revision per
  `CmsApiService` (epoch + reactively read `authToken`). `ForgeAuthSession` invalidates on login/signup
  success, every logout, the first 401 while authenticated, a failed login that clears a known user, and a
  `refresh()` that finds another user; the bootstrap `/me` and anonymous 401s do not. Values are hidden
  synchronously (computed over the revision), before Angular re-runs the effect.
- **Admin:** document editor resets `dirty`/save errors when the document identity changes; save still
  awaits the write before clearing `dirty`/navigating (now pinned by tests). Workspace unchanged.
- **Peers (proven by `pnpm release:compat`):** `@forge-cms/angular` `@angular/core|router`
  `^21.0.0 || ^22.0.0`; `@forge-cms/admin` `@angular/* ^21.2.0` (VoltUI 1.x limit), `rxjs ^7.8.0`,
  `@voltui/components ^1.0.1`, `lumen-icons ^0.2.0`, optional `@babel/core ^7.28.0`, `vite ^7 || ^8`.
  Before: exact pins that the repo's own app versions failed under a strict install (VoltUI 1.1.0, rxjs
  7.8.2, Vite 7.1.4).
- **Found by the matrix: `@forge-cms/angular` alone could not be production-built with Vite/Analog**
  (Analog links only `fesm20` APF files; Forge's `ngc` output stayed unlinked → `JIT compiler
unavailable`). The linker moved to new **`@forge-cms/angular/vite`** (optional peers
  `@angular/compiler-cli`, `@babel/core ^7.28.0 || ^8.0.0` — Angular 22 needs Babel 8 — and `vite`);
  `@forge-cms/admin/vite` re-exports it. API baseline: only that subpath added.
- **Matrix** (`scripts/verify-angular-compat.mjs`, CI `checks` job): external Vite +
  `@analogjs/vite-plugin-angular` apps from packed tarballs, `strict-peer-dependencies=true`,
  `auto-install-peers=false`; single-copy check (store + real-path resolution from app/Forge/VoltUI),
  `tsc` + `ngc` strictTemplates (typed C02 client + resources + `@ts-expect-error`s, admin routes/layout),
  production `vite build`, bundle fully linked / one `getBaseHrefFromDOM` / no server code. Combinations
  run 2026-10-04: `angular-min` (Angular 21.0.0, TS 5.9.2, rxjs 7.8.0, Vite 7.0.0, Babel 7.28.0),
  `admin-min` (21.2.0, VoltUI 1.0.1), `current` (21.2.10, VoltUI 1.1.0, Vite 7.1.4), `latest-21`
  (21.2.25, `@angular/build` 21.2.24, TS 5.9.3, Vite 8.3.2, vite-plugin-angular 2.8.0, Babel 7.29.7),
  `angular-22` (22.2.1, TS 6.0.3, Vite 8.3.2, Babel 8.0.6). Third-party strict-install needs satisfied in the
  consumer: `@angular/cdk` (VoltUI → ng-primitives) and `@emnapi/*` (`@angular/build` → rolldown wasm).
- **Duplicate-Angular evidence:** strict install rejects the 2026-09-17 pattern (admin re-pinned to exact
  `@angular/* 21.2.0` vs an app on 21.2.10 — `ERR_PNPM_PEER_DEP_ISSUES`, pnpm 10.11.0 and 10.18.3). A lenient
  pnpm 10 install of the same no longer creates a second copy (it warns and links the app's), so the
  store/path/bundle detectors are proven by unit fixtures of the incident layout
  (`scripts/angular-compat.test.mjs`), not by a live duplicate.
- **Tests:** `packages/angular/src/resources.test.ts` (34; 20 fail on the old implementation),
  `packages/admin/src/content-resources.test.ts` (8; 5 fail on the old code, 3 pin the save semantics),
  `scripts/angular-compat.test.mjs` (9). Angular/admin tests now use `TestBed` + jsdom (devDependency) to
  flush effects.
- **Release truth (verified 2026-10-04 against npm and CI):** npm `latest` = **`0.9.1`**, published
  16:12Z by the release job of the PR #66 merge run (37215083001); `0.9.0` (C01 + C02) at 06:51Z by the PR
  #64 merge run. Per-package GitHub releases `@forge-cms/*@0.9.1` exist. `main` manifests `0.9.1`; no pending
  changeset before this branch, which adds one `patch` (→ `0.9.2`). Website `CURRENT_FORGE_VERSION` →
  `0.9.1`, roadmap 0.8 complete / 0.9 next.
- **Deploy gate flake (open):** in run 37215083001 both post-deploy health gates failed — every
  `/api/status` attempt **timed out** (10 s × 12), unlike the earlier 503 drift. Re-running
  `scripts/verify-deployment.mjs www` and `demo` at ~16:35Z: both healthy (200 on attempt 1). Cause not
  investigated (no code change here).
- **Gates (local, 2026-10-04, newly executed):** format:check (only the git-ignored `.kilo/` worktree
  warns), lint, typecheck, test, build, check:api, release:verify, **release:compat (5/5)**, e2e:www 25/25,
  e2e:tiny-project 13/13, e2e:demo 29/29. Not run: test:cloudflare/libsql/upgrade (no backend change; CI
  runs them), e2e:www:prod. Cached vs new detail in spec 077's Outcome.
- **Not done (by design):** SSR / roadmap 0.9; Angular 19/20; admin on Angular 22 (VoltUI); caching,
  retries, `isRefreshing`; a non-reactive `authToken` function cannot trigger a resource reload.

## Production recovery — both Pages apps healthy (2026-10-04)

Operator follow-up to specs 074/075; no code or package change. Remote plans still showed one blocking
change per app; after a fresh `wrangler d1 export --remote` (outside git) and a local rehearsal, the
reviewed migrations were applied with `apps/upgrade-rehearsal/ops/remote-migrate.ts`:
`20260930_001_posts_status` → `forge-cms`, `20260930_001_media_storage_key` → `forge-cms-demo`. Each is
recorded once, a fresh plan reports no changes, a rerun is `already-applied`, and a post-migration export
matches the backup table-for-table (no reseed). `scripts/verify-deployment.mjs www` and `demo` pass.
Evidence: [DEPLOYMENT-HEALTH.md](DEPLOYMENT-HEALTH.md#status-log). Not exercised by the agent: the
published demo login against production (the demo's users table is unchanged). The official site's D1
has no users rows (pre-existing; its seed sentinel was already present), so `/admin` login on
`forge-cms.pages.dev` has no account — the published credentials are the demo's.

## Honest schema-to-wire types — C02 (spec 076, 2026-10-02)

Branch `feature/spec-076-honest-schema-to-wire-types`. Spec:
[docs/specs/076-honest-schema-to-wire-types.md](specs/076-honest-schema-to-wire-types.md).

- **Typed client, no codegen (`@forge-cms/angular`).** `ForgeSchema<typeof collections, [typeof global]>`
  from `import type` + `injectForgeClient<S>()` (the same `CmsApiService` instance, now
  `CmsApiService<S = UntypedForgeSchema>`). Projections: `ForgeDocument<S, slug, depth, locale>`,
  `ForgeCreateInput`, `ForgeUpdateInput`, `ForgeWriteResult` (`doc | { id }`, spec 068),
  `ForgeGlobalDocument`/`ForgeGlobalInput`, `ForgeWhere`/`ForgeSort`/`ForgeQueryOptions`. Reads: dates
  `string`; `access.read` rule → optional; `access.read: []` → absent; non-required → optional + `null`;
  `depth: 1` → target `| null` (single) / readable targets (many), targets not populated further and
  keep per-locale maps; localized → map without `locale`, string with it. Creates require only
  required fields without default/auto-slug and refuse `id`/timestamps/never-writable fields.
- **Untyped escape hatch:** `inject(CmsApiService)` → `UntypedDocument`, `Record<string, unknown>`
  payloads. The per-method `<T>` response generics are **removed** (migration in the changeset and the
  Angular guide); resources take `<Schema, slug, depth>` instead of `<T>`. Admin stays untyped.
- **Core DSL (types only):** `defineField.*` capture options as `const` literals (overload pairs, to
  keep callback contextual typing); `defineCollection`/`defineGlobal` keep `drafts: true`
  (`DraftsFlag`); `FieldDefinition`'s options parameter unconstrained (weak-type check); new
  `FieldInputValue`/`InferInputFields`/`FieldOptionsOf`. `defineUsersCollection()` keeps a literal slug.
- **Finding 24 closed — dates.** One representation: `toISOString()` string at rest, on Local API reads
  and on the wire. Runtime `canonicalizeDates` (create, prepareUpdate, updateGlobal, preview; nested
  composites too); `fromDbValue('date')` returns the canonical string, not a `Date`. **Bug fixed:** a
  numeric timestamp passed validation and read back `null` on libSQL/D1 (a number on InMemory). Local
  API date reads on SQL are now strings (intentional pre-1.0 migration). Also fixed: a required
  localized field accepted `{}` and read back absent.
- **Evidence:** `packages/angular/src/typed-client.test.ts` (positive + 28 `@ts-expect-error`, each
  checked to fail for the intended reason), core/runtime type tests, `runtime/src/dates.test.ts`
  (InMemory + libSQL), `apps/tiny-project/src/tests/wire-types.integration.test.ts` (real HTTP through
  public handlers + typed client, in-memory and libSQL: dates, depth 0/1, inaccessible/dangling/draft
  targets, hidden field, localized, draft workflow, write receipt, global), and a typed packed consumer
  in `release:verify` (core + angular tarballs only, `@ts-expect-error`s, browser output free of the
  server module/`@forge-cms/core`/hook marker; angular's packed JS must not import core).
- **Dogfood:** demo admin dashboard + media library use `injectForgeClient<DemoSchema>()`
  (`apps/demo-aesthetics/src/app/forge-schema.ts`); `isoDate()` and the booking cast removed. The demo's
  built browser assets contain no server code (all markers only under `_worker.js/`).
- **Release truth (verified 2026-10-02):** npm `latest` = **`0.8.3`**, published by the PR #62 merge
  run's release job — so it already contains C01's code; C01's changelog entry is the pending minor
  changeset (→ `0.9.0`). No `v0.8.3` aggregate tag/GitHub release was found. That run's two deploy
  health gates failed (`503 RUNTIME_STARTUP_FAILED`, blocking schema drift): the production migrations
  from spec 075 were not applied yet (done 2026-10-04, entry above). This branch adds one `patch` changeset (the group
  moves to `0.9.0` via C01's minor). Website version → `0.8.3`, roadmap C02 complete / C03 next.
- **Not done (by design):** C03 (stale requests, resources, peers), Local API populated-relation types,
  typed `blocks` rows, `where` value typing, `afterRead`-hook reshaping, depth/locale for globals.
- **Next: C03** — not started.

## Angular transport + public-surface reliability — C01 (spec 075, 2026-09-30, merged 2026-10-02)

Merged to `main` in PR #62 (`ca35e48`, 2026-10-02). Spec:
[docs/specs/075-angular-transport-and-public-surface-reliability.md](specs/075-angular-transport-and-public-surface-reliability.md).

- **Done (tested):** `@forge-cms/angular` transport boundary (`transport.ts`: one URL joiner, per-segment
  encoding, `credentials`/`trustedOrigins`/`transport` options, `{ signal }` on every method), one
  `ForgeApiError` (`kind` http/network/aborted/invalid-response; old error classes are subclasses),
  `/me` 401 → anonymous vs outage → `'error'`, failed logout keeps its error, no retries. 122 unit tests
  - real-HTTP custom-mount fixture (`apps/tiny-project/src/tests/custom-mount.integration.test.ts`).
    Admin `describeAdminError` reads structured status; new `describeSessionError`. Minor changeset
    (→ npm `0.9.0`), API baseline updated (additions only).
- **Apps:** route params decoded per segment (`routeParam`); safe startup diagnostics (`/api/status` →
  503 with stage/reason, failed startup not cached); Lumea public error/retry state on every page;
  www hero overflow at 390px fixed, canonical/OG metadata, route titles, roadmap 0.8 in progress.
  Demo e2e 23/23 + responsive 6/6; www production-build e2e (`pnpm e2e:www:prod`) 11/11.
- **Deploy:** `scripts/verify-deployment.mjs www|demo` (replaces the demo-only script), post-deploy
  gates for both Pages projects, secret-name preflight. Runbook: [DEPLOYMENT-HEALTH.md](DEPLOYMENT-HEALTH.md).
- **Production 500 root cause (verified from Pages logs):** not `AUTH_SECRET` (set on both projects) but
  blocking drift — demo `media._storageKey` (9 static-image rows), www `posts._status` (1 row).
  Migrations written, D1 backed up (outside git), rehearsed locally (plan → no changes); demo build on
  the migrated copy passes the health gate. Applied to production on 2026-10-04 (production recovery
  entry above).
- **Release truth (as of 2026-09-30; superseded):** npm `latest` was `0.8.2`; PR #61's `0.8.3` had not
  published. The PR #62 merge run then published `0.8.3` on 2026-10-02 — see the spec 076 entry.
- **Gates (local, 2026-09-30):** format, lint, typecheck, test, build, libsql, cloudflare, upgrade,
  check:api, release:verify green (one `@forge-cms/db` test flaked under load, passed on rerun).
- **Left (closed 2026-10-04):** apply the two production migrations, then confirm both remote health
  gates — both gates failed after the PR #62 deploy; recovered by the production recovery entry above. Finding 24 → closed by C02
  (spec 076).

## Historical upgrade and backup/restore rehearsal — M03 (spec 073, 2026-09-29)

Roadmap 0.7, third and last packet: **roadmap 0.7 (upgrade safety) is complete.** See
[docs/specs/073-historical-upgrade-and-backup-restore-rehearsal.md](specs/073-historical-upgrade-and-backup-restore-rehearsal.md)
and the operator runbook [BACKUP-RESTORE.md](BACKUP-RESTORE.md).

- **Release truth (verified 2026-09-29 against npm, GitHub and CI logs):**
  - npm `latest` = **`0.8.2`**; `main` manifests `0.8.2`; no pending changeset before this work (this
    branch adds one runtime `patch`).
  - npm `0.8.1` (run on `f4c22a9`) **already contains M02's code**; its changeset was still pending, so
    the M02 changelog entry is in `0.8.2` (same code). The spec 072 prose "M02 ships as `0.8.1`" is
    right about the code, not the changelog.
  - **No `v0.8.1` aggregate tag/release exists.** Root cause: that run also opened a Version Packages
    PR, and `changesets/action` left `HEAD` on its `changeset-release/main` commit;
    `create-github-release.mjs` compared `HEAD^1`. Fixed: it now compares the triggering commit
    (`GITHUB_SHA`) with its first parent (`releaseCommit`, tested, replayed on `f4c22a9`). Historical
    tags unchanged. **Maintainer action:** create `v0.8.1` at `f4c22a9` by hand if wanted.
  - Website `CURRENT_FORGE_VERSION` → `0.8.2` (published), roadmap section shows 0.7 complete.
- **Provenance:** each fixture version was traced to the CI run that published it (not the tag):
  `0.4.0` ← `7103653`, `0.5.0` ← `29643d1`, `0.6.0` ← `d2ff7dd`, `0.7.0` ← `7248ec8`, `0.8.0` ←
  `47dfae2`, `0.8.1` ← `f4c22a9`, `0.8.2` ← `830fb9d`. Fixtures are generated from the **published
  tarballs** (npm integrity recorded).
- **Checkpoints, decided from dumps generated by every release 0.4.0 → 0.8.1:** fixtures **0.4.0**
  (baseline; patch-shaped history, no `_sessionVersion`, `_forge_api_keys`, an app-written object with
  custom metadata), **0.6.0** (full snapshots, localized values — 0.4.0/0.5.0 cannot persist one,
  probed —, `_sessionVersion`, bootstrap claim, intents table), **0.8.0** (existing `_forge_schema`).
  No fixture for 0.5.0 (bootstrap table only, same DDL as 0.6.0), 0.7.0 (dump identical to 0.6.0),
  0.8.1/0.8.2 (identical to 0.8.0 at rest). libSQL and D1 dumps are byte-identical for every release.
- **New private workspace `apps/upgrade-rehearsal`** (84 KB of fixtures): generator (maintainer-only,
  network, deterministic, refuses to overwrite), hash-checked fixtures, current model with three
  reviewed migrations (rename, index → unique, required backfill), `pnpm test:upgrade`.
- **Evidence (`pnpm test:upgrade`, 33 tests: 21 fast + 12 rehearsals):** for each fixture × {on-disk
  libSQL, local D1/R2}:
  - upgrade: expected blocking plan → `syncSchema()` refuses → 3 migrations applied → clean plan;
    historical logins + `handleMe` + roles, hashes untouched, one admin, API key valid / revoked key
    refused, stable ids (users, content, media, versions, keys), exact values, populated relations,
    restrict delete refused, no `passwordHash` over HTTP, draft visibility (anonymous / trusted /
    editor), locales, global, history + restore (legacy patch semantics on 0.4.0), files via
    `handleFile` (bytes, content type, metadata), edits/creates/publish/signup, unique slug enforced,
    rerun → `already-applied`, edited migration → checksum mismatch;
  - backup/restore: pending storage intent, quiesce, cold libSQL copy / `wrangler d1 export --local`,
    keys from the snapshot, objects + SHA-256 manifest (no secrets), source deleted, empty target
    proven, restore (DB then objects, verified), same history/counts/ledger, logins again, writes,
    files, `reconcileStorage()` once then no-op; a tampered export is refused.
  - Fast suite: fixture hashes/provenance/representations, awkward keys, missing object → no
    manifest, corrupt object/DB, deleted file, non-empty target.
  - Durations (small fixture, laptop): libSQL phases 0–115 ms; D1/R2 0.43–1.9 s per phase (load,
    upgrade, backup, restore, verify); the whole command 15–30 s.
- **Package fix (patch changeset, `@forge-cms/runtime`):** `reconcileStorage()` threw "`_forge_storage_intents`
  not registered" on a site without upload collections — found by the new packed upgrade consumer in
  `release:verify`. Now a no-op with an empty report (regression test on libSQL).
- **Release gate:** `pnpm test:upgrade` runs in the CI `checks` job, which `release` needs.
  `release:verify` compiles and runs a packed consumer of the runbook's API (`planSchema`,
  `runMigrations`, `planMigrations`, `readMigrationHistory`, `defineMigration`, `reconcileStorage`).
  `main` has no branch protection, so the check gates publishing, not merging.
- **Not done (by design) / limits:** no remote D1/R2 rehearsal, no S3 (P01–P03), no multi-database auth
  backup, no online DB + R2 snapshot, no point-in-time recovery, no maintenance mode, no public
  backup API. `StorageAdapter.list()` still has no cursor (R2 caps at 1000) — input for P01/P03.
  Finding 24 (dates) stays for C02. libSQL profile objects use `InMemoryStorageAdapter` until S3.
- **Still external:** both Pages projects need `AUTH_SECRET` (≥ 32 bytes), then `planSchema()` on their
  D1 — and now a backup per BACKUP-RESTORE before any migration.
- **Next:** roadmap 0.8 / **C01** (configurable Angular transport and structured errors), the first
  npm `0.9.0` work. Not started.

## Reviewed migration execution — M02 (spec 072, 2026-09-29)

Roadmap 0.7, second packet, plus two release-hygiene fixes. See
[docs/specs/072-reviewed-migration-execution.md](specs/072-reviewed-migration-execution.md) and the
operator guide in [SCHEMA-UPGRADES.md](SCHEMA-UPGRADES.md#operator-guide).

- **Release truth (2026-09-29).** PR #54 had already merged: npm **`0.8.0`** = specs through 071
  (M01 included), tagged `v0.8.0` at `47dfae2` (correct commit). npm never reuses a version, so
  `0.8.0` cannot be Angular DX.
  - **Maintainer decision:** npm `0.8.x` is the roadmap 0.7 upgrade-safety line (M02/M03 are `patch`),
    and roadmap 0.8 Angular DX publishes as npm **`0.9.0`**. From here on npm minors are one ahead of
    roadmap labels (policy table in the ROADMAP header).
  - `pnpm changeset status` now bumps everything at patch → **`0.8.1`**. PR #56 (Version Packages)
    updates itself after merge.
- **Aggregate tag bug, root-caused from the CI log of `7248ec8`.** On the 0.7.0 publish run,
  `publish-unpublished.mjs` hit registry lag right after `changeset publish` (`npm view` 404, then
  `E409 previously staged`). The step failed, so `release:github` never ran on the publishing commit.
  The next unrelated push tagged `v0.7.0` because the script tagged `GITHUB_SHA` with whatever
  `package.json` said. `v0.6.0` has the same history (PR #43's run failed the same way).
  - **Fix:** `scripts/release-decision.mjs` (pure, `node --test`, part of `pnpm test`).
    `create-github-release.mjs` tags only when HEAD's version differs from its first parent's (CI
    checkout depth 2); an unreadable parent never tags.
  - `publish-unpublished.mjs` treats E409/E403 "already published" as success.
  - Replayed on history: `7248ec8` → tag; `2ec5208`/`c1bb75f` → no tag. Historical tags unchanged.
- **Gap reproduced first:** a v1 `headline` → v2 `title` rename was refused by `syncSchema()`. There
  was no ledger or runner; the only path was hand SQL plus a hand `DELETE FROM "_forge_schema"`.
- **Now (`@forge-cms/db`):**
  - `defineMigration` (declarative statements + bound args, explicit `destructive`, optional
    `resetBaseline`, validated before I/O) and a SHA-256 checksum (golden-tested).
  - The `_forge_migrations` ledger. It is created by the M01 planner, so it works while app tables are
    blocked, and it refuses to trust a drifted ledger.
  - `runSqliteMigrations`: one transactional batch per migration (prefix guard → unique claim →
    baseline resets → SQL → `applied`), then a fence and reconcile after a failure.
  - Optional `DatabaseAdapter.runMigrations?`/`readMigrationHistory?`, implemented by libSQL and D1.
    InMemory reports `MIGRATION_UNSUPPORTED`.
- **Now (`@forge-cms/runtime`):** `runMigrations()` (validate → `planSchema` → migrations →
  post-flight `syncSchema` + `planSchema`; a post-flight failure says "committed, NOT rolled back"),
  `planMigrations()` and `readMigrationHistory()`. `init()`/`syncSchema()` are unchanged and never
  migrate.
- **Evidence:**
  - `runMigrationContractTests` on on-disk libSQL (13, via the runtime) and local D1 (11). It covers:
    - seeded rename, required backfill, drafts enable and index → unique;
    - a localized conversion whose post-flight fails as committed, then is forward-fixed by a
      baseline-only migration;
    - duplicate invocation; edited/reordered/removed histories;
    - divergent and same-migration runners with a deterministic batch barrier;
    - mid-batch failure → refusal → approved retry;
    - lost response → `reconciled`; lost request → `failed`.
  - The engine suite on libSQL (13) adds an unreachable DB (`OUTCOME_UNKNOWN`, then a safe rerun), a
    late in-flight batch blocked by the fence, `replaceFailed`, the destructive gate and "no args in the
    ledger", and a replay of the retry/replace ABA race that review found (fixed: `attempts` never
    decreases). Pure suite (38).
  - **Not verified:** remote D1 and Turso.
- **Not done (by design):** no down migrations, no CLI, no automatic startup migration, no remote DB
  touched, the demo's `site_settings` → global move not run, finding 24 (dates) left for 0.8 C02.
- **Still external:** both deployed Pages projects need `AUTH_SECRET` (≥ 32 bytes) before they can
  start (spec 069), then a `planSchema()` against their D1.
- **Next:** roadmap 0.7 **M03** (upgrade + backup/restore rehearsal). Not started.

## 0.7 consolidation and dogfood refresh (spec 071, 2026-09-28)

A checkpoint between M01 and M02, not a roadmap packet. See
[docs/specs/071-0.7-consolidation-and-dogfood-refresh.md](specs/071-0.7-consolidation-and-dogfood-refresh.md).

- **Release truth (verified from manifests, tags, npm and GitHub):**
  - npm family is **`0.7.0`**, which contains specs through **069** (roadmap 0.6 complete);
  - **M01 (spec 070) was on `main` but unpublished**. Its changeset was `minor`, so PR #54 published
    it as **`0.8.0`** (merged 2026-09-28 19:03 UTC). _Resolved by spec 072: npm `0.8.x` is the
    upgrade-safety line; Angular DX becomes npm `0.9.0`._
  - the `v0.7.0` GitHub release tag points at `2ec5208` (the M01 merge), not at the published source
    (`7248ec8`). The release job tags the `main` HEAD it runs on; `v0.6.0` has the same offset.
- **Current:** roadmap 0.6 complete; roadmap 0.7 in progress (M01 done on `main`, **M02 next**, M03
  pending). README, `docs/README.md`, the ROADMAP header, the 0.7 brief, QUICKSTART and the website
  say this. The website's package cards derive from one constant
  (`apps/www/src/app/forge-release.ts`).
- **Website:** new positioning, a "What works today" section, a Local API explainer, ten package
  cards, and a roadmap checkpoint list. New `/docs/schema-upgrades`. The intro, quickstart,
  deployment and concepts pages no longer say "additive only / no migration step" or list shipped
  query gaps. The demo dialog closes on Escape and takes focus.
- **Demo re-dogfooded** (details in [DEMO-FINDINGS](DEMO-FINDINGS.md#status-07)):
  - migrated: typed Local API (8), `findOne` + `containsValue` (10), and the cookie session + guard (12);
  - the bearer token in `localStorage` had kept staff signed in after "Log out";
  - package content/users routes replace three app-local admin pages;
  - rationale rewritten: `/api/site/*` kept on purpose (15);
  - comment only: binding names (14);
  - retained until M02: `site_settings` as a collection, because the persistent D1 row needs a data
    migration (4);
  - new finding 24: `date` is typed `Date` but travels as a string, and against D1 the demo showed
    blank journal dates;
  - also fixed: specialist photos never rendered; the browser cached `/api/site/*` for 60 s, so an
    editor's reload after Publish showed stale content.
- **Generic defects fixed (`@forge-cms/admin`, patch changeset):**
  - the workspace list requests `depth: 1`, so relation and upload cells are no longer ids;
  - wide lists and the users table scroll in place instead of widening the page on phones;
  - the sidebar and theme toggles and boolean switches have accessible names.
- **Strata:** tiny-project serves `GET /api/v1/:collection` **and** `GET /api/v1/:collection/:id`
  through `CollectionsController`. The context comes from `createForgeReadContext`, which is
  read-only and throws on non-GET/HEAD.
  - Mutations stay H3.
  - `read-parity.test.ts` (9 tests, 15 request comparisons) compares the former H3 handlers and the Strata plugin on two h3
    apps: status, headers and body.
  - Strata is only in the Nitro worker chunk.
  - No `packages/*` depends on Strata, and Server Components are not consumed (see the ARCHITECTURE
    note and the future slice).
- **Operational (found, not changed): both deployed apps answer 500 on every API route.** The Pages
  projects `forge-cms` and `forge-cms-demo` have **no secrets**. Since spec 069 a build without
  `AUTH_SECRET` (≥ 32 bytes) refuses to start, which fits. Schema drift (070) may also apply once the
  secret is set. **Action:** set `AUTH_SECRET` on both projects, then run `planSchema()` against both
  D1 databases. Worker logs were not read.
- **Next (at the time):** roadmap 0.7 **M02**, since delivered by spec 072.

## Schema drift detection and upgrade planning — M01 (spec 070, 2026-09-28)

Roadmap 0.7, first packet. See
[docs/specs/070-schema-drift-detection-and-upgrade-planning.md](specs/070-schema-drift-detection-and-upgrade-planning.md)
and the consumer guide [SCHEMA-UPGRADES.md](SCHEMA-UPGRADES.md).

- **Reproduced first** (on-disk libSQL, v1 → v2 through a new adapter): pre-M01 `syncSchema()` resolved
  for these changes and left the old schema in place:
  - a removed field;
  - `text` → `number`;
  - `drafts`/`upload` enabled (no `_status`/`_storageKey`: `generateAddColumnSql` only walked fields);
  - `index` → `unique` (index stayed non-unique) and `unique` → `index` (stayed unique);
  - a removed index;
  - a compound unique `(a,b)` → `(a,c)` (both enforced);
  - `localized` on;
  - relation `many` on;
  - a new required field on a table with rows.

  A new unique index over duplicate rows failed with a raw `CREATE UNIQUE INDEX` driver error.

- **Now:**
  - `syncSchema()` plans before it touches anything. SQLite metadata is read with
    `pragma_table_info`/`pragma_index_list`/`pragma_index_info` using bound names, then compared with
    the one desired model (`desiredTableSchema`, which the DDL also uses) and a per-table semantic
    baseline in the new internal table `_forge_schema`.
  - Changes are classified `safe-additive` / `manual-migration` / `unsupported` / `informational` in a
    deterministic `SchemaPlan`. Types compare by SQLite affinity; indexes by ordered columns and
    uniqueness.
  - Aggregate probes (row/NULL/draft counts, duplicate groups excluding NULLs) decide data-dependent
    cases.
  - Blocking drift → `SchemaDriftError` (`code: 'SCHEMA_DRIFT'`, `.plan`) with **nothing executed**.
    Otherwise all safe DDL plus the baseline upserts run as **one** transaction (libSQL
    `batch('write')`, D1 `batch()`).
  - `ForgeCmsRuntime.planSchema()` covers collections, `_global_*`, `_versions_*`,
    `_forge_storage_intents` and, through the new optional `AuthAdapter.planSchema()`,
    `_forge_bootstrap`/`_forge_api_keys`. `runtime.syncSchema()` refuses before any area syncs.
  - New optional `DatabaseAdapter.planSchema()`: libSQL and D1 implement it; InMemory returns an
    empty plan. `runtime.planSchema()` refuses an adapter without it.
  - Spec 062's duplicate-version message is kept.
  - Review found that generated index names can collide across tables: SQLite index names are
    database-wide, and `IF NOT EXISTS` skipped the second index silently. A collision is now
    `unsupported`.
  - Renames are never inferred; no DROP, retype, rebuild or backfill; no `NODE_ENV` or `force`.
- **Evidence:** `runSchemaDriftContractTests` (26 scenarios) passes on on-disk libSQL and on the real
  local D1 binding. Also: `schema-plan.test.ts` (kind matrix, affinity, formatter) and
  `runtime/src/schema-drift.test.ts` (cross-area plan-before-mutation, internal tables, uninspectable
  adapter). The D1 unit mocks answer the new PRAGMA reads.
- **First upgrade of an existing database:** no baseline exists. Physical checks all run; semantic
  changes made _before_ the upgrade (localized, cardinality, kind within TEXT, required, defaults)
  cannot be detected and are reported as `baseline-recorded`. After a hand migration of a semantic
  change, `DELETE FROM "_forge_schema" WHERE "id" = '<table>'` re-baselines that table.
- **Operational:** a deployed D1 whose schema drifted over time (e.g. removed fields) now **refuses to
  start** instead of silently serving. Run `runtime.planSchema()` against the `apps/www` and
  `apps/demo-aesthetics` production databases before deploying. Remote D1 (whose authorizer must allow
  `pragma_*()` table-valued functions and `sqlite_master` reads, proven on local workerd only) and
  Turso were not exercised.
- **Recorded limits:** tables of removed collections are not reported; validation-only options (select
  `options`, min/max) are not tracked; the runtime plans once and each area's sync plans again (extra
  reads at startup).
- **Suggested next step (at the time):** M02, since delivered by spec 072.

## Auth abuse bounds and certification — H04, roadmap 0.6 complete (spec 069, 2026-09-28)

The last 0.6 packet. See
[docs/specs/069-auth-abuse-bounds-and-certification.md](specs/069-auth-abuse-bounds-and-certification.md).

- **Reproduced first** (probe on the unfixed code):
  - login read a 5 MiB body to the end;
  - a JSON `null` auth body was a `500`;
  - a 1,000,000-character password reached PBKDF2 on login and signup;
  - an unknown email ran 0 PBKDF2 derivations, a wrong password 1;
  - there was no throttle contract;
  - **the apps' `devMode: !env?.AUTH_SECRET` let a production deploy without a secret accept an admin
    token forged with the public dev secret**, and `AUTH_SECRET=x` was accepted;
  - a 10 MB token reached HMAC and a 5 MB API-key id reached the database;
  - an unexpected login error's message (with the password in it) was logged;
  - the `/api/auth/users*` routes buffered a body before checking admin.
- **Now:**
  - login/signup bodies are stream-capped at 8 KiB (`readBoundedJsonObject`, `413 PAYLOAD_TOO_LARGE`);
  - `PasswordPolicy.maxLength` (default 1024, ≤ 4096) is checked before PBKDF2 on every path;
  - emails (254), names (256, new `invalid-name`), Forge tokens (8192) and API keys are bounded;
  - login always runs exactly one verification (a dummy hash for unknown accounts);
  - `AuthHandlerOptions.throttle` (`AuthAttemptThrottle`) is the host's login/signup limiter hook
    (`429 RATE_LIMITED`, validated `Retry-After`, fails closed);
  - `AUTH_SECRET` must be ≥ 32 bytes outside `devMode`; the apps use `devMode: import.meta.dev === true`;
  - auth logs carry `{ operation, error: <class> }` only (`AuthResolutionError` behind content routes);
  - admin user routes authenticate first, then read a bounded body; tiny-project's bootstrap route too.
- **Evidence:**
  - `packages/auth/src/auth-bounds.test.ts` (32) and `packages/runtime/src/auth-abuse.test.ts` (23);
  - the Angular client keeps 413/429 code and status;
  - workerd: Miniflare's Rate Limiting binding wired to the hook (`auth-throttle.test.ts`) — the remote
    Cloudflare service was not exercised;
  - tiny-project E2E: signup escalation after bootstrap, 413/400/parity, bounded admin routes, CSRF on
    logout.
- **Recorded, not changed:**
  - PBKDF2 stays at 100,000 iterations (below OWASP's 600,000; CPU cost on Workers). A versioned hash
    format is a post-1.0 follow-up. Local workerd does not cap iterations.
  - Nitro 2's Cloudflare entries buffer request bodies before routes run, so on the Pages apps
    Cloudflare's request limit is the outer bound.
  - h3 1.15's Node body stream cannot be cancelled safely; the apps use `toCancellableWebRequest`.
  - Signup's `409` still reveals a registered email (product contract).
- **Operational:** a deploy whose `AUTH_SECRET` is missing or shorter than 32 bytes no longer starts —
  check `apps/www` and `apps/demo-aesthetics` production secrets before deploying.
- **Roadmap 0.6 is complete** (status table in
  [0.6-auth-data-integrity.md](roadmap/v1/0.6-auth-data-integrity.md)). Version retention without
  cleanup and inert `versions.autosave` are current semantics, with post-1.0 follow-ups.
- **Next step (done since):** roadmap 0.7 / M01 — spec 070 above.

## Write access consistency (spec 068, 2026-09-28)

Closes the two cross-cutting items the spec 066/067 reviews recorded. See
[docs/specs/068-write-access-consistency.md](specs/068-write-access-consistency.md).

- **Reproduced first** (probes on the unfixed code):
  - an update response returned a document the caller's read rule hid;
  - an access-checked `delete()` returned the raw row, `read: () => false` fields included;
  - a global update returned a global its read query hid;
  - on libSQL with a held write, an update and a delete granted by `{ region: 'eu' }` both applied
    after another writer had moved the row to `us`.
- **Now:**
  - Access-checked writes (collections and globals) return the read-prepared document, or only
    `{ id }` when the caller could not read it (rule, query or draft).
  - A query-returning update/delete rule is ANDed into the write's own condition: plain, versioned
    and cascading writes, and global updates. A row moved out of scope in between is a `409` with
    nothing written.
  - Trusted results and the HTTP envelope are unchanged.
- **Evidence:**
  - `packages/runtime/src/write-access.test.ts`;
  - `runWriteAccessContractTests` (with the new `createWriteHold`) on InMemory, on-disk libSQL and
    local D1.
  - Two draft tests now read back as an authenticated caller.

## Upload storage lifecycle — D04 complete (spec 067, 2026-09-28)

Roadmap 0.6 D04 part 2 (and D01's DB + object-storage rows). See
[docs/specs/067-storage-lifecycle-durable-intents.md](specs/067-storage-lifecycle-durable-intents.md).

- **Reproduced first** (probes on the unfixed code):
  - a failed upload create whose cleanup failed left an unrecorded orphan object;
  - a delete whose object delete failed left `docs 0, objects 1` and one log line;
  - `handleFile` gave an anonymous caller `200 secret-bytes` for an owner-only **draft**, and served
    keys no document owns;
  - two libSQL clients editing different locales of a collection document both succeeded and lost
    one.
- **Now:**
  - **Durable storage intents** (`_forge_storage_intents`):
    - written before an upload's object is stored, and removed in the same batch that creates its
      document;
    - written in the same batch as an upload document's delete, and removed after the object delete;
    - `runtime.reconcileStorage()` works leftovers off: claim-first, never deletes an owned object,
      upload grace period (1 hour), concurrent-safe;
    - upload cleanup only deletes an object while its intent still exists, so a committed document
      never loses its object;
    - deletion intents count against the 25-operation batch cap.
  - **`handleFile` applies the owning document's read access** (by `_storageKey`, through
    `findByID`). Everything else is `404`. Authenticated hits are `private, no-store`, and a 500 no
    longer echoes the storage error message.
  - **Collection locale merges** are CAS-guarded (`updated_at` + `afterStamp`, shared with spec 066).
  - Cleanup logs carry the key and error message only.
- **Evidence:**
  - `packages/runtime/src/storage-lifecycle.test.ts` (14 tests, including on-disk libSQL);
  - `runLocaleMergeContractTests` (plain + versioned) on InMemory, libSQL and D1;
  - real D1 + R2 in workerd: R2 failure after a D1 delete, and after a failed create, both
    reconciled; `handleFile` access;
  - a **browser upload E2E** (`apps/demo-aesthetics/e2e/media-upload.spec.ts`).
- **Migration:** upload rows from before spec 063 (no `_storageKey`) are no longer served by
  `handleFile`. Backfill `_storageKey` from the `url` key.
- **D04 is complete** (specs 066 + 067). Residuals, by design:
  - a reconciler dying between claim and delete leaks one object;
  - clock skew between processes for the `updated_at` CAS;
  - the browser journey against the certified R2 profile is left to R01 by the roadmap.

  Cross-cutting, open (from spec 066's review): write responses ignore read access, and the
  update-access query is checked before the write rather than inside it (collections and globals).

## Global lifecycle and localization — D04 part 1 (spec 066, 2026-09-27)

Roadmap 0.6 D04, first bounded part (globals + localization; the file lifecycle is next). See
[docs/specs/066-global-lifecycle-and-localization.md](specs/066-global-lifecycle-and-localization.md).

- **Reproduced first** (runtime probes on the unfixed code, InMemory and on-disk libSQL):
  - a query-returning global `access.read`/`update` was treated as "allowed";
  - a later global write was not partial: required fields had to be re-sent, defaults reset
    (`theme: dark → light`), and a published global fell back to `draft`;
  - writing one locale replaced the whole map (no `locale` for globals);
  - **localized fields failed on every SQL write** (`[object Object]` bound on libSQL), so localization
    only worked on InMemory;
  - localized non-text kinds could never pass validation;
  - simultaneous first writes to a global leaked `UniqueConstraintError … "_global_site" (id)`, while
    InMemory let both commit (no primary-key check);
  - global slug `autoGenerate` did nothing.
- **Now:**
  - global reads and updates enforce access queries (no match → `null`/`403`; a query rule cannot
    authorize the first write);
  - later writes are partial like collection updates (merged validation, first-write-only defaults and
    draft status, `previousData`, auto-slugs);
  - `defineGlobal({ locales })` plus `locale` / `?locale=` on read and write, with a `400` for an
    undeclared locale;
  - locale merges commit with a compare-and-set on `updated_at` (`409` if the row changed);
  - a lost first-write race is a clean `409`.
  - `@forge-cms/db` gains `encodeFieldValue`/`decodeFieldValue`: localized maps are stored as JSON in
    TEXT columns on libSQL and D1.
  - Refused at startup (`validateLocalizationSchema`, `validateGlobalSchema`):
    - a localized field without `locales`;
    - a localized field of a kind other than `text`/`textarea`;
    - a localized field nested in a composite field;
    - global `access.create`/`delete` and delete hooks.
  - InMemory and the D1 unit-test mock reject a duplicate `id`, as SQL always did.
- **Evidence:**
  - `packages/runtime/src/global-lifecycle.test.ts` (19 tests);
  - `runGlobalLifecycleContractTests` (simultaneous first write, simultaneous locale edits,
    simultaneous partial edits) on InMemory, on-disk libSQL and local D1
    (`packages/cloudflare/test/workers/global-lifecycle.test.ts`, plus a real-D1 localized collection
    round-trip);
  - DatabaseAdapter contract: localized round-trip and duplicate-id cases.
- **Open (D04 remaining):**
  - the DB ↔ object-storage lifecycle (R2 fault recovery, browser upload journey);
  - **concurrent edits of different locales on a collection** (same read-merge-write shape, not
    changed here);
  - filtering/sorting on localized fields (not supported, documented);
  - The CAS is on `updated_at`. A CAS writer waits until its own stamp is strictly later than the one it
    read, so same-millisecond writes are told apart (found in review). Clock skew between isolates is a
    recorded residual.
  - Found in review, shared with collection `update()` and left for one cross-cutting fix:
    - a write's response ignores the caller's read rule;
    - the update-access query is checked before the write, not inside it.

## Auth-managed delete relation integrity — D02 complete (spec 065, 2026-09-27)

Closes spec 064's one open cell. See
[docs/specs/065-auth-managed-delete-relation-integrity.md](specs/065-auth-managed-delete-relation-integrity.md)
for the final D02 matrix.

- **Reproduced first** on `main` (`309906f`):
  - **On-disk libSQL, two clients.** Client A created `p1.author = u2`; client B called
    `auth.deleteUser(u2)`. Result: `u2` deleted, and `p1.author` still named it.
  - **InMemory, libSQL and local D1 (workerd).** The new contract, run against the unfixed source,
    showed every referenced-user delete (single, many, global, referenced last admin) committing.
  - **Delete-first ordering** (user deleted while a reference write is held) was already refused by
    spec 064's target assertion.
- **Now:**
  - **The bridge.** New optional `AuthAdapter.setManagedDeleteGuard(collection, guard)`, with type
    `ManagedDeleteGuard { database, assertions(id) }`.
    - `ForgeCmsRuntime` calls it at construction for every registered collection the adapter manages.
      No consumer setup change is needed.
    - `assertions(id)` is `noReferenceAssertions`, extracted from spec 064's planner. It is now the
      single definition of "no reference remains".
    - `@forge-cms/auth` still depends only on core/db.
  - **`UsersCollectionAuthAdapter.deleteUser`** commits the guard's assertions and its last-admin
    `deleteIf` as one `atomicWrite`.
    - A read-only preflight exists only for the "still referenced N times" message.
    - A failed assertion (a reference appeared meanwhile) is also reported as `'referenced'`. This
      classification is exact: the `deleteIf` is not `requireApplied`, so only an assertion can fail
      the batch.
    - A missing user is still a no-op (checked before any guard validation), and last-admin behaves
      as before.
    - Guards accumulate. Every runtime sharing one adapter is enforced, so an auxiliary runtime whose
      schema references nothing cannot lift protection (found in the spec review).
    - Known liveness limitation: a user referenced from the users collection itself (e.g.
      `manager → users`, only writable via raw DB today) cannot be deleted until that reference is
      cleared.
  - **Errors.** New `UserMutationFailureReason` `'referenced'`. The first-party user routes already
    map it to `409`. Messages give only a count, never document titles, collection or table names.
  - **Fail-closed cases** (plain `Error`, before any write):
    - more than 24 referring fields (the batch cap);
    - `userDatabase` is not the content database;
    - a guard containing anything other than `assertCount`.
  - **Composite and custom adapters.** `CompositeAuthAdapter` forwards the guard to every managing
    child. A custom adapter that manages a **referenced** collection without implementing the method
    makes the runtime refuse to start. Adapters that manage nothing are untouched.
- **Evidence.** New `runAuthManagedDeleteContractTests` (9 scenarios, independent writers via
  `createBatchHold`, managed collection named `<prefix>_members`, not `users`). It runs on InMemory,
  on-disk libSQL (`packages/runtime/src/auth-managed-delete.test.ts`) and local D1
  (`packages/cloudflare/test/workers/relation-lifecycle.test.ts`). Scenarios:
  - single, many and global references;
  - referenced last admin;
  - missing user;
  - writer first (new document, and an existing one moved onto the user) → the delete is refused;
  - delete first → the write is refused (`409`).

  The runtime unit tests cover the batch shape, no leaks, the renamed collection next to an unmanaged
  `users` collection, composite wiring, third-party startup refusal, the oversized guard set, the split
  database and spec 061's refusal. Production D1 and remote Turso are not exercised.

- **Verification (2026-09-27):**
  - Passed: `format:check`, `lint` (0 errors; 4 existing warnings in `db/libsql.adapter.ts`),
    `typecheck`, `test`, `build`, `test:libsql`, `test:cloudflare` (221 + 1), `check:api` (baseline
    updated: auth +1, testing/contracts +8), `release:verify`, `e2e:www` 19, `e2e:tiny-project` 10,
    `e2e:demo` 9.
  - Tests changed to match the new policy: `test:libsql`'s sole-admin delete now expects
    `'referenced'`, because that admin authored posts. Two spec-064 test stubs managing a referenced
    collection now opt into the guard.
- **D02 is complete.** Every matrix cell is supported or refused explicitly. Remaining boundaries by
  design:
  - raw `DatabaseAdapter` writes;
  - before-hook side effects (D01);
  - a standalone `UsersCollectionAuthAdapter` with no runtime (it cannot know the content schema).

## Relation lifecycle consistency — D02 (spec 064, 2026-09-26)

Roadmap 0.6 D02 / audit F09. See
[docs/specs/064-relation-lifecycle-consistency.md](specs/064-relation-lifecycle-consistency.md) for the
supported matrix and exact semantics.

- **Reproduced first** on `main` (`ee25b7e`):
  - **Partial cascade.** `authors ←cascade posts ←cascade comments`; a comment's `beforeDelete`
    throws. The delete rejected but left `{ A, P2, C }` with **P1 already deleted**.
  - **Race, on-disk libSQL (two clients) and local D1 (workerd, two adapters).** The deleter was held
    after it saw zero references; a second writer created `post → A`; then the deleter was released.
    Both committed: a dangling `post.author`.
  - **Silently ignored shapes.** A delete succeeded while the target was still referenced by an
    `upload` field, by a `relation` inside a `group`, or by a global. `create({ hero: 'no-such-media' })`
    was accepted. A localized relation could not be written at all, yet its `onDelete` was accepted.
- **Now:**
  - **`atomicWrite` gains `assertCount`** (`{ collection, where?, equals }`, read-only). It fails the
    batch with `AtomicWriteConditionError` unless the count matches at that point of the batch. On SQL
    it is one aggregate statement raising the spec-060 overflow guard. Implemented on InMemory, libSQL
    and D1.
  - **Delete = plan → prepare → one batch → finalize** (`relation-lifecycle.ts`, `operations.ts`).
    - _Plan:_ reads only. BFS over `collection:id`; bounded `findMany(limit 26)`.
    - _Final-state judgement:_ restrict blocks only for a surviving referrer; a surviving required
      set-null refuses the delete; auth-managed cascade/set-null is refused (spec 061).
    - _Size limit:_ a plan over 25 operations is refused before any hook.
    - _Prepare:_ root and dependent `beforeDelete`s. Set-null updates go through the same
      `prepareUpdate` as `update()`.
    - _Commit:_ one `atomicWrite` —
      - set-nulls (`updateIf` CAS on `updated_at`, or spec 062's update + snapshot);
      - cascaded `deleteIf`s (CAS);
      - the root delete;
      - one `assertCount(…, 0)` per referring field.
    - _Finalize:_ storage cleanup by captured `_storageKey`, then after-hooks.
  - **Writes validate targets.** `create`, `update` and `updateGlobalDocument` do one `count` per target
    collection (`400` if missing), then run the matching `assertCount` in the same batch as the write
    and its snapshot. A concurrent deletion of the target gives `409`.
    - Updates validate only the relation values they change.
    - References an update re-sends unchanged must still be on the row when it commits
      (`echoedReferenceGuard`). A whole-document save can therefore not undo a concurrent set-null
      (found in review).
    - Set-null dependents' hook-written relations are checked too.
    - `in` lists are chunked to 90 ids for D1.
  - **Upload fields and globals restrict** deletion of their targets.
  - **Startup validation** (`ForgeCmsRuntime` constructor, `validateRelationSchema`) refuses:
    - nested (`group`/`array`/`blocks`) references;
    - localized references;
    - unregistered targets;
    - global `onDelete` other than restrict;
    - `cascade`/`set-null` onto an auth-managed target.
  - `ConcurrentModificationError` takes an optional message; legacy `handleCascadeDelete`/
    `handleSetNullOnDelete`/`checkDeleteRestrictions` are deprecated (non-atomic, unused by
    `runtime.delete`); `findOrphanedDocuments` covers upload fields.
  - **apps/www:** `posts.tags` pointed at an unregistered `tags` collection. It is now registered, and the
    seed writes real tag rows and the real admin id instead of the string `'admin'`.
- **Evidence:**
  - `relation-lifecycle.test.ts` (runtime): the matrix, late hook/validation failures, a libSQL trigger
    failing the last cascaded delete, versioned/upload dependents, target validation incl. `409` on
    create/update/versioned/global, and HTTP mapping.
  - The new `runRelationLifecycleContractTests` two-writer contract (6 scenarios) on InMemory, on-disk
    libSQL and local D1 (`packages/cloudflare/test/workers/relation-lifecycle.test.ts`, with a D1
    trigger-injected late failure).
  - `assertCount` cases in the shared atomic-write contract on all three adapters.
  - Production D1 / remote Turso are not exercised.
- **Open / recorded:**
  - ~~A user deleted through the auth adapter's `deleteUser` does not consult content relations to the
    users collection.~~ **Closed by spec 065 (entry above).**
  - Before-hook side effects are not transactional (D01).
  - Non-versioned CAS is `updated_at` (millisecond) precision.
  - Recorded as decisions (spec §4):
    - target validation lets a relation writer probe whether an id exists in a collection it cannot
      read;
    - a hook's non-string relation output is neither validated nor checked;
    - relation targets must live in the content database.
  - Target checks are chunked to 90 ids per statement (D1 allows 100 bound parameters).

## System-field mutation boundary — cross-object deletion closed (spec 063, 2026-09-26)

Security fix recorded by spec 062 §11. See
[docs/specs/063-system-field-mutation-boundary.md](specs/063-system-field-mutation-boundary.md) for the
policy matrix.

- **Reproduced first** (throwaway probe on `main` `d7f8ca5`, real HTTP handlers, `editor` with
  create/update/delete on an upload collection):
  - `PATCH A { _storageKey: <B's key> }` → `200`, then `DELETE A` → `204` **deleted B's object** and
    left A's orphaned.
  - A JSON-created document whose `url` pointed at B's URL deleted B the same way, through spec 051's
    URL-derived fallback.
  - HTTP create accepted `id` and `created_at`; PATCH rewrote `created_at` and silently ignored `id`.
  - A `beforeChange` hook could inject `_storageKey`/`created_at`.
  - Preview echoed system keys back as content.
  - `updateGlobalDocument` persisted `created_at`/`_storageKey`.
  - On libSQL, the admin form's whole-document save left `updated_at` **stale**: SQL adapters apply
    caller `updated_at` after their own stamp.
- **Now**: `id`/`created_at`/`updated_at`/`_storageKey` are Forge-owned (`system-fields.ts`).
  - **Caller input.** `create`, `update`, `restoreVersion`, `preview`, `updateGlobalDocument` and every
    handler screen caller data after the access and row checks. An unchanged echo is dropped; anything
    else is `400 INVALID_INPUT` ("Field '<key>' is managed by Forge and cannot be written"). This
    applies to every caller: `overrideAccess: true` skips authorization, not metadata integrity.
  - **Explicit ids.** A trusted create may pass an explicit non-empty string `id` (seeds/imports; spec
    062 relies on it); an untrusted create may not.
  - **Hooks.** Hook output is screened too; a changed key fails the operation (`500`), and hooks never
    see the explicit `id` or the upload key in `data`.
  - **Uploads.** The multipart upload persists its generated key through the package-private
    `createUpload` (not exported).
  - **Deletion.** `deleteDocument` deletes only `_storageKey`'s object; the URL fallback is removed. A
    record without a key deletes no object and logs a warning (upgrade note in the Local API/uploads
    docs).
  - **Drafts.** `_status` stays writable.
  - **Admin form.** `ForgeCollectionFormComponent` stops submitting these keys.
  - **Raw adapter.** `runtime.adapters.database` remains the raw escape hatch.
- **Evidence**:
  - `system-fields.test.ts`: 90 tests on InMemory **and** on-disk libSQL (the matrix, hooks, preview,
    globals, versioned upload + restore). Mutation check: disabling the screen failed 62 of the first 88.
  - HTTP exploit/URL-variant/multipart-spoof/normal-lifecycle tests in `handlers.test.ts`.
  - Real local D1 + R2 (workerd): the exploit regression, the normal cleanup through the real multipart
    handler, and the timestamp/id rules (`storage-lifecycle.test.ts`).
  - Production D1/R2 not exercised.
- **Gates**: see the spec's Outcome.
- **Recorded, not fixed**:
  - Read responses still include `_storageKey`.
  - `_status` on a non-drafts collection is accepted by validation.
  - There is no Local API upload operation.
  - InMemory primary-key uniqueness (spec 062 §11).

## First Strata consumer route — tiny-project `GET /api/v1/:collection` (2026-09-25)

`apps/tiny-project` is the first real external consumer of Strata, installed from npm (no links or
path aliases). Exactly one route moved; no `packages/*` change and no changeset.

- **What changed**: `src/server/routes/api/v1/[collection].get.ts` (H3 `defineEventHandler`) is
  deleted. `GET /api/v1/:collection` is now `CollectionsController.list`
  (`src/server/strata/collections.controller.ts`, `@Controller('/api/v1')` + `@Get('/:collection')`),
  registered on `nitroApp.router` by the Nitro plugin `src/server/plugins/strata.ts`. It builds the
  same `ApiContext` (`params.collection` from `request.params`, the Cloudflare env from
  `request.context.cloudflare.env`) and returns `handleList`'s `Response` untouched. `getServerRuntime`
  still owns the runtime. Every other tiny-project route is still H3.
- **Consumer tuple (verified)**: TypeScript 5.9.2, Angular 21.2.10, Analog 2.5.2 (Nitro 2.13.4),
  H3 1.15.0, Vite 7.1.4, `@strata-sc/core` 0.1.0, `@strata-sc/analog` 0.1.0 (npm scope `@strata-sc`).
  Standard (TC39) decorators work because no tsconfig sets `experimentalDecorators`, and Nitro's
  esbuild (`es2019`) lowers them for Node and workerd.
- **Known Strata gap (0.1.0)**: `StrataAnalogRequest` exposes no Web Standard `Request`, so
  `toForgeRequest` rebuilds a bodyless one from `url`/`method`/`headers`, without an `AbortSignal`.
  Its URL origin is synthetic (`http://localhost`, observed in dev) because Nitro 2 events have no
  `event.web`. `handleList` is unaffected because it reads only the method, auth/`accept-language`
  headers and the query string. **No mutating route can move until Strata exposes the canonical
  request**: CSRF compares `Origin` with `request.url`'s origin, and writes need the body.
- **Equivalence evidence**: a 25-request differential probe (anon/cookie/bad bearer/bad cookie ×
  filters, `in`, `where=`, sort, pagination, depth, locale/`accept-language`, 400/401/404, plus
  HEAD 405 and OPTIONS 204) gave byte-identical status, headers and body for H3 and Strata, both on the
  Node dev server and on `wrangler pages dev` (workerd + local D1, with rows confirmed in the D1
  SQLite). New transport-agnostic e2e test "list API contract" passed on H3 before the swap and on
  Strata after. `src/server/strata/strata-registration.test.ts` asserts the plugin registers
  `get /api/v1/:collection` and that no file-system route for that URL remains. Strata stays in the
  Nitro worker chunk only; `dist/client` and `dist/ssr` contain none of it.
- **Gates**: tiny-project typecheck/test (11)/build, `e2e:tiny-project` 10/10, `test:cloudflare`,
  `test:libsql`, repo `lint`/`typecheck`/`test`/`build`/`format:check`, all green. The tiny-project
  Cloudflare and libSQL suites do not go through HTTP, so they cover the runtime, not this route.

## Document / version history consistency — D03 (spec 062, 2026-09-25)

Roadmap D03 plus the document/history slice of D01 (audit F10). Versioned content writes now use spec
060's `atomicWrite()`. See
[docs/specs/062-document-version-history-consistency.md](specs/062-document-version-history-consistency.md)
for the D01 behavior table and the design.

- **Reproduced first** (throwaway probe on unmodified `main`, InMemory **and** on-disk libSQL with
  independent clients, identical output): a failed snapshot insert left a created document with **0**
  versions, and an updated document ahead of its history; two gated writers both "succeeded" with
  version numbers `2,2,1` and the last writer silently won; `update({ title })` stored
  `{"title":"Updated"}` as the "full document" snapshot; re-creating a deleted document's id **adopted
  its history** (`2:attacker,1:secret v1`).
- **Now**: versioned `create` = one batch `[document (runtime-allocated id), version 1]`; versioned
  `update` = one batch `[document patch, version N+1]`; `restoreVersion` is still `update()` (spec 058)
  and inherits it. `_versions_<slug>` has a compound unique `(documentId, versionNumber)` index (existing
  compound-index machinery) and an internal `snapshotFormat` column. `update()` reads the latest version
  number **before** the document, so a writer that lost a race collides on the index and its whole batch
  rolls back → new `ConcurrentModificationError` (`409`, `CONCURRENT_MODIFICATION`, no internal table
  name). No automatic retry of document updates (hooks may have side effects); `after*` hooks only run on
  commit. A mutation test (swapping the two reads) makes the interleaving test fail, i.e. the ordering is
  guarded. No `_revision` column, no new `DatabaseAdapter` method.
- **Snapshots are full content**: every declared field (`null` when unset) + `_status` on drafts
  collections; never `id`/`created_at`/`updated_at`/`_storageKey`. Restore applies only the fields that
  differ from the current document (so field-write rules apply to what actually changes), never restores
  system keys, and — for a full snapshot — sets fields the snapshot lacks to `null`, so an old snapshot
  that predates a now-required field fails validation with nothing written. Pre-062 snapshots (patches,
  unmarked) restore only the fields they contain.
- **Manual `createVersion`**: unchanged public semantics (verbatim data, no hooks/owner check); number
  allocation retries at most 3 attempts, then `ConcurrentModificationError`.
- **Retention (defined, no cleanup)**: history is kept indefinitely; deleting a document orphans it
  (untrusted list/get → 404, restore → 404, trusted reads still see it); an orphaned history blocks
  re-creating that id (`UniqueConstraintError`, `fields: ['id']`).
- **Upgrade**: `syncSchema()` adds the column + index additively. Pre-062 duplicate version identities
  make it fail with a message listing them and an inspection query — never deleted/renumbered (input for
  0.7 / M03). Proven on libSQL and D1 with an old-shape table.
- **Evidence**: `@forge-cms/testing/contracts` gains `runVersionHistoryContractTests` (duck-typed,
  gate-driven, failures injected _inside_ the batch and state re-read from the database), run on
  InMemory, on-disk libSQL with independent clients, and real local D1/workerd with independent adapters
  (+ a `BEFORE INSERT` trigger for a non-constraint failure on both SQL backends). Plus
  `packages/runtime/src/version-consistency.test.ts` (multi-type full snapshot incl. localized/relation/
  group/drafts, invalid old-schema restore, hooks, deleted owner, HTTP 409, legacy restore, upgrade) and a
  packed-consumer check in `scripts/verify-release.mjs`. Production D1 / remote Turso not exercised.
- **Found in review, fixed**: the public raw fallback of `handleCascadeDelete`/`handleSetNullOnDelete`
  (no `mutator`) now refuses a versioned target instead of writing it without a version row;
  `Version` docs in `@forge-cms/core` corrected (patch changeset). Documented: `syncSchema()` is required
  for the InMemory guarantee; a `before*` hook updating its own versioned document makes the outer update
  conflict.
- **Recorded, not changed**: `versions.autosave` is accepted but inert. **Security finding (confirmed
  over HTTP, not fixed here):** generic create/update accept the system keys `id`, `created_at`,
  `updated_at`, `_storageKey` from any caller who may write the document — an `editor` repointed an upload
  document's `_storageKey` and its `DELETE` removed a different stored object. InMemory `create` has no
  primary-key check.
- Changeset `document-version-history-consistency.md` (runtime + testing, minor); API baseline: runtime
  `ConcurrentModificationError`, testing/contracts `runVersionHistoryContractTests` + harness types.

## Admin shell: fixed sidebar/header, scrollable content only (2026-09-23)

`ForgeAdminLayoutComponent` (`@forge-cms/admin`) used `min-h-screen` on its outer shell, so a page with
enough content to overflow the viewport (found on `apps/demo-aesthetics`'s Clinic settings, which lists
every weekday's opening hours as its own field group) scrolled the **whole admin shell** — sidebar and
top header bar included — instead of just the page content. Fixed: the shell is now `h-dvh overflow-
hidden` (pinned to the viewport, not just a minimum), the header keeps its own bounded region, and only
the `<router-outlet>` content area scrolls (`flex-1 min-h-0 overflow-y-auto` — `min-h-0` is what lets a
flex child actually shrink below its content's natural height instead of forcing the ancestor to grow).
CSS-only; no template structure or public API changed. Verified visually with a real dev server
(Playwright MCP, before/after screenshots) and by re-running `e2e:www`/`e2e:demo`/`e2e:tiny-project`
(all three mount this shared shell) — all green. Changeset: `admin-layout-fixed-sidebar-scroll.md`
(`@forge-cms/admin`, patch).

Same session, app-local (no changeset — `apps/*` don't need one): `apps/demo-aesthetics`'s admin
Overview dashboard gained a "Site traffic" card next to the booking inbox, reusing
`ForgeAnalyticsApiService` (spec 057) to show last-7-days pageviews with a link to the full `/admin/
analytics` page. Shows "Not set up yet" until the deployment has `CLOUDFLARE_ACCOUNT_ID`/
`CLOUDFLARE_ANALYTICS_TOKEN` secrets (an Analytics-Engine-write binding already exists in
`wrangler.toml`; only the read side's API credentials are missing) — those need to be created from the
Cloudflare dashboard (My Profile → API Tokens) and handed over to be set via `wrangler pages secret
put`; not done here because minting a scoped API token isn't something `wrangler` (or this session's
OAuth login) can do.

## Auth-managed collection mutation boundary — H02 closed (spec 061, 2026-09-20, reviewed and refined 2026-09-23)

The last open item of roadmap packet H02. The users collection is an ordinary Forge collection too, and
the ordinary content pipeline — `runtime.create/update/delete` and `POST/PUT/PATCH/DELETE /api/v1/users` —
knew nothing about the lifecycle `UsersCollectionAuthAdapter` enforces (specs 058–060). One bounded step:
a generic contract for "this adapter owns that collection" and one runtime guard. See
[docs/specs/061-auth-managed-collection-mutation-boundary.md](specs/061-auth-managed-collection-mutation-boundary.md)
for the reproduction table, the design and the rejected alternatives.

- **Reproduced first** (`packages/runtime/src/auth-managed-collection.test.ts`, run against unmodified
  `main` — 48 of 57 cases failed): a trusted `runtime.delete({ collection: 'users', id })` removed the only
  administrator on InMemory **and** libSQL (users → 0) while `auth.deleteUser` refused it; generic
  `update` demoted the last admin; generic `create` produced a row with an un-normalised email and a
  caller-chosen `passwordHash`; over HTTP an admin got POST `201` / PUT·PATCH `200` / DELETE `204`; on a
  hand-rolled `withAuthFields` collection (the shape `apps/www` and the demo use) an **editor could promote
  themselves to admin** through `PUT /api/v1/users/:id`; deleting a `media` document that
  `users.avatar` (`set-null`/`cascade`) referenced wrote into the users rows.
- **Contract (`@forge-cms/auth`)**: one optional `AuthAdapter.managesCollection?(slug): boolean`.
  `UsersCollectionAuthAdapter` claims exactly its configured `collection` (so `members` is protected and a
  plain collection called `users` is not); `CompositeAuthAdapter` claims what any child claims; every other
  adapter omits it (absent = `false`) and is unaffected.
- **Guard (`@forge-cms/runtime`)**: `create`, `update`, `deleteDocumentInternal` and `restoreVersion` call
  `assertNotAuthManaged` as their first step and throw the new `AuthManagedCollectionError` — HTTP `403`,
  code `AUTH_MANAGED_COLLECTION`, one fixed message — **before** hooks, access checks and any read or
  write, so it is identical for trusted (`overrideAccess: true`, the default), admin, viewer and anonymous
  callers and for a document that does not exist, and a refusal has no side effects (pinned by a hook-spy
  test). Relation cascade/set-null are covered because `deleteDocumentInternal`'s own mutator routes
  through `deleteDocumentInternal`/`update`; the **low-level** `handleCascadeDelete`/`handleSetNullOnDelete`
  called _without_ a mutator (their documented raw-adapter fallback, a `@forge-cms/runtime` export, not
  the `DatabaseAdapter` escape hatch) get the same guard too, found in review. `handleCreate` also checks
  before multipart parsing, not only inside `runtime.create` — found in review, so a managed, `upload:
true` collection's create can no longer touch storage at all before the refusal (previously refused
  correctly but only after a real, compensated write). No other handler changed (the existing `ForgeError`
  → envelope mapping carries it). A `cascade`/`set-null`
  relation whose dependent collection is managed is rejected up front in `checkDeleteRestrictions`
  (`400`, before any write, message pinned by a test) — honestly: there is no supported way to clear the
  reference and retry (see the known-limitations entry below), so it does not say "remove references
  first". **Broad on purpose**: every generic write is refused, not a classified subset
  of "sensitive" fields — nothing from the auth adapter's lifecycle is duplicated in the runtime.
- **Unchanged**: reads (`find`/`findOne`/`findByID`/`count`/`depth:1` population, read access, hidden
  fields), every non-managed collection, `preview` (non-persistent), custom adapters. The canonical mutation
  surface is `createUser`/`updateUser`/`deleteUser`/`signup` and the host's `/api/auth/users*` routes.
- **Found and fixed on the way** (`@forge-cms/auth`): `_sessionVersion` was written by `updateUser` on a
  password change but never declared as a field. **On libSQL and D1 `updateUser(id, { password })` threw
  `Unknown column '_sessionVersion'`** — password change/reset through the dedicated surface did not work
  on any SQL backend (spec 058's session test only ever ran on InMemory) — and InMemory returned the counter
  on every read. `AUTH_USER_FIELDS` now declares it (number, read/write `[]`), so `withAuthFields()` /
  `defineUsersCollection()` create the column, the additive `syncSchema` migration adds it to existing
  tables, and reads hide it. No backfill (missing = `0`); `withAuthFields()` now lets an explicit
  declaration win per field.
- **Evidence**: the 61-case runtime suite (Local API trusted/admin/viewer/anonymous × create/update/delete on
  InMemory + libSQL, last-admin/first-admin, an auth-owned-field table, HTTP POST/PUT/PATCH/DELETE with
  Bearer/cookie/anonymous and envelope checks, reads, custom slug `members` vs plain `users`, composite,
  custom adapter, `restoreVersion`, cascade/set-null/restrict with the honest message pinned, the low-level
  `handleCascadeDelete`/`handleSetNullOnDelete` primitives called without a mutator, a hook spy proving a
  refusal has no side effects, a multipart-upload storage-spy regression, the raw-adapter boundary pinned);
  auth unit + InMemory/libSQL parity tests for `managesCollection` and password change; the real local D1
  and real libSQL tiny-project tests; the tiny-project E2E (same-origin admin generic PUT/DELETE/POST →
  `403`, reads clean); `verify-release.mjs` from the packed tarballs. Reworked two existing tests that had
  encoded the old behaviour (`browser-auth-integration.test.ts`: the CSRF coverage moved to an ordinary
  function-access collection so a `403` cannot pass for the wrong reason). **Reviewed by the
  `forge-rules-reviewer` and `spec-reviewer` agents** (auth-sensitive work, per this project's standing
  practice): no rule violations; `spec-reviewer` independently re-ran the suites and confirmed all nine
  acceptance criteria; six findings between the two passes, all addressed — two closed real gaps (a
  low-level raw-write path and a pre-refusal storage side effect, both now guarded and regression-tested),
  one dropped a dead `operation` field from the public error, one made the relation-cascade dead end
  honest instead of promising a nonexistent remedy, two were documentation-only. See the spec's Outcome
  for the full list and exact mutation-check numbers.
- **Known limitations (stated, not hidden)**: (1) custom non-auth fields on a managed collection
  (`avatar`, `jobTitle`, `status` in `apps/www`/the demo) are now **read-only through Forge's generic
  surface** — `updateUser` only accepts email/name/role/password; widening it is the follow-up, not a
  second write path. **Consequence, found in review**: a custom relation field on a managed collection
  with `onDelete: 'cascade' | 'set-null'` makes a referenced document of the other collection
  permanently undeletable through the supported surface — the pre-flight rejection says so honestly
  rather than claiming "remove the reference first" (no collection here has such a field today).
  (2) Direct `DatabaseAdapter` access is trusted low-level infrastructure and bypasses
  runtime and auth guarantees alike (documented). (3) The generic content admin still lists the users
  collection with edit actions that now fail with the message above; `describeCollections()` does not yet
  say "managed" (users belong to `ForgeUsersWorkspaceComponent`) and — a pre-existing pattern, not a
  regression, found in review alongside (3) — now also lists `_sessionVersion` as a plain number field
  for the same reason `passwordHash` already was (`describe.ts` doesn't filter by field `access`). (4) A
  multi-level cascade chain that reaches a managed collection is only discovered at that level
  (pre-existing non-atomicity, D02).
  (5) `pnpm check:api` tracks export **names** only, so the new optional `AuthAdapter` member is not in
  the baseline (only `AuthManagedCollectionError` is). (6) Remote Turso and production D1 not exercised.
- **Verified**: see "Verification" at the end of the spec's Outcome.

## Atomic write batches + first-admin provisioning (spec 060, 2026-09-19)

The multi-statement primitive spec 059 named as the next step, plus its first consumer. One bounded step:
`DatabaseAdapter` gained one **required** method, `atomicWrite`, and first-admin provisioning was moved
onto it. See [docs/specs/060-atomic-write-batch-first-admin-provisioning.md](specs/060-atomic-write-batch-first-admin-provisioning.md)
for the design, the verified backend semantics and the sufficiency evaluation.

- **Primitive (`@forge-cms/db`)**: `atomicWrite(operations)` — an ordered, declarative, database-only list
  of `create`/`update`/`delete`/`updateIf`/`deleteIf` operations (one per existing method) that **all commit
  or none do**. Later operations see earlier ones; results return in input order (`{ type, … }`). It reuses
  spec 059's `WriteCondition` unchanged; a conditional operation may report `applied: false` (rest still
  commits) unless `requireApplied: true`, which — like a plain `update` of a missing row — fails and rolls
  back the whole batch with `AtomicWriteConditionError`. A unique violation rejects with
  `UniqueConstraintError` naming the conflicting table. Invalid input (over `ATOMIC_WRITE_MAX_OPERATIONS` =
  25, malformed operation, on SQL adapters an unknown column/collection) rejects before anything is written.
  **Not** a callback transaction, not raw SQL, and never spans object storage (D1 + R2 cannot commit together).
- **Adapters**: libSQL runs one `client.batch(statements, 'write')` (built with drizzle `.toSQL()`,
  because drizzle 0.45.2's own `db.batch()` uses `deferred`); D1 runs one `batch()`; InMemory stages a copy
  of the touched collections and publishes it in one synchronous turn (atomic within one adapter instance
  only). "Must apply" is decided **inside the database**: a guard statement (`SELECT abs(CASE WHEN changes()
= 0 THEN -9223372036854775808 …)`) raises when the previous statement changed no row, aborting and
  rolling back the batch — spiked on real libSQL and real local D1 first, because D1 has no interactive
  transaction. D1's batch error carries no statement index, so the public error has no operation index.
- **The bug and the fix (`@forge-cms/auth`)**: `UsersCollectionAuthAdapter` used to commit the
  `_forge_bootstrap` claim and _then_ create the first user; if the second write failed the claim stayed
  forever with no admin behind it (every later signup a `viewer`). Reproduced on `main` before designing
  (claim count 1, users 0). Now `[create claim, create admin]` is one `atomicWrite`: a lost claim rolls back
  and the caller falls back to an ordinary non-admin `create`; a duplicate email rolls the claim back too
  (`email-in-use`); any other failure leaves nothing behind, so the next valid first user still becomes the
  administrator. Found while proving it: the old flow could also be burned with **no infrastructure failure**
  — a plain double-submit of the same first signup fails the claim-holder on the unique email (real libSQL
  and D1; not InMemory). `init()` now also requires `atomicWrite`. Claim row shape unchanged.
- **Already-burned claims (databases from before 060)**: not auto-repaired, on purpose — "claim present, no
  admin" is indistinguishable from an intentionally emptied admin set, and repair would need a
  cross-collection guard `WriteCondition` does not have; public signup stays `viewer`. Recovery is trusted
  server code that never touches the claim: `auth.createUser({ …, role: 'admin' })` (works with zero users)
  or `auth.updateUser(id, { role: 'admin' })`. Documented in `browser-auth.md`; tested on all three backends.
- **Breaking for custom `DatabaseAdapter` implementations** (0.x `minor`; see the changeset). Nothing else in
  this repo implements the interface. Also: `InMemoryDatabaseAdapter.update()` no longer rewrites a row's
  `id` (spec 059 adjacent finding (b)); `createWriteGate` now also holds `create` and `atomicWrite`.
- **Evidence**: new shared `runDatabaseAdapterAtomicWriteContractTests` (43 cases: commit/order, every
  rollback shape, unique conflicts inside and across operations, missing targets, `requireApplied`, a
  `keepAtLeast` guard inside a batch, invalid input leaving no partial write, hydration parity, cap, racing
  batches) on InMemory, real libSQL and real local D1; new `runFirstAdminBootstrapContractTests` (12 cases:
  barrier-held concurrent first signups on independent adapters incl. same-email, the failed-first-creation
  regression for `signup`/`createUser` × unique/non-unique failure, burned-claim compatibility) on InMemory,
  real on-disk libSQL with independent clients, and real D1 in workerd. Adapter-specific: libSQL asserts one
  `client.batch(…, 'write')` and no `execute`; D1 asserts one `batch()` and no per-statement execution
  (real-D1 instrumentation) plus emitted SQL/binding order and error classification. **Mutation-checked**:
  dropping the guard fails 11 tests on libSQL / 13 on D1; partial publish fails 14 on InMemory; restoring the
  old two-step bootstrap fails 13 tests on InMemory+libSQL and 6 on D1. `verify-release.mjs`'s packed
  consumer now also exercises `atomicWrite` and the first-signup claim from the tarballs.
- **Sufficiency (spec §8, nothing migrated)**: **D03** (document update + version insert) **fits one batch**
  — `[updateIf(doc, CAS, requireApplied), create(version)]`; version numbering still needs a unique index +
  retry. **D02** (cascade/set-null) **partly**: the dependent writes can be one batch decided by traversal/
  policy/hooks outside the transaction, but it lacks a cross-collection "no referencing rows" guard
  (`WriteCondition` is same-collection), and the 25-operation cap needs a chunk-or-reject rule. DB + object
  storage: not expressible — needs compensation with durable recovery.
- **Known limitations (stated, not hidden)**: (1) the generic content CRUD path on the users collection
  (`/api/v1/users`, `runtime.update/delete`) **still bypasses** the last-admin/lifecycle invariants — rest of
  H02, untouched. **Closed by spec 061 (entry above).** (2) D02, D03 and the DB + object-storage lifecycle are **not** migrated/solved. (3) Remote
  Turso and production D1 are not exercised; real-D1 evidence is same-isolate on local D1. (4) The guard relies
  on SQLite `changes()` and the `abs()` overflow error, verified on libSQL 0.17.3 and local D1. (5)
  `InMemoryDatabaseAdapter` accepts a duplicate primary key on `create` (libSQL/D1 reject it) —
  pre-existing, found here, not fixed; it is why "supply your own ids so a retry is recognisable" is stated
  for SQL adapters only.
- **Verified 2026-09-19 (all uncached: `turbo --force`, 0 cached)**: `pnpm build` (14/14); one combined
  `turbo run lint typecheck test` run of 52 tasks, all successful (unit tests: 297 db / 241 auth / 110
  cloudflare / 318 runtime); `test:cloudflare` (175 real-workerd tests in 12 files + tiny-project D1
  lifecycle); `test:libsql` (3); `check:api` (baseline intentionally +9 names in `@forge-cms/db`, +7 in
  `@forge-cms/testing/contracts`, no removals); `format:check`; `release:verify`; and the consumer E2Es
  `e2e:www` 19/19, `e2e:tiny-project` 9/9, `e2e:demo` 9/9. `pnpm lint` still reports 4 pre-existing
  warnings in `libsql.adapter.ts` (spec 059's misplaced `eslint-disable` comments; identical on `HEAD`).
  Reviewed by the `forge-rules-reviewer` and `spec-reviewer` agents (auth-sensitive work): no rule or
  acceptance-criterion violations; their findings were addressed — SQL adapters now fail loudly if the
  driver returns fewer results than statements (instead of reading a missing result as `applied: false`),
  the batch helper is exported as `atomicWriteMustApply` and documented, `update()` id-immutability is a
  contract case on all three adapters, and the error classifier has unit tests. Not run: any remote
  Cloudflare/Turso deployment. Nothing published; no version bumped; changes are uncommitted on
  `feature/spec-060-atomic-write-batch`.

## CI back to green — Playwright install race + stale tiny-project E2E (2026-09-19)

`main` CI had been red since spec 058 added `e2e:tiny-project` and `e2e:demo` to the required job. Two
independent causes, the second hidden behind the first (the E2E steps never ran in CI):

- **`Install Playwright (chromium)` step**: `pnpm --filter www --filter tiny-project --filter
demo-aesthetics exec playwright install --with-deps chromium` ran three `--with-deps` installs in
  parallel and they raced for the apt lock (`E: Could not get lock /var/lib/apt/lists/lock`). All three
  apps pin the same `@playwright/test` (1.60.0), so it now installs once, via `@forge-cms/www`. If the
  pins ever diverge, add a second **sequential** install step — do not re-parallelise. (The two earlier
  red runs, `Typecheck`, were the Vite peer-resolution dedupe already fixed by `94009e7`.)
- **`apps/tiny-project/e2e/golden-path.spec.ts`** ("content admin: create a post with a relation…")
  asserted that an anonymous visitor sees `By admin@tiny.e2e.test` on the public post page — exactly the
  `users` read-policy bypass spec 058 §4 closed (finding (c) under spec 059 below). The app is correct;
  the test now asserts the author's email is **absent** from the public page (a leak regression guard).
- **Verified locally**: `e2e:www` 19/19, `e2e:tiny-project` 9/9, `e2e:demo` 9/9, prettier + ESLint on the
  touched files. **Not verified**: the fix on a real GitHub Actions run (changes not yet pushed when this
  was written), and the full `lint && typecheck && test && build` gate was not re-run (build was a Turbo
  cache hit). No `packages/*` change, so no changeset.

## Conditional writes — last-admin race closed at the storage layer (spec 059, 2026-09-18)

Roadmap packet H01 (the narrow atomic primitive) plus the last-admin half of H02. One bounded step:
`DatabaseAdapter` gained two **required** methods and `UsersCollectionAuthAdapter` was moved onto them.
See [docs/specs/059-conditional-writes-last-admin-invariant.md](specs/059-conditional-writes-last-admin-invariant.md)
for the design, the rejected alternatives and the exact semantics table.

- **Primitive (`@forge-cms/db`)**: `updateIf(collection, id, data, condition)` and
  `deleteIf(collection, id, condition)`, with `WriteCondition = { targetMatches?, keepAtLeast?: { where,
others } }`. The database evaluates the condition atomically with the write. `targetMatches` is a
  per-row compare-and-set; `keepAtLeast` is a set floor ("the target may leave the set matching `where`
  only while at least `others` _other_ rows of the collection stay in it") — the cross-row condition the
  last-admin invariant needs and a target-only CAS cannot express. A missing row or unmet condition is
  `{ applied: false }`, not an error; failures reject and are never reported as "not applied"; a failed
  condition wins over a would-be unique-constraint conflict; invalid input rejects before any write.
- **Adapters**: libSQL and D1 each run **one guarded SQL statement** (`UPDATE … WHERE id = ? AND <cond>
RETURNING *` / `DELETE … RETURNING id`), so the decision is the database's and holds across independent
  Workers/processes (libSQL: SQLite serializes writers; D1: "processes queries one at a time"). InMemory
  decides and writes in one synchronous turn — atomic within one adapter instance only. Not a
  transaction: it cannot span more than one row write.
- **Auth (`@forge-cms/auth`)**: `updateUser` (any non-admin role) and `deleteUser` are one guarded
  conditional write; `countAdmins`, the post-write re-verification and the compensation are deleted. Two
  concurrent last-admin mutations can no longer leave zero admins — exactly one succeeds, the other gets
  `UserMutationError('last-admin')`. Scoped to the configured users collection. An update that cannot
  remove admin privilege is an ordinary `update()`. `init()` throws explicitly if `userDatabase` lacks
  the two methods. Bootstrap, sessions, `_sessionVersion`, API keys and logout are unchanged.
- **Breaking for custom `DatabaseAdapter` implementations** (0.x `minor`; see the changeset). Nothing
  else in this repo implements the interface.
- **Evidence** (the spec-058-era test only asserted `>= 1` admin _under a mitigation_): a new
  `WriteGate` barrier holds every party's write until all have reached it, so the read→decide→write
  window is forced open rather than hoped for; a **control** test runs a naive count-then-write through
  the same gate and _does_ reach zero admins, so the harness is known to be capable of failing. The same
  scenarios — demote/demote, delete/delete, delete/demote (both orders), three admins racing (exactly two
  win), non-conflicting mixes still both succeed, per-collection scoping — pass on InMemory, on **real
  on-disk libSQL opened by independent clients**, and on **real local D1 in workerd**, each party with its
  own adapter instances. The shared conditional-write contract passes on all three too, and was
  mutation-checked (sabotaging the guard fails 10 tests per adapter). The pre-059 implementation fails the
  same suite on InMemory and on real D1: under the gate it ends with `applied: 0, refused: 2` instead of
  exactly one (its write-then-verify order means both writes land before either check, so both parties
  then compensate and refuse). Only the naive control shows a permanent zero-admin outcome.
- **Known limitations (stated, not hidden)**: (1) the generic content CRUD path on the users collection
  (`/api/v1/users`, `runtime.update/delete`) does not run this guard — only `/api/auth/users*` /
  `updateUser`/`deleteUser` do; that remaining H02 audit item is untouched. **Closed by spec 061 (entry above).** (2) Remote libSQL/Turso shares SQLite semantics but is not exercised by tests here, and the real-D1
  evidence is same-isolate against local D1 (that separate Worker isolates against remote D1 are
  serialized rests on Cloudflare's documented "processes queries one at a time"). InMemory does not
  validate column names (a typo'd `where` silently matches nothing there); a bad `others` rejects on all
  three. (3) Cascade chains, document+version writes and
  any multi-row mutation are **still not atomic** — see the sufficiency table in the spec: this primitive
  suffices for H02 last-admin, migration bookkeeping and per-document optimistic concurrency, but not for
  D02 (cascade: N writes + a cross-collection "no referencing rows" guard) or D03 (document + version
  must commit together), which need a multi-statement atomic batch (D1 `batch()` / libSQL batch).
  **That batch now exists — spec 060 (entry above); D02/D03 are still not migrated to it.**
- **Adjacent findings, reproduced but deliberately not fixed here**: (a) a failed first-user `create()`
  permanently burns the spec-058 `_forge_bootstrap` claim — no later caller can win it, every later
  signup becomes `viewer`, and the collection is left with zero admins and no in-band way out (needs an
  atomic "create as admin unless one exists", i.e. the next primitive). **Fixed by spec 060 (entry above).** (b) _(fixed by spec 060)_ `InMemoryDatabaseAdapter.update()` merges `data` wholesale, so it can rewrite a row's `id` (the SQL
  adapters and `updateIf` ignore it) — pre-existing. (c) `apps/tiny-project`'s
  `e2e/golden-path.spec.ts` "content admin: create a post with a relation…" **fails on clean `main`**
  (verified by stashing this work and re-running): it expects the public post page to show
  `By admin@tiny.e2e.test` to an anonymous visitor, which spec 058's population fix correctly stopped
  doing. Spec 058 added `e2e:tiny-project` to the required CI job without being able to run it, so `main`
  CI was red on this. **Fixed 2026-09-19** (see the CI section above): the test now asserts the author's
  email is hidden from the anonymous public page.
- **Verified**: `pnpm lint`, `typecheck`, `test` (24/24 tasks; the auth/db/cloudflare/testing
  ones executed fresh — 210 auth / 195 db / 104 cloudflare unit tests), `build`, `test:cloudflare` (115 real-workerd + tiny-project D1), `test:libsql`,
  `check:api` (baseline updated intentionally: +4 names in `@forge-cms/db`, +9 in
  `@forge-cms/testing/contracts`, no removals), `release:verify`, `e2e:www` (19/19) and `e2e:demo` (9/9)
  all green; `e2e:tiny-project` 3/4 — the one failure is finding (c), identical on `main`. Not run: any
  remote Cloudflare/Turso deployment.

## Foundation hardening / runtime policy consistency (spec 058, 2026-09-18)

A maintainer-directed hardening pass, not a feature sprint — re-verified `docs/roadmap/v1/AUDIT.md`'s
F04–F11 findings against current source (all confirmed still true) and fixed the confirmed ones by
consolidating alternate content paths onto the existing Local API pipeline. See
[docs/specs/058-foundation-hardening-runtime-policy-consistency.md](specs/058-foundation-hardening-runtime-policy-consistency.md)
for full design/rationale. Summary:

- **`@forge-cms/runtime`**: extracted shared `checkAccess`/`statusConstraint` into a new
  `read-policy.ts` (no behavior change) so alternate paths reuse the same policy `find`/`findByID`
  use, instead of reimplementing it. `listVersions`/`getVersion` now gate on the owning document's
  current read access/row policy/draft visibility and project field-level hidden values out of
  returned snapshots (previously: no enforcement at all). `restoreVersion` moved into `operations.ts`
  and now routes through the module's own `update()` (access, field-write checks, validation, hooks,
  one labeled version) instead of writing through the adapter directly. `preview()` (Local API and
  HTTP) now enforces create/update access, field-write access, and field-read projection, and forwards
  caller identity into population; `handlePreview` now delegates to `preview()` instead of duplicating
  the same (previously unenforced) logic, and its unused `allowDraftPreview` option is gone.
  `populate.ts` now enforces the _target_ collection's own read/row/draft policy before embedding it,
  not just field-level projection — a public parent no longer leaks a private/draft target.
  `relation-integrity.ts` no longer skips same-collection (self) relations, uses a real `containsValue`
  query instead of a full-table scan for many-relation lookups, routes cascade/set-null through the
  real delete/update pipeline (with cycle protection via a shared visited set) instead of raw adapter
  writes, and rejects `set-null` on a `required` field before any mutation. `globals.ts` now enforces
  draft visibility on read and wires `depth: 1` to real population instead of silently ignoring it.
- **`@forge-cms/auth`** (`UsersCollectionAuthAdapter`): sessions are now re-validated against the
  current user row on every request (role/name changes take effect immediately, a deleted user's
  session is invalidated, a password change invalidates every session issued before it, via a new
  `_sessionVersion` field). The first-admin bootstrap race is closed atomically using a unique-index
  claim in a new `_forge_bootstrap` collection, scoped per users-collection. The last-admin removal
  race is narrowed with a post-write re-verify-and-compensate — **explicitly not a full fix**: the
  current `DatabaseAdapter` contract has no conditional/compare-and-swap write, so a narrow residual
  race remains (documented on `updateUser`/`deleteUser`, spec 058 §7b) pending a future H01-style
  contract primitive. **Superseded later the same day by spec 059 (entry above): that primitive now
  exists and the race is closed — this paragraph records what was true when spec 058 shipped.**
- **`@forge-cms/angular`**: `ForgeCmsConfig.authBaseUrl` (default `/api/auth`, matching every existing
  literal) lets a host mounted under a custom path configure the auth transport the way `baseUrl`
  already configures content; `getCollections()` now preserves the server's Forge error code/message
  instead of throwing a generic `Error`.
- **CI**: `pnpm test:libsql`, `pnpm e2e:tiny-project`, and `pnpm e2e:demo` are now part of the required
  `checks` job (previously real suites that existed but were not release-gating).
- **Coverage/contract baseline**: `@vitest/coverage-v8` added (the root config referenced a coverage
  reporter with no provider installed, so it silently measured nothing); `vitest.config.ts` now sets
  real thresholds scoped to `packages/*/src` (measured baseline 2026-09-18: ~66.8% statements / 70.3%
  branches / 59.4% functions / 67.3% lines — `packages/admin`'s UI components are the largest known
  gap, pre-existing per AUDIT.md finding F17, not fixed here). A new `scripts/check-public-api.mjs`
  (`pnpm check:api` / `check:api:update`) snapshots every published package's exported symbol names
  against `api-baseline/*.json`, now wired into CI, so an accidental removed/renamed export is visible
  before publishing.
- **Real bugs found by these fixes, not just theorized**: `apps/tiny-project`'s real-D1 and
  real-libSQL lifecycle tests, and `scripts/verify-release.mjs`'s packed-consumer check, all asserted
  that an **anonymous** caller could see a populated `post.author -> users` relation's email —
  `defineUsersCollection()`'s own default `access.read` (`user !== null`) says an anonymous caller
  cannot read a `users` row at all, so this was the exact population bypass this spec fixes, caught
  immediately by real backend evidence once the fix landed. All three were corrected to assert
  anonymous sees `null` and an authenticated caller still sees the populated author.
- **Verified**: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`,
  `pnpm test:cloudflare`, `pnpm test:libsql`, `pnpm release:verify`, `pnpm check:api` all green.
  **Not verified in this environment**: `pnpm e2e:www`/`e2e:tiny-project`/`e2e:demo` — no Playwright
  browser binaries available in this sandbox (no network to install them); the CI wiring is in place
  but unexecuted here. No real remote Cloudflare deployment was touched.

## Production fix: duplicate Angular bundled via mismatched peer deps (2026-09-17)

`forge-cms-demo.pages.dev/login` (and any other route reachable through `@forge-cms/admin`) threw
`TypeError: Cannot read properties of null (reading 'getBaseHref')` from `PlatformLocation` in
production. Root cause: `packages/admin` and `packages/angular` pinned their `@angular/*`
`peerDependencies` to the exact string `21.2.0`, while every consumer app (`apps/demo-aesthetics`,
`apps/www`, `apps/tiny-project`) and admin/angular's own `devDependencies` were on `21.2.10`. pnpm
could not satisfy that exact-version peer against the app's `21.2.10`, so it installed a second,
isolated copy of `@angular/common` (and, via `@voltui/components` → `ng-primitives` → `@angular/cdk`'s
unpinned `@angular/platform-browser` peer, a second copy of that too) specifically for
`@forge-cms/admin`'s subtree. Both copies got bundled together by Vite/Rollup. `@angular/common`'s DOM
adapter is module-scoped global state set once by `bootstrapApplication`; the duplicate copy's adapter
was never set, so its `PlatformLocation.getBaseHrefFromDOM()` called `getDOM()` on the un-initialized
copy and crashed on `null`.

Fix: `packages/admin` and `packages/angular` now pin `@angular/*` peers to `21.2.10` (matching every
consumer), and `packages/admin` gained an explicit `@angular/platform-browser` peer so it dedupes
against the host app's copy instead of resolving its own via the transitive `@angular/cdk` requirement.
Confirmed via `pnpm why @angular/common -r` (single `21.2.10` resolution across the whole workspace)
and by grepping the rebuilt `apps/demo-aesthetics` bundle for `getBaseHrefFromDOM` (one definition, one
call site, in one chunk — previously duplicated). This is the "peer" class of finding flagged but not
fixed by the 2026-09-07 v1 audit below. **Not yet done:** redeploying `forge-cms-demo` (`pnpm
deploy:demo`) to actually clear the bug in production — this fix is verified locally
(`pnpm lint && pnpm typecheck && pnpm test && pnpm build` green) but not yet shipped.

## Forge Analytics — Cloudflare Analytics Engine foundation (spec 057, 2026-09-17)

An experimental, **opt-in** analytics vertical slice, deliberately out of ROADMAP.md's pre-1.0
sequence (ROADMAP.md still lists "analytics" as not a pre-1.0 target — this branch does not change
that). Proves: public pageview tracker → `POST /api/analytics/collect` → Cloudflare Workers Analytics
Engine → server-side SQL API query → a reusable admin dashboard screen, all without touching `core`,
`runtime`'s `AdapterSet`, or the API envelope — analytics events never go through `ForgeCmsRuntime`.

- `@forge-cms/cloudflare` gains `AnalyticsEngineWriter`/`NoopAnalyticsWriter` (binding-based writes,
  same `init(env)` shape as `D1DatabaseAdapter`/`R2StorageAdapter`) and `AnalyticsEngineQueryClient`
  (reads via the external Analytics Engine SQL API, using `SUM(_sample_interval)` so sampling never
  undercounts). The positional blob/double/index schema is centralized in one file,
  `analytics-schema.ts`, alongside the only sanitize functions that strip query/hash from pathnames
  and reduce referrers to a bare hostname.
- `@forge-cms/angular` gains `provideForgeAnalytics()` (a tiny first-party tracker, no cookies, no
  `rxjs` dependency added) and `ForgeAnalyticsApiService` for the admin dashboard's reads.
- `@forge-cms/admin` gains an opt-in `ForgeAnalyticsDashboardComponent` +
  `forgeAdminAnalyticsRoutes()`, plus one more `ForgeAdminNavIcon` value (`'analytics'`).
  **`DEFAULT_ADMIN_NAV` is unchanged** — every consuming app that hasn't enabled analytics is
  unaffected, per the spec-044-revert lesson above.
- `@forge-cms/testing` gains `runAnalyticsWriterContractTests` (a write-only contract suite — Analytics
  Engine's `writeDataPoint()` has no read-back API, so it asserts write shape via a spy dataset rather
  than round-tripping).
- `apps/demo-aesthetics` is the dogfood target: `wrangler.toml` declares an `ANALYTICS` binding,
  `provideForgeAnalytics({ enabled: true })` is wired into `app.config.ts`, and `/admin/analytics` is
  mounted with its own nav entry. `apps/www` and `apps/tiny-project` are untouched.

Collected fields: pathname (query/hash stripped), referrer hostname only, 2-letter country code from
`CF-IPCountry`, one stable site id. Never collected: IP addresses, email, ForgeCMS user ids, cookies,
persistent identifiers, or unique-visitor/session data (deliberately deferred — see the spec's
non-goals). Retention is Analytics Engine's own 90 days; no historical range beyond that is claimed.

Verified locally: `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green, plus a real
`vite build`/Angular-linker pass of `apps/demo-aesthetics` (catches template/DI errors `tsc` alone
would miss). **Not verified**: a real deployed Analytics Engine dataset — no Cloudflare credentials
were available in this environment, so the SQL API query path is unit-tested against a faked `fetch`
only. See [spec 057](specs/057-cloudflare-analytics-foundation.md)'s Outcome for the exact manual
smoke-test steps to run after deploying with real credentials.

## V1 delivery planning and repository assessment (2026-09-07)

Documentation-only product-priority revision at verified main `28ff76c`; latest public GitHub release
is v0.4.0 (2026-09-03), and all ten public package manifests are `0.4.0`. Spec 056 is the latest
completed spec; subsequent main changes are planning docs only. [ROADMAP.md](ROADMAP.md) now combines
contract/access at 0.5 and auth/data integrity at 0.6, followed by upgrades (0.7), Angular client
(0.8), SSR/Analog (0.9), portable S3 storage/profiles (0.10), existing-admin reliability (0.11) and
certification/RC preparation (0.12), then RC → defect-only stabilization → 1.0. These are proposed
outcomes, not implemented features or approved implementation specs. Packets remain bounded work
units, not forced releases/PRs. [ROADMAP-LEGACY.md](ROADMAP-LEGACY.md) and historical specs are intact.

The [assessment](roadmap/v1/AUDIT.md) preserves access, session freshness/concurrency, relation/history,
upgrade, Angular/SSR, peer and CI findings. No product fix was made. R2 remains the only durable
storage adapter; S3 is now required before 1.0, not implemented. All three consumer apps still disable
SSR. Existing spec 055 readiness and spec 056 polish are the baseline to certify, not rebuild.

Verified for this docs revision: initial build, then `pnpm lint`, `pnpm typecheck`, `pnpm test` and
`pnpm build` passed (Turbo reused all 14/24/24/14 tasks respectively). These are cached workspace gate
results, not fresh backend/browser/coverage certification. No E2E, packed-install, real-backend or
remote-deployment suite was newly run. The active roadmap controls sequencing; older debt/next-step
narrative below remains historical pending B01 reconciliation and is not new implementation scope.

## Professional UI & quality hardening (spec 056, done, 2026-09-04)

Spec 056 is the first post-readiness polish/hardening branch for the existing `0.4.x` surface, not a
new feature sprint. The first pass keeps the scope on `apps/www`, `apps/demo-aesthetics`, and the
reusable admin experience:

- `@forge-cms/admin` now sanitizes sign-in `returnUrl` values so external/protocol-relative/malformed
  targets fall back inside `/admin` instead of being passed directly to `router.navigateByUrl`.
- Reusable admin chrome no longer loads user avatars from `https://i.pravatar.cc`, and decorative
  global search/notification controls were removed because ForgeCMS does not ship those capabilities
  today.
- Admin form/confirm overlays have stronger dialog semantics, and collection empty states can show a
  role-aware create action.
- The official homepage now prioritizes the beginner path (`/docs/small-project-guide`), docs, and
  GitHub, and shows a product/admin-flavored preview before the code sample.
- Docs copy was patched where it still implied older auth/login or public-baseline guidance.
- `apps/demo-aesthetics` now has simple mobile public navigation and less implementation-demo footer
  copy, plus a public-site E2E journey.

Verified: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm format:check`,
`pnpm --dir apps/www e2e`, `pnpm --dir apps/demo-aesthetics e2e`, and
`pnpm --dir apps/tiny-project e2e`.

## Small-project readiness (spec 055, 2026-09-04)

Content admin (spec 052), browser auth (spec 053), and Angular/admin auth (spec 054) were each
proven individually. Spec 055 asked a different question: does the _complete_ product work cleanly
for a developer who only has the published `@forge-cms/*` surface — not repo internals? Answer:
**mostly yes**, with five real generic bugs found (and fixed, all in this branch) by actually
building `apps/tiny-project`, a deliberately tiny users+posts consumer, and driving it through a
real browser, a real local D1 binding, and a real libSQL database.

**Readiness matrix** — every cell is a result that was actually run, not assumed:

| Capability                               |      Cloudflare (real local D1)      | Portable (real libSQL) | Browser E2E¹ |
| ---------------------------------------- | :----------------------------------: | :--------------------: | :----------: |
| Schema sync                              |                 PASS                 |          PASS          |      —       |
| First admin bootstrap                    |                 PASS                 |          PASS          |     PASS     |
| Signin                                   |                 PASS                 |          PASS          |     PASS     |
| Cookie session survives refresh          |                  —²                  |           —²           |     PASS     |
| Users management + role boundary         |                 PASS                 |          PASS          |     PASS     |
| Content CRUD                             |                 PASS                 |          PASS          |     PASS     |
| Draft/publish, hidden from anonymous     |                 PASS                 |          PASS          |     PASS     |
| Relation (`post.author -> users`)        |                 PASS                 |          PASS          |     PASS     |
| `passwordHash` never leaks               |                 PASS                 |          PASS          |      —³      |
| CSRF (cross-site rejected, same-site ok) |                  —                   |           —            |     PASS     |
| Signup, no role escalation               |                  —                   |           —            |     PASS     |
| File uploads                             | PASS/R2 (verified pre-055, spec 051) |    N/A — see below     |     N/A      |
| Packed consumer build (`release:verify`) |                 PASS                 |          PASS          |      —       |

¹ Playwright, against `apps/tiny-project`'s real dev server — in-memory adapters (same profile every
other app in this repo uses locally), not D1 or libSQL directly.
² Cookie/HTTP flows were proven through a real browser (see the E2E column); D1 and libSQL were
proven at the Local API level (`ForgeCmsRuntime.create`/`find`/`update`/`delete`, the same pipeline
HTTP calls into) — not re-run as a second full browser suite against each backend, per spec 055's
own instruction not to duplicate the browser E2E inside workerd/libSQL tests.
³ Proven via `scripts/verify-release.mjs`'s packed-artifact consumer, not the browser suite — see
Design §5 of the spec.

**Real generic bugs found and fixed** (none were assumed — each one first broke something in
`apps/tiny-project`, then got a regression test in `packages/*`):

1. `depth: 1` relation/upload population leaked every field of the related document — including one
   marked `access.read: []` — because `populateRecords` never ran the populated document through
   `filterReadableFields`. Any `relation` field pointing at a `defineUsersCollection()`/
   `withAuthFields()` collection leaked `passwordHash` into anonymous or field-filtered reads.
   `packages/runtime/src/populate.ts`.
2. `withAuthFields()` put `passwordHash` _first_ in field order, so `@forge-cms/admin`'s relation
   picker (which searches whichever field comes first among `text`/`slug`/`email` kinds) searched
   users by password hash instead of email. `packages/auth/src/user-fields.ts`.
3. The typed Local API had no way to type-check `_status` on a `drafts: true` collection — the
   single most basic publish workflow needed an `as Record<string, unknown>` cast.
   `packages/core/src/index.ts`.
4. The Angular linker Vite plugin every consuming app needs (or hits a production `JIT compiler
unavailable` crash) was never exported from a package — every app had to hand-copy it
   (DEMO-FINDINGS finding 13). Now `@forge-cms/admin/vite`.
5. `forgeAdminAuthRoutes({ signup: true })`'s "Sign up" link resolved relative to its own route and
   404'd via the wildcard redirect instead of reaching the sibling `/admin/signup` route.
   `packages/admin/src/auth-routes.ts`.

A sixth, unrelated finding: the release pipeline (`.github/workflows/ci.yml`) had an ordering bug
where `changesets/action`'s throwaway version-bump checkout leaked into the two steps after it,
publishing/tagging a version before the corresponding commit ever landed on `main` — how `v0.4.0`
reached npm while `main` still read `0.3.0` in `package.json`. Fixed (workflow-only, no product
code); `v0.4.0` itself is accepted as history, not rolled back.

**Not yet portable**: persistent file uploads. `@forge-cms/storage`'s only durable adapter is
`R2StorageAdapter` (Cloudflare) — the portable/libSQL profile has no first-class non-Cloudflare
storage option today. Content, users, auth, relations, and drafts all need zero Cloudflare bindings;
uploads still do. See [docs/specs/055-small-project-readiness-audit.md](specs/055-small-project-readiness-audit.md)
for the full audit, the fixture (`apps/tiny-project`), and everything inspected but already correct.

## TL;DR

The monorepo foundation is done and CI is green. The schema DSL, validation, runtime orchestrator,
CRUD HTTP handlers, and several real adapters (LibSQL, Cloudflare D1/R2) **exist and are tested**.
As of 2026-07-08, `apps/www`'s routes actually delegate to `@forge-cms/runtime` (spec 007), writes
are protected by a real signed-token auth provider with a login page (spec 006), an e2e suite covers
the CRUD+auth flow (PLAN.md P1-4), and the real admin UI (layout, document list, schema-driven form)
lives in `@forge-cms/admin` and is consumed by `apps/www`, not duplicated in it (spec 008). As of
2026-07-20, spec 009 ships real users-collection auth: `UsersCollectionAuthAdapter` stores users
in the configured database with PBKDF2 password hashing, `/api/auth/users` CRUD is protected by
token auth, and the `/admin/users` page can create, edit, and delete users — covered by a dedicated
Playwright e2e test. Spec 010 (also 2026-07-20) adds role-based access control: admins manage users
and have full content access, editors can create/edit/delete documents, and viewers are read-only
across the backend and admin UI. **As of 2026-07-22, Phase 1 of [ROADMAP.md](ROADMAP.md) is done** — the four structural changes that
separate a typed CRUD layer from a CMS: a **Local API** on `ForgeCmsRuntime` (spec 019) with the HTTP
handlers reduced to transport, **access control as functions** returning row-level query constraints
(spec 020), the **complete hook pipeline** including field hooks (spec 021), and **composite fields**
`group`/`array`/`blocks` (spec 022). Spec 018 also fixed the D1 `passwordHash` bug that broke auth on
the only production path, and gave lists real pagination metadata.

**As of 2026-08-21, Phase 0.2 (Trust / Production Hardening), Phase 0.3.1 (Globals), Phase 0.3.2 (Versions), Phase 0.3.3 (Live Preview), Phase 0.3.4 (Localization), and Phase 0.3.5 (Relation integrity) are complete.**
The foundation is now substantially implemented for an experimental `0.0.1`, with many hardening
gaps closed but no broad production-stability promise before `1.0`. Phase 0.2 hardening work
includes: strict unknown-field validation, identifier validation, hardened D1/LibSQL adapters,
consistent API error contract, strict query parameter parsing, secure auth secret handling,
structured logging, upload lifecycle integrity, upload limits, multi-operator query predicates on a
single field, shared `find()`/`count()` read-query preparation, and recursive field hooks inside
composite fields. **Phase 0.3.1 adds Globals** — singleton documents for site-wide configuration
(nav, footer, SEO defaults). Globals use the same field DSL as collections but have exactly one
document, addressed by slug. The Local API exposes `getGlobalDocument()` and
`updateGlobalDocument()`, the HTTP layer provides `GET/PUT /api/v1/globals/[global]`, and the
Angular client has `getGlobal()` and `updateGlobal()`. **Phase 0.3.2 adds Versions** — document
history with automatic snapshots on create/update. Collections can enable versions with
`versions: true` or `versions: { autosave: true }`. The Local API exposes `listVersions()`,
`getVersion()`, `restoreVersion()`, and `createVersion()`. HTTP handlers provide
`GET /api/v1/[collection]/[id]/versions`, `GET /api/v1/[collection]/versions/[versionId]`, and
`POST /api/v1/[collection]/versions/[versionId]/restore`. Versions store complete document
snapshots with metadata (versionNumber, createdAt, createdBy, autosave, label) and support restore
operations. **Phase 0.3.3 adds Live Preview** — preview documents with unsaved changes before saving.
The Local API exposes `preview()` which merges stored data with changes, applies field defaults and
auto-slugs, and supports relation population. The HTTP layer provides `POST
/api/v1/[collection]/preview` (new documents) and `POST /api/v1/[collection]/[id]/preview`
(existing documents). The Angular client has `previewDocument()`. **Phase 0.3.4 adds Localization**
— i18n support for multilingual content. Fields can be marked with `localized: true` and collections
declare supported `locales`. Localized fields store values as objects with locale keys
(`{ en: "Hello", es: "Hola" }`). The Local API accepts a `locale` parameter for create/update/find
operations, resolving localized fields to the requested locale on read and storing per-locale on
write. Locale resolution follows a fallback chain (exact match -> language fallback -> default
locale). **Phase 0.3.5 adds Relation integrity** — cascade, restrict, and set-null on delete.
Relation fields can specify `onDelete: 'restrict' | 'cascade' | 'set-null'`. The default is
'restrict', which prevents deletion if the document is referenced. 'cascade' deletes all referencing
documents, and 'set-null' sets relation fields to null in referencing documents. The delete operation
now checks relation constraints and handles cascade/set-null automatically. A
`findOrphanedDocuments()` utility detects documents with broken relations.

**As of 2026-07-27 there is a second app, `apps/demo-aesthetics`** (spec 039) — a real-world
marketing site for a fictional skin clinic, built on the CMS with **no changes to any package**, to
find out what a real build costs. It shipped working (11 collections, 8 Local-API endpoints, 7 public
pages, 6 admin pages, 18 content-model tests) and produced [DEMO-FINDINGS.md](DEMO-FINDINGS.md): 22
recorded gaps, the largest cluster of them in `@forge-cms/angular` (no filter/sort/limit/depth/status
on the client, no upload, no signals) rather than in the core. **Twelve of those findings were then fixed in the same branch** by specs 040 (core), 041 (client) and
042 (admin UI): `depth: 1` populates uploads, `defaultValue`/`slug.autoGenerate` work, hooks receive
`overrideAccess`, adapter bindings are configurable, the in-memory adapter stamps timestamps and
matches SQLite's case-insensitive `contains`, stored files are served by `handleFile`, the Angular
client can filter/sort/paginate/upload and sends its token on reads, and the admin has typed cells,
a draft/published column with publish-in-place, a searchable relation picker, a media picker, a
richtext block editor and a configurable sidebar. What is still open — SSR, typed documents, globals,
query completeness, email — is listed at the end of [DEMO-FINDINGS.md](DEMO-FINDINGS.md).

**Also as of 2026-07-27, `apps/www` serves a developer manual at `/docs`** (spec 043): 14 markdown
pages under `apps/www/src/content/docs/`, rendered through Analog's content pipeline
(`@analogjs/content` + build-time marked/Prism), with a grouped sidebar built from frontmatter. Until
now everything a _consumer_ needed existed only as maintainer-facing repo markdown. Adding a page is
adding one `.md` file — no TypeScript change. Note two things before touching it: the docs routes are
**client-rendered** (`apps/www` is `ssr: false`), so they are invisible to crawlers that do not run
JS; and Analog's own marked renderer emits inline code **unescaped**, so
`apps/www/vite-plugins/escape-codespans.ts` overrides `codespan` — without it every generic in
backticks (`` `Promise<Post>` ``) silently disappears from the page.

Release gap: spec 045 prepares the first public `0.0.1` package baseline with packed-artifact
verification. The final npm publish still requires registry credentials and ownership of the
`@forge-cms` scope. The demo has never been wired to real Cloudflare bindings end-to-end in
production (D1 persistence, spec 005, is done and locally-verified but its production deploy is
unconfirmed from this environment).

**As of 2026-08-22, spec 044 finishes localization propagation.** A first attempt at a translation-
catalog-management feature (commit `8d0169d`) was reverted 3 minutes later (`597a146`) for a real
architectural mistake, not a bug: it added `translation_projects`/`translation_messages` collections
to `apps/www`'s own runtime and — worse — edited `packages/admin/src/config.ts`'s
`DEFAULT_ADMIN_NAV`, which would have shipped a "Translations" nav link to every `@forge-cms/admin`
consumer regardless of whether it uses this feature. The maintainer's direction going into spec 044
sharpened this further: ForgeCMS itself must stay generic, and any such feature must not merely avoid
touching shared config — it must not live in, ship from, or be built as part of this repository at
all. **This repo therefore only ships the generic capability**, all of it in `packages/*` (plus one
wiring line in `apps/www`), with **zero translation-specific code anywhere in this codebase**:
`FieldDescription.localized`/`CollectionDescription.locales` now propagate through `describe.ts`;
`?locale=` is parsed and forwarded on **all four** HTTP verbs (list/read were already done, spec 044
adds create/update); the Angular `QueryOptions`/`FieldMeta`/`CollectionMeta`/`CmsApiService` mirror
that; and `ForgeFieldControlComponent` renders a locale-tab picker for any `localized` field when the
owning collection has `locales` (wired into `apps/www/.../collection-detail.page.ts` too — `?locale=`
is exercised for real there, not just by a demo). The translation-catalog use case that motivated all
this was built and fully verified (`pnpm lint/typecheck/test/build` green, 69 tests, a full
login→create→import→export workflow walked through in a real browser) as a throwaway proof, then
moved to a sibling directory outside this repo (`../forgecms-i18n-catalogs-reference`, not a
workspace member, not tracked here) before anything was committed — it is not part of ForgeCMS, the
same way a real consumer's app would depend on ForgeCMS rather than live inside it. `(project, key)`
compound uniqueness (which `unique: true` cannot express — single-field only) was enforced in a
`beforeChange` hook via the same "hooks get no runtime handle" `runtime-ref` workaround
`apps/demo-aesthetics` uses (finding 23) — a generic gap worth remembering if it recurs. See
[docs/specs/044-translation-catalog-management.md](specs/044-translation-catalog-management.md) for
the full design (including the parts that now live outside this repo).

**As of 2026-08-26, spec 046 adds compound indexes and schema integrity, preparing `0.0.2`.** ForgeCMS
`0.0.1` is published and being dogfooded by an external consumer (Glossa), which hit a real generic gap:
`unique`/`index` were single-field only, and `InMemoryDatabaseAdapter` did not enforce uniqueness at
all, so a compound-uniqueness bug could pass local dev/tests and only fail against real D1/libSQL.
`CollectionDefinition` now takes `indexes?: { fields: string[]; unique?: boolean }[]` for constraints
spanning more than one field (field order is the generated column order); `defineCollection` validates
them (empty `fields`, unknown field, duplicated field, duplicate equivalent indexes). `@forge-cms/db`'s
`resolveCollectionIndexes`/`generateIndexSql` centralize deterministic SQL index generation
(`idx_<collection>_<field...>`, unchanged for existing field-level `unique`/`index` collections), used
by both `D1DatabaseAdapter` and `LibSqlDatabaseAdapter` so they cannot diverge.
`InMemoryDatabaseAdapter` now registers collections on `syncSchema` and enforces the same single-field
and compound unique-index semantics in-process (including SQLite's "NULL is never equal to NULL"
exemption), closing the dev/test-vs-production gap Glossa hit. A conflict from any adapter surfaces as
the same typed error: `@forge-cms/db`'s `UniqueConstraintError` at the adapter boundary, translated by
`@forge-cms/runtime`'s `operations.ts` into its own `UniqueConstraintError` (`ForgeError`, `409`, code
`UNIQUE_CONSTRAINT`, carrying `collection`/`fields`) — the existing generic `ForgeError` → HTTP mapping
in `handlers.ts` needed no changes to return `409` for it. `@forge-cms/testing/contracts` gained
`runDatabaseAdapterConstraintContractTests`, run from all three adapters' test files (InMemory, a real
libSQL `:memory:` database, and a `D1` mock enhanced to enforce unique indexes for real rather than
being hand-waved). Auth (API keys, scopes, etc.) is intentionally deferred to the next branch — see
[docs/specs/046-compound-indexes-and-schema-integrity.md](specs/046-compound-indexes-and-schema-integrity.md).

**As of 2026-08-27, spec 047 adds a typed collection Local API — a pure TypeScript/DX improvement,
zero runtime behavior change.** `ForgeCmsRuntime<TEnv, TCollections>` gains a second, defaulted type
parameter that preserves the registered collection schemas, so `find`/`findByID`/`count`/`create`/
`update`/`delete`/`preview` infer typed collection slugs (autocomplete, unknown slug = compile
error), typed write payloads (unknown fields/wrong value types = compile error), and typed returned
documents (declared fields plus `id`/`created_at`/`updated_at`) — all delegating to the unmodified
`operations.ts` with one isolated result cast per method. `@forge-cms/core` gained the small type
utilities this reuses `CollectionData`/`InferFields`/`FieldValue` to build: `CollectionRegistry`,
`CollectionSlug`, `CollectionBySlug`, `CollectionDocument`, `CollectionInput`, `DocumentMeta`.
`defineField.json<TValue>()` is now generic (a compile-time-only annotation; `defineField.json()`
still infers `unknown`). The interesting part was getting a genuinely-typed runtime to stay
assignable everywhere an untyped one is still expected: `CollectionBySlug`'s lookup uses a
key-remapped mapped type or falls back to `never`-prone `Extract`, and TypeScript's structural
comparison of two _different_ concrete `ForgeCmsRuntime<Env, ...>` instantiations (e.g.
`let runtime: ForgeCmsRuntime; runtime = someTypedRuntime` — the pattern used throughout this
package's own test suite) broke under the naive `Extract<...> extends never ? ... : ...` version;
the fix is recorded in spec 047. The HTTP-handler boundary (`handlers.ts`'s `HandlerOptions`,
`files.ts`'s `FileHandlerOptions`) pins the runtime's collections registry to `any` via a new
`AnyForgeCmsRuntime<TEnv>` export, since request-time collection slugs are plain strings that can
never be statically narrowed — the only change either file needed. Existing broad/untyped consumers
(`CollectionDefinition[]`, or `ForgeCmsRuntime<TEnv>` given only an environment type) keep compiling
unchanged; `apps/www` and `apps/demo-aesthetics` needed zero changes. See
[docs/specs/047-typed-local-api.md](specs/047-typed-local-api.md).

**As of 2026-08-28, spec 048 adds machine auth (API keys), fully generic — no Glossa/domain concepts
anywhere in `packages/*`.** `@forge-cms/auth` gains `ApiKeyAuthAdapter`: secrets are 256-bit random
values from Web Crypto (`crypto.getRandomValues`), never persisted (only a SHA-256 digest, compared in
constant time), and the plaintext (`<prefix>_<id>_<secret>`, prefix configurable, default `'forge'`) is
returned exactly once, at creation — `listApiKeys`/`getApiKey` never expose the hash or secret. Keys
carry generic `scopes: string[]` and consumer-defined `metadata`, plus `expiresAt`/`revokedAt`; an
expired, revoked, unrecognized, or hash-mismatched key all fail the same generic, non-leaking way.
Persists through the configured `DatabaseAdapter` in an internal system collection
(`_forge_api_keys`, own `access` rules deny everything as defense in depth) that is never part of a
consumer's `config.collections`, so it cannot be reached through generic `/api/v1/*` CRUD. `AuthAdapter`
gains an optional `syncSchema?(): Promise<void>` lifecycle hook — `ForgeCmsRuntime.syncSchema()` now
calls it, which is what lets `ApiKeyAuthAdapter` provision its own table with no manual SQL.
`CompositeAuthAdapter` composes multiple `AuthAdapter`s (`new CompositeAuthAdapter([userAuth,
apiKeyAuth])`) so human sessions and machine keys authenticate through one configured adapter with zero
adapter-specific branching in `ForgeCmsRuntime`/`operations.ts`/`handlers.ts` — each strategy is tried
in order, and a token none of them recognize fails the same generic way a single adapter would.
`hasScope`/`hasAnyScope`/`hasAllScopes` read the new `scopes?: string[]` on `AuthUser`
(`@forge-cms/auth`) and the structurally-identical `CmsUser` (`@forge-cms/core`), so an existing
`access` function can write `hasScope(user, 'articles:read')` exactly like a role check — scopes are
opaque consumer strings; there is no scope registry and no automatic scope-to-CRUD mapping. No HTTP
management routes or admin/Angular UI were added (a consumer builds those on the programmatic
`createApiKey`/`listApiKeys`/`getApiKey`/`revokeApiKey`/`deleteApiKey` API if it needs them). One new
docs page, `apps/www/src/content/docs/machine-auth.md`. `scripts/verify-release.mjs`'s
`verifyRuntimeConsumer` now also proves `ApiKeyAuthAdapter`/`CompositeAuthAdapter`/`hasScope` work
through the packed public exports only. See
[docs/specs/048-machine-auth-api-keys.md](specs/048-machine-auth-api-keys.md).

**As of 2026-08-30, spec 049 hardens auth and runtime for real external consumers — a stabilization
branch, no new features.** Audited `@forge-cms/auth`, `@forge-cms/runtime`'s HTTP/access boundary,
`@forge-cms/db`/`@forge-cms/cloudflare` adapters, and `@forge-cms/core`'s access types against the
16-point acceptance brief in `docs/specs/049-auth-runtime-hardening.md`; classified every finding as a
bug, security hardening, contract inconsistency, test gap, doc gap, or no-change-needed rather than
rewriting anything speculatively. The one severe finding: `InMemoryDatabaseAdapter`,
`LibSqlDatabaseAdapter`, and `D1DatabaseAdapter` all cleared their internal collection registry on
every `syncSchema()` call; because `ApiKeyAuthAdapter` is meant to share the main `DatabaseAdapter`
instance (`apiKeyDatabase: database`, the documented and tested wiring), `ForgeCmsRuntime.syncSchema()`
calling `auth.syncSchema?.()` right after registering consumer collections silently wiped them out —
D1/libSQL then threw "not registered" on the next request, and InMemory silently stopped enforcing
unique constraints. `syncSchema()` now upserts by slug instead of clearing first, on all three
adapters. Two more real bugs: `CompositeAuthAdapter.requireAuth()` swallowed _any_ exception from a
child adapter (now only an expected `ForgeAuthError` falls through to the next strategy; an unexpected
one, e.g. a DB outage, propagates), and `@forge-cms/runtime`'s HTTP handlers
(`authorize`/`resolveOptionalUser`/`handlePreview`) had the identical bug one layer up — the fix that
matters most in practice, since a real consumer talks to HTTP, not the adapter directly. Security
hardening: `AuthAdapter` gained an optional `canHandleToken?(token)` so `CompositeAuthAdapter` can skip
a strategy that obviously doesn't own a token (no wasted DB round-trip/HMAC verify), implemented by
`ApiKeyAuthAdapter` and the signed-token-based adapters, fully backward compatible; `createApiKey` now
validates `name`/`expiresAt` and normalizes `scopes`; `revokeApiKey` is idempotent; `lastUsedAt` writes
are throttled (5 min default) instead of firing on every request; `_forge_*` is now a reserved
collection/global-slug prefix rejected by `defineCollection`/`defineGlobal`. Everything else audited —
secret handling, timing-safe comparison, scope-helper semantics, delete/update-of-missing-id
conventions, the `AuthUser`/`CmsUser` structural contract — was already correct and got regression
tests rather than churn. New coverage: `packages/runtime/src/machine-auth-integration.test.ts`
(machine principals reaching real collection/field/row-level access and the shared-adapter syncSchema
fix, through the actual runtime + HTTP pipeline, not just adapter-level unit tests), a 401-vs-403-vs-500
HTTP boundary suite in `handlers.test.ts`, and DB-adapter parity tests for `ApiKeyAuthAdapter` across
InMemory, libSQL, and D1 (`packages/auth/src/api-key.adapter.db-parity.test.ts`,
`packages/cloudflare/src/d1.adapter.test.ts`). No HTTP management routes, admin UI, or any other
feature expansion — see the spec's non-goals.

**Also as of 2026-08-30, spec 050 closes ROADMAP item 026 (query completeness)** — the next
stabilization branch after 049, no new feature area. `@forge-cms/db`'s `DatabaseWhere` gains nested
`{ and: [...] }` / `{ or: [...] }` groups (`packages/db/src/where.ts`) that compose with the existing
field operators (`eq`/`ne`/`gt`/`gte`/`lt`/`lte`/`in`/`contains`) and a new `containsValue` operator
for `relation({ many: true })` array-membership; `sort` accepts a field name (unchanged) or a
`{ field, order }[]` for a stable multi-field sort. `InMemoryDatabaseAdapter` (a new pure recursive
`matchesWhere`), `LibSqlDatabaseAdapter` (drizzle `and`/`or`, `containsValue` via `json_each`), and
`D1DatabaseAdapter` (parenthesized parameterized SQL, `containsValue` via
`EXISTS (SELECT 1 FROM json_each(...) WHERE value = ?)`) all implement identical semantics — proven by
a new shared cross-adapter contract suite, `runDatabaseAdapterQueryContractTests`
(`@forge-cms/testing/contracts`), run against InMemory, a real libSQL `:memory:` database, and a D1
mock extended in this branch with a real recursive-descent parenthesized-WHERE parser (previously it
only understood a flat `AND`-joined list). The Local API gains **`findOne()`**
(`find`/`findByID`/`findOne`/`count`/`create`/`update`/`delete`, typed and untyped) — the same
access/hooks/drafts/populate pipeline as `find`, `null` instead of throwing when nothing matches, a
real database-side `LIMIT 1` with no `count()` call. `find`/`count`/`findOne` share one new
`validateWhere`/`validateSort` gate (`packages/runtime/src/query-validation.ts`) that rejects unknown
fields/operators, `containsValue` on a non-relation field, and empty `and: []`/`or: []` groups as
stable `ForgeError`s (400) before anything reaches an adapter — closing a latent gap where an unknown
`where` field from trusted Local API code (not just HTTP) could 500 instead of 400, and where InMemory
silently matched nothing on a bad field while D1/libSQL threw. **Security-sensitive fix**: `mergeWhere`
(`access.ts`) no longer shallow-merges an access constraint with a caller's `where`
(`{ ...base, ...constraint }`, which could silently drop a key) — it now nests as
`{ and: [accessConstraint, requestedWhere] }`, so a caller-supplied `or` can never escape a row-level
access rule, with a new regression test proving it. **A second, more severe access-control bug was
caught by an independent review pass on this same branch, before merge**: an access-rule constraint
that legitimately resolves to `{ or: [] }` (e.g. `{ or: user.tenants.map(...) }` for a user belonging
to zero tenants — "no branch can ever be true", i.e. deny-all) bypasses `validateWhere` entirely (it
only validates the caller's own `where`), and the first-cut `LibSqlDatabaseAdapter`/`D1DatabaseAdapter`
compiled an empty `or` group to "no SQL condition at all" — returning every row in the table on the
only production adapter (D1) instead of none, while `InMemoryDatabaseAdapter` correctly returned zero
rows. Fixed by making every adapter (and `matchesWhere`) implement the standard empty-disjunction
identity (empty `or` → constant-false, not "no filter"), with a regression test run against both
InMemory and a real libSQL database. The same review also caught a where object mixing a flat key with
`and`/`or` at the same level silently dropping the flat key everywhere (`matchesWhere`, both SQL
builders, `validateWhere` all branched into "group xor flat" instead of evaluating every key — fixed by
iterating every key and AND-ing the results), an operator-name typo mixed with a valid operator
silently matching nothing instead of 400ing (`validateWhere` was checking `toOperatorValues`'s already-
sanitized output, which never surfaces an unknown operator — fixed by validating the raw condition
object's keys), and a leftover scratch investigation file that broke `format:check`/`test`. See
[docs/specs/050-query-completeness-and-adapter-parity.md](specs/050-query-completeness-and-adapter-parity.md)'s
Outcome section for the full list. HTTP transport: `?where=<url-encoded JSON>` (size-
capped at 4096 chars, strictly validated, replaces flat filter params for that request) and a
JSON-array `sort=` for multi-field sort — both additive, every existing flat query string is
unchanged. `@forge-cms/angular`'s `QueryOptions.where`/`sort` accept the same nested/multi-field
shapes through the existing shared `buildQueryString` helper (byte-identical URLs for existing flat
callers), and `CmsApiService.findOne()` calls the list endpoint with `limit: 1` — no new server route.
Typed Local API: `TypedWhere` recurses through `and`/`or` with field-name narrowing at every level,
`sort` accepts a typed multi-field list, `findOne` is fully typed. `and`/`or` are now reserved field
names, rejected by `validateCollectionIdentifiers` the same way system field names are. Verified via
the full gates, the extended contract suites, a real Playwright e2e pass (unaffected — no UI surface
changed), and `scripts/verify-release.mjs`'s packed-artifact consumer checks (extended with nested-
where/multi-sort/`findOne`/`containsValue` assertions that run against the real packed `.d.ts`/`.js`,
not source). One caveat was carried forward from this spec into 051 (below): `containsValue`'s
`json_each` SQL was, at the time, proven against a real SQLite engine for libSQL but only against a
hand-rolled D1 mock. See
[docs/specs/050-query-completeness-and-adapter-parity.md](specs/050-query-completeness-and-adapter-parity.md).

**Spec 051 (2026-08-31, "Cloudflare runtime integration hardening")** closed that caveat and several
related ones: `@forge-cms/cloudflare` gained a real-local-Cloudflare-Workers-runtime integration suite
(`pnpm test:cloudflare`, `@cloudflare/vitest-plugin` — Miniflare/workerd, real D1 + R2 bindings, zero
account/credentials/remote resources; kept separate from the fast mock-based `pnpm test`, its own CI
step). Proven **against a real local D1 binding** (not the mock): schema sync incl. idempotent repeat
calls and the spec-049 shared-instance (`ApiKeyAuthAdapter` + consumer collections on one adapter
instance) coexistence guarantee; compound unique indexes; the full nested `and`/`or`/multi-sort/
`containsValue` query contract via the existing shared contract suites (`runDatabaseAdapterQueryContractTests`/
`runDatabaseAdapterConstraintContractTests`, reused as-is, not duplicated); the spec-050 empty-OR
access-constraint deny-all security fix; JSON/array/many-relation/API-key-scope/metadata
round-tripping; `ApiKeyAuthAdapter`'s full lifecycle (including `lastUsedAt` throttling) and
`CompositeAuthAdapter` correctly propagating a real D1 failure instead of downgrading it to a 401; one
full real-Worker-runtime HTTP integration test (`Request → handleList → machine auth → access → D1
query → Response`, all four of 200/403/401/500); additive schema evolution; and binding-validation
error messages against a real Miniflare `env` shape. Proven **against a real local R2 binding**: the
full `StorageAdapter` contract plus put/get/delete/list/getPublicUrl specifics.

**One real bug found and fixed** (not just verified) — real D1's raw unique-constraint error message
carries a trailing diagnostic suffix (`table.col1, table.col2: SQLITE_CONSTRAINT (extended:
SQLITE_CONSTRAINT_UNIQUE)`) that the hand-rolled D1 mock's crafted error strings never included;
`@forge-cms/db`'s `parseSqliteUniqueConstraintMessage` naively split on `.`/`,` without stripping it,
corrupting the last column's name in a compound-unique conflict — a real bug that would have leaked
that diagnostic text into `UniqueConstraintError.fields` and hence into the public HTTP error
response's `details`. Fixed (`packages/db/src/constraint-error.ts`), covered by a new
`packages/db/src/constraint-error.test.ts`, and fed back into the D1 test mock
(`d1.adapter.test.ts`'s `MockD1Database`) so this bug class is now caught by the fast unit suite too,
not only the slower real-D1 integration suite.

**Also fixed, a pre-existing architecture violation found during the audit, not a Cloudflare-specific
bug**: deleting an upload-enabled document's underlying storage object used to happen only in
`handlers.ts` (the HTTP layer) — a direct Local API caller (server code, a hook, a seed script)
orphaned the object. Moved into `operations.ts`'s `deleteDocument` itself (storage deleted only after
the database delete succeeds, never on a denied/failed delete, best-effort/log-only on cleanup
failure), matching CLAUDE.md's "business logic lives in the Local API" rule; `handlers.ts`'s
`handleDelete` dropped its now-duplicate copy. Covered by InMemory tests
(`packages/runtime/src/operations.test.ts`) and a real-R2 integration test
(`packages/cloudflare/test/workers/storage-lifecycle.test.ts`).

Also fixed as a packaging correctness issue found during the audit: `@forge-cms/cloudflare`'s
`package.json` was missing `@forge-cms/storage` from `dependencies` even though `r2.adapter.ts` imports
its types at the package's public surface (it only worked via pnpm hoisting) — added; the unused
`drizzle-orm` devDependency (the adapter hand-builds SQL, it was never actually used) was removed.

**What remains explicitly unverified from this environment, unchanged by spec 051**: a real, remote
Cloudflare production deployment. "Locally verified against real Workers/D1/R2 bindings" (proven here,
via Miniflare/workerd) is a materially different claim than "verified against a real remote Cloudflare
account's D1/R2/Pages deployment" (still only checked manually, per
[deployment.md](../apps/www/src/content/docs/deployment.md)'s `curl .../api/status` step) — see the
final "Also unconfirmed" note at the bottom of this file, which still stands. See
[docs/specs/051-cloudflare-runtime-integration-hardening.md](specs/051-cloudflare-runtime-integration-hardening.md).

**Spec 052 (2026-08-31, "Embeddable Content Admin") makes `@forge-cms/admin` capable of powering a
consumer's content-CRUD workflow with minimal host code — not a full admin redesign, just the
content path.** The audit that opened the spec found `@forge-cms/admin` had **zero orchestration
layer**: `ForgeCollectionListComponent`/`ForgeCollectionFormComponent` were purely `@Input()`/
`@Output()`, and `@forge-cms/angular`'s `collectionResource`/`documentResource` signal helpers
(added earlier, unused until now) had no consumer. Every host hand-rolled query state, pagination,
CRUD glue, and delete confirmation — `apps/www`'s `collection-detail.page.ts` (197 lines) called
`getDocuments()` with no pagination/sort/status options despite the list component supporting them,
and `apps/demo-aesthetics` had an independent, already-diverging near-clone of the same file. New
public exports from `@forge-cms/admin`, layered on top of the unchanged presentational components:
`ForgeCollectionsIndexComponent` (every visible collection, real counts via `listDocuments(slug, {
limit: 1 })`, respecting `ForgeAdminConfig.collections` as a visibility restriction — reused, not a
new config concept), `ForgeCollectionWorkspaceComponent` (owns query state — search, sort, status
filter, pagination — computed into `collectionResource`'s params; delete confirmation via the new
`ForgeConfirmDialogComponent`; publish/unpublish via a new `CmsApiService.setDocumentStatus`
convenience method), `ForgeDocumentEditorComponent` (create/edit via `documentResource`, validation-
error mapping, a dirty-state guard exposed as the exported functional guard
`canDeactivateForgeDocumentEditor`), and `forgeAdminContentRoutes()` (returns the
`collections`/`collections/:collection(/new|/:id)` route subtree — no `basePath` option, since
Angular's own route nesting already supplies that; the create/edit editor renders through the
workspace's own `<router-outlet>` as an overlay on the still-mounted list, reusing
`ForgeCollectionFormComponent`'s existing modal chrome rather than a new one). A small,
**not-exported** `ForgeContentRefresh` (route-scoped via `providers:` on the `:collection` route)
lets the editor tell its parent workspace to refetch after a save without a router-event-sniffing
workaround. Two real bugs were found and fixed only by actually running this in a browser, not just
by unit tests: (1) `ForgeDocumentEditorComponent`'s own `ActivatedRoute.paramMap` does not inherit
the parent `collections/:collection` route's `collection` param (Angular's default
`paramsInheritanceStrategy: 'emptyOnly'` does not merge ancestor params into a routed child with its
own component) — the editor was stuck in permanent "loading" until fixed to read
`route.parent?.paramMap`; (2) the read-only gate for anonymous/viewer users was never wired into the
new workspace (`ForgeCollectionListComponent`'s `readOnly` input defaulted to `false`), so an
unauthenticated visitor would have seen live New/Edit/Delete/Publish buttons that then 401'd on
click — fixed by fetching `getCurrentUser()` in the workspace and gating on
`canWriteContent(user)`, matching what the old app-local pages did. `CollectionDefinition` gains an
optional, purely additive `admin?: { label?, description?, useAsTitle?, defaultColumns? }`
(`@forge-cms/core` → `describeCollection` → `CollectionMeta`); a collection's row/document title can
now be a real field (`documentLabel(doc, useAsTitle)`) instead of always a raw id — the list's
former fixed "ID" column becomes a title column with the id shown underneath as secondary text when
`useAsTitle` is set. Auditing this also surfaced (and fixed, since they're directly adjacent to the
new work) two accessibility gaps in the existing `ForgeCollectionListComponent`: its edit/delete
icon buttons had no accessible name at all (`sr-only` text added) — the new `ForgeConfirmDialogComponent`
was built with `role="dialog"`/`aria-modal`/`aria-labelledby` from the start.
`apps/www` dogfoods the new layer: `collections.page.ts`/`collection-detail.page.ts` are deleted,
`app.routes.ts`'s `/admin` section now `loadChildren`s a new `admin.routes.ts` that spreads
`...forgeAdminContentRoutes()` alongside the still-app-local dashboard/media/users/api/settings
pages (kept as one lazy chunk, matching the prior bundle-splitting behavior); the seed `posts`
collection gained `drafts: true` and `admin.useAsTitle: 'title'` so there was a real collection to
prove drafts/search/titles against (previously no seed collection in `apps/www` had `drafts: true`
at all). `apps/demo-aesthetics` was not migrated (allowed by the spec's non-goals) — verified to
still build and pass its own tests unchanged, since every `@forge-cms/*` change here is additive.
`apps/www/e2e/admin-crud.spec.ts` was rewritten (the old one asserted button _indices_ — `nth(0)` for
edit — which broke the moment `posts` gained a status column, since the publish/unpublish button now
takes index 0) to cover the full create → list (titled, not a raw id) → edit → publish → filter
Draft/Published/All → delete-with-confirmation → disappears flow, plus the unsaved-changes prompt and
the anonymous-read-only case, all against a real browser. `scripts/verify-release.mjs`'s
`verifyAngularConsumer` (run via `pnpm release:verify`, already wired into both the `checks` and
`release` CI jobs — this repo already had real packed-package/external-consumer verification, an
earlier draft of this entry wrongly claimed otherwise before that script was actually found) was
extended to also compile `ForgeCollectionWorkspaceComponent`/`ForgeDocumentEditorComponent`/
`ForgeCollectionsIndexComponent`/`ForgeConfirmDialogComponent`/`forgeAdminContentRoutes` from the
real packed `@forge-cms/admin` tarball via `ngc`, as real Angular route `component:` values. Left
explicitly untouched per the spec's non-goals: users/API-keys/settings admin UI, the
media library, bulk actions, saved filters, and any Analog-specific routing package. See
[docs/specs/052-embeddable-content-admin.md](specs/052-embeddable-content-admin.md).

**As of 2026-09-02, spec 053 ships the browser auth foundation** — the server-side prerequisite for a
future Angular/admin auth UI, deliberately server-only (no client/Angular changes beyond keeping
`apps/www`'s existing Bearer/`localStorage` client working unmodified). An audit of the existing
`UsersCollectionAuthAdapter`/app-local `/api/auth/*` routes found real gaps beyond "no cookies": email
comparison was case-sensitive, there was no password policy, no safe way to bootstrap a first admin
outside the demo seed script, and the only user-creation path was the trusted/admin `createUser` (no
distinguishable public signup, so nothing had prevented a future signup form from accepting a `role`
field). All are now fixed. **Cookie sessions:** `UsersCollectionAuthAdapter`/`SignedTokenAuthAdapter`'s
shared `extractToken` (`@forge-cms/auth`) now falls back to a `forge_session` HttpOnly cookie
(`cookie.ts`: `SESSION_COOKIE_NAME`/`parseCookieToken`/`buildSessionCookie`/`buildLogoutCookie`) when
no `Authorization` header is present — `ApiKeyAuthAdapter` (machine auth) keeps its own independent,
Bearer-only `extractToken`, untouched. **New reusable handlers** (`@forge-cms/runtime`'s
`auth-handlers.ts`): `handleLogin`/`handleSignup`/`handleLogout`/`handleMe`, transport-only, same
envelope/error-mapping conventions as every other handler; `handleSignup` is opt-in
(`enabled: boolean`) and 404s otherwise. **CSRF protection:** new `assertCsrfSafe`/`CsrfError`
(`packages/runtime/src/csrf.ts`), wired into `handlers.ts`'s `authorize()` — so every mutating
collection/global request is covered, not only the new auth endpoints — and `handlePreview`; rejects a
mutating request authenticated only by the ambient session cookie (no `Authorization` header) whose
`Origin`/`Referer` doesn't match the request's own host. **`UsersCollectionAuthAdapter` hardening:**
email lookups/storage normalized (trim + lowercase); a configurable password policy
(`passwordPolicy: { minLength }`, default 8); the very first user ever created — via `createUser` or
the new `signup()` — is always bootstrapped to `admin`, so a fresh install can never end up with a
non-admin as its only user; duplicate-email rejection is now race-safe (catches the database's
`UniqueConstraintError`, not just an in-process pre-check, proven under `Promise.all` in
`users-collection.adapter.test.ts`); a new `collection` constructor option lets the adapter target a
renamed `users` collection. **Breaking, fully contained in this branch:** `login()`/`createUser()` now
return `AuthActionResult` (`{ ok: true, token, user } | { ok: false, reason }`) instead of
`{ token, user } | null` — both `apps/www` call sites were updated. **New `signup(input)`** for public
self-service signup: `PublicSignupInput` has no `role` field at all, so a client cannot smuggle a role
through the server API, not just through a UI that hides the field. **New `defineUsersCollection()`**
(`@forge-cms/auth`) — the recommended `users` collection shape (required+unique `email`, a `role`
select defaulting to `viewer`, `passwordHash` via the existing `withAuthFields()`, and sensible default
`access`); opinionated, not mandatory — `apps/www`'s own hand-rolled `users` collection is untouched.
**`ExternalAuthAdapter` hardening:** reuses the shared, cookie-aware token parser; a network failure or
a `5xx` from the validation service now throws (surfaces as `500`) instead of silently returning `null`
(which looked like an ordinary `401`) — the same "don't mask an outage as unauthenticated" rule spec
049 applied elsewhere. **D1 + libSQL parity:** new
`users-collection.adapter.db-parity.test.ts` (mirrors spec 049's `api-key.adapter.db-parity.test.ts`)
and a new `packages/cloudflare/test/workers/human-auth.test.ts` proving `defineUsersCollection()` +
`UsersCollectionAuthAdapter` against a real local D1 binding, not only mocks. `apps/www`'s
`login.post.ts`/`me.get.ts` are now thin wrappers over the new handlers, and a new `logout.post.ts` was
added; nothing in the UI calls it yet (the Angular/admin layer is the next spec). Public signup is
implemented and tested at the package level but **not** mounted as a live route in `apps/www` — the
demo doesn't want it. All 13 existing `apps/www` e2e specs pass unmodified, proving the change is
additive. See [docs/specs/053-browser-auth-foundation.md](specs/053-browser-auth-foundation.md).

**Correction found by independent review before merge, same day:** the first cut of
`defineUsersCollection()` let any authenticated `viewer` write their own `role` to `admin` through the
generic collection route (no `access.write` on the field), and `assertCsrfSafe` was wired only inside
`authorize()`, missing every mutating request to a collection with its own function-based `access`
(exactly `defineUsersCollection()`'s shape) plus `apps/www`'s/`apps/demo-aesthetics`'s admin
user-management routes (which bypass `handlers.ts` entirely). Both fixed with regression tests before
this branch is proposed for merge — see the spec's Outcome section for the full list of what review
found and fixed, including an unrelated real packaging bug (`@forge-cms/db` needed to be a
`dependencies` entry, not `devDependencies`, once a value import of it was added).

**As of 2026-09-03, spec 054 builds the Angular/admin auth experience on top of spec 053's server
contract — session, guard, sign-in/sign-up UI, and a users workspace, with `apps/www` dogfooding all of
it.** An audit at the start of the branch found the shared packages themselves were still on the
pre-053 model: `CmsApiService` sent no cookie credentials on any request, `ForgeAdminLayoutComponent`'s
login state was a hardcoded `localStorage.getItem('forge-auth-token')` check whose "Log out" button
never called `POST /api/auth/logout` (the session cookie survived a "logout" untouched — a real bug,
not just duplication), and there was no route guard anywhere in the repo (an anonymous visitor could
already reach `/admin/collections/posts` directly, proven by the existing
`admin-crud.spec.ts`). **`@forge-cms/angular`:** every `CmsApiService` request now sends
`credentials: 'include'`; new `signup()`/`logout()` alongside the unchanged `login()`; a new
`ForgeAuthSession` (`providedIn: 'root'`) is the signals-based session — `user`/`status`
(`'loading'|'authenticated'|'anonymous'|'error'`)/`authenticated`/`loading`/`error`/`expired`, plus
`login()`/`signup()`/`logout()` (none throw) and a `refresh()`/`ready()` pair that guarantees exactly
one `/api/auth/me` bootstrap per app load no matter how many guarded routes mount; a new
`forgeAuthGuard(options?)` functional `CanActivateFn` (`roles?`, `signInPath`, `forbiddenPath`) awaits
that bootstrap before redirecting, so a page refresh never flashes an anonymous sidebar. **`@forge-cms/admin`:**
new `ForgeSignInComponent`/`ForgeSignUpComponent` (Volt UI, accessible show/hide password,
`autocomplete`; sign-up's input type has no `role` field at all — structurally, not just visually,
impossible to smuggle one through) and `forgeAdminAuthRoutes({ signup? })` (same zero-assumption
convention as `forgeAdminContentRoutes()`, spec 052); new `ForgeUsersWorkspaceComponent` ports
`apps/www`'s app-local `UsersPage` (already using the dedicated `/api/auth/users*` primitives, never
the generic collection editor — `passwordHash` was already unreachable from the client, verified, not
just assumed) with last-admin UX (the sole admin's own delete/demote controls disabled with an
explanation) added on top; `ForgeAdminLayoutComponent` now reads `ForgeAuthSession` instead of the
broken localStorage check, and a new `ForgeAdminConfig.signInPath` (default `/admin/login`) lets a host
whose sign-in route predates that convention (like `apps/demo-aesthetics`'s own top-level `/login`)
keep it. **Last-admin invariant, `@forge-cms/auth`:** `UsersCollectionAuthAdapter.updateUser`/`deleteUser`
now reject (`UserMutationError`, `reason: 'last-admin' | 'weak-password'`) any change that would leave
the installation with zero admins — self-demote, self-delete, demoted-by-another-admin,
deleted-by-another-admin, all covered by one `countAdmins` check reused from both methods (replaced by an atomic conditional write in spec 059; `countAdmins` no longer exists) — and
`updateUser` now also enforces the password policy on a reset (previously unchecked there, only on
`createUser`/`signup`). **Real bugs found and fixed during implementation, not just design-time
foresight:** (1) Angular Router's `withComponentInputBinding()` (enabled in `apps/www`) calls
`setInput(name, data[name])` for _every_ declared input of a route-mounted component on every route-data
emission — including inputs with no matching route data/param/queryParam key, silently overwriting an
`input('/admin')`-style default with `undefined`. `ForgeSignInComponent`/`ForgeSignUpComponent`'s
`redirectTo` inputs hit this (login always landed on `/` instead of `/admin`) and were fixed by dropping
the `input()` default and applying `?? '/admin'` on read instead — a pattern worth remembering for any
future router-mounted component in this codebase. (2) `CmsApiService`'s `toApiError` never correctly
parsed the real, current server error envelope (`{ error: { code, message, details? } }` — nested,
per `handlers.ts`/`auth-handlers.ts`/`authFailureResponse`) — it checked a top-level `details` and a
string `error` that no route actually sends, so a real per-field validation array or a real message
like "Cannot remove the last remaining admin" surfaced to the user as the literal string
`"[object Object]"`. Fixed to unwrap the nested shape (keeping the old flat shape and h3's
`{ statusMessage }` as fallbacks) — this was a latent, pre-existing client bug, not introduced by this
branch, just never hit until a route returned a message-only nested error. (3) `VoltButton`'s
`[attr.aria-label]` set on the host `<volt-button>` element does not forward to its inner native
`<button>` — the icon-only Edit/Delete buttons in the new users workspace had no accessible name at all
until switched to the `<span class="sr-only">` pattern `ForgeCollectionListComponent` (spec 052)
already used, which does work (projected content, not a host attribute). All three were caught only by
actually driving a real browser (Playwright MCP tools, not just the automated e2e suite, which was
itself initially green against a _stale_ reused dev server from before these fixes — the same
"stale reused server masks the real behavior" pitfall spec 053's Outcome section already flagged).
`apps/www` dogfoods the full layer: `admin.routes.ts` restructured to
`...forgeAdminAuthRoutes({ signup: false })` + a guarded wrapper (`/login` → `/admin/login`); the
app-local `LoginPage`/`UsersPage`/`server/middleware/auth.ts` (confirmed dead — zero readers of
`event.context.forgeUser` anywhere) are deleted; `app.config.ts` drops the now-unused `authToken`.
`apps/demo-aesthetics` keeps its own hand-rolled login/users UI untouched (non-goal), but its
`login.post.ts`/`me.get.ts` — which hand-rolled `auth.login()`/`requireAuth()` directly and never set a
session cookie at all — are now thin `handleLogin`/`handleMe` wrappers, plus a new `logout.post.ts`
(didn't exist) and `signup.post.ts` (env-gated `FORGE_ENABLE_SIGNUP`, off by default, matching
`apps/www`'s own new signup route); `apps/demo-aesthetics` also gained its first-ever `e2e/` suite
(`auth.spec.ts`, `signup.spec.ts` — 5 tests) since none existed before this branch. `pnpm release:verify`'s
`verifyAngularConsumer` extended to compile `ForgeAuthSession`/`forgeAuthGuard`/`ForgeSignInComponent`/
`ForgeSignUpComponent`/`ForgeUsersWorkspaceComponent`/`forgeAdminAuthRoutes` through the packed public
tarballs. See [docs/specs/054-admin-auth-experience.md](specs/054-admin-auth-experience.md).

**As of 2026-09-04, spec 055 audits small-project readiness — a validation/hardening branch, no new
feature area.** Built `apps/tiny-project`, a deliberately tiny external-style consumer (users +
posts, one relation, drafts, role-gated writes) using only public `@forge-cms/*` exports, then drove
it through a real browser, a real local D1 binding, and a real libSQL database. Found and fixed five
real generic bugs — a `passwordHash` leak through `depth: 1` relation population
(`packages/runtime/src/populate.ts`, new `PopulateOptions` on `populateRecords`/`populateRecord`), a
field-ordering bug in `withAuthFields()` that broke the relation picker's search-field heuristic for
any `users`-collection relation (`packages/auth/src/user-fields.ts`), a typed-API gap that made
`_status` uncheckable on `drafts: true` collections (`packages/core/src/index.ts`'s `DocumentMeta`),
the Angular Vite linker plugin becoming a real public export (`@forge-cms/admin/vite`, closing
DEMO-FINDINGS finding 13), and a broken relative route on `forgeAdminAuthRoutes({ signup: true })`'s
"Sign up" link (`packages/admin/src/auth-routes.ts`) — plus an unrelated release-pipeline ordering
bug in `.github/workflows/ci.yml` (see the readiness summary above for all six). See the readiness
matrix above and [docs/specs/055-small-project-readiness-audit.md](specs/055-small-project-readiness-audit.md)
for the full audit.

## Package status

| Package                 | Status                           | What exists                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | What's missing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@forge-cms/core`       | ✅ Solid                         | Field DSL (**12 kinds**: text, number, boolean, date, relation, json, select, slug, email, textarea, richtext (spec 015), **upload, added 2026-07-20, spec 016** — a string id referencing a document in an upload-enabled collection, structurally identical to a single `relation`), `defineCollection` (now also takes `upload?: boolean` to mark a collection as upload-enabled), type inference (`CollectionData`), runtime validation (`validateField`, `validateCollection`) with tests; **`hooks`/`access` on `CollectionDefinition`, `access` on `BaseFieldOptions` added 2026-07-20, spec 013** (types only — `@forge-cms/runtime` executes hooks and enforces access); **`drafts?: boolean` added 2026-07-20, spec 017** (adds a system `_status` field — types only, `@forge-cms/runtime` enforces the visibility rules); **`indexes?: CollectionIndex[]` added 2026-08-26, spec 046** (collection-level compound indexes/unique constraints, validated by `validateCollectionIndexes`, wired into `defineCollection`); **typed collection registry utilities added 2026-08-27, spec 047** — `CollectionRegistry`/`CollectionSlug`/`CollectionBySlug`/`CollectionDocument`/`CollectionInput`/`DocumentMeta` (reusing `CollectionData`/`InferFields`/`FieldValue`), and `defineField.json<TValue>()` is now generic (compile-time annotation only, default still `unknown`); **query-keyword reservation added 2026-08-30, spec 050** — `validateCollectionIdentifiers` now also rejects a field literally named `and`/`or` (reserved for nested `where` queries), the same way system field names are reserved. **`admin?: CollectionAdminOptions` added 2026-08-31, spec 052** — optional, purely additive presentational hints (`label`/`description`/`useAsTitle`/`defaultColumns`) that `describeCollection` (`@forge-cms/runtime`) passes through to `CollectionMeta`; never validated against document data, never affects the DB schema.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | No `@forge-cms/admin` editor widget for richtext/upload yet (falls back to the generic field UI); image resizing/thumbnails; version history (spec 017 is draft/published status only, not an audit log)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `@forge-cms/db`         | ✅ Solid                         | `DatabaseAdapter` contract, `InMemoryDatabaseAdapter`, `LibSqlDatabaseAdapter` (drizzle + @libsql/client), SQL schema generator (`generateCreateTableSql` — now single-line, fixed 2026-07-07 for real D1 `exec()` compatibility, with a regression test), **`count(collection)` added 2026-07-19**; **`where` operators (`eq`/`ne`/`gt`/`gte`/`lt`/`lte`/`in`/`contains`) and single-field `sort`/`order` added 2026-07-20, spec 011** (`packages/db/src/where.ts`), implemented consistently across `InMemoryDatabaseAdapter`, `LibSqlDatabaseAdapter` (drizzle operators, now with its own dedicated test file — it had none before), and `D1DatabaseAdapter` (parameterized SQL, column names validated against the collection's known fields before interpolation); **additive schema migrations added 2026-07-20, spec 014** (`generateAddColumnSql` in `schema-generator.ts`; `syncSchema` on `LibSqlDatabaseAdapter`/`D1DatabaseAdapter` introspects via `PRAGMA table_info` and issues `ALTER TABLE ADD COLUMN` for fields new to the definition — additive only, no drops/retypes); **conditional `"_status" TEXT` system column added 2026-07-20, spec 017** (only on collections with `drafts: true`, in both `generateCreateTableSql` and `getOrCreateDrizzleTable`); **`count(collection, where?)` added 2026-07-22, spec 018** — implemented on all three adapters, with `LibSqlDatabaseAdapter` and `D1DatabaseAdapter` each growing a shared where-clause builder so `findMany` and `count` cannot drift; **composite kinds stored as JSON in a TEXT column 2026-07-22, spec 022** (`group`/`array`/`blocks` in `fieldKindToSqlType`/`toDbValue`/`fromDbValue`, covered by `generateAddColumnSql`); **compound indexes + unique-constraint enforcement added 2026-08-26, spec 046** — `resolveCollectionIndexes`/`generateIndexSql` in `schema-generator.ts` centralize deterministic index SQL (shared by `LibSqlDatabaseAdapter` and `@forge-cms/cloudflare`'s `D1DatabaseAdapter`); `InMemoryDatabaseAdapter` now registers collections on `syncSchema` and enforces the same single-field/compound unique semantics in-process; a conflict on any adapter throws `UniqueConstraintError` (`constraint-error.ts`) **nested `and`/`or` where queries, multi-field sort, and relation-array `containsValue` added 2026-08-30, spec 050** — `DatabaseWhere` (`packages/db/src/where.ts`) gains `{ and: [...] }`/`{ or: [...] }` groups composing with the existing operators, plus a `containsValue` operator for `relation({ many: true })` array membership; `sort` accepts a field name or a `{ field, order }[]`; `InMemoryDatabaseAdapter` evaluates both with a new pure recursive `matchesWhere`, `LibSqlDatabaseAdapter` compiles to drizzle `and`/`or` and `json_each`, proven identical across adapters by a new `runDatabaseAdapterQueryContractTests` contract suite (`@forge-cms/testing/contracts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Dropping/retyping columns (additive-only migrations, see below); querying _inside_ composite JSON values (nested and/or, multi-field sort, and relation-array membership are done, spec 050)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `@forge-cms/auth`       | ✅ Solid, real provider wired in | `AuthAdapter` contract, `ForgeAuthError`, `InMemoryAuthAdapter`, `ExternalAuthAdapter`, `SignedTokenAuthAdapter` (spec 006, 2026-07-08), and (spec 009, 2026-07-20) `UsersCollectionAuthAdapter` — real users collection in the configured database with PBKDF2 hashing, shared `token-signer` helpers, passes the contract suite, **now used by `apps/www` in production**; (spec 010, 2026-07-20) `UserRole` helpers, `requireRole`/`requireAnyRole`, and token role preservation; **machine auth added 2026-08-28, spec 048** — `ApiKeyAuthAdapter` (hashed, scoped, expirable API keys backed by any `DatabaseAdapter`, via an internal `_forge_api_keys` system collection never registered as a consumer content collection), `CompositeAuthAdapter` (composes multiple `AuthAdapter`s so human and machine auth coexist behind one adapter), `hasScope`/`hasAnyScope`/`hasAllScopes`; `AuthAdapter` gained an optional `syncSchema?()` lifecycle hook, `AuthUser` gained `scopes?: string[]`; **browser auth foundation added 2026-09-02, spec 053** — cookie sessions (`cookie.ts`, shared `extractToken` fallback), optional `login?`/`signup?` on `AuthAdapter` returning `AuthActionResult`, `UsersCollectionAuthAdapter` hardening (email normalization, password policy, first-admin bootstrap, race-safe duplicate-email via `UniqueConstraintError`, a `collection` rename option, new `signup()` with a role-escalation-proof input type), `defineUsersCollection()` recommended collection helper, `ExternalAuthAdapter` hardening (shared token parser, network/5xx-vs-4xx distinction); **last-admin invariant added 2026-09-03, spec 054** — `UsersCollectionAuthAdapter.updateUser`/`deleteUser` now throw `UserMutationError` (`reason: 'last-admin'                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 'weak-password'`) rather than write when a change would leave zero admins (self/other-demote, self/other-delete, one `countAdmins` check reused by both — _superseded by spec 059: a single atomic conditional write, no count_) or set a password under the policy on a reset (`updateUser` never checked this before)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | HTTP management routes / admin UI for API keys (deliberately deferred); field-level/collection-level access control; session revocation (tokens remain stateless; logout is client-state-only) |
| `@forge-cms/storage`    | ✅ Solid                         | `StorageAdapter` contract (put/get/delete/getPublicUrl/list), `InMemoryStorageAdapter`; **real multipart upload flow added 2026-07-20, spec 016** — `@forge-cms/runtime`'s `handleCreate` accepts `multipart/form-data` on collections with `upload: true`, stores the file via this adapter, and creates a normal document carrying its metadata (file metadata collection integration)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | **Storage-object cleanup on delete moved into the Local API, 2026-08-31, spec 051** — `deleteDocument` now deletes the underlying storage object too (not only through the HTTP layer), proven on `InMemoryStorageAdapter` and a real R2 binding. Still missing: presigned/direct-to-storage uploads; image resizing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `@forge-cms/api`        | 🟡 Minimal                       | `ApiContext`, `CrudHandlers` types, `defineCrudHandlers`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Anything beyond type definitions; route-mounting helpers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `@forge-cms/runtime`    | ✅ Solid, now actually used      | `ForgeCmsRuntime` (binds collections + adapters, `init`, `syncSchema`), HTTP handlers `handleList/Read/Create/Update/Delete` with validation, optional auth, JSON envelopes — all correctly implemented and tested, and (as of spec 007, 2026-07-08) actually called by all 5 of `apps/www`'s CRUD routes; **partial `handleUpdate` bug fixed 2026-07-19**; (spec 010, 2026-07-20) handlers support `allowedRoles` and return `401`/`403`; (spec 011, 2026-07-20) `where` operators + `sort`/`order`; **relation population via `?depth=1` added 2026-07-20, spec 012** (`populateRecord`/`populateRecords` in `packages/runtime/src/populate.ts`, one batched `findMany({ where: { id: { in } } })` per relation field, not per record); **hooks + field/collection access control added 2026-07-20, spec 013** (`hooks.ts`: `runBeforeChangeHooks`/`runAfterChangeHooks`, run around `handleCreate`/`handleUpdate`; `field-access.ts`: `filterReadableFields` applied to `handleList`/`handleRead` responses, `assertWritableFields` applied to `handleCreate`/`handleUpdate` bodies (`403` on violation); `collection.access.<op>` overrides each handler's static `allowedRoles` when set, otherwise unchanged from spec 010); **`handleCreate` accepts multipart uploads added 2026-07-20, spec 016** (on `upload: true` collections only — the JSON-body path is unchanged for everything else); **drafts added 2026-07-20, spec 017** (`applyDraftStatus`/`parseStatusFilter` in `handlers.ts` — create defaults `_status` to `'draft'`; anonymous list/read only ever see `published`; authenticated requests opt in to drafts via `?status=draft`/`all`; fully backward compatible for any collection without `drafts: true`) **Local API added 2026-07-22, spec 019** — `operations.ts` holds `find`/`findByID`/`count`/`create`/`update`/`deleteDocument`, each running the whole pipeline (access, hooks, drafts, populate, validation) with no HTTP involved, and `ForgeCmsRuntime` delegates to them; `overrideAccess` defaults to **true** for direct calls (trusted server code) and the HTTP layer always passes `false` plus the resolved user; typed errors in `errors.ts` (`ForgeError` + `NotFoundError`/`InvalidInputError`/`ValidationFailedError`/`UnauthorizedError`/`AccessDeniedError`, each carrying its HTTP status); `context.ts`'s structural `OperationContext` is what `operations.ts`/`populate.ts` depend on, so neither imports `runtime.ts` (`import/no-cycle` is an error here); `handlers.ts` is now transport only — query parsing, multipart, the auth gate, the envelope, error mapping — and **all 62 pre-existing handler tests passed unmodified**; **access control as functions added 2026-07-22, spec 020** (`access.ts`: `resolveAccess`/`resolveFieldAccess`/`mergeWhere`/`documentMatches`; a rule returning a query constraint is AND-merged into reads _including `totalDocs`_, and checked against the loaded document on update/delete — an unreachable single read 404s rather than 403s so ids do not leak); **full hook pipeline added 2026-07-22, spec 021** (all nine collection stages plus `runFieldHooks`; before-hooks reject with 400 via `runRejectableStage`, after-hooks are logged and never fail an already-committed write; as of 2026-08-25 field hooks traverse nested `group`, `array` and `blocks` fields too); **pagination metadata added 2026-07-22, spec 018** (`PaginatedDocs`: `totalDocs`/`page`/`totalPages`/`hasNextPage`/`hasPrevPage`; `meta.count` kept as the page length for backward compatibility); **`describe.ts` added 2026-07-22** (`describeCollections()` — recursive client-facing schema metadata, so `apps/www`'s `/api/v1/collections` route is three lines); **`UniqueConstraintError` added 2026-08-26, spec 046** — a `ForgeError` subclass (`409`, code `UNIQUE_CONSTRAINT`, carrying `collection`/`fields`); `operations.ts`'s `create`/`update` catch `@forge-cms/db`'s adapter-level `UniqueConstraintError` and rethrow this one, so every adapter's uniqueness conflict reaches callers the same way; **typed collection Local API added 2026-08-27, spec 047** — `ForgeCmsRuntime<TEnv, TCollections>` preserves the registered collection schemas; `find`/`findByID`/`count`/`create`/`update`/`delete`/`preview` are now generic methods (`packages/runtime/src/typed-api.ts` holds the `Typed*Args`/`TypedPaginatedDocs` wiring, `operations.ts` itself is unmodified) that infer typed collection slugs, typed write payloads, and typed returned documents; `AnyForgeCmsRuntime<TEnv>` (collections pinned to `any`) is what `handlers.ts`/`files.ts` use at the HTTP boundary, since request-time collection slugs can't be statically narrowed — the only change either file needed; **`findOne()` + query completeness added 2026-08-30, spec 050** — `operations.ts` gains `findOne` (typed and untyped; same access/hooks/drafts/populate pipeline as `find`, `null` instead of throwing, a real database-side `LIMIT 1`, no `count()` call); `find`/`count`/`findOne` share a new `validateWhere`/`validateSort` gate (`query-validation.ts`) rejecting unknown fields/operators and empty `and`/`or` groups as stable `ForgeError`s; `access.ts`'s `mergeWhere` now nests a caller's `where` under an access constraint (`{ and: [accessConstraint, requestedWhere] }`) instead of shallow-merging, so a caller `or` can never escape row-level access control; HTTP transport gains `?where=<json>` (nested queries) and a JSON-array `sort=` (multi-field), both additive; **browser auth foundation added 2026-09-02, spec 053** — new `auth-handlers.ts` (`handleLogin`/`handleSignup`/`handleLogout`/`handleMe`, transport-only, feature-detecting the auth adapter's optional `login?`/`signup?`); new `csrf.ts` (`assertCsrfSafe`/`CsrfError`), wired into `authorize()` (covers every mutating collection/global request) and `handlePreview` — rejects a mutating request authenticated only by the ambient session cookie whose `Origin`/`Referer` doesn't match the request's own host. | Multi-level (`depth` > 1) population; draft version history                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `@forge-cms/cloudflare` | ✅ D1 + R2 wired into production | `D1DatabaseAdapter` (with index creation, now including compound/unique indexes and `UniqueConstraintError` translation, spec 046, 2026-08-26) — **now used for real** in `apps/www`'s production deploy (PLAN.md P2-1, 2026-07-07), selected automatically when `env.DB` exists; `R2StorageAdapter` (still unused by apps/www); hand-written binding types; **`findMany` where-value coercion fixed 2026-07-19**; **nested `and`/`or` where + `containsValue` added 2026-08-30, spec 050** — `D1DatabaseAdapter`'s where-clause builder now emits parenthesized nested SQL and `EXISTS (SELECT 1 FROM json_each(...) WHERE value = ?)` for relation-array membership, sharing the same `DatabaseWhere`/`SortInput` contract as `@forge-cms/db`'s other adapters. **Real-Workers-runtime integration suite added 2026-08-31, spec 051** — `pnpm test:cloudflare` (`@cloudflare/vitest-plugin`, real local D1 + R2 via Miniflare/workerd, no account/credentials) proves schema sync, compound indexes, the full query contract (reused, not duplicated), the spec-050 empty-OR security fix, JSON/relation/API-key-scope round-tripping, `ApiKeyAuthAdapter`'s full lifecycle, one real HTTP request/response path, and R2 — all against real bindings, not only the hand-rolled mock; found and fixed a real bug in `@forge-cms/db`'s unique-constraint error parsing along the way (see the spec-051 paragraph above). `@forge-cms/storage` is now a declared `dependencies` entry (previously worked only via pnpm hoisting); unused `drizzle-orm` devDependency removed. **`test/workers/human-auth.test.ts` added 2026-09-02, spec 053** — proves `defineUsersCollection()` + `UsersCollectionAuthAdapter` signup/login (including the cookie-fallback path) against a real local D1 binding, and that the real unique-email index rejects a duplicate, not only the in-process pre-check. **Forge Analytics added 2026-09-17, spec 057, experimental/opt-in** — `AnalyticsEngineWriter`/`NoopAnalyticsWriter` (binding-based pageview writes, same `init(env)` shape as `D1DatabaseAdapter`/`R2StorageAdapter`) and `AnalyticsEngineQueryClient` (reads via the Analytics Engine SQL API, using `SUM(_sample_interval)` so sampling never undercounts); the positional blob/double/index schema and all sanitize functions live in one file, `analytics-schema.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | No KV adapter — description/keywords no longer claim one (2026-07-07). Real-remote-Cloudflare-production verification (see the note at the end of this file) — local real-Workers-runtime verification is done, spec 051                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `@forge-cms/angular`    | ✅ Solid                         | **Schema-aware typed client (spec 076, 2026-10-02): `ForgeSchema` + `injectForgeClient<S>()`, wire projections (`ForgeDocument`/`ForgeCreateInput`/`ForgeUpdateInput`/`ForgeWriteResult`/globals/queries); `inject(CmsApiService)` is the untyped client, method `<T>` generics removed.** `CmsApiService` (fetch-based, full CRUD + collections + me + login + **user management**, added spec 009 2026-07-20), `provideForgeCms`, `FORGE_CMS_CONFIG` token, `CollectionMeta.fieldDefinitions`/`FieldMeta` (redundant `fields: string[]` removed 2026-07-19; **`fields`/`blocks`/`minRows`/`maxRows` + `BlockMeta` added 2026-07-22, spec 022**, so composite fields carry their nested structure to the client), `ApiValidationError`/`ApiAuthError` (401/validation-error typing, added 2026-07-08); (spec 010, 2026-07-20) `UserRole` type and role helpers (`isAdmin`, `canWriteContent`, `canManageUsers`); **now built with `ngc` (`compilationMode: "partial"`) instead of plain `tsc`, 2026-07-20** — `CmsApiService`'s `@Injectable()` needs real Ivy compilation, not just type-checking, or it crashes in AOT production builds (see known issue #10); **nested `where`/multi-field `sort`/`findOne` added 2026-08-30, spec 050** — `QueryOptions.where`/`sort` accept nested `and`/`or` groups and a `{ field, order }[]`, serialized through the existing shared `buildQueryString` helper (byte-identical URLs for existing flat callers); `CmsApiService.findOne()` calls the list endpoint with `limit: 1`, no new server route. `collectionResource()`/`documentResource()` (`resources.ts`) are signal-based resources that already existed; **as of 2026-08-31, spec 052** they gained their first real consumer (`@forge-cms/admin`'s new workspace/editor), and `CollectionMeta` gained `useAsTitle`/`defaultColumns` plus `CmsApiService.setDocumentStatus()` (thin convenience over `updateDocument` for `_status`). **Browser session + auth guard added 2026-09-03, spec 054** — every request now sends `credentials: 'include'`; new `signup()`/`logout()` methods; new `ForgeAuthSession` (signals-based session state, one-bootstrap-per-app-load guarantee) and `forgeAuthGuard(options?)` (functional `CanActivateFn`, optional `roles`); new `ApiAuthActionError` carrying the server's real message (fixes a latent bug where a nested `{ error: { message } }` envelope stringified to `"[object Object]"`). **Forge Analytics added 2026-09-17, spec 057, experimental/opt-in** — `provideForgeAnalytics()`, `ForgeAnalyticsTracker` (first-party pageview beacon, no cookies/rxjs dependency), `ForgeAnalyticsApiService` (the admin dashboard's read client).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | SSR-safe fetch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `@forge-cms/admin`      | ✅ Solid, now consumed           | Real `ForgeAdminLayoutComponent` (sidebar/breadcrumbs/theme toggle/login-logout), `ForgeCollectionListComponent` (schema-driven document table), `ForgeCollectionFormComponent` (schema-driven create/edit form, now supports `relation` fields and native select), `ForgeAdminConfig`, plus `PageHeaderComponent`/`LoadingStateComponent`/`ErrorStateComponent`/`EmptyStateComponent` (spec 008, 2026-07-08) — `apps/www` consumes all of these now; peer deps on `@voltui/components`/`lumen-icons`/`rxjs`; **builds with `ngc` (`angularCompilerOptions.compilationMode: "partial"`)**; (spec 010, 2026-07-20) layout loads/displays current user and conditionally shows Users nav; collection-list has `readOnly` input; **`ForgeFieldControlComponent` added 2026-07-22, spec 022** — renders one field and recurses into itself (self-imported via `forwardRef`) for `group`/`array`/`blocks`, so arbitrary nesting renders, with add/remove row and a block-type picker; values flow strictly upward (a nested control emits, the owning branch merges into a fresh object and re-emits) so the form value stays immutable; `ForgeCollectionFormComponent` shrank to a loop over that control and no longer coerces on submit; **content-CRUD orchestration added 2026-08-31, spec 052** — `ForgeCollectionsIndexComponent`, `ForgeCollectionWorkspaceComponent` (query state + `collectionResource`), `ForgeDocumentEditorComponent` (`documentResource`, `canDeactivateForgeDocumentEditor` unsaved-changes guard), `ForgeConfirmDialogComponent`, `forgeAdminContentRoutes()`; `ForgeCollectionFormComponent` gained a `dirtyChange` output; `ForgeCollectionListComponent` shows a title column (`useAsTitle`) instead of always a raw id, and its edit/delete icon buttons gained accessible names; **Angular/admin auth experience added 2026-09-03, spec 054** — `ForgeSignInComponent`/`ForgeSignUpComponent` (no `role` field on sign-up, structurally), `forgeAdminAuthRoutes({ signup? })`, `ForgeUsersWorkspaceComponent` (with last-admin UX), `ForgeAdminConfig.signInPath`; `ForgeAdminLayoutComponent` now reads `ForgeAuthSession` instead of a broken `localStorage`-only login check whose logout button never called the server. **Forge Analytics added 2026-09-17, spec 057, experimental/opt-in** — `ForgeAnalyticsDashboardComponent` (loading/error/not-configured/empty/success states, hand-rolled inline-SVG timeline) and `forgeAdminAnalyticsRoutes()` (lazy `loadComponent`, so a consumer that doesn't mount it never bundles it); `ForgeAdminNavIcon` gained an `'analytics'` value. `DEFAULT_ADMIN_NAV` is unchanged — opt-in only, per the spec-044-revert lesson above                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | **Spec 042 (2026-07-27)** added `toCellView` (per-kind list cells), a draft/published column with publish-in-place, sorting and pagination inputs, `ForgeRelationPickerComponent` (server-side search), `ForgeUploadPickerComponent` (preview + upload + library), `ForgeRichTextEditorComponent` (text blocks, JSON fallback), `normaliseReferences`, and **config-driven sidebar nav** (`ForgeAdminConfig.nav`, `DEFAULT_ADMIN_NAV`). **Spec 052 (2026-08-31)** added the content-CRUD orchestration layer described above; `apps/www` dogfoods it. Still app-local by design: `dashboard`/`media`/`users`/`api`/`settings` pages. Still missing: a WYSIWYG richtext editor, saved filters, bulk actions, configurable columns, a users/API-keys/settings admin layer, an Analog-specific routing integration package. |
| `@forge-cms/testing`    | ✅ Solid                         | Contract test suites for database/auth/storage adapters (`runDatabaseAdapterContractTests`, …), exported via `@forge-cms/testing/contracts`; **`runDatabaseAdapterConstraintContractTests` added 2026-08-26, spec 046** — proves single-field and compound unique-index semantics identically across InMemory, libSQL, and D1; **`runDatabaseAdapterQueryContractTests` added 2026-08-30, spec 050** — proves nested `and`/`or`, multi-field sort, count/find parity, and `containsValue` relation-array membership identically across InMemory, libSQL, and D1. **Reused against a real D1 binding, 2026-08-31, spec 051** — `runDatabaseAdapterConstraintContractTests`/`runDatabaseAdapterQueryContractTests` now also run unmodified from `packages/cloudflare/test/workers/d1-query.test.ts` against real local D1 (`@cloudflare/vitest-plugin`), not only the mock; no changes needed to this package itself. **`runAnalyticsWriterContractTests` added 2026-09-17, spec 057** — a write-only contract suite (Analytics Engine's `writeDataPoint()` has no read-back API, so it asserts write shape via a spy dataset rather than round-tripping like the other three suites).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## Apps status

| App                    | Status                                                                                         | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/www`             | ✅ Working demo (full CRUD, auth-protected writes, deploys with a real API + real persistence) | Analog.js + Angular 21 + Tailwind 4 + `@voltui/components@^0.6.0` (+ `lumen-icons`, `quartz-headless`, `angular-movement`, added 2026-07-07). Landing page (whose CTAs open a **"try the demo" dialog** as of 2026-07-27 — `components/demo-dialog.component.ts` asks whether you are an editor or an Angular developer and gives each a five-step script plus credentials or the three files to read; it points at `apps/demo-aesthetics`, and because `DEMO_APP_URL` in `src/app/demo-access.ts` is empty until that app is hosted, it shows `pnpm dev:demo` instructions and offers this site's generic `/admin` as the always-available fallback) + `/login` page, `/admin` demo (dashboard, collections, collection detail with a documents table + schema-driven create/edit form + delete, media, users, api, settings), h3 server API. Server runtime at `src/server/api/runtime.ts`: 9 demo collections, `UsersCollectionAuthAdapter` (auth, spec 009, 2026-07-20) seeded with a demo admin (`demo@forgecms.dev` / `forgecms-demo`), adapter picked per-request (`D1DatabaseAdapter` when `env.DB` exists, else `InMemoryDatabaseAdapter` — local dev stays in-memory), seed data lazily triggered on first request via `getServerRuntime(env)` (not module load — required for Cloudflare Workers, which forbids async I/O at module scope) and idempotent (won't duplicate rows in D1 across cold starts). All 5 CRUD routes delegate to `@forge-cms/runtime` handlers (spec 007); the 3 write routes require auth (spec 006) — login via `/login`, demo credentials `demo@forgecms.dev` / `forgecms-demo`. Deploys to Cloudflare Pages via the `cloudflare-pages` Nitro preset (`apps/www/dist/analog/public`, incl. `_worker.js`) — the deployed site serves `/api/*` for real, with real D1 persistence once the next deploy ships (PLAN.md P2-1 done locally-verified, not yet deployed). Full CRUD + login flow verified against the real server via curl and via a real Playwright-driven browser pass (2026-07-08), which caught and fixed a real bug: `DocumentFormComponent`'s edit modal opened with blank fields instead of the document's existing values (`initialValue` was snapshotted once in a field initializer instead of reactively re-derived — fixed with a `computed` merging `initialValue()` with a separate edits signal). `apps/www/e2e/admin-crud.spec.ts` (PLAN.md P1-4, added 2026-07-08) now covers login → create → edit → delete, plus an unauthenticated-write-redirects-to-login case; `playwright.config.ts`'s `webServer` switched from `vite preview` (static-only, can't serve `/api/*`) to the dev server so e2e can exercise the real API. The admin layout, collections document list, and schema-driven form are no longer app-local — they're `@forge-cms/admin`'s real components (spec 008, 2026-07-08); `dashboard`/`media`/`users`/`api`/`settings` pages and the all-collections grid remain app-local. **Docs site added 2026-07-27 (spec 043):** `/docs` → `/docs/introduction`, shell + article at `src/app/pages/docs/`, 14 markdown pages at `src/content/docs/`, nav derived from frontmatter by the pure, unit-tested `docs-nav.ts`; Analog content plugin configured with `content: { highlighter: 'prism', markedOptions: { extensions: [escapeCodespans] } }`; prose/Prism styling in `src/styles.css` (`.forge-prose`, keyed to the Volt theme tokens so both themes work); `e2e/docs.spec.ts` guards the build-time pipeline. The header lost its `#architecture`/`#packages`/`#roadmap` anchors (dead weight off the landing page) and gained a mobile hamburger; the nav is now just `Docs`, with the "See the demo" and GitHub buttons unchanged on the right (no `/admin` link — the demo dialog is the way in) — `e2e/landing.spec.ts` was updated to match. **As of 2026-08-31, spec 052:** `collections.page.ts`/`collection-detail.page.ts` are deleted; a new `src/app/admin.routes.ts` (lazily loaded via `app.routes.ts`'s `loadChildren`, so the whole `/admin` section stays one chunk as before) mounts `ForgeAdminLayoutComponent` with `...forgeAdminContentRoutes()` spread alongside the still-app-local dashboard/media/users/api/settings routes; the seed `posts` collection gained `drafts: true` and `admin.useAsTitle: 'title'`. `e2e/admin-crud.spec.ts` was rewritten for the new routed-overlay editor and styled delete confirmation. **As of 2026-09-02, spec 053:** `login.post.ts`/`me.get.ts` are now thin wrappers over `@forge-cms/runtime`'s `handleLogin`/`handleMe`; a new `logout.post.ts` wraps `handleLogout` (not yet called from any UI — the Angular/admin layer is the next spec); `users.post.ts` updated for `createUser`'s new `AuthActionResult` return shape. Login now also sets a `forge_session` cookie alongside the unchanged `{ data: { user, token } }` body — the existing Bearer/`localStorage` client (`login.page.ts`, `app.config.ts`) is untouched and all 13 e2e specs pass unmodified. New `/docs/browser-auth` page. **As of 2026-09-03, spec 054:** dogfoods the new Angular/admin auth layer end to end. `admin.routes.ts` restructured to `...forgeAdminAuthRoutes({ signup: false })` (mounting `/admin/login`, replacing the old top-level `/login`) plus a guarded wrapper (`canActivate: [forgeAuthGuard()]`) around the dashboard/content/media routes, with `/admin/users` additionally role-gated (`forgeAuthGuard({ roles: ['admin'] })`) and now `ForgeUsersWorkspaceComponent` instead of an app-local page. The app-local `LoginPage`, `UsersPage`, and `server/middleware/auth.ts` (confirmed dead — nothing read `event.context.forgeUser`) are deleted; `app.config.ts` drops the now-unused `authToken`. A new `signup.post.ts` exists but stays off (`FORGE_ENABLE_SIGNUP` unset) on the real deploy. `e2e/admin-crud.spec.ts`/`rbac.spec.ts`/`users.spec.ts` updated for the new URLs/selectors and cookie-based session (dropped `rbac.spec.ts`'s `localStorage` token reads — `page.request` shares cookies automatically now); new `e2e/auth.spec.ts` covers the guard redirect, cookie survival across a real reload, and logout actually clearing the server session. All 16 e2e specs pass. |
| `apps/playground`      | ✅ Minimal                                                                                     | Analog.js sandbox with a sample `posts` collection + test.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `apps/demo-aesthetics` | ✅ Working real-world demo (added 2026-07-27, spec 039)                                        | "Lumea Aesthetics", a clinic marketing site: 11 collections (`service_categories`, `services`, `staff`, `testimonials`, `bookings`, `promotions`, `posts`, `media`, `pages`, `site_settings`, `users`) exercising drafts, function-based + field-level access, the hook pipeline, composite fields, uploads and `blocks`. Public site (home rendered from a `blocks` document, treatment menu + detail, team, journal, public booking form) served by **8 purpose-built `/api/site/*` endpoints built on the Local API** — each calling it with `overrideAccess: false, user: null`, so the site runs under real anonymous access rules. Generic `/api/v1/*` CRUD + auth routes mirror `apps/www`; `/admin` consumes `@forge-cms/admin`'s layout/list/form. Adapters: in-memory locally, D1/R2 when the bindings exist. In-memory data resets on reload; seed reruns. 18 content-model tests in `src/tests/content-model.test.ts` (tests live there, not colocated, because Nitro bundles everything under `src/server/**` into the worker). **Built with zero changes to `packages/*`** — every gap became an app-side workaround marked `FINDING n`, catalogued in [DEMO-FINDINGS.md](DEMO-FINDINGS.md). Not deployed by CI (only `apps/www` deploys); no e2e suite. Demo logins: `demo@lumea.clinic` / `lumea-demo` (admin), `frontdesk@lumea.clinic` / `lumea-desk` (editor). **As of 2026-09-03, spec 054:** its own hand-rolled login/users UI is intentionally untouched (non-goal), but a real gap was found and fixed — `login.post.ts`/`me.get.ts` had never been migrated to spec 053's `handleLogin`/`handleMe` at all (hand-rolled `auth.login()`/`requireAuth()` directly), so this app's login set **no session cookie whatsoever** even after spec 053 shipped; now thin wrappers, plus a new `logout.post.ts` (didn't exist) and `signup.post.ts` (`FORGE_ENABLE_SIGNUP`-gated). `ForgeAdminConfig` gained `signInPath: '/login'` so the shared layout's now-cookie-aware logout redirects here instead of assuming `/admin/login`. Gained its first-ever e2e suite (`playwright.config.ts` + `e2e/auth.spec.ts` + `e2e/signup.spec.ts`, 5 tests, port 5174) — previously zero e2e coverage existed for this app. **As of 2026-09-17, spec 057 (experimental, opt-in):** dogfoods Forge Analytics — `wrangler.toml` declares an `ANALYTICS` binding, `provideForgeAnalytics({ enabled: true })` is wired in, and `/admin/analytics` is mounted with its own nav entry; `demo-guard.ts`'s per-IP write throttle now exempts the analytics collector specifically (a real bug the e2e suite caught: the tracker's own beacon traffic was starving real signup/login requests before this fix).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `apps/tiny-project`    | ✅ Readiness fixture (added 2026-09-04, spec 055)                                              | Deliberately tiny external-style consumer — `users` (`defineUsersCollection()`) + `posts` (title/slug/body/`author -> users`, `drafts: true`, role-gated writes), nothing else. Public `@forge-cms/*` imports only, no deep paths. No seed script — first run is genuinely zero rows, zero users; `POST /api/bootstrap-admin` (app-local, guards the existing public `createUser`) plus a `/setup` page is the first-admin flow. `admin.routes.ts` is exactly `forgeAdminAuthRoutes({ signup: true })` + a guarded `ForgeAdminLayoutComponent` wrapping `forgeAdminContentRoutes()` + `ForgeUsersWorkspaceComponent` — zero host CRUD code. Proven three ways: `src/tests/content-model.test.ts` (InMemory, fast), `src/tests/portable-libsql.integration.test.ts` (real libSQL, no Cloudflare binding), `test/workers/d1-lifecycle.test.ts` (real local D1 via `@cloudflare/vitest-plugin`) — all three run the identical lifecycle (schema sync, bootstrap, login, second user, post create/publish/edit/delete, relation, role boundary). `e2e/golden-path.spec.ts` (9 tests) drives the whole thing through a real browser: anonymous guard redirect, first-run bootstrap, cookie survives reload, direct refresh of nested admin URLs, content CRUD with a real relation picker interaction, validation error UX, users management + role boundary (editor cannot manage users or delete posts), signup with no role escalation, CSRF (cross-site rejected, same-site works). Not deployed by CI — a fixture, not a showcase; `pnpm build`/`pnpm test` still run it like any other workspace member.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## API surface (implemented in apps/www server routes)

- `GET /api/v1/[collection]` — list (supports `limit`, `offset`, `where` filters via any other query
  param — bare `field=value` for equality or `field[op]=value` for
  `ne`/`gt`/`gte`/`lt`/`lte`/`in`(comma-separated)/`contains`, coerced to the field's type, **spec 011,
  2026-07-20** — plus single-field `sort`/`order` (`asc`/`desc`), `depth=1` to populate `relation`
  fields with the actual related record instead of a bare id (**spec 012**), and — on collections with
  `drafts: true` — `status=draft|published|all` to control which documents are visible, gated on
  authentication (**spec 017, 2026-07-20**)); `POST /api/v1/[collection]` — create (validated, **requires
  admin or editor role**; accepts `multipart/form-data` on `upload: true` collections, **spec 016**)
- `GET /api/v1/[collection]/[id]` — read (also supports `depth=1`; 404s a `draft` document for
  unauthenticated requests on a `drafts: true` collection, spec 017); `PUT`/`DELETE
/api/v1/[collection]/[id]` — update/delete (validated, **require admin or editor role**)
- `GET /api/v1/collections` — collection metadata (+ `fieldDefinitions`, added 2026-07-07)
- `GET /api/auth/me` — current user (cookie or Bearer); `POST /api/auth/login` — `{ email, password }`
  → `{ data: { user, token } }` + a `forge_session` cookie (added 2026-07-08, spec 006; **cookie
  session + thin-wrapper-over-`handleLogin`/`handleMe` as of 2026-09-02, spec 053**); `POST
/api/auth/logout` — clears the cookie, `204` (added spec 053; not yet called from any UI)
- `GET /api/auth/users` — list users; `POST /api/auth/users` — create user;
  `PUT /api/auth/users/:id` — update user; `DELETE /api/auth/users/:id` — delete user
  (added 2026-07-20, spec 009; **admin-only as of spec 010**). Public self-service signup
  (`handleSignup`/`UsersCollectionAuthAdapter.signup()`) exists and is tested at the package level
  (spec 053) but is not mounted as a live route here — the demo doesn't want it.
- Every mutating request authenticated only by the session cookie (no `Authorization` header) is
  CSRF-checked — a cross-site `Origin`/`Referer` gets `403` (spec 053)
- `GET /api/status` — adapter/API health info

✅ **Routes now delegate to `@forge-cms/runtime`'s handlers** (spec 007, 2026-07-08) — matches
ARCHITECTURE.md's "thin wrappers" claim; known issue #1 resolved. Success envelope: list
`{ data, meta }`, item `{ data }` (create → `201`), delete `204`. Error envelope matches
ARCHITECTURE.md: `{ error: string, details?: ValidationError[] }`.

## Infrastructure

- CI/CD (GitHub Actions): **consolidated into a single pipeline `ci.yml` as of 2026-07-24.** One
  `checks` job (format:check + lint + typecheck + test + build + Playwright e2e) runs on every push/PR
  to main; a `deploy` job `needs: checks` and is gated `if: github.event_name == 'push' && github.ref ==
'refs/heads/main'`, so PRs and forks never deploy. It builds `apps/www`, verifies
  `apps/www/dist/analog/public/index.html`, then `wrangler pages deploy`s to Cloudflare Pages
  (`--project-name=forge-cms`); needs `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` secrets and uses
  a `production` environment (url `https://forge-cms.pages.dev`). The old separate `e2e.yml` and
  `deploy-cloudflare.yml` were removed — before, every push to main triggered three overlapping
  workflow runs; now it's exactly one. **Cloudflare is the only deploy target.** **As of 2026-07-27 a
  second deploy job, `deploy-demo`, publishes `apps/demo-aesthetics` to its own Pages project
  `forge-cms-demo`** (`https://forge-cms-demo.pages.dev`, environment `production-demo`) under the
  same guard and the same two secrets; it creates the project on first run and deploys via
  `wrangler pages deploy --cwd apps/demo-aesthetics` (there is no `--config` flag for `pages deploy`,
  so `--cwd` is how a monorepo selects a second project's `wrangler.toml`). That config binds D1
  (`forge-cms-demo`) and R2 (`forge-cms-demo-media`) as **`DB`** and **`BUCKET`** — the names
  `getServerRuntime` checks before falling back to the in-memory adapters, so renaming either one
  degrades the deploy silently. (Earlier, the
  duplicate ungated `deploy.yml` had already been removed per spec 002.)
- Changesets configured; public packages are aligned to `0.0.1` for the first release baseline, with
  packed-artifact verification in `pnpm release:verify`.
- `wrangler.toml`: Pages config, output `apps/www/dist/analog/public` (Nitro `cloudflare-pages`
  preset — includes `_worker.js`, the compiled API server), `nodejs_compat`.

## Known issues / debt (verified 2026-07-22) — HISTORICAL

> **Superseded 2026-10-13.** This list predates most of the product (several items below — relation picker, globals, localization, referential integrity — shipped long ago). The current,
> classified issue list is [1.0-RELEASE-DOSSIER.md §J](1.0-RELEASE-DOSSIER.md#j-open-issues--classification). Kept as written for the record.

1. ~~`handleUpdate` partial-validation bug~~ — **fixed 2026-07-19.** Required fields already present on
   the stored record are no longer required in a partial PUT body.
2. ~~`@forge-cms/admin` is dead code~~ — **fixed 2026-07-08, spec 008.** The real layout/document-list/
   schema-driven-form components now live in the package; `apps/www` consumes them.
3. `_routes.json`/`_headers`/`_redirects` (Nitro's Cloudflare Pages preset output) land in
   `apps/www/dist/analog/` instead of inside `apps/www/dist/analog/public/`, so they're not included
   in the deploy — cosmetic only (the worker itself already serves static assets via `env.ASSETS`
   regardless), noted as a non-goal follow-up in spec 002.
4. `@forge-cms/cloudflare` previously depended on `@forge-cms/runtime` — **fixed 2026-07-19.**
5. `README.md` and root `CHANGELOG.md` were outdated — **fixed 2026-07-19.**
6. D1 `findMany` did not coerce `where` values before binding — **fixed 2026-07-19.**
7. `/api/auth/me` rebuilt the request manually — **fixed 2026-07-19**, now uses `toWebRequest`.
8. `toWebRequest(event)` consumed the request body before `readBody(event)` in `POST`/`PUT` auth routes,
   causing those routes to hang — **fixed 2026-07-20** by building a headers-only `Request` for auth
   validation after the body is read.
9. ~~Role-based access control~~ — **fixed 2026-07-20, spec 010.** Roles are now enforced in the
   backend (`/api/auth/users` admin-only, `/api/v1/*` writes restricted to admin/editor) and the
   admin UI hides write actions and the Users page for unauthorized roles.
10. ~~Production-only crash on every `/admin` page: `Error: JIT compiler unavailable`~~ — **fixed
    2026-07-20.** Two independent causes, both fixed inside this repo without touching any external
    package: - `@forge-cms/admin` and third-party libraries like `@voltui/components` build with
    `angularCompilerOptions.compilationMode: "partial"` (the correct choice for a publishable
    library — it isn't pinned to one exact Angular compiler version). Partial compilation ships
    `ɵɵngDeclareComponent`-style calls that require the consuming app's build to run the **Angular
    linker**. `apps/www`'s Vite/Analog.js pipeline had no linker step, so those declarations reached
    production unlinked; AOT prod builds tree-shake `@angular/compiler` out entirely, so Angular's
    runtime JIT fallback threw. Fixed by adding a real Angular linker to `apps/www`'s Vite build:
    `apps/www/vite-plugins/angular-linker.ts` runs `@angular/compiler-cli/linker/babel` (the
    officially documented way to integrate the linker outside the Angular CLI) over any dependency
    file that `@angular/compiler-cli/linker`'s `needsLinking` flags — this fixes every partial-Ivy
    dependency in the graph, present and future, without changing any library's compilation mode. - Separately, `@forge-cms/angular` built with plain `tsc`, not `ngc`, so `CmsApiService`'s
    `@Injectable({ providedIn: 'root' })` was never processed by Angular's compiler at all — it
    shipped as a raw runtime decorator with no static `ɵprov`, which also needs JIT (a different
    failure mode from the linking issue above, same underlying "AOT prod builds have no
    `@angular/compiler`" cause). Fixed by switching its build to `ngc` with
    `compilationMode: "partial"` (consistent with `@forge-cms/admin`); the same linker plugin
    resolves it at `apps/www`'s build time. - Verified with a real browser (Playwright) against the actual `wrangler pages dev`-served
    production build: landing, login (rendering real `@voltui/components`), and `/admin/dashboard`
    all load with zero console errors. - ~~Found but not fixed: local D1 login returns `500 D1_ERROR: table users has no column named
passwordHash`~~ — **fixed 2026-07-22, spec 018.** `@forge-cms/auth` now exports
    `withAuthFields()`, which merges the columns the auth adapter writes into the `users`
    collection definition, so schema generation and additive migration cover them. A regression
    test asserts the generated SQL contains `"passwordHash" TEXT`.

11. **`meta.count` is the page length, not the total** — **fixed 2026-07-22, spec 018.**
    `DatabaseAdapter.count` takes a `where`, and list responses carry `totalDocs`/`page`/
    `totalPages`/`hasNextPage`/`hasPrevPage`.
12. **The admin relation field is a bare text input** where you paste a document id by hand, and
    `richtext`/`upload` fall back to a textarea/text input. Composite fields render properly
    (spec 022) but scalar widgets are still primitive — ROADMAP item 032.
13. ~~**No versions/revisions.**~~ Versions exist since Phase 0.3.2 and are consistent since spec 062
    (atomic document + full snapshot, unique version identity). Still missing: diff, history UI,
    retention cleanup, and `versions.autosave` is inert.
14. **No globals** (singleton documents). `apps/www` fakes one with a `site_config` collection —
    ROADMAP item 023.
15. **No localisation.** Changes the storage shape, so it gets more expensive the longer real data
    exists — ROADMAP item 025.
16. **Deleting a document does not delete its storage object**, and relations are not
    referentially checked on delete (a deleted author leaves posts pointing at a dead id). Spec 021's
    `beforeDelete`/`afterDelete` hooks now make both expressible in userland, but neither is built in
    — ROADMAP item 027.
17. ~~`DatabaseAdapter.syncSchema()` cleared its internal collection registry on every call~~ — **found
    and fixed 2026-08-30, spec 049.** Harmless as long as `syncSchema()` was only ever called once with
    the full collection set — which is what every existing app/test did — but a second call with a
    _different_ set (exactly what `ApiKeyAuthAdapter.syncSchema()` does when it shares the main
    `DatabaseAdapter` instance, the documented wiring) silently unregistered every consumer collection:
    D1/libSQL then threw "not registered" on the next request, InMemory silently stopped enforcing
    unique constraints. All three adapters (`InMemoryDatabaseAdapter`, `LibSqlDatabaseAdapter`,
    `D1DatabaseAdapter`) now upsert by slug instead of clearing first.
18. **Three footguns found while building spec 054 (2026-09-03), worth remembering for any future
    Angular/admin work in this repo:**
    - Angular Router's `withComponentInputBinding()` (`apps/www`'s `provideRouter`) calls
      `setInput(name, data[name])` for **every** declared input of a route-mounted (`component:`)
      component on every route-data emission — including one with no matching key in
      `{ ...queryParams, ...params, ...data }`, which silently overwrites an `input(someDefault)`
      default with `undefined`. A route-mounted component's inputs must apply their default on
      **read** (`this.someInput() ?? 'default'`), never via `input()`'s own default parameter — a
      template-instantiated component (`<forge-x [y]="...">`) is unaffected.
    - `CmsApiService`'s `toApiError` never actually parsed the real, current server error envelope
      (`{ error: { code, message, details? } }`, nested — every handler in `packages/runtime` emits
      this) — it checked a top-level `details` and a string `error` that no route sends, so a real
      message surfaced to a user as the literal string `"[object Object]"`. Fixed in `api.service.ts`;
      watch for the same top-level-vs-nested mistake in any new client error handling.
    - `VoltButton`'s `[attr.aria-label]` set on the host `<volt-button>` element does not forward to
      its inner native `<button>` (so `getByRole('button', { name })` and real screen readers both miss
      it) — an icon-only `<volt-button>` needs a `<span class="sr-only">Label</span>` in its **projected
      content** instead, the pattern `ForgeCollectionListComponent` (spec 052) already used.

## What's next

**Next bounded step (after spec 076, 2026-10-02): roadmap 0.8 / C03** — resource reliability and
evidence-backed peer compatibility. C01 (spec 075) is merged; C02 (spec 076) is implemented on its
branch. Still external: apply the two production migrations from spec 075 (operator) so both Pages
health gates pass. Version-retention cleanup, working `versions.autosave` and a versioned password-hash
format are post-1.0 product follow-ups.

_Older status below (2026-09-04 and earlier) is kept as history._

Work is planned in [ROADMAP.md](ROADMAP.md), which sequences the remaining gaps by cost-of-delay.
Each numbered item there gets its own spec in `docs/specs/` when picked up, per [SDD.md](SDD.md).

**Read [DEMO-FINDINGS.md](DEMO-FINDINGS.md) alongside it.** It is the only document here written from
building a real site rather than from reasoning about one. Its client-side half (roadmap 036) is now
partly delivered by spec 041 — signals resources and a full query API, but **not** SSR-safe fetch or
transfer state, which remain the largest single gap for a content site.

Status as of 2026-09-04:

- **Phase 0 — Unblock: done.** The public package family has been publishing to npm automatically on
  every merge to `main` (Changesets Release PR + `pnpm changeset publish`) since spec 045, and is
  currently at `0.4.0` (see [the versioning note](#versioning) below) — "needs registry credentials"
  is historical, not current. Each spec since (046–055) ships its own changeset the same way, not as
  a manual step.
- **Specs 046–054 (2026-08-26 through 2026-09-03)** shipped compound indexes/schema integrity, the
  typed Local API, machine auth (API keys), auth/runtime hardening, query completeness & adapter
  parity, Cloudflare runtime integration hardening, embeddable content admin, the browser auth
  foundation, and the Angular/admin auth experience — see each entry above.
- **Spec 055 (2026-09-04) is a small-project readiness audit**, not a new feature area: proved the
  complete product (content admin + browser auth + Angular/admin auth, together) works from the
  published surface only, via a real external-style fixture (`apps/tiny-project`) on both Cloudflare
  and portable (libSQL) profiles. See the readiness summary near the top of this file.
- **Phase 1 — Structural core: done.** Specs 019 (Local API), 020 (access as functions),
  021 (full hook pipeline), 022 (composite fields).
- **Phase 2 — Content model:** globals (0.3.1), versions/revisions (0.3.2, status only — no diff/
  restore/autosave), localisation (0.3.4), and referential integrity (0.3.5) shipped earlier as
  Phase-0.3.x hardening; **query completeness (nested `and`/`or`, multi-field sort, `findOne`,
  relation-array membership) is done via spec 050, 2026-08-30** — the last item in this phase's
  original scope.
- **Phase 3 — Auth & DX:** API keys shipped via spec 048; the browser auth foundation (cookie
  sessions, login/signup/logout/me handlers, CSRF protection, password policy, first-admin bootstrap,
  `defineUsersCollection()`) shipped via spec 053, 2026-09-02; **the reusable Angular auth client,
  signals-based session, route guard, and sign-in/sign-up components shipped via spec 054, 2026-09-03**
  — see the `@forge-cms/angular`/`@forge-cms/admin` rows above. Still not started: password reset, an
  email adapter, a config + plugin system, a CLI.
- **Phase 4 — Admin UI:** field widgets (richtext editor, media picker, searchable relation picker)
  and list-view pagination/sort/filters shipped via spec 042 (2026-07-27); embeddable content-CRUD
  orchestration (collections index, workspace, document editor, route helper) shipped via spec 052,
  2026-08-31; **a reusable users-management workspace (list/create/edit/delete, password reset,
  last-admin safety) shipped via spec 054, 2026-09-03** — see the `@forge-cms/admin` row above.
  Remaining: conditional fields, live preview UI, an API-keys/settings admin layer, saved filters,
  bulk actions.
- **Phase 5 — The Angular/Analog moat:** signals-based client resources (`collectionResource`/
  `documentResource`) exist and, as of spec 052, have their first real consumer in
  `@forge-cms/admin`. Still not started: an Analog integration package, collection types reaching
  the client without codegen — per ROADMAP's thesis these rank in strategic value immediately after
  Phase 1, ahead of most of Phases 2–4, because they are the reason to choose ForgeCMS over an
  existing CMS at all.

Also unconfirmed (unchanged by spec 051 — see its paragraph above for exactly what _did_ change): a
real, remote Cloudflare production deployment has never been verified end-to-end from this
environment. Spec 051 proved `@forge-cms/cloudflare`'s adapters against a real **local** D1/R2 binding
(Miniflare/workerd, via `pnpm test:cloudflare`) — a materially different, narrower claim than "verified
against a real remote Cloudflare account's D1/R2/Pages deployment," which remains a manual check:
`curl https://<deployed>/api/status` after the next merge to main should show `"name": "d1"` and the
real auth adapter.

## Versioning

The public `@forge-cms/*` package family is currently at **`0.8.3`** on npm (verified 2026-10-02; a
fixed version group — every public package bumps together, see `.changeset/config.json`). It has moved
through `0.0.1` → … → `0.7.0` → `0.8.0` → `0.8.1` → `0.8.2` → `0.8.3`, publishing from `main` when the
release job finds manifest versions not yet on npm. API stability is still not guaranteed before `1.0`.

- npm `0.8.x` is the roadmap 0.7 (upgrade-safety) line. `0.8.3` was published by the PR #62 merge run,
  so it already contains roadmap 0.8 C01's code; C01's changelog entry is a pending `minor`.
- Pending on this branch: C01's `minor` + C02's `patch` → the next Version Packages PR is `0.9.0`
  (roadmap 0.8, Angular DX).
- **Roadmap checkpoints are not npm versions.** "0.7" in ROADMAP.md is the upgrade-safety checkpoint,
  still in progress; npm `0.7.0` is a package release.
- Git tags `vX.Y.Z` mark the GitHub release job's run on `main`, which can be later than the published
  source (per-package `@forge-cms/<name>@X.Y.Z` tags point at the Version Packages merge).

Do not read a stale `0.0.x`/`0.4.x` mention elsewhere in this file as current: dated entries describe
their own day.
