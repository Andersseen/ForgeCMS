# Audit remediation for 1.2

Findings of the independent audit dated 2026-12-03 (verdict 7.2/10), checked against `main` `7611e8c`. The
audit examined `067154e`; PR #131 landed in between. The report file is not in this repository, so IDs and
severities follow the maintainer's brief. Spec: [110](specs/110-security-and-editorial-reliability.md). PR: the
one that adds this file. "Verified" below means local runs; hosted results belong to that PR's checks.

> Continued in [AUDIT-1.3.md](AUDIT-1.3.md) (2026-12-08): REST, client and admin stale-edit protection, upload
> policy in first-party hosts, the remaining published advisory, executed operational rehearsal.

| ID                            | Severity | Reproduced on `7611e8c`? | Root cause                                                                 | Fix                                                                                | Regression evidence                                                                                                                                     | Remaining exposure                                                                                                 | Disposition                                                       |
| ----------------------------- | -------- | ------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| F-01 editorial login throttle | P1       | No — fixed by #131       | `handleLogin` had no `throttle`                                            | Already wired (`DatabaseAuthThrottle`). 1.2 adds the missing evidence              | `auth-security.test.ts` (no verification once refused, window expiry, restart, fail closed); `qualify:node`; `qualify:workerd` at default budgets on D1 | Per-account budget can be used to delay one account's sign-in for a window                                         | **FIXED**                                                         |
| F-02 upload boundaries        | P1       | Yes                      | `formData()` before any size check; declared type trusted; inline delivery | Bounded read, signature check, sandboxed delivery, preset                          | `upload-security.test.ts`; `spec-110.test.ts` (workerd, D1, R2)                                                                                         | No default cap; public bucket/CDN URLs bypass `handleFile`; no malware scanning; adapters that buffer before Forge | **PARTIALLY FIXED**; default cap **DEFERRED — BREAKING CONTRACT** |
| F-03 vulnerable dependencies  | P1       | Yes (lockfile counts)    | Stale lockfile and pins                                                    | In-range updates; published-closure gate (`pnpm audit:published`)                  | `dependency-audit.test.mjs`; CI step                                                                                                                    | `zod` 3 in `@forge-cms/agent`; build-tool advisories (below)                                                       | **PARTIALLY FIXED**, rest **ACCEPTED WITH EVIDENCE**              |
| F-04 editorial search         | P2       | Yes                      | `limit: 100` then filter in memory; per-row author reads                   | Predicates and pagination in the query; one author query                           | `editorial-reliability.test.ts` (153 posts, memory + libSQL); `qualify:node`/`workerd`                                                                  | `contains` semantics ([LIMITATIONS](LIMITATIONS.md))                                                               | **FIXED**                                                         |
| F-05 stale edits              | P2       | Yes                      | No revision; `updatedAt` read from a missing key; 409 collapsed            | Atomic compare; distinct conflict; draft kept                                      | `revision.test.ts`, workerd, consumer unit + HTTP + browser                                                                                             | Official admin and REST stay last-write-wins; publish/unpublish takes no revision                                  | **FIXED** for the editor; admin/REST open                         |
| F-06 documentation truth      | P2       | Yes                      | Status text not updated after releases                                     | SECURITY, SUPPORT, ARCHITECTURE, roadmap, ledgers corrected; verifier checks order | `docs:verify`; `v2-roadmap.test.mjs`                                                                                                                    | V2-01 still Next: Glossa lacks `roadmap.status.Shipped`                                                            | **PARTIALLY FIXED** — **BLOCKED — EXTERNAL AUTHORIZATION**        |
| F-07 release governance       | P2       | Partly                   | `NPM_TOKEN` is a repository secret                                         | None (repository settings are maintainer-only)                                     | Read-only API checks (below)                                                                                                                            | Any workflow in the repository can read the publish token                                                          | **BLOCKED — EXTERNAL AUTHORIZATION**                              |
| F-08 operational evidence     | —        | Yes                      | No deployment exists                                                       | Recovery checklist and bootstrap notes in `deploy/DEPLOY.md`                       | Local rehearsals still pass                                                                                                                             | Deployment, deployed rollback, observation, performance comparison                                                 | **OPERATIONAL EVIDENCE PENDING**                                  |
| F-09 Angular 22 on Node       | P2       | Yes (not certified)      | Journey ran on workerd only                                                | `test:s3` stage `profiles-angular-22`                                              | Packed journey passed on Angular 22.2.6 + libSQL + Garage                                                                                               | —                                                                                                                  | **FIXED**                                                         |
| F-10 hook error logging       | P3       | Yes                      | Raw error object to `console.error`                                        | Redacted metadata through the Forge logger                                         | `hooks.test.ts`                                                                                                                                         | A host's own hooks may log whatever they like                                                                      | **FIXED**                                                         |
| F-11 pnpm support             | P3       | Yes                      | `engines.pnpm` allowed 11                                                  | `>=10.11.0 <11`                                                                    | pnpm 11.29.0: by default switches to the pinned 10.11.0; with switching off, `ERR_PNPM_UNSUPPORTED_ENGINE`                                              | pnpm 11 is not qualified                                                                                           | **FIXED**                                                         |

