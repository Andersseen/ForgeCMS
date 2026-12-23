# 126 — Keep a draft beside the published version

- **Status:** draft (design only, for 2.0; nothing here is implemented)
- **Author:** agent draft, from the maintainer's 1.12 audit prompt (block 5)
- **Date:** 2026-12-23
- **Branch:** design in `claude/forge-2-0-draft-beside-published-spec`; no implementation branch
- **Affected packages/apps:** `@forge-cms/core`, `runtime`, `angular`, `admin`, `testing`, `agent` (docs), `apps/upgrade-rehearsal`; no change to the `DatabaseAdapter` contract

## Context / Why

A document has one stored row and `_status` is a column of it (spec 017). While it is `published`, that row is what visitors read, so **every save is live at once**. An editor who wants to rewrite a published page over two days has three bad options: publish half-finished
text, unpublish and take the page down, or copy the page to another document and lose its id, its slug and the relations that point to it. `versions: true` does not help: it keeps the state before each save, not a future one.

Payload, Strapi and Sanity all let a published document have pending changes. It is the largest editorial gap found in the 1.12 audit, and it belongs to V2-07.

## Goal

An editor changes a published document over several saves while visitors keep seeing the published version, and then publishes all of it at once or discards it.

## Non-goals

- Several parallel drafts of one document, branches or releases that publish many documents together.
- Scheduled publication, review states and approvals (rest of V2-07). This design must not block them.
- Editor autosave. A draft that is not public is what makes it safe; it gets its own spec.
- Drafts for globals (they have no `_status` today). See Open questions.
- Searching or sorting a list by the content of pending changes.

## Design

### Vocabulary

| State                          | Main row    | Draft row | A visitor sees | An editor sees                 |
| ------------------------------ | ----------- | --------- | -------------- | ------------------------------ |
| Never published                | `draft`     | none      | nothing        | the row                        |
| Published                      | `published` | none      | the row        | the row                        |
| Published with pending changes | `published` | present   | the row        | the draft, and that it differs |

`_status` keeps its two values and its meaning: "is this document public?". "Has pending changes" is a separate fact, never a third status, because existing `where: { _status: 'published' }` queries must stay correct.

### Data model

One new system table per `drafts: true` collection, `_drafts_<slug>`, with **at most one row per document**:

| Column                     | Meaning                                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `id`                       | The document's id. The primary key is what guarantees "at most one"                                              |
| `data`                     | JSON: every declared field, the same content a version snapshot holds (spec 062), plus `_storageKey` for uploads |
| `baseUpdatedAt`            | `updated_at` of the published row the draft started from; tells whether the public version changed underneath    |
| `updatedBy`                | User id of the last save                                                                                         |
| `created_at`, `updated_at` | As in every table; `updated_at` is the draft's own revision                                                      |

The main table does not change. **Public reads do not touch the new table**, so they cost the same and cannot leak a draft through a forgotten filter. That property decided the design:

