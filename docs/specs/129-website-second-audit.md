# 129 — The website tells the truth and can be read

- **Status:** in-progress
- **Author:** agent, from the second external audit (1.14.0), requested by the maintainer
- **Date:** 2026-12-30
- **Branch:** `claude/forge-web-second-wave`
- **Affected packages/apps:** `apps/www`, `apps/demo-aesthetics`, CI. No `packages/*` change.

## Context / Why

With npm at 1.14.0 the site announced 1.11.0, its "What's new" stopped at 1.11.1, "Empezar" opened an English page, links to `#version-history` did not arrive, text went down to 9 px with 30 contrast failures, the docs had no search, the analytics notice covered 22 % of a phone, and Cloudflare broke the install command on the public domain.

## Goal

What the site states follows the repository without anyone remembering, and everybody can read and search it.

## Non-goals

The new home page (a separate pull request), changing analytics provider, a hosted search service, translating the reference articles.

## Design

- **Version.** `CURRENT_FORGE_VERSION` is `packages/core/package.json`'s version (a test compares the twelve); `index.html` gets it from the build. `scripts/check-release-notes.mjs` runs first in `build` and fails without a "What's new" heading for the current minor, and for the next one while a minor changeset is pending, so the pull request that adds the feature adds the notes and not the generated release one.
- **Links to a section.** Two defects: `<base href="/">` sent a bare `#section` to the home page, so `pageAnchors()` completes those links when an article is read; and the router scrolled before the text of another article had arrived, so the article scrolls once itself, except when going back.
- **Search.** A Vite plugin turns the Markdown into `virtual:docs-search/<locale>`, one entry per `h2`/`h3` with the ids of the page. It is a chunk loaded when the box gets focus (about 320 kB before compression in English); matching is a pure function: every word, without case or accents, titles before text. Untranslated articles are found in English and marked.
- **Texts without waiting for Glossa.** `i18n:pull` used to refuse any key difference, so a pull request with a new sentence stopped the production deploy until somebody with a token published it. The code now decides the keys: Glossa's text wins where it has one, the reviewed translation in the repository fills the rest and the log names it. Missing languages, invalid messages and different variables still fail.
- **Analytics notice.** Below 720 px it is one line with a short question, the privacy link and two equal buttons.
- **Reading.** 12 px is the smallest text. `e2e/readability.spec.ts` checks that and axe (WCAG 2.1 A and AA) on the public pages, in both themes and two widths.
- **The clinic demo arrives rendered.** Its HTML had an empty body. The production build renders the public pages per request, since their content is in D1. A render reads `/api/site/*` in process with `event.fetch`, so there is no address to configure and no visitor's cookie or header is passed on; the values travel in `TransferState` and the browser reads nothing again. An unknown treatment or article answers 404 and an outage 503. `/admin` and `/login` stay client-only.
- **The public domain.** `scripts/verify-public-site.mjs` reads `forgecms.dev` after each deploy, with and without JavaScript: the commands must be exact and the HTML must have no trace of an address rewritten by Cloudflare.

## Test plan

`release-notes`, `forge-release`, `docs-search`, `catalog-merge` and `localized-docs` unit tests; `docs-search`, `readability` and `analytics-consent` browser tests; `scripts/verify-public-site.test.mjs`; `apps/demo-aesthetics/e2e-ssr` on the production build in workerd.

## Acceptance criteria

1. Changing the version of the packages changes the site with no other edit, and the build fails without its notes.
2. Every public page passes the readability test in light and dark.
3. `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, `pnpm e2e:www` and `pnpm e2e:www:prod` pass.

## Open questions

- Umami or Forge Analytics for the site's own statistics: the maintainer decides.
