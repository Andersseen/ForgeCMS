# 117 — Professional editorial workspace and recovery (1.9)

- **Status:** in-progress
- **Author:** agent draft
- **Date:** 2026-12-19
- **Branch:** feat/forge-1-9-editorial-workspace
- **Affected packages/apps:** @forge-cms/runtime, @forge-cms/angular, @forge-cms/admin, @forge-cms/testing, apps/www, docs

## Context / Why

V2-04 (Professional Content Management UX): an editor of a substantial collection could search one field,
filter by draft status, sort one column, and see at most six fixed columns; list state was lost on
navigation; publishing was one document at a time; and although the runtime has document versions
(`listVersions`/`getVersion`/`restoreVersion`) the reusable admin had no history, comparison or recovery.
Everything below is built on what already exists — the `where` query language, `expectedUpdatedAt`, the
version endpoints — with no new storage, auth or query engine. Branched from `main` `c057fa4` (1.8
implementation merged; **1.8.0 not yet published**, Version Packages PR open), so this must not merge before
1.8.0 is published.

## Goal

An editor can choose columns, filter server-side with schema-aware operators, share/restore the exact list
view from the URL, keep browser-local saved views, publish/unpublish a bounded selection with honest
per-document results, and review, compare and (guarded) restore document history — all permission-aware,
accessible and in English and Spanish.

## Non-goals

Page builder, new database/auth, shared/server-persisted views, bulk delete (no recovery story in this
architecture), conditional fields, relation navigation, live preview in the editor, enterprise approval
workflow, semantic rich-text diff, per-field history authorship beyond the stored `createdBy` id.

## Design

### Runtime / client (additive)

- `restoreVersion({ …, expectedUpdatedAt? })` and the `POST …/versions/:id/restore` handler accept the
  existing `Forge-Expected-Updated-At` header. It reuses `update()`'s atomic compare-and-set, so a restore of
  a document changed since it was loaded throws `ConcurrentModificationError` (409) and writes neither the
  document nor a version. Without it behaviour is unchanged (unconditional).
- **Security fix (query oracle):** with access enforced (`overrideAccess: false`) a `where`/`sort` naming a
  field whose `access.read` the caller fails (a role list) — or a predicate rule, which needs a document a
  query does not have — is refused with `INVALID_QUERY` (400). Before, `?where=secret[contains]=a` answered
  "which rows match" for a field hidden from the response. Trusted Local API calls are unaffected.
- `describeCollection` adds `versions: true` when enabled (so the admin only offers history where it exists).
- `CmsApiService.listDocumentVersions / getDocumentVersion / restoreDocumentVersion`, `ForgeDocumentVersion`.

### Admin

- **URL list state** (`list-state.ts`): `q`, `status`, `sort` (`-field` = desc), `page`, repeated
  `f=<field>:<op>:<value>`. The workspace reads the URL (validated against the collection's schema: unknown
  fields/operators/values, `page` ≤ 100 000, ≤ 8 filters, values ≤ 200 chars, search ≤ 200 chars are dropped) and
  every change is a router navigation (`queryParamsHandling: 'merge'`, search uses `replaceUrl`). Serialization
  is deterministic (defaults omitted, filters ordered). Opening/closing a document preserves the query. The list
  request waits for the collection's own schema.
- **Filters** (`list-filters.ts`): only operators every adapter implements identically — `contains`/`eq` (text,
  slug, email), `eq/gt/gte/lt/lte` (number, date), `eq` (boolean, select). Date-time fields omit `eq`. `ne`, `in`,
  rich text, composite, relation/upload and localized fields are not offered (`ne` differs between adapters for
  unset values). Date values are sent as the stored UTC instant. All predicates plus the search are one
  `and` group evaluated by the server before pagination.
- **Columns:** `forgeAdminContentRoutes({ lists: { [slug]: { columns, defaultSort } } })` (opt-in; `columns`
  entries are field names or `{ field, label?, width? }`; unknown names are skipped; an empty result falls back
  to the default table). The editor's column chooser is a browser-local preference that can only select among
  the offered columns. It is a display choice, never a permission: the server never sends unreadable values.
  The schema-level `admin.defaultColumns` stays an unused hint (honouring it would silently change existing
  hosts).
