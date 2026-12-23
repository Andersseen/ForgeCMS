# Support, compatibility and deprecation policy

How ForgeCMS versions, what is supported, and what a "supported" claim is backed by. Security reporting is in [../SECURITY.md](../SECURITY.md); deliberate scope boundaries are in
[LIMITATIONS.md](LIMITATIONS.md); the status of each capability is in [MATRICES.md](MATRICES.md).

## One version for twelve packages

`@forge-cms/core`, `db`, `auth`, `storage`, `s3`, `api`, `runtime`, `cloudflare`, `angular`, `admin`, `testing` and the experimental `agent` form one Changesets **fixed** group: they are always released
together at the same version, and you should install matching versions. The current stable line is **`1.11.x`** (all twelve packages); only its latest release gets fixes, security fixes included. `1.4.0` was versioned but never published on its own. Roadmap checkpoints (0.5–0.12) are planning labels, not versions.

## Semantic versioning from 1.0

ForgeCMS follows [semver](https://semver.org) for the **stable** surface: everything listed as stable in [REFERENCE.md](REFERENCE.md) and [1.0-PUBLIC-SURFACE.md](1.0-PUBLIC-SURFACE.md) —
exported names (`api-baseline/*.json`, checked in CI), documented options and defaults, the REST envelope, and documented behaviour.

| Release | Contains                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------- |
| PATCH   | Backward-compatible bug fixes, security fixes, compatibility fixes, documentation shipped in packages |
| MINOR   | Backward-compatible additions (new exports, options with unchanged defaults, new supported ranges)    |
| MAJOR   | Any breaking change to the stable surface, or dropping a supported range                              |

Because the family is fixed, a patch to one package is a patch of all twelve. Changing a documented default is a breaking change. The stable compatibility commitment applies from `1.0.0` onward.

**Not covered by the promise:** the whole `@forge-cms/agent` package (the experimental Agent Kit: its MCP tools, resources and skills), experimental APIs (Cloudflare Analytics: the Analytics Engine writer/query client, `provideForgeAnalytics` and its tracker/service, the admin analytics route and dashboard),
anything not exported from an entry point, deep imports into `src/` or `dist/`, internal collections and fields (`_forge_*`, `_storageKey`, `_sessionVersion`), the exact text of error messages (use
`code`/`kind`), and the repository's apps (`apps/*`).

## Deprecation policy

- A stable API is **deprecated in a documented release before it is removed**, with a replacement path in the docs and changelog.
- Deprecated APIs keep working (possibly as no-ops) for the rest of that major line. Removal happens in the next major, not within 1.x, unless a safety or security problem makes keeping it
  irresponsible — in which case the reason is stated in the release notes.
- Currently deprecated: `ForgeAdminConfig.logo` and `ForgeAdminConfig.features` (never had an effect; removed after 1.0).
- Experimental APIs may change or disappear in any release; the changelog says so when they do.

## Supported ranges versus tested versions

A **supported range** is what the package manifests declare (peer ranges / engines): we intend it to work and will fix a defect in it. A **tested version** is a concrete tuple a gate actually
built and ran. We do not claim every patch inside a range was tested. If something in a range but outside the tested tuples breaks, that is a bug to report; it is not a certification.

| Component               | Supported range                                           | Actually tested                                                                                                                                                                                          | Gate                                             |
| ----------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Node.js                 | `>= 22`                                                   | 22 (`.nvmrc`, CI image)                                                                                                                                                                                  | all CI                                           |
| pnpm                    | `>= 10`                                                   | 10.11.0                                                                                                                                                                                                  | all CI                                           |
| TypeScript              | strict ESM (not a declared peer)                          | 5.9.2; `~5.9.2` newest in the Angular 21 matrix; `~6.0.0` (6.0.3) in the Angular 22 client and admin fixtures                                                                                            | `release:compat`, consumers                      |
| Angular — client        | `@angular/core`, `router` `^21.0.0 \|\| ^22.0.0`          | 21.0.0 (minimum) · 21.2.27 (current) · newest 21.2.x (last recorded 21.2.26) · newest 22.x (last recorded 22.2.6)                                                                                        | `pnpm release:compat`                            |
| Angular — admin         | `^21.2.0 \|\| ^22.0.0` (all `@angular/*` peers)           | 21.2.0 (minimum) · 21.2.27 (current) · newest 21.2.x · 22.0.0 · newest 22.x (last recorded 22.2.6)                                                                                                       | `pnpm release:compat`                            |
| `@angular/cdk`          | `^21.2.0 \|\| ^22.0.0` (admin only)                       | 21.2.0 · 21.2.27 · newest 21.2.x · 22.0.0 · newest 22.x                                                                                                                                                  | `release:compat`                                 |
| RxJS                    | `^7.8.0` (admin)                                          | 7.8.0 · 7.8.2                                                                                                                                                                                            | `release:compat`                                 |
| `@voltui/components`    | `^1.0.1` (admin; 1.3.2+ on Angular 22)                    | 1.0.1 · 1.1.0 · newest 1.x · 1.3.2 and 1.3.3 on Angular 22                                                                                                                                               | `release:compat`                                 |
| `lumen-icons`           | `^0.2.0 \|\| ^0.3.0` (admin; 0.3.1+ on Angular 22)        | 0.2.0 · newest 0.3.x on Angular 21 · 0.3.1 and newest 0.3.x on Angular 22                                                                                                                                | `release:compat`                                 |
| Vite (linker)           | `^7.0.0 \|\| ^8.0.0` (optional peer)                      | 7.0.0 · 7.1.4 · newest 8.x                                                                                                                                                                               | `release:compat`                                 |
| `@babel/core` (linker)  | `^7.28.0 \|\| ^8.0.0` (8 from Angular 22.1)               | 7.28.0 · 7.29.0 · newest 7.x · 7.29.0 with Angular 22.0.0 · 8.x with Angular 22.1+                                                                                                                       | `release:compat`                                 |
| Analog.js               | not a Forge peer                                          | `@analogjs/platform` 2.5.2 with `@analogjs/vite-plugin-angular` 2.4.8; 2.9.7 with Angular 22 (admin SSR journey)                                                                                         | `release:ssr`, quickstart consumers              |
| libSQL client           | pinned dependency of `@forge-cms/db`                      | `@libsql/client` 0.17.3 with `drizzle-orm` 0.45.2                                                                                                                                                        | `test:libsql`, `test:upgrade`                    |
| Analog 3 / Nitro 2 / H3 | `h3` `^1.15.0` (optional peer of `@forge-cms/runtime/h3`) | `@analogjs/platform` + `vite-plugin-angular` + `vite-plugin-nitro` 3.2.0 (Nitro 2 = `nitropack`, H3 1.15.11), Angular 22.3.3, Vite 8.4.4, preset `cloudflare-module` — **candidate from 1.6, see below** | `release:ssr:analog3` (in `release:certify`)     |
| Quickstart (admin)      | the page's `@latest` install                              | Angular 22.3.3, `@angular/build` 22.3.2, Analog 3.2.1, Vite 8.4.4, TypeScript 6.0.3, H3 1.15.11, `@voltui/components` 1.10.0, preset `node-server`; daily with `@latest`                                 | `docs:verify:consumers`, `quickstart-latest.yml` |
| Wrangler / workerd      | operator tool                                             | Wrangler 4.91.0 (local workerd and the remote staging rehearsal); 4.175.0 for the Analog 3 consumer                                                                                                      | `test:cloudflare`, spec 090                      |
| Garage (S3)             | any S3-compatible service is _configurable_               | Garage `v2.4.1` (pinned digest) — the only certified service                                                                                                                                             | `test:s3`                                        |
| AWS SDK v3              | pinned dependency of `@forge-cms/s3`                      | `@aws-sdk/client-s3` 3.1147.0                                                                                                                                                                            | `test:s3`                                        |
| ProseMirror             | pinned dependencies of `@forge-cms/admin` (1.11)          | `prosemirror-model` 1.25.13, `-state` 1.4.4, `-view` 1.44.4, `-transform` 1.13.0, `-commands` 1.7.2, `-history` 1.5.3, `-keymap` 1.2.3, `-schema-list` 1.6.1 (MIT; lazy-loaded)                          | admin unit tests, `e2e:tiny-project`             |
| Playwright              | repository tooling only                                   | 1.60.0                                                                                                                                                                                                   | e2e                                              |

**Angular 22:** since 1.1.0 (spec 103) both `@forge-cms/angular` and `@forge-cms/admin` support Angular 22. The admin on 22 is gated by `release:compat` (`admin-22-min`, `admin-22`) and by the packed
admin SSR journey (`pnpm release:ssr:admin-22`: Angular 22.2.6 + Analog 2.9.7 + Vite 8 + TypeScript 6.0, Cloudflare Pages output under local workerd + D1 + R2, WCAG 2.2 A/AA scans). On 22 install
`@voltui/components` ≥ 1.3.2 and `lumen-icons` ≥ 0.3.1 (the first releases that peer Angular 22). No peer exception is needed. Angular below 21.2 is not supported by the admin (Volt's
peer floor; `linkedSignal` and stable `provideZonelessChangeDetection`); Angular 19 and 20 are not supported at all.

**Browsers and operating systems:** the admin is exercised in Chromium (Playwright) with WCAG 2.2 AA scans; CI runs on Linux. Other browsers and operating systems are expected to work but are not gated.

**Analog 3 / Nitro 2 / H3 (spec 114, from 1.6):** `createForgeHandler` and `resolveCloudflareEnv` from `@forge-cms/runtime/h3` are exercised by a packed consumer on Angular 22.3.3 + Analog 3.2.0 +
Nitro 2 (`cloudflare-module`) + H3 1.15.11, running under **local** workerd with a **local** D1: public reads, 401/404/405, the disabled-by-default routes, first-administrator bootstrap with a binding-read
secret, login with `Set-Cookie`, cross-origin write refused (CSRF), a stale revision refused (409), an oversized body refused, and a brand-new isolate whose very first request is an SSR page. It is
_peer-compatible_ with the rest of `h3 ^1.15` and Nitro 2; **not** verified: Nitro 3 / H3 2 (a different, web-standard event API that `@forge-cms/runtime/h3` does not target), a remote Cloudflare
deployment, aborted-body behaviour inside workerd, and Analog 3 below 3.2.0 (the real consumer resolves 3.1.x).

## What "supported" and "certified" mean

- _Supported_: documented behaviour in a supported range; a reproducible defect is fixed in a patch.
- _Certified_: a named gate ran on exact packed artifacts (`pnpm release:certify`) or a recorded rehearsal ran against real services. The evidence is in the [release dossier](1.0-RELEASE-DOSSIER.md).
- Isolated Cloudflare staging (spec 090) supports the Cloudflare profile; it is not a certification of your deployment, and ForgeCMS has no uptime commitment.

## Getting help

Bugs and questions: [GitHub issues](https://github.com/Andersseen/ForgeCMS/issues). Include versions of all `@forge-cms/*` packages, Node, the framework, and the profile you deploy. Support is
best-effort by an individual maintainer; there is no SLA. Vulnerabilities: [../SECURITY.md](../SECURITY.md) — not a public issue.