## Dependency audit (registry advisories, 2026-12-04)

| Graph (`pnpm audit`)        | Before (critical / high / moderate / low) | After            |
| --------------------------- | ----------------------------------------- | ---------------- |
| Workspace, all              | 3 / 137 / 109 / 31                        | 0 / 49 / 62 / 17 |
| Workspace, production       | 1 / 36 / 21 / 3                           | 0 / 1 / 7 / 1    |
| Strata consumer, all        | 1 / 21 / 8 / 2                            | 0 / 19 / 8 / 2   |
| Strata consumer, production | 0 / 1 / 1 / 0                             | 0 / 0 / 1 / 0    |

Counts are advisory matches, not proof of exploitability.

- **Published packages.** Remaining high: `zod` 3.25.76 through `@forge-cms/agent` only (memory exhaustion when
  validating oversized collections; a local stdio MCP server for developers). The fix is a zod major. The other
  agent hits (`cross-spawn`, Windows only; `body-parser`; `fast-uri`) and `@forge-cms/db`'s transitive `ws` were
  allowed by the declared ranges, so a fresh consumer install already resolves fixed versions; the lockfile now
  does too.
- **Website and demo.** `h3` 1.15.0 → 1.15.11 and Angular 21.2.10 → 21.2.27 (`build` 21.2.31).
- **Build and test tooling, not shipped.** `vite` 7.1.4 (pinned by the certified override; development server
  advisories), `sharp`, `undici`, `ws` under Wrangler/Miniflare, `tar` under the Angular build chain. Follow-up:
  a toolchain upgrade milestone (Vite, Wrangler, Angular build) with its own compatibility run.

## First-attempt failures during qualification

- Consumer unit tests: the `vitest` security update moved the tests onto Vite 8, whose transformer does not lower
  standard decorators, so one suite did not load. Fixed in the test configuration.
- Consumer workerd browser tests: one new test typed into a directly loaded editor before hydration. The test now
  navigates client-side. The app behaviour remains: text typed there before hydration is lost.
- Root gate: lint failed on a missing rule exception in the new code; fixed.

## Release governance, read 2026-12-04

- Verified: ruleset `Protect main` active (pull request required, 8 strict checks, resolved conversations, no
  deletion or force-push; admin bypass through a pull request only; 0 required approvals). `npm-release` requires
  the maintainer's review and allows `main` only. `production*` allow `main` only. Default token permission: read.
  1.1.0 carries SLSA provenance. Classic branch protection is unset, which is expected with rulesets.
- Misconfiguration: `NPM_TOKEN` is a **repository** secret and `npm-release` holds none.
- Maintainer actions: configure npm trusted publishing for the twelve packages (workflow `ci.yml`, environment
  `npm-release`), or recreate `NPM_TOKEN` as an environment secret; then delete the repository secret.
- Unverified: npm account settings (2FA, token scope, trusted publishers).

## Glossa prerequisite

Add `roadmap.status.Shipped` (`en` "Shipped", `es` "Publicado", `uk` "Випущено") with a project-scoped token,
pull the snapshots, then set V2-01 to Shipped and V2-02 to Next in `milestones.json`, `MILESTONES.md` and the
public roadmap page.
