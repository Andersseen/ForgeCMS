# Audit follow-up for 1.3

Second pass over the findings of the independent audit dated 2026-12-03, continuing
[AUDIT-1.2.md](AUDIT-1.2.md). Spec: [111](specs/111-editorial-safety-and-production-hardening.md). Read on
2026-12-08 against `main` `8cb1574` (the 1.2.0 version commit). The audit score is not restated or re-estimated
here; only an auditor can change it.

## State of each finding

"Local" is a run on the maintainer's machine on 2026-12-08. "Hosted" is this pull request's checks and is filled
in by them, not here. Nothing in 1.3 is published, deployed or observed.

| ID   | Finding                  | 1.3 change                                                                                                            | Implemented | Local                                                       | Published | Deployed / observed | Left for the maintainer                           |
| ---- | ------------------------ | --------------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------- | --------- | ------------------- | ------------------------------------------------- |
| F-01 | Editorial login throttle | None (closed in 1.2)                                                                                                  | 1.2         | Consumer Node 77, workerd 48                                | No        | No                  | —                                                 |
| F-02 | Upload boundaries        | Every first-party host passes the conservative preset; the create route needs a session where anonymous is not wanted | Yes         | libSQL and workerd + D1 + R2 pass; **S3 (Garage) not run**  | No        | No                  | Default cap is a 2.0 decision                     |
| F-03 | Vulnerable dependencies  | `zod` 4 in `@forge-cms/agent`; patched `hono`, `qs`                                                                   | Yes         | Published closure: 0 high, 0 critical, nothing accepted     | No        | —                   | Toolchain upgrade (Vite, Wrangler, Angular build) |
| F-04 | Editorial search         | None (closed in 1.2)                                                                                                  | 1.2         | Consumer lanes pass                                         | n/a       | No                  | —                                                 |
| F-05 | Stale edits              | REST header, Angular client option, official admin conflict flow                                                      | Yes         | Unit, real HTTP, workerd + D1, Chromium, Angular 21 + 22    | No        | No                  | —                                                 |
| F-06 | Documentation truth      | Docs for the above; roadmap unchanged                                                                                 | Partly      | `docs:verify`                                               | —         | —                   | Glossa key, then V2-01 → Shipped                  |
| F-07 | Release governance       | None in the repository (procedure below)                                                                              | No          | Read-only API checks                                        | —         | —                   | Trusted publishing or an environment secret       |
| F-08 | Operational evidence     | Executed operational rehearsal; one-journey performance comparison                                                    | Yes         | 77/77; comparison recorded                                  | n/a       | **Not run**         | A host and the `production-editorial` environment |
| F-09 | Angular 22 on Node       | None (closed in 1.2). The 22 journey now covers the conflict flow on workerd                                          | 1.2         | workerd profile passes; **Node half needs Docker, not run** | No        | —                   | —                                                 |
| F-10 | Hook error logging       | Same class of defect found and fixed in the editorial consumer                                                        | Yes         | Rehearsal asserts a log without stack traces                | n/a       | No                  | —                                                 |
| F-11 | pnpm support             | None (closed in 1.2)                                                                                                  | 1.2         | —                                                           | No        | —                   | —                                                 |

## Release state, read 2026-12-08

