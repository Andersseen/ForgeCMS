# Evidence for Strata maintainers: ForgeCMS editorial consumer

For citation by a future, separately authorized Strata PR. **This file edits nothing in Strata** and closes no Strata
criterion. Only the section "Current evidence" is current; everything under "Historical baseline" is preserved as
written and is not RC evidence.

## Current evidence (2026-12-04)

| Item                                                                           | State                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Strata packages                                                                | `@strata-sc/{core,analog,server-components}` `1.0.0-rc.0`, from npm                                                                                                                                                                                                                                  |
| core integrity                                                                 | `sha512-bWViceY3fIFrUDPwAHJkIUTr/PfYAWzK3Qy1nzA3ihh1FGlXcxLcGbP5lGDd8A6O5TjVYsmG8KWN4M/9/tFEMA==`                                                                                                                                                                                                    |
| analog integrity                                                               | `sha512-NgcmdxJTzuUY2UUNhXDo1hviRwQ/e6RllWClLfYA+pxgPIGPTd6dHf0PRNm+PROllfP+NU5h2XOO00ovUR7LFw==`                                                                                                                                                                                                    |
| server-components integrity                                                    | `sha512-WuZYJsed9FWj7eB9QdsXvngtwMciOvw65IOb/fb+2C3bLRnzrMpzfW/PFZT2CzVgDAJoJCxFc0N2lk1z0TyyHA==`                                                                                                                                                                                                    |
| Lockfile                                                                       | `consumers/strata-editorial/pnpm-lock.yaml` (no `link:`, `file:` or `workspace:`)                                                                                                                                                                                                                    |
| Framework tuple                                                                | Angular 22.2.7, Analog 2.9.7 (router 2.8.1), Nitro 2.13.6, H3 1.15.11, Vite 8.3.8, TypeScript 6.0.3, Wrangler 4.161.0 (compat date 2026-09-21, no flags), Playwright 1.65.0, Node 22; `@forge-cms/*` 1.1.0                                                                                           |
| First adoption                                                                 | PR #130, merged to `main` as `067154e60521cf7fd82d87773e1b60183a2b2628`                                                                                                                                                                                                                              |
| Hosted CI on `067154e`                                                         | `Strata editorial consumer`, push run `46967782518`, success. Covers #130 only                                                                                                                                                                                                                       |
| Production readiness (admin, auth, diagnostics, provisioning, release tooling) | merged by PR #131 as `7611e8ce26b3f9b9801a4d24e7fce098b4570df9`; `Strata editorial consumer` push run `47307399526`, success. The adopted revision for GA proofs                                                                                                                                     |
| Local qualification (2026-12-02)                                               | unit 55, leaks 7, Node 68, Chromium 15, upgrade 12, provisioning 10, release layout 21, local workerd + D1: HTTP 40 and Chromium 15                                                                                                                                                                  |
| Search, pagination and stale-edit changes (ForgeCMS spec 110, 2026-12-04)      | local until merged. Same published tuples and `@forge-cms/*` 1.1.0 (no candidate packages). unit 70, leaks 7, Node 73, Chromium 17, upgrade 12, provisioning 10, release layout 21, local workerd + D1: HTTP 44 + login throttle, Chromium 17. Lockfile: `vitest` 4.1.6, `ws`/`tar` security updates |
| Deployment                                                                     | **NOT RUN**. No deployment to `production-editorial` exists                                                                                                                                                                                                                                          |
| Deployed rollback (A → B → A)                                                  | **NOT RUN** (rehearsals only)                                                                                                                                                                                                                                                                        |
| Observation (≥ 14 days, ≥ 7 on persistent Node)                                | **NOT RUN**                                                                                                                                                                                                                                                                                          |

Strata's GA catalog (`tools/ga/lib/ga-catalog.ts`, read at Strata `d498162`) approves `Andersseen/ForgeCMS` with CI
workflow `.github/workflows/strata-editorial.yml` and deployment environment **`production-editorial`**. The
`production` deployments that GitHub records for ForgeCMS revisions belong to the website and demos and are not
consumer evidence.

Findings: none new on `1.0.0-rc.0`. S-1 and S-2 are resolved and pinned by `tests/strata-findings.test.ts`.

