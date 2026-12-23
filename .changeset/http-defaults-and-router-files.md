---
'@forge-cms/runtime': minor
'@forge-cms/db': patch
'@forge-cms/testing': minor
'@forge-cms/angular': patch
---

**Behaviour change over HTTP: a list without `limit` now returns the first 50 documents.** It used to return the whole collection, to anonymous visitors too, although the reference documented 50. The version history follows the same rule. If a client relied on getting everything, pass `limit` (up to 500) and follow `meta.hasNextPage` with `offset`. The Local API is unchanged: server code that omits `limit` still reads everything.

- `limit=0` means "no documents, only the total" on every adapter. `InMemoryDatabaseAdapter` read it as "no limit", so development and production answered differently. The adapter contract suite checks it; a custom adapter that treats `0` as "no limit" now fails that suite.
- `createForgeRouter` / `createForgeHandler` take `upload` (the limits `handleCreate` already had). Without it uploads stay unlimited, so set `upload: UPLOAD_PRESETS.conservative`.
- `createForgeRouter` / `createForgeHandler` serve uploaded files at `{base}/media/<key>`, the URL an upload answers, with the owning document's read access. Before, that URL was a `404` unless you added a route. `files: false` turns it off.
- `_storageKey`, the internal name of a stored object, is no longer in any response or in Local API reads with `overrideAccess: false`. Trusted server code still sees it.
