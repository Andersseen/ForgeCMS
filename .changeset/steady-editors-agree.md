---
'@forge-cms/runtime': minor
'@forge-cms/angular': minor
'@forge-cms/admin': minor
---

Stale-edit protection reaches REST, the Angular client and the official admin (spec 111). All of it is
optional and additive: an update that names no revision behaves exactly as before.

- **`@forge-cms/runtime`**: `PUT /:collection/:id` accepts the `Forge-Expected-Updated-At` request header
  (`EXPECTED_UPDATED_AT_HEADER`) carrying the document's `updated_at` as it was read. It is forwarded to the
  existing atomic `update({ expectedUpdatedAt })`; a stale revision is `409 CONCURRENT_MODIFICATION` with
  nothing written. An empty, repeated or malformed header is `400 INVALID_INPUT`, never an unconditional
  write. Cross-origin browser clients must allow the header in their CORS configuration.
- **`@forge-cms/angular`**: `updateDocument(…, { expectedUpdatedAt })` and
  `setDocumentStatus(…, { expectedUpdatedAt })` send it (as a header, never in the URL), including during
  SSR. New `isRevisionConflict(error)`, `ForgeUpdateOptions`, `ForgeUpdatePrecondition`.
- **`@forge-cms/admin`**: the document editor saves against the revision it opened. A refused save keeps
  every typed value, says so with alert semantics and offers "Reload latest version", which asks before
  discarding unsaved changes. The list's publish/unpublish toggle is conditional on the listed row.
  `ForgeCollectionFormComponent` gains the `conflict` input and `reload` output.