- **1.2.0 is not published.** npm serves 1.1.0 for all twelve packages. The Version Packages pull request (#133)
  was merged at 15:00 UTC; its `main` run (`48088284377`) failed in `E2E · apps`, so the `release` job was skipped
  before it reached the `npm-release` approval.
- The failure was one test that needed a retry, which the job treats as a failure by design:
  `apps/www/e2e-prod/i18n.spec.ts` "the switcher is keyboard operable". The test focused a menu item before the
  menu was shown, so on a slow runner Enter landed on the trigger again; its URL check also accepted the page it
  started on. It passed 40 of 40 locally before and after the fix. The fix makes the test wait for the open menu
  and assert the exact path; the product is unchanged.
- Consequence for this pull request: it must not merge before 1.2.0 is published and verified, because its
  changesets would otherwise be versioned together with 1.2.0's unpublished packages.

## Dependency audit (registry advisories, 2026-12-08)

| Graph (`pnpm audit`)        | Before (critical / high / moderate / low) | After            |
| --------------------------- | ----------------------------------------- | ---------------- |
| Workspace, all              | 0 / 52 / 64 / 17                          | 0 / 50 / 57 / 16 |
| Workspace, production       | 0 / 1 / 7 / 1                             | 0 / 0 / 0 / 0    |
| Strata consumer, all        | 0 / 22 / 9 / 2                            | unchanged        |
| Strata consumer, production | 0 / 0 / 1 / 0                             | unchanged        |

Counts are advisory matches, not proof of exploitability. "Before" is higher than the "after" of 1.2 because
advisories were published in between.

- **Published packages.** The one high (`zod` 3.25.76 through `@forge-cms/agent`) is gone: the agent validates
  tool input with `zod` 4.6.7. The packed Agent Kit stage passed (stdio handshake, 5 tools, 35 resources, 8
  skills, `init`/`check`/`sync`). `pnpm audit:published` covers 158 packages with an empty accepted list.
- **Not shipped, still flagged.** `tar` 7.5.24 (Analog platform and Angular build), `vite` 7.1.4 (pinned by the
  certified override), `undici`, `ws` and `sharp` under Wrangler/Miniflare. These are reachable only from build
  and test commands on a developer or CI machine. Raising them means a new certified tuple, which is its own
  milestone; no override was forced.
- **Consumer.** One moderate in production (`terser` 5.51.2, build-time minifier). Untouched: the consumer keeps
  its pinned Strata RC tuple.

## Release governance (F-07), read 2026-12-08

Verified through the GitHub API, unchanged since 1.2: ruleset `Protect main` active (pull request required, eight
strict checks, resolved conversations, no deletion or force-push, admin bypass through a pull request only);
`npm-release` requires the maintainer's review and allows `main` only; the `release` job already has
`id-token: write`.

Still open: `NPM_TOKEN` is a **repository** secret (created 2026-08-25); the `npm-release` environment holds no
secret. Any workflow on any branch that a collaborator can push could read it. Nothing was changed: secret scopes
and npm publisher bindings are maintainer-only, and the current credential must keep working until a replacement
has published once.

Two ways to close it. Neither can be proven without a real publication, so neither is applied here.

**A. Environment secret (smallest change, no workflow edit).**

1. npmjs.com → Access Tokens: create a granular token, publish-only, scoped to the `@forge-cms` packages, with an
   expiry.
2. GitHub → Settings → Environments → `npm-release` → add secret `NPM_TOKEN` with that value. An environment
   secret takes precedence over the repository secret of the same name in a job that runs in that environment.
3. Publish the next release normally and confirm the provenance attestation on npm.
4. Only then: delete the repository secret `NPM_TOKEN` and revoke the old token on npm.

**B. Trusted publishing (no long-lived token).** npm's documentation requires npm CLI 11.5.1 or later and Node
22.14 or later, and generates provenance automatically.

1. npmjs.com → each of the twelve packages → Settings → Trusted publisher → GitHub Actions: organization or user
   `Andersseen`, repository `ForgeCMS`, workflow filename `ci.yml`, environment `npm-release`.
2. In `ci.yml`'s `release` job: install an npm that meets the requirement before publishing, and remove
   `NODE_AUTH_TOKEN` from the two publishing steps. `.nvmrc` says `22`; pin it to 22.14 or later.
3. **Unverified:** the job publishes through `pnpm changeset publish` and `scripts/publish-unpublished.mjs` with
   pnpm 10.11.0. Whether that path exchanges the OIDC token must be confirmed on the next real release (or the
   publish step changed to call `npm publish` directly). Keep the token from option A until one release has
   succeeded this way.
4. After a successful release: delete `NPM_TOKEN` everywhere and, on npm, disallow token publishing for the
   packages.

Unverified from here: npm account settings (2FA, existing token scope, any existing trusted publishers).

## Editorial operational evidence (F-08)

All local, on one machine, with synthetic accounts. Details and numbers:
[ADOPTION-REPORT.md](../consumers/strata-editorial/ADOPTION-REPORT.md).

- **Qualification.** Tuple check, unit 70, leak scan 7, Node 77, Chromium 17, upgrade 12, provisioning 10, release
  layout 21, workerd + D1: HTTP 48 and Chromium 17.
- **Operations** (`pnpm qualify:operations`, 77/77). The deploy guide run in order: empty volume, first
  administrator, probe, official admin create and edit, stale-edit refusal, restart, sign-out everywhere, backup,
  a damaged database (health `503`, generic `500`, no sign-in), restore, release A → B → A on one database with
  sessions and content intact.
- **Performance** (`pnpm qualify:performance`). One reader journey, Server Component against a conventional twin.
  The article paints earlier as a Server Component; script time, heap and server time are equal within noise; the
  Server Component page transfers about 12.8 kB more. No claim beyond that page and that machine.
- **Real infrastructure: not run.** There is no editorial host, no `production-editorial` environment and no
  authorization to create Cloudflare resources. The 14-day (7 on persistent Node) observation has not started and
  [OPERATIONAL-OBSERVATION.md](../consumers/strata-editorial/OPERATIONAL-OBSERVATION.md) still says NOT RUN.
  Prerequisites: a dedicated host or Pages project, the three secrets by name in `deploy/DEPLOY.md`, the GitHub
  environment, and a named person to accept the result.

## Glossa prerequisite (F-06)

Unchanged from 1.2. No Glossa credential or client is available to this work, and the catalog is not edited by
hand. Add `roadmap.status.Shipped` (`en` "Shipped", `es` "Publicado", `uk` "Випущено") with a project-scoped
token and pull the snapshots; then set V2-01 to Shipped and V2-02 to Next in `milestones.json`, `MILESTONES.md`
and the public roadmap page. V2-01 stays "Next" until then.

## Accessibility checks added

Automated only; no person tested with a screen reader.

- Chromium, `apps/www`: two-session conflict journey; keyboard only (alert announced, focus stays in the editor,
  discard dialog traps focus, Escape declines and restores focus); 360 and 390 px without clipped controls.
- Packed admin on Angular 21.2.27 and 22.2.6 (workerd + D1 + R2): the same flow with the keyboard only, plus axe
  WCAG 2.2 A/AA scans of the conflict state and of the discard dialog.
- Firefox and WebKit, one local run each of the `apps/www` conflict suite with a temporary Playwright config (the
  committed suites define a Chromium project only, so hosted CI does not repeat this): Firefox 4 of 4. WebKit 3 of
  4: the two-session and both narrow-viewport tests pass; the keyboard-only test does not reach "Reload latest
  version" with plain Tab. That matches Safari's default of skipping buttons on Tab (Option+Tab, or the "Keyboard
  navigation" setting, reaches them), but this was not investigated further, so keyboard operation in Safari is
  **unverified**.
- Not covered: dark theme and reduced motion for these two states.

## First-attempt failures during this work

- Consumer leak scan: the first conventional twin page shipped the draft-badge text that the scan reserves for
  server output. The twin now serves published posts only; the scan is unchanged.
- Consumer operations rehearsal: the log-hygiene check failed on a real stack trace (above). Fixed in the app.
- Workerd upload tests: users created after the first are viewers, so later uploads answered `403`; the tests
  share one world per file. The same run showed that collection access runs after the multipart parse.
- A lockfile refresh floated unrelated packages; it was redone with a temporary override so only the four
  intended packages moved.

## Not run locally

Docker is not available on this machine: `pnpm test:s3` (Garage), the Node half of `pnpm release:ssr`, and the
stages of `pnpm release:certify` that need it. They run in hosted CI.
