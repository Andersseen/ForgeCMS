---
'@forge-cms/core': minor
'@forge-cms/db': minor
'@forge-cms/runtime': minor
'@forge-cms/angular': minor
'@forge-cms/admin': minor
'@forge-cms/testing': minor
'@forge-cms/agent': minor
---

Advanced content modeling and localization (spec 121). No migration; stored values and the REST envelope are unchanged.

- `blocks` fields declared with literal slugs are typed as a union discriminated by `blockType`, in core and in the Angular client. A stored row whose block no longer exists is an `UnknownBlock`, left in the `default` branch. New: `BlockRow`, `BlockInput`, `isBlock`.
- Top-level `richtext`, and `text`/`textarea` inside a `group`, can be `localized`. A write that names a `locale` keeps the other locales and the omitted fields of such a group; `null` removes that translation. Localized fields inside `array`/`blocks` are still refused at startup.
- New `defineField.decimal({ scale })`: exact amounts as strings, never rounded, stored as text. Queries accept `eq`, `ne` and `in`; ordering, `contains` and `sort` are a `400`.
- Admin, in English and Spanish: an exact decimal input, language buttons for localized rich text and group text, and one line per language in previews and version comparison. A value saved before its field was localized is shown as the first language and kept.
- Fixed: in the admin, a `select` inside a block or array row showed the placeholder instead of its stored option, and the analytics range select showed `24h` while listing 7 days.
- `documentResource` takes a `locale`.
- `runStructuredContentContractTests` for custom adapters.
- The Angular client accepts `locale` in `getGlobal`, `updateGlobal` and `previewDocument`.

**Check when upgrading:** typed block inputs now require the block's required fields and a declared slug (declare blocks with `defineBlock`, or `as const`), and a row must be narrowed before its fields are read. In the client types a nested field with an `access.read` rule is optional. `defineCollection`/`defineGlobal` refuse two blocks with one slug in a field, and a block field named `blockType`.
