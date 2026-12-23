# 123 — Bound HTTP lists and complete the one-route API

- **Status:** in-progress
- **Author:** agent, from the maintainer's 1.12 audit prompt (block 3)
- **Date:** 2026-12-23
- **Branch:** `claude/forge-1-12-api-defaults`
- **Affected packages/apps:** `@forge-cms/runtime`, `@forge-cms/db`, `@forge-cms/testing`, docs

## Context / Why

An anonymous `GET /api/v1/notes` answered 3,000 documents. `DEFAULT_LIMIT = 50` existed, was exported and was documented, but nothing used it. `limit=0` meant "everything" in memory and "nothing" in SQL. `createForgeRouter`, presented as the
whole API, had no upload limits and did not serve the files whose URLs it returned. Upload responses exposed `_storageKey`.

## Goal

What a client gets without asking for anything special is bounded, the same on every adapter, and works from one route.

## Non-goals

A default upload cap (still a 2.0 decision), a default for the Local API, changing `MAX_LIMIT`, requiring a session for `/collections`, the error format of `handleFile`.

## Design

- `handleList` and `handleListVersions`: `limit = query.limit ?? DEFAULT_LIMIT`. `meta.limit` reports it.
- `DatabaseAdapter.findMany({ limit: 0 })` answers no records; part of the shared contract.
- `ForgeRouterOptions.upload?: UploadLimits`, passed to `handleCreate`.
- `ForgeRouterOptions.files?: boolean | { cacheControl?, inlineContentTypes? }`, default on: `GET {base}/media/<key>` through `handleFile`. On by default because it adds no access: a file is only served to who may read its document over the same router. A host's own, more
  specific media route still wins in Nitro.
- `_storageKey` is removed in `filterReadableFields`, the projection every access-enforced read goes through (populated relations included). Trusted Local API reads keep it.

## Test plan

`packages/runtime/src/public-api-defaults.test.ts`; the `limit: 0` contract test on InMemory, libSQL and local D1 (`pnpm test:cloudflare`).

## Acceptance criteria

1. Without `limit`, 55 documents answer 50 with `hasNextPage: true`.
2. `limit=0` answers no documents and the right total on the three adapters.
3. The URL an upload answers returns its bytes through the router; a draft's file is `404` for a visitor.
4. No HTTP response contains `_storageKey`.
