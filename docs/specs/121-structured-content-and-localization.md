# 121 — Structured content, localization and exact decimals (1.12)

- **Status:** implemented (unpublished)
- **Author:** agent draft (implementation instructed by the maintainer's 1.12 brief, which counts as approval)
- **Date:** 2026-12-23
- **Branch:** feat/forge-1-12-structured-content-localization
- **Affected packages/apps:** @forge-cms/core, db, runtime, angular, admin, testing, cloudflare (tests), agent (docs), apps/tiny-project (tests), apps/www (docs), scripts

## Context / Why

V2-06 is Next. Three gaps make ordinary structured content need casts or workarounds: a `blocks` row is
`Record<string, unknown>`; `localized` works only on top-level `text`/`textarea` (spec 066), so the 1.11 rich-text
editor cannot hold translations and an SEO group cannot be translated; and a price is either a binary float or
unvalidated text. Branched from `main` `b667e00` (1.11.1, published).

## Goal

Literal block definitions give a discriminated union; a top-level `richtext` and the `text`/`textarea` leaves of a
`group` can be localized without losing translations; a `decimal` field stores exact amounts. No migration, no change to
any existing stored value, no change to the REST envelope.

## Non-goals

- Localization inside `array`/`blocks` (see "Refused" below), localized rich text inside a group, nested relations, querying inside composites.
- Numeric ordering of decimals, currency conversion, arithmetic, date/timezone modeling.
- A page builder, a second editor, a second localization system, V2-07.

## Design / API

### Types (core and angular)

```ts
type UnknownBlock = { blockType: UnknownBlockType; [field: string]: unknown }; // opaque unit type: no literal equals it
type BlockRow<TBlock>;        // { blockType: 'hero'; title: string; subtitle?: string | null }
function isBlock<TBlock>(block: TBlock, row: unknown): row is BlockRow<TBlock>; // validates against the definition
```

- A read of a literal `blocks` field is `(BlockRow<…> | UnknownBlock)[]`. ForgeCMS returns stored rows unvalidated, so a
  block type removed from the schema can still arrive. `UnknownBlock` says so without spoiling narrowing: comparing
  `blockType` with a literal eliminates it, and it is what is left in a `default:` branch.
- A write takes the known rows (required fields required) or an `UnknownBlock` read from storage, so read → edit → write
  compiles; the server still refuses an unknown block type. A misspelled literal slug does not compile.
- One nonliteral slug makes the whole field `BlockValue[]` / `ForgeBlockRow[]`, as before.
- `CollectionData` reads a literal `select` as its options; Local API inputs keep `string`.
- Existing imprecision kept on purpose: `CollectionData` shows optional top-level fields as present and top-level
  localized text as `string`. Making them honest would break compiling 1.x consumers; 2.0 candidate.
- New localized shapes were refused before, so they are honest from the start: `T | Record<string, T>` in core, by
  requested locale in angular.

### Localization

- Localizable: top-level `text`, `textarea`, `richtext`; `text`/`textarea` inside a `group`, at any group depth.
- Storage: a locale map at the leaf's own path. The group stays one JSON column.
- Read with `locale`: every localized leaf resolves with the existing fallback; without it, maps.
- Write with `locale` to a group that holds localized leaves **merges**: omitted siblings and other locales are kept. A
  write without `locale` replaces the group, as every composite write does. Groups without localized leaves are unchanged.
- `null` in a locale write removes that translation (it was a `400`).
- Such a write is derived from the stored row, so it commits only against that row (spec 067's compare-and-set).
- Field access is judged on the submitted body; a value sent back exactly as a locale read returned it is an echo, not a write.
- **Refused at startup:** localized leaves inside `array`/`blocks`. Rows have no stored identity; a translation is written
  against the row read in another language, and after a reorder or removal it would be merged into the wrong row. Needs a
  persisted row id (acceptance item recorded in V2-06).

### Decimals

```ts
defineField.decimal({ scale: 2, precision?: 38, min?: '0', max?: '9999.99', currency?: 'EUR' })
```

- Value: a string, `-?(0|[1-9]\d*)(\.\d+)?`, at most `scale` fraction digits and `precision` digits in all. Stored with
  exactly `scale` fraction digits (`19.9` → `19.90`), `-0` as `0`. Never rounded, never a JS number: a number is refused.
- `TEXT` on SQL. `currency` is metadata only.
- Queries: `eq`, `ne`, `in` on canonical strings and `null`. Ordering operators, `contains` and `sort` are a `400`: they
  would compare text.
- A changed `scale` is reported as a manual migration.

### Definition-time refusals

`defineCollection`/`defineGlobal` refuse, with the field path: incoherent decimal options, two blocks with one slug in a
field, and a block field named `blockType`.

## Acceptance criteria

- [x] `block.blockType === 'hero'` narrows; `block.images` there, an unknown slug and a missing required field do not compile.
- [x] Writing one locale of a rich text or group leaf keeps every other locale and sibling, on InMemory, libSQL and D1.
- [x] Two simultaneous locale writes: one commits, the other is a `409`.
- [x] A decimal round-trips exactly (38 digits) on all three adapters and through REST; a number, exponent, comma or extra digit is a `400`.
- [x] Localized fields in arrays/blocks still refuse startup, naming the path.
- [x] Existing suites, API baseline (additions only) and frozen budgets hold; packed consumers compile on Angular 21 and 22.
- [x] Estética PM compiles, builds and passes its tests unchanged with the packed candidate.

## Test plan

Type fixtures in core and angular; unit suites per package; one shared contract (`runStructuredContentContractTests`) on
InMemory, libSQL and D1 in workerd; browser journeys in tiny-project; packed consumers; the full gate list of the brief.

Packed fixtures: `scripts/registry/fixtures/structured/structured.ts` (server-only, InMemory and a reopened libSQL file),
`scripts/ssr-consumer/structured.mjs` (production build, durable profiles), the Analog 3 consumer (workerd and D1) and the
Angular matrix (strict templates narrow a block with `@switch`).

## Outcome

Implemented as designed, plus one addition found while writing the packed fixture: `documentResource` takes a `locale`, as
`collectionResource` already did. Two assertions that encoded the old refusals changed deliberately: the global-lifecycle
message and the demo's list of unsupported localized shapes. Gate results are in the pull request.

## Open limits

- V2-06 is not complete. Remaining: relations in composites (needs an indexed reference table written atomically with the
  document), localization in `array`/`blocks` (needs a persisted row id), date-only and timezone modeling, portable
  structured querying, numeric ordering of decimals.
- `minLength`/`maxLength` are not applied to localized values, and the schema plan does not report changes inside composites.
- Local workerd D1 is an emulator; nothing was run against hosted Cloudflare.