| Alternative                                            | Why not                                                                                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Latest version is the draft (Payload's model)          | Needs `versions: true`, makes retention delete live work, and turns "which snapshot is current?" into a rule every reader must know. History today is a log only   |
| A second row in the main table with a `draftOf` column | Breaks `unique` fields, relation counts and `count`, and every query that forgets the filter leaks                                                                 |
| A typed mirror table (one column per field)            | Lets a list filter by draft content, at the price of planning and migrating every schema change twice. JSON reuses the snapshot code that already copes with drift |
| A JSON column in the main table                        | Every public read loads it, and one missing projection publishes it                                                                                                |

### Local API

```ts
// Reads. Without `draft`, exactly today's behaviour.
runtime.findByID({ collection, id, draft: true, user, overrideAccess: false });
// → the draft merged over the row when there is one, else the row; `_draft` tells which:
//   { ...document, _draft: { updatedAt, updatedBy, baseUpdatedAt, outdated } | null }

// Writes.
runtime.saveDraft({ collection, id, data, expectedDraftUpdatedAt?, user, overrideAccess });
runtime.publish({ collection, id, data?, expectedDraftUpdatedAt?, expectedUpdatedAt?, user, overrideAccess });
runtime.discardDraft({ collection, id, expectedDraftUpdatedAt?, user, overrideAccess });
runtime.unpublish({ collection, id, user, overrideAccess }); // keeps pending changes
```

- `saveDraft` on a never-published document updates its row, as today: a second copy would add nothing.
- `publish` writes the draft over the row, deletes the draft and, with `versions`, adds one snapshot, in **one** `atomicWrite`. On a never-published document it sets `_status`.
- `update()` keeps writing the row, so imports, hooks and scripts behave as in 1.x. If the document has a draft, the draft stays and becomes `outdated`.
- `find({ draft: true })` returns published rows with `_draft` metadata only, read with one bounded query for the ids of the page. It does not merge content, so a list is never sorted by one value while it shows another.

### Validation and hooks

- A draft may be incomplete: `saveDraft` checks types and unknown fields, not `required`. `publish` runs the full validation of today's `update`, including `unique`. A slug taken meanwhile is a `409` at publication; `saveDraft` checks it too and reports it as a **warning** in its result.
- `beforeChange`/`afterChange` run on `publish` only, because hosts use them to rebuild sites, send mail or purge caches. New optional `beforeDraftSave`/`afterDraftSave` cover the rest.
- The transition is visible to hooks as `operation: 'publish'`, with the previous public document.

### Relations and files

- `restrict` on delete also counts references held by drafts. Their data is JSON, so the relation fields of drafts are indexed in `_forge_draft_refs` (`collection`, `documentId`, `target`, `targetId`), written in the same batch. Without it, publishing would fail on a target deleted
  days earlier. `set-null` and `cascade` do not touch drafts: publication reports the missing target.
- Replacing the file of a published upload in a draft writes a **new** object. The old one is deleted only after `publish`; the new one after `discardDraft`. Both go through storage intents (spec 067).
- `GET /media/<key>` serves a draft's file only to a caller who may read the draft.
- Deleting a document deletes its draft in the same batch.

### Localization

A draft holds every locale. `saveDraft({ locale })` merges one locale, as `update` does. Publishing one locale only is not included.

### HTTP

| Request                     | Effect                                                 |
| --------------------------- | ------------------------------------------------------ |
| `GET /v1/:c/:id?draft=true` | The draft view, `{ data }` with `_draft`               |
| `GET /v1/:c?draft=true`     | The list with `_draft` metadata                        |
| `PUT /v1/:c/:id?draft=true` | `saveDraft`; `200 { data, warnings? }`                 |
| `POST /v1/:c/:id/publish`   | `publish`; an optional body is saved first, atomically |
| `POST /v1/:c/:id/unpublish` | `unpublish`                                            |
| `DELETE /v1/:c/:id/draft`   | `discardDraft`; `204`, also when there was none        |

The envelope does not change. `Forge-Expected-Updated-At` guards the public row, as today; `Forge-Expected-Draft-Updated-At` guards the draft. A mismatch is the existing `409`. A bare `PUT` still changes the live document. Draft responses are `cache-control: private, no-store`.
`createForgeRouter` mounts these routes for `drafts: true` collections; they need the same write roles as `PUT`.

### Permissions

| Action                             | Rule                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Read a draft, or that there is one | `access.update` on the document, the rule version history already uses. Otherwise `_draft` is absent, not `null` |
| Save, discard                      | `access.update`                                                                                                  |
| Publish, unpublish                 | **New** `access.publish`; falls back to `access.update` when it is not set                                       |
| Field `read`/`write` rules         | Apply to drafts as to rows. `publish` needs `write` only for the fields the same call changes                    |

`access.publish` lets a contributor write and an editor publish. For that to be true, once it is set it also governs a bare `PUT` on a published document and any write of `_status: 'published'`; otherwise a contributor could go around it. A read constraint (`where`) is checked against
the row **and** the draft, so a draft moved to another tenant is not readable by the first.

API keys need nothing new: a key is a user with role `machine` and scopes the host defines, so the host's `access.publish` rule decides, with `hasScope` if it wants a separate scope.

### Admin

- The editor opens the draft when there is one, with "Published · unpublished changes" and who saved them, when.
- For a published document the main action becomes **Publish changes**, beside **Save draft** and, in a menu, **Discard changes** and **Unpublish**. Without publish permission only Save draft shows.
- A "Compare with published" view reuses the history comparison. If the public version changed underneath (`outdated`), the editor says so before publishing.
- The list shows a badge for pending changes and filters by it. Bulk publish publishes drafts; the 50-document limit stays.
- History marks which snapshot was published. Restoring a version fills **the draft**, not the live page.
- Preview renders the draft through the existing endpoint. English and Spanish texts; keyboard and axe checks as in the current editor.

### Migration from 1.x

1. `syncSchema()` creates `_drafts_<slug>` and `_forge_draft_refs`. It is additive: no reviewed migration, no data conversion, and no document changes state.
2. **Behaviour change, the reason for a major version:** in the admin, saving a published document no longer changes the site. The 2.0 notes open with it, and the first save shows a one-time explanation.
3. Applications that call `updateDocument`/`PUT` keep today's result. Custom admin screens keep publishing at once until they call `saveDraft`.
4. Adapters need no new method: `atomicWrite` with `updateIf` and `assertCount` is enough. The contract suite gains the draft journey.
5. **Going back to 1.x:** the public site is intact, because the main table never held drafts. Pending changes are invisible until 2.0 returns, and a document deleted in between leaves an orphan draft, which `syncSchema()` cleans.
6. Backup and restore must include both tables; `BACKUP-RESTORE.md` and the upgrade rehearsal cover it.

## Implementation plan

- [ ] Table, draft references, `saveDraft`/`publish`/`discardDraft`/`unpublish` in `operations.ts`; contract suite on InMemory, libSQL and D1
- [ ] Access (`access.publish`), field rules
- [ ] HTTP handlers, router, REFERENCE and REST guide
- [ ] Angular client methods and resources
- [ ] Admin editor, list, comparison and history
- [ ] Uploads and storage intents; relation integrity
- [ ] Upgrade rehearsal from a 1.x fixture, migration guide

Each line is a pull request that leaves `main` releasable; the admin switches over last.

## Test plan

- Contract: save three times, public read unchanged, publish, public read changed, draft gone; two editors saving the same draft; publish against a changed public version; a failure in the middle of the batch changes nothing.
- Leaks: a suite that writes a marker string in a draft and asserts that it is absent from every anonymous read: list, item, population, search, version history, file route, preview without permission and SSR output.
- Permissions: contributor, editor, admin, API key and anonymous against every action, also through a bare `PUT`.
- Upgrade: a 1.x database opens, no document changes state, and it opens again with 1.x afterwards.
- Browser: the two-day edit journey, in both languages.

## Acceptance criteria

1. Visitors get byte-identical responses before and after any number of draft saves.
2. Publishing is atomic: no reader sees part of it, and a failure leaves the draft intact.
3. Without `draft`, every 1.x Local API and HTTP call returns what it returned in 1.x.
4. No anonymous response contains draft content (the leak suite).
5. A public list issues the same number of database calls as in 1.x.
6. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green.

## Open questions

For the maintainer. The design assumes the first option of each.

1. **Is it on for every `drafts: true` collection, or opt-in?** On in 2.0 (one behaviour to document), or `drafts: { besidePublished: true }`, which could ship in a 1.x minor and become the default later.
2. **Do hooks run on draft saves?** Only the new ones, or `beforeChange` as well with an `operation` to tell them apart.
3. **Is `access.publish` part of this, or of the review workflow?** Here, because adding it later would change who can publish; or later, to make this smaller.
4. **Globals?** Later, with the same table design, or in the same release: a site's home page is often a global.

## Outcome
