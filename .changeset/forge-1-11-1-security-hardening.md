---
'@forge-cms/core': patch
'@forge-cms/db': patch
'@forge-cms/auth': patch
'@forge-cms/runtime': patch
'@forge-cms/cloudflare': patch
'@forge-cms/admin': patch
'@forge-cms/testing': patch
---

Security and reliability fixes (spec 120). No data migration. Upgrade all `@forge-cms/*` packages together.

**Access control.** Field `access` rules now apply at every depth: fields inside `group`, `array` and `blocks` are filtered from every read (REST, Local API with `overrideAccess: false`, populated relations, versions, globals) and refused on write with `403`; before, only top-level rules were enforced. A partial save that omits a protected nested value keeps it. Version history no longer follows from being able to read the document: the read rule is applied to each version, and on a `drafts: true` collection unpublished versions need update access (or a write role when the collection has no `access.update`). A query returned by `access.create` is enforced on the final document, after defaults and hooks (`403`, nothing written); before, it was ignored. With `createForgeRouter`, configuring `routes.bootstrap` keeps public signup closed until the first administrator exists; before, the first public signup became administrator without the installation secret. `handleSignup` takes the same option as `requireInitialized`, backed by the optional `AuthAdapter.hasUsers()`.

**Queries.** Filters mean the same on InMemory, libSQL and D1: `null` matches missing values, `ne` is the exact opposite of `eq` (so it now includes documents without a value on libSQL and D1), `contains` is literal text (`%` and `_` are no longer wildcards, and D1's 50-byte pattern limit no longer applies). Unknown operators, `in` without a list, values of the wrong type and inherited names such as `constructor` are answered with a typed `400`; before, some were a `500` and some matched nothing.

**Admin.** Localized titles, cells, relation labels and pickers show a translation (the admin's language, then the collection's default, then any) instead of `[object Object]` or an id. The Analytics link is shown to administrators only, like its endpoint.

**What may need your attention:** callers that relied on writing a protected nested field, on creating documents outside their own `access.create` query, on non-editors reading draft versions, on the first public signup becoming administrator while `routes.bootstrap` is configured, or on `%`/`_` as wildcards will see different results. If you copied the `bootstrap-admin` route from an earlier Small project guide or Angular quickstart, replace it with `handleBootstrapAdmin` and an installation secret.