- **Saved views** (`saved-views.ts`): browser `localStorage` only, key `forge-cms:views:v1:<userId>:<collection>`,
  versioned JSON of list configuration (no documents, no ids, no credentials), ≤ 20 views, names ≤ 60 chars, every
  stored filter re-validated against the live schema, malformed storage ⇒ empty. Loaded after hydration (SSR-safe).
  The UI says plainly that views are not shared or synced. No backend preference store exists, so none was added.
- **Bulk publish/unpublish** (`bulk-actions.ts`): checkboxes only for a writer on a `drafts` collection;
  select-all = the visible page; ≤ 50 ids, concurrency 4; only selected rows that would change status; explicit
  confirmation that states each document is changed on its own; one `setDocumentStatus` per document with the
  row's `updated_at` as `expectedUpdatedAt` (so auth, access, row policy, validation and stale-revision checks
  apply per document, never a batch endpoint); outcomes ok / conflict / forbidden / failed / cancelled summarised
  with titles; Stop cancels items not yet started; Retry covers failed and cancelled (a conflict needs the
  refreshed list). Selection clears when the view changes and is reconciled with the page.
- **History** (`document-history.component.ts`, `version-diff.ts`): History button on an existing document of a
  `versions` collection; lists real metadata (number, time, `createdBy` id when stored, label, autosave); 404 from
  an unmounted route says "not available". Comparison: a version vs the current document or vs another version;
  deterministic, key-order-independent field-aware diff (text, number, boolean, date, select, arrays, groups,
  relation/upload ids); rich text as plain text (no semantic diff, labelled); stored markup is only ever text;
  fields the schema dropped are kept and flagged; unchanged fields collapsed.
- **Restore:** confirmation naming the version; conditional on the revision the editor loaded; on success the
  form reloads if clean, or — if the editor has unsaved edits — is kept as typed but marked stale (the existing
  "reload latest" prompt), so a later save cannot silently overwrite the restore.

### Messages

~100 new `AdminMessages` keys, English and Spanish.

## Implementation plan

- [x] runtime restore guard + handler header + query-oracle fix + describe `versions`
- [x] angular client methods/types
- [x] admin: list state, filters, columns, saved views, bulk, history/diff, messages, route option
- [x] tests: unit (state, filters, views, bulk, diff), rendered (workspace, history), runtime, contract on
      InMemory/libSQL/D1, Playwright (Chromium + Firefox)
- [x] apps/www: version routes + `versions: true` on demo `posts`; e2e `editorial-workspace.spec.ts`
- [x] API baseline, changeset, docs, STATE, roadmap
- [ ] Packed-tarball consumer qualification of this change (see Outcome)
- [ ] V2-03 browser/consumer certification (see Outcome) — **not done**
- [x] axe (WCAG 2 A/AA, 2.1 A/AA) on the new panels, both themes, and a no-overflow check at 390/768/1440/1920 (Chromium)
- [ ] Screenshots, WebKit, human screen-reader testing — **not done**
- [ ] Re-reconcile after 1.8.0 is published

## Acceptance criteria

1. Existing collections render exactly as before without config; `lists` is opt-in.
2. Filters are applied by the server before pagination with correct `totalDocs`, past the first 100 rows and
   first page, identically on InMemory, libSQL and D1; unsupported operators are never offered or sent.
3. List state round-trips through the URL; hostile/stale URLs degrade to defaults; no secrets in the URL.
4. Saved views never store documents or credentials and survive malformed storage.
5. Bulk actions never act on unselected rows, never exceed bounds, report partial failure per document and
   never overwrite a document edited after the list loaded.
6. A stale restore is refused and writes nothing; two racing recoveries: exactly one wins; history stays gapless.
7. A caller cannot filter or sort by a field they cannot read.
8. English and Spanish catalogues have identical keys; `pnpm check:api` shows only additions.

## Outcome

_Filled in at close-out; see docs/STATE.md._

## Performance budgets (spec 089 re-baseline)

CI run 50512765404 measured the admin consumer after the editorial workspace landed: total JS 929,709 B
(was 851,339), gzip 256,574 B (was 235,505), list route chunk 297,838 B (was 221,097) and 71,013 B gzip
(was 53,622). The initial load did not grow (623,364 B against a 641,000 B budget): the new code ships in
the lazily loaded list route. The four hard budgets were re-baselined per spec 089 (new baseline +5%,
rounded up to the next 1,000 B) in `scripts/quality/performance-budgets.json`, each with its rationale.
Splitting the history dialog into its own deferred chunk is a possible later reduction and was not measured.
