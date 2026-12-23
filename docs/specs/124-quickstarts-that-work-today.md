# 124 — Quickstarts that work today

- **Status:** in-progress
- **Author:** agent, from the maintainer's 1.12 audit prompt (block 2)
- **Date:** 2026-12-23
- **Branch:** `claude/forge-1-12-quickstarts`
- **Affected packages/apps:** docs, `docs/examples/*`, `scripts/docs/*`, CI, `apps/www`, `@forge-cms/agent` (bundled docs)

## Context / Why

Followed literally on 2026-12-23, both quickstarts failed. Angular/Analog, on the project `npm create analog@latest` generates: `pnpm add h3` installed H3 2 (`toWebRequest` no longer exists); its `vite.config.ts` replaced Analog 3's three plugins by one, so the
build had no server; `main.ts` imported `zone.js`, which nothing installs, so the page was blank. Server: TypeScript 7 refused the `tsconfig.json` (TS5011). CI was green, because it pins the versions and writes its own `package.json`.

Four pages also competed as the starting point, and "Start building" led to the longest one.

## Goal

A person who opens the recommended page today ends in a working admin, and we learn the day that stops being true.

## Non-goals

Rewriting the small project guide, translating the Angular quickstart, server rendering in the quickstart, a `create-forge` command.

## Design

- **Angular/Analog:** the example is the project `create analog` generates plus the files the page adds or replaces. Browser-rendered (`nitro({ ssr: false })`), one route with `createForgeHandler`. The page uses npm: it comes with Node, and pnpm 11+ stops `pnpm add` with
  `ERR_PNPM_IGNORED_BUILDS` on any project that contains esbuild.
- **Server:** `"rootDir": "src"`; the page embeds the example's `tsconfig.json`, so they cannot drift.
- **Two verifications.** `docs:verify:consumers` (every PR) keeps pinned versions and strict peers, now on the Analog 3 combination. `scripts/docs/follow-guides.mjs` (daily, `quickstart-latest.yml`) reads the Markdown and performs it: runs the `sh` blocks verbatim, writes the
  snippet blocks, then checks the result with the same journeys. Angular 21 with the admin stays covered by `release:compat` and `release:ssr`.
- **One entry:** the Angular/Analog quickstart, first after the introduction. "Start building" and the header button lead to it; the other pages say so in their first line.

## Test plan

`guide-steps.mjs` unit tests (`pnpm test:scripts`), `docs:verify`, `docs:verify:consumers`, `follow-guides.mjs --packed` with the newest pnpm, `apps/www` e2e for the button.

## Acceptance criteria

1. `follow-guides.mjs --packed` passes for both pages with today's `@latest`, development server and production build.
2. `docs:verify:consumers` passes on Angular 22.3 / Analog 3.2 / Vite 8.4 and the server page on TypeScript 5.9 and 7.
3. "Start building" leads to `/docs/angular-quickstart`.
