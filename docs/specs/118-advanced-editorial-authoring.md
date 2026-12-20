# 118 — Advanced editorial authoring (1.10)

- **Status:** in-progress
- **Author:** agent draft
- **Date:** 2026-12-20
- **Branch:** feat/forge-1-10-advanced-authoring
- **Affected packages/apps:** @forge-cms/core, @forge-cms/runtime, @forge-cms/angular, @forge-cms/admin, docs

## Context / Why

V2-04 (Professional Content Management UX) still lacks conditional fields, relation navigation and an
editor-integrated preview. Branched from `main` `3f1ed13` (1.9 implementation and Version Packages #150
merged; **1.9.0 not yet published**, npm `latest` is 1.8.0), so this must not merge before 1.9.0 is published.
Built on existing contracts only: the field description endpoint, the relation picker, and
`runtime.preview()` / `CmsApiService.previewDocument()`.

## Goal

A host can declare that a field is shown only while a sibling has a given value; an editor can open a selected
related document without losing the current form; and an editor can preview unsaved content through the
existing, access-filtered preview endpoint.

## Non-goals

Rich-text overhaul (V2-05), approval workflow (V2-07), page builder, a new preview backend, public preview
URLs, cross-row or cross-group dependencies, arbitrary expressions, automatic clearing of hidden values.

## Design

### Conditional fields (`admin.visibleWhen`)

- Core: `FieldAdminOptions { visibleWhen?: FieldCondition }` on every field's options (`ArrayFieldAdminOptions`
  extends it). `FieldCondition` is data: `{ field, operator: 'eq'|'ne', value }`, `{ field, operator: 'in',
  value: [1–50 scalars] }`, `{ field, operator: 'isSet', value?: boolean }`. No functions, no eval.
- Scope: the referenced field must be a **sibling** in the same collection, group, array row or block, and a
  scalar control (not group/array/blocks/richtext/json/upload, not an internal field). `defineCollection` and
  `defineGlobal` throw on a malformed shape, unknown operator, bad value, unknown sibling, self-reference or
  cycle.
- Semantics (`evaluateFieldCondition`, pure, non-recursive): reads the sibling's *current* value whether or not
  that sibling is itself visible. A missing dependency is "unset". `eq null` = unset (absent, `null`, `''`);
  `ne` is the exact negation of `eq`; `isSet` is false for absent/`null`/`''`/`[]` and true for `0` and
  `false`. Strict equality, no coercion. A malformed condition that reaches the client is treated as visible.
- **Persistence:** presentation only. A hidden field keeps its value, is submitted, and is validated, hooked
  and access-checked by the server exactly as before. A server error on a hidden field (or inside it) is shown
  as an alert naming the field and telling the editor to change the controlling field, so a blocked save is
  never silent.
- Transport: `visibleWhen` is carried in the field description (`FieldDescription`/`FieldMeta`). It contains
  only the author's constants and a sibling name — never stored data. It is not authorization.

### Relation navigation

- Each selected chip gets an **Open** link (`target=_blank`, `rel=noopener noreferrer`) to
  `<mount>/collections/<collection>/<id>`, where `<mount>` is learnt from the live router URL
  (`…/collections/<slug>`), so a custom `basePath` or locale prefix is honoured. New tab, so the editor's
  unsaved form is never touched; the target page is guarded by the server's own access checks.
- No link when the content routes are not mounted, the target collection is not in the user's schema listing,
  or the id was not returned.
- Label resolution stays one batched `id in [...]` request, now capped at 50 ids. An id missing from a
  *successful* lookup is labelled "Unavailable document" (deleted or not readable — indistinguishable by
  design). A *failed* lookup marks nothing.

### Editor preview

- Opt-in: `forgeAdminContentRoutes({ preview: true | { renderers } })` provides `FORGE_ADMIN_PREVIEW`. Absent,
  there is no button and no request. Shown only to a user who may write.
- The Preview action snapshots `form.currentPayload()` (the values a save would send) and POSTs to the existing
  create/update preview endpoint with `depth=1`. It never changes the form, revision, dirty flag or draft
  status, and stores nothing in browser storage.
- Latest request wins: Refresh aborts the in-flight request (`AbortSignal`) and a late answer from an older
  one is ignored; closing or destroying the editor aborts. Requests happen only on Open/Refresh (no
  per-keystroke traffic, nothing during hydration).
- Built-in view walks the **schema** and shows only fields the response carries, so a field removed by the
  server's field access never appears; values are interpolated text (rich text flattened to plain text), never
  `innerHTML`; bounded to 500 rows and depth 6.
- Host renderer: a standalone component with `document` and `collection` signal inputs, registered per
  collection slug, rendered via `NgComponentOutlet`. This previews **ForgeCMS data**, not a pixel-perfect
  website, and never creates a public URL.
- History and Preview dialogs are `@defer (on immediate)` blocks, i.e. separate chunks.

### Messages

English and Spanish keys for hidden-field errors, relation actions and the preview.

## Acceptance criteria

1. Schemas without `admin` behave exactly as before (tested).
2. Invalid conditions fail at definition time; evaluation is deterministic and bounded.
3. Hidden values are retained and submitted; hidden-field server errors are explained.
4. Relation Open honours a custom mount path and never offers a link it cannot justify.
5. Preview uses unsaved values, writes nothing, is latest-wins and abortable, and shows no field the server removed.
6. `pnpm check:api` shows only additions; en/es catalogues have identical keys.

## Implementation plan

- [x] core: field-conditions, validation at define time, tests
- [x] runtime describe + angular types
- [x] admin: conditional rendering, relation Open, preview dialog, routes option, i18n, tests
- [ ] full gate, API baseline, docs, performance measurement
- [ ] Real-browser journeys (Media/API keys/Settings), packed consumers, Estética PM, axe/screenshots — **not done**

## Outcome

_Filled in at close-out; see docs/STATE.md._
