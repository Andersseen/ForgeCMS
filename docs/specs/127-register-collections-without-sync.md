# 127 — Register collections without inspecting the database

- **Status:** in-progress
- **Author:** agent, requested by the Glossa work and approved for ForgeCMS by the maintainer
- **Date:** 2026-12-24
- **Branch:** `claude/forge-1-14-register-without-sync`
- **Affected packages/apps:** `@forge-cms/db`, `@forge-cms/auth`, `@forge-cms/runtime`, `@forge-cms/cloudflare`, `@forge-cms/testing`

## Context / Why

`D1DatabaseAdapter` and `LibSqlDatabaseAdapter` learned a collection's definition only inside `syncSchema()`, which also inspects the persisted schema. Without it every query threw `Collection 'x' not registered`. A Worker builds its runtime often, so each start paid
for the inspection: 40 statements on local D1 for three collections, one global, versions, uploads, API keys and sign-in codes, with nothing to change.

## Goal

After `init()`, on a database whose schema exists, a read runs only its own query.

## Non-goals

Caching or skipping work inside `syncSchema()`, checking drift at `init()`, a deploy command, and changing when the bundled apps sync.

## Design

- `DatabaseAdapter.registerCollections?(collections: readonly CollectionDefinition[]): void`: synchronous, no connection, upserts by slug. `syncSchema()` calls it first, so its behaviour does not change. Implemented by the three adapters.
- `AuthAdapter.registerCollections?(): void`: the adapter registers its internal tables (`_forge_bootstrap`, `_forge_login_codes`, `_forge_api_keys`) with its own database, which need not be the runtime's. `CompositeAuthAdapter` forwards it. Without a configured database it does nothing.
- `ForgeCmsRuntime.init()` calls both after initialising the adapters, with the same table list `planSchema()` uses. `DatabaseAuthThrottle` registers its table in the constructor.
- Both are optional: a third-party adapter compiles and behaves as before.

Edge cases:

- **Missing table or column.** The error becomes the database's own on first use, not "not registered". `init()` cannot know without a query. Documented.
- **Refused drift.** An app that swallowed `SchemaDriftError` used to get "not registered" everywhere; now its queries run against the old tables. Startup code must keep letting the error stop the process, as every guide does.
- **Duplicate version diagnosis.** It registers a reduced definition to scan identities; the full one is now registered again afterwards.
- **First administrator.** `createFirstAdmin` still syncs `_forge_bootstrap` itself, once, because it also supports use without a runtime.

## Test plan

`packages/cloudflare/test/workers/register-without-sync.test.ts` (counts statements on local D1), `packages/runtime/src/register-collections.test.ts`, and a scenario in the shared schema drift contract (libSQL and D1).

## Acceptance criteria

1. `init()` prepares no statement on D1; `findByID` then prepares exactly one.
2. Versions, globals, storage intents, API keys, sign-in codes and the throttle work after `init()` without any schema statement.
3. `syncSchema()` still refuses drift.
4. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green.

## Open questions

None.

## Outcome

<!-- Fill when merged. -->
