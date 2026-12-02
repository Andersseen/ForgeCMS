# strata-editorial: ForgeCMS + Strata consumer

An editorial desk built on **published** `@forge-cms/*` server packages and the Strata tuple, deliberately
**outside** the ForgeCMS pnpm workspace (Angular 22 / Vite 8 here, Angular 21 / Vite 7 there). Why, and what
it proves: [ADOPTION-REPORT.md](ADOPTION-REPORT.md) · spec [102](../../docs/specs/102-strata-rc-real-consumer-adoption.md).

> **Exact tuple (spec [109](../../docs/specs/109-strata-editorial-production-adoption.md)):**
> `@strata-sc/{core,analog,server-components}` **1.0.0-rc.0** from npm; Node 22, Angular 22.2.7, Analog 2.9.7 (router
> 2.8.1), Nitro 2.13.6, H3 1.15.11, Vite 8.3.8, TypeScript 6.0.3, Wrangler 4.161.0 (compat date 2026-09-21, no
> flags), Playwright 1.65.0; `@forge-cms/*` 1.1.0. `pnpm verify:tuple` must print `RC TUPLE: 1.0.0-rc.0`; it fails
> on anything else.
>
> **Status:** implemented and verified locally. Not deployed, not observed. See
> [OPERATIONAL-OBSERVATION.md](OPERATIONAL-OBSERVATION.md) and [STRATA-EVIDENCE.md](STRATA-EVIDENCE.md).

## Who owns what

| Concern                                                 | Owner                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------ |
| Content, access rules, sessions, drafts, validation     | ForgeCMS (Local API, `overrideAccess: false` for user-facing work) |
| `/api/editorial/*` controllers, guards, SC rendering    | Strata (thin; delegate to `EditorialService`)                      |
| `/api/account/*`, `/api/health`, routing, presets       | native H3 / Nitro / Analog                                         |
| `/`, `/login`, `/workspace*` (interactive screens)      | conventional Angular routes                                        |
| `/posts/:slug` (published article, owner draft preview) | Strata Server Component + two islands                              |

## Configuration (names only)

`DATABASE_URL` (libSQL, Node) **or** the `DB` D1 binding (Cloudflare) — exactly one; `AUTH_SECRET` (≥ 32 bytes);
`EDITORIAL_PUBLIC_ORIGIN` — the trusted public origin (CSRF compares `Origin` with it; `Host`/`X-Forwarded-*` are
never trusted; unset = cookie mutations refused). On Cloudflare the origin is embedded at build time, so
`pnpm build:cloudflare` requires it. Node deployment files: [deploy/](deploy/DEPLOY.md).

## Security limitations

Password hashing, login throttling and session revocation are the `@forge-cms/auth`/`runtime` 1.1 defaults; this app
adds no tuning. Bylines (author display name) are public by design. No public registration is enabled. The first
user of an empty production database becomes admin, so provision it before exposing the host.

## Run

Node 22, pnpm 10.11.0, and `sqlite3` on `PATH` (for the local D1 seed).

```sh
cd consumers/strata-editorial
pnpm install --frozen-lockfile
pnpm verify:tuple        # 0 = published RC, 2 = pre-RC baseline, 1 = invalid tuple
pnpm typecheck && pnpm test

# Node production (durable libSQL)
pnpm build
pnpm qualify:leaks       # browser output confidentiality + positive control
pnpm qualify:node        # HTTP matrix, concurrency, failure/recovery, shutdown
pnpm e2e                 # Chromium on the built server
pnpm qualify:upgrade     # release A → B → retained A (builds both itself)

# Cloudflare Pages (local workerd + local D1; nothing remote)
export EDITORIAL_PUBLIC_ORIGIN=http://127.0.0.1:4610   # the local workerd origin the build must embed
pnpm build:cloudflare
pnpm e2e:workerd
pnpm qualify:workerd
```

Manual run: seed a fresh database, then start the built server.

```sh
DATABASE_URL=file:./data/editorial.db AUTH_SECRET=<32+ bytes> pnpm seed
DATABASE_URL=file:./data/editorial.db AUTH_SECRET=<same> PORT=4410 pnpm start
```

The seed uses the **synthetic** accounts in `scripts/fixture.ts`; never use them for a real deployment.
Production refuses to start without `DATABASE_URL` (Node) or a `DB` D1 binding (Pages); in-memory persistence exists
only under `pnpm dev`.

## Layout

| Path                                        | Role                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------- |
| `src/app/cms/`                              | server-only: collections + access rules, runtime/profile, `EditorialService` |
| `src/server/strata/`, `src/server/plugins/` | Strata controller, CSRF guard, safe-error interceptor, registration          |
| `src/server/routes/api/`                    | native H3 routes (ForgeCMS login/logout/me, health)                          |
| `src/app/posts/`, `src/app/pages/`          | Server Component, islands, conventional and Server Component routes          |
| `qualification/`, `e2e/`, `tests/`          | evidence harnesses; JSON artifacts in `qualification/artifacts/`             |
