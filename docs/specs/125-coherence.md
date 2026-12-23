# 125 — Say and show only what works

- **Status:** in-progress
- **Author:** agent, from the maintainer's 1.12 audit prompt (block 4)
- **Date:** 2026-12-23
- **Branch:** `claude/forge-1-12-coherence`
- **Affected packages/apps:** `@forge-cms/admin`, `@forge-cms/runtime`, `@forge-cms/core` (comment), every package README, `apps/www` docs, `scripts/docs`

## Context / Why

The quickstart's admin showed "Users" although no such route was mounted. `versions.autosave` was accepted in silence and did nothing. The README announced 1.5.0 with 1.11.1 on npm, linked the deployment hostname instead of `forgecms.dev`, and public texts quoted
internal spec numbers. Nothing told an editor that saving a published document changes the live site.

## Non-goals

Implementing autosave or drafts beside the published version (see the 2.0 draft spec), changing `DEFAULT_ADMIN_NAV` or `forgeAdminPlatformNav`, removing spec numbers from code comments, CHANGELOGs or maintainer documents.

## Design

- `mountedAdminDestinations` also reports `collections` and `users`: `false` when the layout's children are fully visible and lack the route, omitted when they are not (`loadChildren`, `**`, `:param`). `adminNavFor` hides them only on an explicit `false`.
- `ForgeCmsRuntime.init()` warns once, naming the collections.
- The README no longer writes a version number: the npm badge shows it. A number typed there goes stale with every release, which is how it got to be six minors old.
- `docs:verify` fails on a spec number or `forge-cms.pages.dev` in the README, a package README or the website docs.

## Test plan

`platform-nav.test.ts`, `dashboard-summary.test.ts`, `autosave-warning.test.ts`, `docs-verify.test.mjs`, `docs:verify`, and the packed quickstart, which must show no "Users" link.

## Acceptance criteria

1. The quickstart's sidebar shows Collections only; an app that mounts `users` still shows it to administrators.
2. One startup warning for `autosave: true`, none otherwise.
3. No spec number or deployment hostname in public texts.
