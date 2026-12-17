# 114 — Developer adoption and admin completion (1.6)

- **Status:** in-progress
- **Author:** agent draft
- **Date:** 2026-12-17
- **Branch:** feat/forge-1-6-adoption-admin-completion
- **Affected packages/apps:** @forge-cms/admin, @forge-cms/runtime, docs, apps/www, scripts/ssr-consumer

## Context / Why

1.5.0 (spec 113, published) shipped the server and admin foundations but not their acceptance evidence: the
admin catalogue covered only part of the screens, the wide editor and compact arrays were never verified in
a browser, the H3 adapter was only tested on h3 1.15 over plain Node, the Cloudflare cold-start SSR question
was open, the quickstarts predate the adapter, and `apps/www`, `docs/SUPPORT.md` and spec 113 still carry
pre-1.5 version claims. The earlier unmerged branch `feat/forge-1-5-completion` already contained the
i18n/wide-editor code (cherry-picked here as the first commit); this spec adds its verification and the rest.

## Goal

Make the 1.5 foundations demonstrably usable in a real Analog/Cloudflare application, and make the repository
tell the truth about what is published, certified and still unverified.

## Non-goals

- Re-implementing any 1.5 capability, a second auth mechanism, a project generator CLI.
- V2-03 (analytics dashboard, media library) and V2-04.
- Any breaking change; removing deprecated fields; changing defaults.
- Modifying the real `estetica-pm` repository, any production database or client infrastructure.
- Publishing: Version Packages and npm publication need explicit maintainer authorisation.

## Design

All additive; the 1.5 public contract is the compatibility baseline.

1. **Admin i18n** — finish the existing `ForgeAdminI18n` catalogue (`en`, `es`); no new library.
   Remaining ForgeCMS-owned literals are found by a source scan test and moved into the catalogue.
2. **Editor presentation** — keep `ForgeAdminConfig.editor.width: 'default' | 'wide'` (route data to
   `ForgeCollectionFormComponent`); verify at 390/768/1440/1920px, fix overflow/scroll defects found.
3. **Compact arrays** — evaluate with the eleven-row pricing schema (`nombre`, flexible-text `precio`,
   `variante`); fix concrete usability/accessibility defects only.
4. **H3 / Analog 3 / workerd** — extend the packed-consumer harness with an Analog 3 / Nitro 2 consumer
   exercising `createForgeHandler`, and a cold `GET` of an SSR page against local workerd + D1.
5. **Cold start** — determine where the Cloudflare env must be resolved; if ForgeCMS can own a safe
   resolver (`resolveEnv` stays the escape hatch) add it additively, otherwise document the host workaround
   with executable evidence. No `process.env` fallback in Workers, no cached rejected init promise.
6. **Docs** — quickstarts, SUPPORT, STATE, README, `CURRENT_FORGE_VERSION`, spec 113 close-out, roadmap
   statuses; incomplete 1.5 work stays recorded as incomplete in history.

## Implementation plan

- [x] Carry over the unmerged i18n + wide-editor commits (`b74cbe4`, `b0cccfa`)
- [x] i18n source-scan test + Spanish journey e2e (`apps/www/e2e/admin-es.spec.ts`)
- [x] browser verification: wide editor and compact arrays at four widths (`editor-wide-compact.spec.ts`)
- [x] Analog 3 / Nitro 2 / H3 consumer; workerd + D1 cold start (`pnpm release:ssr:analog3`)
- [x] quickstart + migration guide (`docs/ANALOG-CLOUDFLARE.md`, `docs/examples/analog-cloudflare`); the two Analog 2 quickstarts are unchanged and still supported
- [x] docs/version truth, roadmap prose, changeset, API baseline
- [ ] full gates, PR, hosted CI (see the PR)

## Test plan

Unit (`packages/admin`, `packages/runtime`), Playwright + axe for the admin journeys (en/es), packed-consumer
scripts under `scripts/ssr-consumer`, `pnpm docs:verify`, `pnpm check:api`, and the quality gates listed in CLAUDE.md.

## Acceptance criteria

1. No ForgeCMS-owned English literal reachable in the Spanish admin (scan test + journey).
2. Wide editor measured at 390/768/1440/1920px without horizontal overflow; default unchanged.
3. Eleven-row compact pricing array edits, reorders, saves and reloads with stable error paths.
4. `createForgeHandler` passes on real Node H3, Analog 3/Nitro 2 and workerd/D1 — or the unverified part is
   named in STATE.md.
5. Cold-start SSR result recorded with executable evidence.
6. Version claims in `apps/www`, README, SUPPORT, STATE match the registry (1.5.0).
7. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green; hosted CI green.

## Open questions

None blocking.

## Outcome

In progress. Findings so far: (1) a defect fixed — server field errors stayed on the old row index after Move/Remove;
(2) `max-w-lg` was already replaced by `editor.width` on the carried commit, and the compact rows were 122px tall
(4–6 of 11 rows visible) until the actions moved onto the field line (82px, 6–8 of 11); (3) the Spanish admin still
showed `Field "treatments.0.nombre" is required.` and an English status filter — both fixed; (4) cold start reproduced:
an internal Analog page load has no `event.context.cloudflare`; (5) `@forge-cms/runtime/h3` was missing from the
certification scanner's allow-list; (6) `bootstrap.secret` could not read a per-request Cloudflare binding.
