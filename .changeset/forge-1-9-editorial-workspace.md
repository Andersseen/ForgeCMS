---
'@forge-cms/runtime': minor
'@forge-cms/angular': minor
'@forge-cms/admin': minor
'@forge-cms/testing': minor
---

Professional editorial workspace and recovery (spec 117). Additive. Admin: URL-addressable list state (`q`, `status`, `sort`, `page`, repeated `f=field:op:value`, validated against the schema and bounded), schema-aware server-side filters (only operators every adapter implements identically), opt-in host columns through `forgeAdminContentRoutes({ lists })` plus a browser-local column chooser, browser-local saved views, bounded permission-aware bulk publish/unpublish with per-document results and the existing `expectedUpdatedAt` guard, and document history with field-aware comparison and a confirmed, revision-guarded restore (`ForgeDocumentHistoryComponent`, `diffVersions`). Angular: `CmsApiService.listDocumentVersions/getDocumentVersion/restoreDocumentVersion`, `ForgeDocumentVersion`. Runtime: `restoreVersion` and the restore route accept the optional `Forge-Expected-Updated-At` precondition (a stale restore is refused with 409 and writes nothing); collection descriptions report `versions: true`; and, with access enforced, a `where`/`sort` on a field the caller may not read is now refused with `INVALID_QUERY` instead of acting as an oracle for hidden values (trusted Local API calls are unchanged). Testing: `runEditorialQueryContractTests` / `editorialQueryCollection` in `@forge-cms/testing/contracts`. Nothing changes for a host that does not opt in, except the query-oracle refusal.