## Historical baseline (2026-11-07, pre-RC tuple)

For citation by a future, separately authorized Strata PR. **This file edits nothing in Strata** and closes no Strata
criterion. Full context: [ADOPTION-REPORT.md](ADOPTION-REPORT.md).

### Identification

- Consumer: `Andersseen/ForgeCMS`, `consumers/strata-editorial`, branch `feat/strata-rc-real-consumer-adoption`
  (base `main` `a57c494`). Cite the merge commit once merged; until then, the PR head.
- Strata tuple **installed**: core 0.2.2 / analog 0.12.1 / server-components 0.17.0 (integrities identical to the
  RC0 frozen candidate `983f7131e39574e0`). **Not `1.0.0-rc.0`**: unpublished on 2026-11-07, and the RC entry
  (#182) was reverted by #183 (Strata `main` `efff41c`, no pre mode) while this work ran.
- Framework tuple: Angular 22.2.3 (single copy), Analog 2.7.2, Vite 8.3.0, Nitro 2.13.4, H3 1.15.11, TS 6.0.3,
  Wrangler 4.135.0, Node 22, compatibility date 2026-09-21, no flags.
- Consumer packages: published `@forge-cms/*` 1.0.0 server packages (no Angular dependency).

### Evidence level per RC contract id (rehearsal on the RC0 baseline)

| Id                   | Consumer evidence                                                                                         | Level                        |
| -------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `SC-NODE`            | built `node-server`, durable libSQL, 44 HTTP checks, shutdown, failure/recovery                           | LOCAL PROCESS + HOSTED CI    |
| `SC-PAGES`           | Pages build on local workerd + local D1; 35 HTTP checks; 9 Chromium tests                                 | LOCAL WORKERD (not deployed) |
| `SC-API`             | only public exports used; typechecked on TS 6.0.3                                                         | CONSUMER                     |
| `SC-SSR`             | buffered SSR of a real data-backed Server Component                                                       | LOCAL + HOSTED CI            |
| `SC-SSR-FAILURE`     | both halves registered; DB outage → generic 500 `no-store`                                                | LOCAL + HOSTED CI            |
| `SC-NAVIGATION`      | `StrataDocumentLink`/`Navigator`/guard; Back/Forward/reload; conventional ↔ SC routes                     | CHROMIUM                     |
| `SC-ISLANDS`         | two independent islands; hydration reuses SSR DOM; pre-hydration click replayed once; one POST per action | CHROMIUM (Node + workerd)    |
| `SC-AUTHORIZATION`   | application-owned (ForgeCMS) rules; cross-user, viewer, anonymous, forged identity; 0 crossings / 300 req | LOCAL + HOSTED CI            |
| `SC-CONFIDENTIALITY` | marked modules absent from browser output incl. maps; positive control detected                           | BUILD OUTPUT                 |
| `SC-BUILD-IDENTITY`  | distinct `buildId` per release; `data-strata-build` asserted; no cross-build hydration                    | LOCAL A/B                    |
| `SC-ROLLBACK`        | A → B → retained A on one database; sessions/data/schema preserved                                        | LOCAL A/B (not deployed)     |
| Real application use | —                                                                                                         | **NOT RUN**                  |

### Findings for separate Strata work

- **S-1** `StrataAnalogRequest.url` has a placeholder origin (`http://localhost`) on Node `node-server`; origin
  checks built on it refuse legitimate same-origin mutations. Minimal reproduction (published analog 0.12.1):
  `consumers/strata-editorial/tests/strata-findings.test.ts`. Suggested scope: document the URL's origin semantics,
  or derive it from the request (Host / forwarded proto) consistently with Pages; add a regression test.
- **S-2** `ControllerClass` (`new () => object`) contradicts the README `controllerFactory` example (required
  constructor argument). Suggested scope: widen the type for factory-registered controllers, or fix the example.
- **R-1** (operational, informative): Nitro `node-server` cannot serve a previous release's hashed assets added after
  build. Strata's skew handling stays fail-safe in that case; seamless retention is a host/CDN responsibility.

### Not claimed

No RC qualification, no deployed endpoint, no operational adoption, no human acceptance, no GA criterion.
