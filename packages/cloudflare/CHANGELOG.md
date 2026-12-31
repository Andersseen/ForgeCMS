# @forge-cms/cloudflare

## 1.14.1

### Patch Changes

- @forge-cms/core@1.14.1
- @forge-cms/db@1.14.1
- @forge-cms/storage@1.14.1

## 1.14.0

### Minor Changes

- 59f8d58: `runtime.init()` is enough to serve requests when the tables already exist.
  - Before, only `syncSchema()` told the database adapter about your collections, and it also inspects the whole schema. A Worker had to pay for that on every start, or every query threw "Collection 'x' not registered". `init()` now registers all of them (versions, globals, uploads and the auth adapters' own tables included) without a query, so `syncSchema()` can move to your deployment.
  - New optional methods: `DatabaseAdapter.registerCollections(collections)` and `AuthAdapter.registerCollections()`. Custom adapters without them work as before.
  - `syncSchema()` is unchanged and is still the only thing that creates tables and refuses drift. If you skip it and a table is missing, the first query fails with the database's own error (`no such table`) instead of "not registered".
  - `InMemoryDatabaseAdapter` enforces unique fields from `init()`, not only after `syncSchema()`.

### Patch Changes

- Updated dependencies [59f8d58]
  - @forge-cms/db@1.14.0
  - @forge-cms/storage@1.14.0
  - @forge-cms/core@1.14.0

## 1.13.1

### Patch Changes

- @forge-cms/core@1.13.1
- @forge-cms/db@1.13.1
- @forge-cms/storage@1.13.1

## 1.13.0

### Patch Changes

- Updated dependencies [df668f2]
- Updated dependencies [bc7d392]
  - @forge-cms/core@1.13.0
  - @forge-cms/db@1.13.0
  - @forge-cms/storage@1.13.0

## 1.12.0

### Patch Changes

- Updated dependencies [0792f21]
  - @forge-cms/core@1.12.0
  - @forge-cms/db@1.12.0
  - @forge-cms/storage@1.12.0

## 1.11.1

### Patch Changes

- c3be5d3: Security and reliability fixes (spec 120). No data migration. Upgrade all `@forge-cms/*` packages together.

  **Access control.** Field `access` rules now apply at every depth: fields inside `group`, `array` and `blocks` are filtered from every read (REST, Local API with `overrideAccess: false`, populated relations, versions, globals) and refused on write with `403`; before, only top-level rules were enforced. A partial save that omits a protected nested value keeps it. Version history no longer follows from being able to read the document: the read rule is applied to each version, and on a `drafts: true` collection unpublished versions need update access (or a write role when the collection has no `access.update`). A query returned by `access.create` is enforced on the final document, after defaults and hooks (`403`, nothing written); before, it was ignored. With `createForgeRouter`, configuring `routes.bootstrap` keeps public signup closed until the first administrator exists; before, the first public signup became administrator without the installation secret. `handleSignup` takes the same option as `requireInitialized`, backed by the optional `AuthAdapter.hasUsers()`.

  **Queries.** Filters mean the same on InMemory, libSQL and D1: `null` matches missing values, `ne` is the exact opposite of `eq` (so it now includes documents without a value on libSQL and D1), `contains` is literal text (`%` and `_` are no longer wildcards, and D1's 50-byte pattern limit no longer applies). Unknown operators, `in` without a list, values of the wrong type and inherited names such as `constructor` are answered with a typed `400`; before, some were a `500` and some matched nothing.

  **Admin.** Localized titles, cells, relation labels and pickers show a translation (the admin's language, then the collection's default, then any) instead of `[object Object]` or an id. The Analytics link is shown to administrators only, like its endpoint.

  **What may need your attention:** callers that relied on writing a protected nested field, on creating documents outside their own `access.create` query, on non-editors reading draft versions, on the first public signup becoming administrator while `routes.bootstrap` is configured, or on `%`/`_` as wildcards will see different results. If you copied the `bootstrap-admin` route from an earlier Small project guide or Angular quickstart, replace it with `handleBootstrapAdmin` and an installation secret.

- Updated dependencies [c3be5d3]
  - @forge-cms/core@1.11.1
  - @forge-cms/db@1.11.1
  - @forge-cms/storage@1.11.1

## 1.11.0

### Patch Changes

- Updated dependencies [d821478]
  - @forge-cms/core@1.11.0
  - @forge-cms/db@1.11.0
  - @forge-cms/storage@1.11.0

## 1.10.0

### Patch Changes

- Updated dependencies [368b83f]
  - @forge-cms/core@1.10.0
  - @forge-cms/db@1.10.0
  - @forge-cms/storage@1.10.0

## 1.9.0

### Patch Changes

- @forge-cms/db@1.9.0
- @forge-cms/storage@1.9.0
- @forge-cms/core@1.9.0

## 1.8.0

### Patch Changes

- @forge-cms/core@1.8.0
- @forge-cms/db@1.8.0
- @forge-cms/storage@1.8.0

## 1.7.0

### Patch Changes

- @forge-cms/core@1.7.0
- @forge-cms/db@1.7.0
- @forge-cms/storage@1.7.0

## 1.6.0

### Patch Changes

- @forge-cms/core@1.6.0
- @forge-cms/db@1.6.0
- @forge-cms/storage@1.6.0

## 1.5.0

### Patch Changes

- Updated dependencies [072d8f6]
  - @forge-cms/core@1.5.0
  - @forge-cms/db@1.5.0
  - @forge-cms/storage@1.5.0

## 1.4.0

### Patch Changes

- Updated dependencies [ef78055]
  - @forge-cms/core@1.4.0
  - @forge-cms/db@1.4.0
  - @forge-cms/storage@1.4.0

## 1.3.0

### Patch Changes

- @forge-cms/core@1.3.0
- @forge-cms/db@1.3.0
- @forge-cms/storage@1.3.0

## 1.2.0

### Patch Changes

- @forge-cms/core@1.2.0
- @forge-cms/db@1.2.0
- @forge-cms/storage@1.2.0

## 1.1.0

### Patch Changes

- @forge-cms/core@1.1.0
- @forge-cms/db@1.1.0
- @forge-cms/storage@1.1.0

## 1.0.0

### Major Changes

- 8e5ed0d: ForgeCMS 1.0 compatibility commitment. This is a version milestone, not a behavioural change: it introduces no new feature relative to the final `0.13.x`
  line. The stable public surface was frozen in `0.13.0` (U03) and the 0.12 certification work (R01–R04) supplies the evidence. From `1.0.0` the semver and
  deprecation rules in `docs/SUPPORT.md` apply.

### Patch Changes

- Updated dependencies [8e5ed0d]
  - @forge-cms/core@1.0.0
  - @forge-cms/db@1.0.0
  - @forge-cms/storage@1.0.0

## 1.0.0-rc.2

### Patch Changes

- @forge-cms/core@1.0.0-rc.2
- @forge-cms/db@1.0.0-rc.2
- @forge-cms/storage@1.0.0-rc.2

## 1.0.0-rc.1

### Patch Changes

- @forge-cms/core@1.0.0-rc.1
- @forge-cms/db@1.0.0-rc.1
- @forge-cms/storage@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- ForgeCMS 1.0 compatibility commitment. This is a version milestone, not a behavioural change: it introduces no new feature relative to the final `0.13.x`
  line. The stable public surface was frozen in `0.13.0` (U03) and the 0.12 certification work (R01–R04) supplies the evidence. From `1.0.0` the semver and
  deprecation rules in `docs/SUPPORT.md` apply.

### Patch Changes

- Updated dependencies
  - @forge-cms/core@1.0.0-rc.0
  - @forge-cms/db@1.0.0-rc.0
  - @forge-cms/storage@1.0.0-rc.0

## 0.13.4

### Patch Changes

- 47b0f72: Documentation only (roadmap 0.12 / R04, spec 091): the README shipped in every package now describes what the package is, who needs it, its stable entry points, its server/browser boundary and its support status.
  `@forge-cms/api`, `runtime`, `auth`, `storage`, `core` and `testing` no longer say the implemented CRUD runtime, request handling, authentication and storage are future work. No code, export, option or default changed.
- Updated dependencies [47b0f72]
  - @forge-cms/core@0.13.4
  - @forge-cms/db@0.13.4
  - @forge-cms/storage@0.13.4

## 0.13.3

### Patch Changes

- @forge-cms/core@0.13.3
- @forge-cms/db@0.13.3
- @forge-cms/storage@0.13.3

## 0.13.2

### Patch Changes

- bbb7c18: `@forge-cms/cloudflare`: an `in` filter with 100 or more values — ordinary public input such as `GET /api/v1/<collection>?id[in]=a,b,…` — returned a 500 on the D1 profile, because D1 allows 100 bound parameters per statement (the in-memory and libSQL adapters served it). Lists longer than 50 values now travel as one JSON parameter (`IN (SELECT value FROM json_each(?))`) with the same set semantics; shorter lists are bound exactly as before. `@forge-cms/testing`: the shared database contract now covers a 300-value `in` list for every adapter. No public API change.
  - @forge-cms/db@0.13.2
  - @forge-cms/storage@0.13.2
  - @forge-cms/core@0.13.2

## 0.13.1

### Patch Changes

- 430bf68: Fixes found by measuring reliability (roadmap 0.12 / R02, spec 089):
  - `@forge-cms/db`, `@forge-cms/cloudflare`: a page request with an `offset` and no `limit` — `GET /api/v1/<collection>?offset=N`, or `find({ offset })` — failed with a SQL syntax error on the libSQL and D1 adapters (SQLite rejects `OFFSET` without `LIMIT`) while the in-memory adapter served it. Both adapters now page correctly; the shared query contract covers it for every adapter.
  - `@forge-cms/runtime`: relation population looked up every distinct target of a page in ONE `id in (…)`. Cloudflare D1 allows 100 bound parameters per statement, so a depth-1 page referencing more than 100 distinct targets (50 rows × 3 tags from 150 tags) failed with "too many SQL variables" (a 500). Lookups are now chunked at 80 distinct ids per statement: database calls grow with the number of distinct targets, never with the number of rows.
  - `@forge-cms/runtime`: an unexpected dependency failure in an HTTP handler, or a failed storage cleanup, no longer logs the original error object or message. A database driver or storage SDK error can quote a connection string, key id or token; the log now carries the error's class name and short machine code only (as the auth handlers already did, spec 069). HTTP responses were already generic.
  - `@forge-cms/testing`: contract helpers shared by the concurrency suites are now unit-tested, and the winner-dependent assertions are index-based. No change to what the contracts assert.

- Updated dependencies [430bf68]
  - @forge-cms/db@0.13.1
  - @forge-cms/storage@0.13.1
  - @forge-cms/core@0.13.1

## 0.13.0

### Patch Changes

- @forge-cms/core@0.13.0
- @forge-cms/db@0.13.0
- @forge-cms/storage@0.13.0

## 0.12.1

### Patch Changes

- @forge-cms/core@0.12.1
- @forge-cms/db@0.12.1
- @forge-cms/storage@0.12.1

## 0.12.0

### Patch Changes

- @forge-cms/core@0.12.0
- @forge-cms/db@0.12.0
- @forge-cms/storage@0.12.0

## 0.11.0

### Minor Changes

- 0c1b62c: Add `@forge-cms/s3`: a server-side `S3StorageAdapter` for AWS S3 and S3-compatible services (AWS SDK v3), with explicit bucket/region/endpoint/credentials/`forcePathStyle` configuration and a safe `/api/media` default public URL base. Certified against a real Garage service in CI; Backblaze B2 and Wasabi are configuration examples only.

  `getPublicUrl()` of `InMemoryStorageAdapter` and `R2StorageAdapter` now percent-encodes each key segment (keys containing `#`, `?`, `%`, spaces or Unicode previously produced URLs that did not resolve back to the key). The shared `runStorageAdapterContractTests` suite is stronger: binary/empty bytes, every body shape, content type + metadata, idempotent delete, prefix listing and URL-sensitive keys.

### Patch Changes

- Updated dependencies [0c1b62c]
  - @forge-cms/storage@0.11.0
  - @forge-cms/db@0.11.0
  - @forge-cms/core@0.11.0

## 0.10.2

### Patch Changes

- Updated dependencies [8e6941f]
  - @forge-cms/db@0.10.2
  - @forge-cms/core@0.10.2
  - @forge-cms/storage@0.10.2

## 0.10.1

### Patch Changes

- @forge-cms/core@0.10.1
- @forge-cms/db@0.10.1
- @forge-cms/storage@0.10.1

## 0.10.0

### Patch Changes

- @forge-cms/core@0.10.0
- @forge-cms/db@0.10.0
- @forge-cms/storage@0.10.0

## 0.9.3

### Patch Changes

- Updated dependencies [5aa0bfe]
  - @forge-cms/db@0.9.3
  - @forge-cms/core@0.9.3
  - @forge-cms/storage@0.9.3

## 0.9.2

### Patch Changes

- @forge-cms/core@0.9.2
- @forge-cms/db@0.9.2
- @forge-cms/storage@0.9.2

## 0.9.1

### Patch Changes

- Updated dependencies [5dbf847]
  - @forge-cms/core@0.9.1
  - @forge-cms/db@0.9.1
  - @forge-cms/storage@0.9.1

## 0.9.0

### Patch Changes

- @forge-cms/core@0.9.0
- @forge-cms/db@0.9.0
- @forge-cms/storage@0.9.0

## 0.8.3

### Patch Changes

- @forge-cms/core@0.8.3
- @forge-cms/db@0.8.3
- @forge-cms/storage@0.8.3

## 0.8.2

### Patch Changes

- dc7fd17: Reviewed migrations (spec 072, roadmap 0.7 M02). You can now apply the changes `syncSchema()` refuses
  (renames, backfills, enabling drafts, index replacements) as ordered, reviewed, declarative migrations:

  ```ts
  import { defineMigration } from '@forge-cms/db';

  const migrations = [
    defineMigration({
      id: '20260929_001_posts_headline_to_title',
      description: 'Rename posts.headline to title',
      destructive: true,
      statements: [{ sql: 'ALTER TABLE "posts" RENAME COLUMN "headline" TO "title"' }]
    })
  ];
  const report = await runtime.runMigrations(migrations, { allowDestructive: true });
  ```

  - Each migration commits as **one transaction** together with its entry in the new `_forge_migrations`
    ledger, on libSQL (`client.batch(…, 'write')`) and D1 (`batch()`). A migration that already ran is
    skipped, an edited one fails with `MIGRATION_CHECKSUM_MISMATCH`, and a reordered or removed one fails
    with `MIGRATION_HISTORY_MISMATCH` before anything runs. Two concurrent runners cannot both run the
    same position.
  - Failures are typed (`MigrationError`) and truthful: rolled back and recorded as failed, applied
    (including after a lost response), or outcome unknown. A failed migration runs again only with
    `retryFailed`/`replaceFailed`; destructive ones need `allowDestructive`.
  - `runtime.runMigrations()` reports `planSchema()` before and after, and runs the safe `syncSchema()`
    remainder. A post-flight problem is reported as committed, never as rolled back.
  - `runtime.planMigrations()` and `runtime.readMigrationHistory()` give read-only preflight and history.
  - `resetBaseline` replaces spec 070's manual `DELETE FROM "_forge_schema"` for semantic conversions.
  - New optional `DatabaseAdapter.runMigrations?()`/`readMigrationHistory?()`, implemented by
    `LibSqlDatabaseAdapter` and `D1DatabaseAdapter`. Custom adapters keep compiling; InMemory reports
    `MIGRATION_UNSUPPORTED`.
  - `@forge-cms/testing/contracts` adds `runMigrationContractTests`.

  `syncSchema()` and `init()` are unchanged and never run migrations. There are no down migrations and
  no CLI.

- Updated dependencies [dc7fd17]
  - @forge-cms/db@0.8.2
  - @forge-cms/storage@0.8.2
  - @forge-cms/core@0.8.2

## 0.8.1

### Patch Changes

- @forge-cms/core@0.8.1
- @forge-cms/db@0.8.1
- @forge-cms/storage@0.8.1

## 0.8.0

### Minor Changes

- c1537c1: Detect schema drift and plan safe upgrades (spec 070, roadmap 0.7 M01).

  **Behaviour change:** on libSQL and D1, `syncSchema()` no longer reports success for a database it
  did not bring in line. It plans first. Fresh tables and safe additive changes run as one
  transaction. Anything that needs a reviewed migration throws `SchemaDriftError` with **nothing
  executed**, in any table. Examples: a removed field, a type change, `localized` or relation `many`
  toggled, a new required field on a non-empty table, `drafts`/`upload` enabled on a non-empty table,
  `unique` ⇄ `index` on the same field, a stale unique index, or a new unique index over duplicate rows.
  Renames are never guessed. Check a deployed database with `runtime.planSchema()` before upgrading; see
  `docs/SCHEMA-UPGRADES.md`.
  - `@forge-cms/db`:
    - `SchemaPlan`, `SchemaChange`, `SchemaChangeKind`, `SchemaChangeClassification`,
      `SchemaDriftError`, `isSchemaDriftError`, `formatSchemaPlan`, `mergeSchemaPlans` and
      `SCHEMA_BASELINE_TABLE`;
    - optional `DatabaseAdapter.planSchema(collections)`;
    - `planSqliteSchema`/`syncSqliteSchema` over a `SqliteSchemaExecutor`;
    - `desiredTableSchema` (the one model DDL and planning share).
    - `LibSqlDatabaseAdapter` and `InMemoryDatabaseAdapter` implement `planSchema` (InMemory's plan is
      always empty).
    - A new internal table, `_forge_schema`, records each table's semantic baseline (kind, localized,
      cardinality, target, required, default).
    - `generateAddColumnSql` is deprecated.
  - `@forge-cms/cloudflare`: `D1DatabaseAdapter` implements `planSchema` and plans before `syncSchema`.
  - `@forge-cms/auth`: optional `AuthAdapter.planSchema()`, implemented by
    `UsersCollectionAuthAdapter` (`_forge_bootstrap`), `ApiKeyAuthAdapter` (`_forge_api_keys`) and
    `CompositeAuthAdapter`.
  - `@forge-cms/runtime`: `ForgeCmsRuntime.planSchema()` covers collections, globals, versions,
    storage intents and the auth adapter's tables. `syncSchema()` refuses before touching any table.
    Spec 062's duplicate-version diagnostic is unchanged.
  - `@forge-cms/testing`: `runSchemaDriftContractTests` (from `@forge-cms/testing/contracts`).

### Patch Changes

- Updated dependencies [c1537c1]
  - @forge-cms/db@0.8.0
  - @forge-cms/storage@0.8.0
  - @forge-cms/core@0.8.0

## 0.7.0

### Patch Changes

- @forge-cms/core@0.7.0
- @forge-cms/db@0.7.0
- @forge-cms/storage@0.7.0

## 0.6.0

### Minor Changes

- 31bae06: Atomic write batches (spec 060): an ordered list of database writes that all commit or none do — and
  first-admin provisioning now uses it, so a failed first-user creation can no longer burn the bootstrap
  claim.

  **Breaking for custom `DatabaseAdapter` implementations.** `DatabaseAdapter` gains one required member,
  `atomicWrite(operations)`, plus the exported types `AtomicWriteOperation` and `AtomicWriteResult`, the
  error `AtomicWriteConditionError` (`isAtomicWriteConditionError`), and the constant
  `ATOMIC_WRITE_MAX_OPERATIONS` (25). A batch is declarative, data-only and database-only — not a callback
  transaction, and never spanning object storage. Operations mirror the existing methods one to one:
  `{ type: 'create' | 'update' | 'delete' | 'updateIf' | 'deleteIf', collection, … }`. They run in order
  (later ones see earlier ones), results come back in the same order, and any failure rolls everything
  back: a unique violation rejects with `UniqueConstraintError` (its `collection` names the conflicting
  table), a plain `update` of a missing row rejects with `AtomicWriteConditionError`, and `updateIf` /
  `deleteIf` (which reuse spec 059's `WriteCondition` unchanged) report `applied: false` — a valid result —
  unless `requireApplied: true`, which fails the whole batch. Invalid input (too many operations, a
  malformed operation, on SQL adapters an unknown column or unregistered collection) rejects before
  anything is written. `InMemoryDatabaseAdapter` stages the batch and publishes it in one synchronous turn;
  `LibSqlDatabaseAdapter` runs one `client.batch(statements, 'write')`; `D1DatabaseAdapter` runs one D1
  `batch()`. Retry: `UniqueConstraintError`/`AtomicWriteConditionError` mean "known rolled back"; a network
  failure after the request left the process is outcome-unknown, so don't blindly retry — supply your own
  unique keys (on the SQL adapters, ids too) so a retry is recognisable. There is no exactly-once promise.

  If you implement `DatabaseAdapter` yourself, add `atomicWrite` (it must be genuinely atomic; a loop of
  independent writes is not an implementation — `UsersCollectionAuthAdapter` refuses an adapter without it),
  reuse the exported `assertValidAtomicWrite`, `toAtomicWriteError`, `atomicWriteMustApply` (which
  operations must be followed by the guard statement) and `ATOMIC_WRITE_REQUIRE_APPLIED_SQL` helpers if you
  are SQLite-based, and run the new `runDatabaseAdapterAtomicWriteContractTests` from
  `@forge-cms/testing/contracts`. Also fixed: `InMemoryDatabaseAdapter.update()` no longer rewrites a row's
  primary key when `data` contains an `id` (the SQL adapters always ignored it).

  `@forge-cms/auth`: `UsersCollectionAuthAdapter` provisions the first administrator with **one**
  `atomicWrite` — the `_forge_bootstrap` claim and the admin user commit together or not at all. Before,
  the claim committed first and the user second, so a failure of the second write (a database error, or
  two simultaneous submissions of the same first signup) left the claim consumed with no administrator, and
  every later signup became `viewer`. Concurrent first signups still yield exactly one admin. `init()` now
  also requires `userDatabase.atomicWrite` and throws an explicit error without it. The claim row is
  unchanged, so existing databases work as-is. **A database whose claim was already burned this way**
  (claim present, no admin) is deliberately not auto-repaired — public signup stays `viewer`, because
  "claim present, no admin" is indistinguishable from an intentionally emptied admin set. Recover from
  trusted server code with `auth.createUser({ email, password, role: 'admin' })` or
  `auth.updateUser(existingUserId, { role: 'admin' })`; neither touches the claim. Not covered: the generic
  content CRUD routes on the users collection do not go through `UsersCollectionAuthAdapter`.

  `@forge-cms/testing`: adds `runDatabaseAdapterAtomicWriteContractTests` and
  `runFirstAdminBootstrapContractTests` (barrier-held concurrent first signups on independent adapters, the
  failed-first-creation regression with fault injection, and the burned-claim compatibility cases);
  `createWriteGate` now also holds `create` and `atomicWrite`.

- 664ad5b: Conditional writes (spec 059): the last-admin invariant is now decided by the database inside one
  write, closing the concurrency gap spec 058 could only mitigate.

  **Breaking for custom `DatabaseAdapter` implementations.** `DatabaseAdapter` gains two required
  members, `updateIf(collection, id, data, condition)` and `deleteIf(collection, id, condition)`, plus the
  exported types `WriteCondition`, `ConditionalUpdateResult` and `ConditionalDeleteResult`. Each applies a
  write only if `condition` holds, with the check and the write as one atomic step against every other
  writer; a missing row or an unmet condition returns `{ applied: false }` (not an error), and failures
  reject — they are never reported as "not applied". `WriteCondition` has two optional clauses:
  `targetMatches` (per-row compare-and-set) and `keepAtLeast: { where, others }` (the target may leave the
  set matching `where` only while at least `others` other rows stay in it). If you implement
  `DatabaseAdapter` yourself, add both methods (a single SQL statement such as
  `UPDATE … WHERE id = ? AND <condition> RETURNING *` is what the built-in SQL adapters use; see
  `@forge-cms/db`'s `LibSqlDatabaseAdapter`) and run the new
  `runDatabaseAdapterConditionalWriteContractTests` from `@forge-cms/testing/contracts`.
  `InMemoryDatabaseAdapter`, `LibSqlDatabaseAdapter` and `D1DatabaseAdapter` implement it; the two SQL
  adapters use one guarded statement, so it holds across independent Workers/processes. `InMemory` is
  atomic within one adapter instance only.

  `@forge-cms/auth`: `UsersCollectionAuthAdapter.updateUser`/`deleteUser` no longer read an admin count,
  write, re-check and compensate. Demoting or deleting an admin is one guarded conditional write, so two
  concurrent last-admin mutations can no longer leave a users collection with zero admins; exactly one of
  two conflicting mutations succeeds and the other is refused with `UserMutationError` (`'last-admin'`).
  The guard is scoped to the configured users collection. An update that cannot remove admin privilege is
  still an ordinary update. `init()` now throws an explicit error if `userDatabase` does not implement
  `updateIf`/`deleteIf`, rather than failing at the first demotion. Unchanged: first-admin bootstrap,
  sessions, `_sessionVersion`, API keys and logout. Not covered: the generic content CRUD routes on the
  users collection do not go through `UsersCollectionAuthAdapter` and are not protected by this guard.

  `@forge-cms/testing`: adds `runDatabaseAdapterConditionalWriteContractTests`,
  `runLastAdminConcurrencyContractTests` and `createWriteGate` — a barrier that holds every party's write
  until all have reached it, so a check-then-write race is forced open deterministically instead of hoped
  for.

- 2f25944: Globals and localization now behave as documented (spec 066, roadmap D04 part 1).
  - **Global access queries are enforced.** An `access.read`/`access.update` rule that returns a query
    (e.g. `{ region: 'eu' }`) used to be treated as "allowed". Now a read of a row the query does not
    match returns `null` (HTTP `404`, as for an unconfigured global). An update needs the stored row to
    match (`403`), and such a rule can no longer authorize the first write, because there is no row to
    match yet.
  - **Global writes after the first are partial**, like a collection `update()`:
    - omitted fields keep their stored values;
    - `defaultValue`s and the draft status apply only to the first write (before, a write without
      `_status` put a published global back to draft, and defaulted fields were reset);
    - validation runs on the merged document, so a required field no longer has to be re-sent;
    - `beforeValidate` hooks receive `previousData`;
    - `slug` fields with `autoGenerate` are generated.
  - **Simultaneous first writes to a global:** exactly one commits. The other gets `409
CONCURRENT_MODIFICATION` instead of an internal unique-constraint error that named the
    `_global_<slug>` table.
  - **Localized globals.** `defineGlobal({ locales: [...] })`, plus `locale` on
    `getGlobalDocument`/`updateGlobalDocument` and `?locale=` on the global HTTP routes. Writing one
    locale keeps the others. Two simultaneous per-locale edits (each written with `locale`) cannot silently drop one: the
    second gets a `409`. An undeclared locale is a `400`.
  - **Localization works on libSQL and D1.** A `localized` field's per-locale map was bound as a plain
    column value, so every write failed on SQL adapters. It is now stored as JSON in a TEXT column (new
    `encodeFieldValue`/`decodeFieldValue` in `@forge-cms/db`, used by both SQL adapters).
  - **Refused at startup** instead of accepted and broken:
    - a localized field with no `locales` declared;
    - a localized field of a kind other than `text`/`textarea`;
    - a localized field nested in `group`/`array`/`blocks`;
    - `access.create`/`access.delete` or delete hooks on a global.
  - `InMemoryDatabaseAdapter` (and the D1 unit-test mock) now reject a second row with an existing `id`
    as a unique conflict, as libSQL and D1 always did.
  - `@forge-cms/testing/contracts`: `runGlobalLifecycleContractTests` and `globalLifecycleGlobals`, a
    two-writer contract (run on InMemory, on-disk libSQL and local D1). The DatabaseAdapter contract adds
    a localized round-trip and a duplicate-id case.

- 3703fb7: Relation lifecycle is now atomic and race-safe (spec 064).
  - **`atomicWrite` gains `assertCount`** (`@forge-cms/db`, InMemory, libSQL, D1): a read-only
    precondition `{ type: 'assertCount', collection, where?, equals }` that fails the whole batch with
    `AtomicWriteConditionError` unless exactly `equals` rows match at that point of the batch. It is the
    cross-collection guard spec 060 left open. `equals` must be a non-negative integer (`RangeError`).
  - **Deletes commit their whole relation graph in one batch.** `runtime.delete()` plans every cascade,
    set-null and restrict consequence with reads only. It then runs all before-hooks and validation, and
    commits the set-null updates, the cascaded deletes, the root delete and "no reference remains"
    assertions in one `atomicWrite`. A late hook, validation or database failure no longer leaves earlier
    cascade steps committed. A reference created concurrently makes the delete fail with `409
CONCURRENT_MODIFICATION`, and so does a dependent edited since it was planned. Restrict is judged
    against the final state: a referrer deleted in the same plan does not block. A plan needing more than
    25 operations is refused before any hook or write; it is never chunked.
  - **Writes validate relation targets.** `create`/`update`/`updateGlobal` refuse a relation or upload
    value naming a missing document (`400 INVALID_INPUT`, one `count` per target collection). They also
    carry an `assertCount` in the same batch as the write, and as the version snapshot on a versioned
    collection. A target deleted concurrently is a `409`. Updates validate only the relation values they
    change.
  - **Upload fields restrict**, and **a global's relation/upload fields restrict**, deletion of their
    target.
  - **Breaking — unsupported reference shapes are refused at startup.** The `ForgeCmsRuntime` constructor
    throws for any of these:
    - a `relation`/`upload` inside `group`/`array`/`blocks`;
    - a localized `relation`/`upload` (which could never be written);
    - a relation to an unregistered collection;
    - a global relation with `onDelete` other than `restrict`;
    - `cascade`/`set-null` onto an auth-managed collection.
      Migration: lift the reference to a top-level field, or keep the id in a `text`/`json` field as an
      explicit unchecked reference. Persisted data is never touched.
  - `ConcurrentModificationError` accepts an optional `message`. `validateRelationSchema` is exported.
    `handleCascadeDelete`/`handleSetNullOnDelete`/`checkDeleteRestrictions` are deprecated (not atomic;
    no longer used by `runtime.delete()`). `findOrphanedDocuments` also reports `upload` fields.
  - `@forge-cms/testing/contracts`: new `assertCount` cases in the atomic-write contract (it now also
    uses an `atomic_refs` table) and a new `runRelationLifecycleContractTests` two-writer suite
    (`createBatchHold`, `relationLifecycleCollections`).

### Patch Changes

- Updated dependencies [31bae06]
- Updated dependencies [664ad5b]
- Updated dependencies [2f25944]
- Updated dependencies [3703fb7]
- Updated dependencies [b2c32c3]
  - @forge-cms/db@0.6.0
  - @forge-cms/core@0.6.0
  - @forge-cms/storage@0.6.0

## 0.5.0

### Minor Changes

- 23dac05: Add Forge Analytics (spec 057): an experimental, opt-in Cloudflare Analytics Engine integration.
  `@forge-cms/cloudflare` gains `AnalyticsEngineWriter`/`NoopAnalyticsWriter` for writing pageviews and
  `AnalyticsEngineQueryClient` for reading aggregated summaries via the Analytics Engine SQL API,
  `@forge-cms/angular` gains a first-party pageview tracker (`provideForgeAnalytics`) and a query client
  for the admin UI, `@forge-cms/admin` gains a reusable `ForgeAnalyticsDashboardComponent` and
  `forgeAdminAnalyticsRoutes()`, and `@forge-cms/testing` gains `runAnalyticsWriterContractTests`.
  Nothing is added to `DEFAULT_ADMIN_NAV` — every piece is opt-in and wired up only where an app chooses
  to use it (see `apps/demo-aesthetics`).

### Patch Changes

- @forge-cms/db@0.5.0
- @forge-cms/storage@0.5.0
- @forge-cms/core@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [ab38c7b]
  - @forge-cms/core@0.4.0
  - @forge-cms/db@0.4.0
  - @forge-cms/storage@0.4.0

## 0.3.0

### Patch Changes

- 69f7aa9: feat: browser auth foundation — cookie sessions, login/signup/logout/me, CSRF protection (spec 053)
  - **Cookie sessions.** `UsersCollectionAuthAdapter` and `SignedTokenAuthAdapter`'s shared
    `extractToken` now falls back to a `forge_session` HttpOnly cookie (`@forge-cms/auth`'s new
    `cookie.ts`: `SESSION_COOKIE_NAME`, `parseCookieToken`, `buildSessionCookie`, `buildLogoutCookie`)
    when no `Authorization` header is present — a page refresh authenticates from the cookie alone, no
    client JS required. `ApiKeyAuthAdapter` (machine auth) keeps its own independent, Bearer-only
    `extractToken`, unaffected.
  - **`@forge-cms/runtime` gains reusable `handleLogin`/`handleSignup`/`handleLogout`/`handleMe`**
    (`auth-handlers.ts`) — transport-only handlers with the same envelope/error-mapping conventions as
    every other handler. `handleLogin`/`handleSignup` return `{ data: { user, token } }` (unchanged,
    Bearer-compatible) plus a `Set-Cookie`. `handleSignup` is opt-in (`enabled: boolean`) and 404s
    otherwise. `handleLogout` clears the cookie (`204`, idempotent, client-state-only — tokens are
    stateless).
  - **CSRF protection.** New `assertCsrfSafe`/`CsrfError`, wired unconditionally into
    `resolveRequest`/`resolveGlobalRequest` (so every mutating collection/global request is covered —
    including a collection with its own function-based `access`, like `defineUsersCollection()` itself,
    not just routes gated by static roles — and not just the new auth endpoints) and `handlePreview`.
    Rejects a `POST`/`PUT`/`PATCH`/`DELETE` authenticated only by the ambient session cookie (no valid
    `Authorization: Bearer`) whose `Origin`/`Referer` doesn't match the request's own host. A request
    authenticated via `Authorization: Bearer` is never subject to the check. `apps/www`'s and
    `apps/demo-aesthetics`'s admin user-management routes (which call the auth adapter directly, bypassing
    `handlers.ts`) get the same protection via a new/consolidated `requireAdminAuth()` helper.
  - **`UsersCollectionAuthAdapter` hardening:** email lookups/storage are normalized (trim + lowercase);
    a configurable password policy (`passwordPolicy: { minLength }`, default 8) is enforced on
    `createUser`/the new `signup()`; the very first user ever created — via either method — is always
    bootstrapped to `admin`, so a fresh install can never end up with a non-admin as its only user;
    duplicate-email rejection is now race-safe (catches the database's `UniqueConstraintError`, not just
    an in-process pre-check); a `collection` constructor option lets the adapter target a renamed `users`
    collection. **Breaking:** `login()` and `createUser()` now return
    `AuthActionResult` (`{ ok: true, token, user } | { ok: false, reason }`) instead of
    `{ token, user } | null` — `reason` is one of `invalid-credentials` / `invalid-email` /
    `weak-password` / `email-in-use`, which `handleLogin`/`handleSignup` map to distinct HTTP statuses.
    **`SignedTokenAuthAdapter.login()` is also affected** by the same `AuthActionResult` change (forced
    by the new optional `login?` member on `AuthAdapter` itself) — any consumer calling it directly needs
    the same `{ ok: true/false }` handling.
  - **New `signup(input: PublicSignupInput)`** for public self-service signup — `PublicSignupInput` has
    no `role` field at all, so a client cannot smuggle a role through the server API, not just through a
    UI that hides the field.
  - **New `defineUsersCollection()`** (`@forge-cms/auth`) — the recommended `users` collection shape:
    required+unique `email`, a `role` select defaulting to `viewer` (write-restricted to
    `access: { write: ['admin'] }` — without this a self-service `viewer` could write their own `role` to
    `admin` through the generic collection route), `passwordHash` via the existing `withAuthFields()`, and
    sensible default `access` (any authenticated user reads/updates their own record; only an admin
    creates, updates any record, or deletes). Opinionated, not mandatory — `withAuthFields()` still works
    standalone for a hand-rolled `users` collection.
  - **`@forge-cms/auth` package fix:** `@forge-cms/db` moves from `devDependencies` to `dependencies` — a
    real (not type-only) import of it was added for race-safe duplicate-email handling, and a
    `devDependency` is never installed for a published package's real consumers.
  - **`ExternalAuthAdapter` hardening:** `extractToken` now reuses the shared, cookie-aware parser
    instead of its own weaker regex. A network failure or a `5xx` from the validation service now throws
    (surfaces as `500`) instead of silently returning `null` (which would have looked like an ordinary
    `401`) — same "don't mask an outage as unauthenticated" rule spec 049 applied elsewhere. An explicit
    `4xx` still returns `null`.
  - `@forge-cms/cloudflare`: new `test/workers/human-auth.test.ts` proves `defineUsersCollection()` +
    `UsersCollectionAuthAdapter` against a real local D1 binding — the generated `passwordHash` column
    and unique `email` index actually work, not just against a mock.
  - No behavior change to machine auth (`ApiKeyAuthAdapter`), the typed Local API, or any success-response
    envelope shape. `apps/www`'s existing Bearer/`localStorage` client and all its e2e specs are
    unaffected — the cookie is strictly additive. (`apps/www`'s `login.post.ts`/`me.get.ts` error
    responses move from an ad hoc h3 shape to the standard Forge error envelope as a side effect of
    becoming thin wrappers — harmless in practice, since the client only checks `response.status` there.)
  - @forge-cms/core@0.3.0
  - @forge-cms/db@0.3.0
  - @forge-cms/storage@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [7ec5e67]
  - @forge-cms/core@0.2.0
  - @forge-cms/db@0.2.0
  - @forge-cms/storage@0.2.0

## 0.1.2

### Patch Changes

- 8a31e33: fix: real-Cloudflare-runtime integration testing surfaces and fixes two production-parity bugs (spec 051)
  - **`@forge-cms/cloudflare`** gains a real-local-Cloudflare-Workers-runtime integration suite
    (`pnpm test:cloudflare`, `@cloudflare/vitest-plugin` — Miniflare/workerd, real D1 + R2 bindings, no
    account/credentials/remote resources), kept separate from the existing fast mock-based `pnpm test`.
    It proves — against real bindings, not only the hand-rolled mock — D1 schema sync (incl. idempotent
    repeat calls and the spec-049 shared-`ApiKeyAuthAdapter`-instance coexistence guarantee), compound
    unique indexes, the full nested `and`/`or`/multi-sort/`containsValue` query contract (reusing the
    existing shared contract suites, not duplicating them), the spec-050 empty-OR access-constraint
    deny-all fix, JSON/relation/API-key-scope round-tripping, `ApiKeyAuthAdapter`'s full lifecycle,
    `CompositeAuthAdapter` correctly propagating a real D1 failure instead of downgrading it to a 401,
    one full real-Worker-runtime HTTP request/response path, additive schema evolution, and
    binding-validation error messages against a real Miniflare `env` shape — plus the `StorageAdapter`
    contract and specifics against a real local R2 binding.
  - **Bug fix (`@forge-cms/db`):** real D1's raw unique-constraint error message carries a trailing
    diagnostic suffix (`table.col1, table.col2: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_UNIQUE)`)
    that the D1 test mock never reproduced. `parseSqliteUniqueConstraintMessage` naively split on `.`/`,`
    without stripping it, corrupting the last column's name in a compound-unique conflict — which would
    have leaked that diagnostic text into `UniqueConstraintError.fields` and the public HTTP error
    response's `details`. Fixed, with a new dedicated unit test file, and fed back into the D1 mock so
    this bug class is now caught by the fast unit suite too.
  - **Bug fix (`@forge-cms/runtime`):** deleting an upload-enabled document's underlying storage object
    used to happen only in `handlers.ts` (the HTTP layer) — a direct Local API caller (server code, a
    hook, a seed script) orphaned the object. Moved into `operations.ts`'s `deleteDocument` itself
    (storage deleted only after the database delete succeeds, never on a denied/failed delete,
    best-effort/log-only on cleanup failure); `handlers.ts`'s `handleDelete` dropped its now-duplicate
    copy.
  - **Packaging fix (`@forge-cms/cloudflare`):** `@forge-cms/storage` was missing from `dependencies`
    even though `r2.adapter.ts` imports its types (it only worked via pnpm hoisting) — added. Removed the
    unused `drizzle-orm` devDependency (the adapter hand-builds SQL).

- Updated dependencies [8a31e33]
  - @forge-cms/db@0.1.2
  - @forge-cms/core@0.1.2
  - @forge-cms/storage@0.1.2

## 0.1.1

### Patch Changes

- f88372c: fix: harden auth error semantics, API-key lifecycle, and DB-adapter schema sync (spec 049)
  - **Fixed a severe schema-sync bug**: `InMemoryDatabaseAdapter`, `LibSqlDatabaseAdapter`, and
    `D1DatabaseAdapter` all cleared their internal collection registry on every `syncSchema()` call. When
    `ApiKeyAuthAdapter` shares a `DatabaseAdapter` instance with the main runtime (the documented/tested
    wiring), `ForgeCmsRuntime.syncSchema()` calling `auth.syncSchema?.()` after registering consumer
    collections would wipe them out — breaking every subsequent D1/libSQL operation and silently
    disabling InMemory's unique-constraint enforcement. `syncSchema()` now upserts by slug instead.
  - `CompositeAuthAdapter.requireAuth()` no longer swallows every exception from a child adapter — only
    an expected `ForgeAuthError` falls through to the next strategy; an unexpected error (a DB outage, a
    misconfiguration) propagates instead of becoming a misleading `401`.
  - `@forge-cms/runtime`'s HTTP handlers (`authorize`/`resolveOptionalUser`/`handlePreview`) apply the
    same rule at the boundary that matters most: a non-`ForgeAuthError` from `auth.requireAuth()` now
    surfaces as `500`, not `401` or a silently-anonymous `200`.
  - `AuthAdapter` gains an optional `canHandleToken?(token: string): boolean` — `CompositeAuthAdapter`
    consults it to skip a strategy that obviously doesn't own a token (no DB round-trip, no HMAC verify
    wasted); `ApiKeyAuthAdapter` and the signed-token-based adapters implement it. Fully backward
    compatible — adapters without it are always attempted, exactly as before.
  - `ApiKeyAuthAdapter.createApiKey` now validates input (non-empty `name`, a parseable/future
    `expiresAt`) and normalizes `scopes` (trim, drop empty, dedupe, preserve order). `revokeApiKey` is
    idempotent (preserves the original `revokedAt` rather than sliding it forward). `lastUsedAt` writes
    are throttled (5 min default, `lastUsedAtThrottleMs` option) instead of firing on every request.
  - `_forge_*` is now a reserved collection/global-slug prefix: `defineCollection`/`defineGlobal` reject
    a consumer definition that collides with a Forge-internal system collection like `_forge_api_keys`.
  - No behavior change to human auth, the typed Local API, or any existing adapter contract beyond the
    fixes above.

- d63d93f: feat: nested and/or queries, multi-field sort, findOne, and relation-array membership (spec 050)
  - **Nested boolean queries.** `DatabaseWhere` (`@forge-cms/db`) gains `{ and: [...] }` / `{ or: [...] }`
    groups that nest to arbitrary depth and compose with the existing field operators
    (`eq`/`ne`/`gt`/`gte`/`lt`/`lte`/`in`/`contains`). Existing flat queries (`{ status: 'published' }`)
    are unchanged and remain valid — `and`/`or` are additive, reserved top-level keys.
    `InMemoryDatabaseAdapter` (new `matchesWhere`), `LibSqlDatabaseAdapter` (drizzle `and`/`or`), and
    `D1DatabaseAdapter` (parenthesized parameterized SQL) all implement the same semantics, proven by a
    new shared cross-adapter query contract suite (`runDatabaseAdapterQueryContractTests`,
    `@forge-cms/testing/contracts`).
  - **`findOne()`** on the Local API (`ForgeCmsRuntime`/`operations.ts`, typed and untyped) returns the
    first matching document or `null` instead of throwing — the same access/hooks/drafts/populate
    pipeline as `find()`, with a real database-side `LIMIT 1` (no `count()` call, no fetch-then-slice).
  - **Multi-field sort.** `sort` accepts a field name (unchanged) or `{ field, order }[]` across
    `find`/`findOne` and all three adapters; stable tie-break (first field decides, ties fall through).
  - **Relation-array membership**: a new `containsValue` where-operator, valid only on `relation` fields,
    tests exact-element membership against a `relation({ many: true })` JSON array column —
    `Array.includes` in-process, `EXISTS (SELECT 1 FROM json_each(...) WHERE value = ?)` on libSQL/D1.
  - **Access-rule security, two fixes**: `mergeWhere` (`@forge-cms/runtime/access.ts`) now nests a
    consumer's `where` under the access constraint as `{ and: [accessConstraint, requestedWhere] }`
    instead of a shallow key-overwrite, so a consumer-supplied `or` can never escape row-level access
    control. Separately — and more seriously, caught by review before merge — an access constraint that
    legitimately resolves to `{ or: [] }` (a natural multi-tenant pattern: "this user belongs to zero
    tenants, so no branch of the read rule can ever be true") used to compile to _no SQL condition at all_
    on `LibSqlDatabaseAdapter`/`D1DatabaseAdapter`, returning every row instead of none — a real
    production auth-bypass on the only shipped SQL adapters, invisible on `InMemoryDatabaseAdapter` (which
    already got it right). Both are covered by regression tests, the second one run against a real libSQL
    database, not just InMemory.
  - **Validation, hardened after review**: `find`/`count`/`findOne` share one `validateWhere`/
    `validateSort` gate (`query-validation.ts`) that rejects unknown fields, a genuinely unknown operator
    name (including a typo mixed with a valid operator, e.g. `{ eq: 'a', contians: 'x' }`) while still
    allowing a fully non-operator-shaped object through as a bare equality value (matching a `json` field
    against a literal object — pre-existing, intentional behavior), `containsValue` on a non-relation
    field, and empty `and: []`/`or: []` groups, all as stable `ForgeError`s (400) — no adapter internals
    leak through, and a malformed sort entry (`?sort=[null]`) 400s instead of crashing into a 500.
    `_status` is now a valid sort/filter field on `drafts: true` collections. A `where` object mixing a
    flat key with `and`/`or` at the same level (`{ status: 'x', or: [...] }`) now correctly ANDs both
    instead of the flat key being silently dropped — this affects `matchesWhere` and both SQL builders too,
    not just validation.
  - **HTTP transport**: `?where=<url-encoded JSON>` carries a nested query (size-capped, strictly
    validated, 400 on malformed/oversized/non-object input); `sort=<url-encoded JSON array>` carries a
    multi-field sort. Existing flat `field=value`/`field[op]=value`/`sort=field&order=asc` query strings
    are unchanged.
  - **`@forge-cms/angular`**: `QueryOptions.where`/`sort` accept the same nested/multi-field shapes,
    serialized through the existing shared `buildQueryString` helper (existing flat-query URLs are
    byte-identical); `CmsApiService.findOne()` calls the list endpoint with `limit: 1`, no new server
    route.
  - **Typed Local API**: `TypedWhere` recurses through `and`/`or` keeping field-name narrowing at every
    level; `sort` accepts a typed multi-field list; `findOne` is fully typed.
  - `@forge-cms/core`'s `validateCollectionIdentifiers` now also rejects a field literally named `and`/
    `or` (reserved query keywords), the same way system field names are reserved.

- Updated dependencies [f88372c]
- Updated dependencies [d63d93f]
  - @forge-cms/core@0.1.1
  - @forge-cms/db@0.1.1

## 0.1.0

### Patch Changes

- Updated dependencies [73050f1]
- Updated dependencies [a2c5837]
  - @forge-cms/core@0.1.0
  - @forge-cms/db@0.1.0

## 0.0.2

### Patch Changes

- 18f25f8: feat: add collection-level compound indexes and unique constraints (spec 046)
  - `CollectionDefinition` gains `indexes?: { fields: string[]; unique?: boolean }[]` for constraints
    spanning more than one field (field order is the generated column order). Single-field
    `unique`/`index` on a field keep working unchanged.
  - `defineCollection` validates index definitions (empty `fields`, unknown field, duplicated field,
    duplicate equivalent indexes) and rejects them with a clear message.
  - `@forge-cms/db`'s `resolveCollectionIndexes`/`generateIndexSql` centralize deterministic SQL index
    generation (`idx_<collection>_<field...>`), shared by `D1DatabaseAdapter` and `LibSqlDatabaseAdapter`
    so the two SQLite-backed adapters cannot diverge.
  - `InMemoryDatabaseAdapter` now registers collections on `syncSchema` and enforces the same
    single-field and compound unique-index semantics as D1/libSQL (including SQLite's "NULL is never
    equal to NULL" exemption), closing a real dev/test-vs-production gap.
  - A unique conflict from any adapter surfaces as the same typed error: `@forge-cms/db`'s
    `UniqueConstraintError` at the adapter boundary, translated by `@forge-cms/runtime`'s operations
    layer into its own `UniqueConstraintError` (`ForgeError`, `409`, code `UNIQUE_CONSTRAINT`, carrying
    `collection`/`fields`) — the same HTTP handlers that already map every other `ForgeError` need no
    changes to return `409` for it.
  - `@forge-cms/testing/contracts` gains `runDatabaseAdapterConstraintContractTests`, run from all three
    adapters' test suites (InMemory, real libSQL, and a D1 mock that now enforces unique indexes for
    real) to prove identical behavior across adapters.

- Updated dependencies [18f25f8]
  - @forge-cms/core@0.0.2
  - @forge-cms/db@0.0.2

## 0.1.0

### Minor Changes

- 2b5d6da: Add `count(collection)` to the `DatabaseAdapter` contract so callers can get record counts without fetching every row.
- 83f3b66: Normalize all package versions to 0.1.0 before the first npm publish.

### Patch Changes

- 27c202c: Remove unnecessary `@forge-cms/runtime` dependency from cloudflare package.
- ed933dc: Fix D1 `findMany` filters by coercing boolean/relation values with `toDbValue` before binding them to SQLite parameters.
- Updated dependencies [2b5d6da]
- Updated dependencies [83f3b66]
  - @forge-cms/db@0.1.0
  - @forge-cms/core@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [3029071]
- Updated dependencies [44956ef]
  - @forge-cms/runtime@0.0.1
  - @forge-cms/db@0.0.1
