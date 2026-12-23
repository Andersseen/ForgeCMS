# 122 — Publish a compiled admin stylesheet

- **Status:** in-progress
- **Author:** agent, from the maintainer's 1.12 audit prompt (block 1)
- **Date:** 2026-12-23
- **Branch:** `claude/forge-1-12-admin-styles`
- **Affected packages/apps:** `@forge-cms/admin`, `docs/examples/analog-quickstart`, docs

## Context / Why

The admin's templates use Tailwind classes. `apps/www` and `apps/demo-aesthetics` compile them; a project that follows the quickstart got unstyled HTML, and no guide mentioned it. CI opened that admin in a browser but only
checked roles and text.

## Goal

A host adds one CSS import, has no Tailwind, and gets the styled admin without any change to its own pages.

## Non-goals

A second theme system, changes to Volt UI, restyling any screen, moving `apps/www` or the demo off their own Tailwind build.

## Design

- New export `@forge-cms/admin/styles.css`, built from `src/styles.css` by `scripts/build-styles.mjs` after `ngc`. It contains every Volt palette and style so `provideVoltTheme()` keeps working.
- Every admin component has the host class `forge-admin`. The build rewrites each selector to match only inside that class: utilities, reset, theme variables, scrollbars. Keyframes are prefixed.
- **No cascade layers.** A host's unlayered `button {}` would beat every layered rule. Scoped selectors win by specificity inside the admin and match nothing outside.
- Theme variables are set with zero specificity on the outermost `.forge-admin`, so a host overrides them with `.forge-admin { --primary: … }`. `.dark` and `data-color`/`data-style`/`data-density` are still read from `<html>`.
- One rule is outside the class: `body` loses its default margin while the shell or an auth page is on screen (zero specificity, so any host rule wins).
- Limits: `@property --tw-*` registrations are global by nature. Host pages rendered inside the admin shell get the admin's reset. The file is compiled against one Volt version (the dev dependency); a later Volt that adds classes needs a new admin release.

## Test plan

- `packages/admin/scripts/build-styles.test.mjs`: no selector matches outside the admin, no layer, no generic keyframes, every component has the class.
- `pnpm docs:verify:consumers angular`: computed styles of the sidebar and the main buttons, and of the host's own `h1`, `ul` and `body` before and after visiting the admin; screenshots in `.quality/quickstart`, uploaded by CI.

## Acceptance criteria

1. The packed quickstart, with no Tailwind installed, passes the computed-style checks; without the import it fails them.
2. The host page's computed styles are the browser defaults.
3. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green.
