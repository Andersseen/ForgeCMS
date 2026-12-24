---
'@forge-cms/db': minor
'@forge-cms/auth': minor
'@forge-cms/runtime': minor
'@forge-cms/cloudflare': minor
'@forge-cms/testing': minor
---

`runtime.init()` is enough to serve requests when the tables already exist.

- Before, only `syncSchema()` told the database adapter about your collections, and it also inspects the whole schema. A Worker had to pay for that on every start, or every query threw "Collection 'x' not registered". `init()` now registers all of them (versions, globals, uploads and the auth adapters' own tables included) without a query, so `syncSchema()` can move to your deployment.
- New optional methods: `DatabaseAdapter.registerCollections(collections)` and `AuthAdapter.registerCollections()`. Custom adapters without them work as before.
- `syncSchema()` is unchanged and is still the only thing that creates tables and refuses drift. If you skip it and a table is missing, the first query fails with the database's own error (`no such table`) instead of "not registered".
- `InMemoryDatabaseAdapter` enforces unique fields from `init()`, not only after `syncSchema()`.
