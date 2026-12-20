---
'@forge-cms/core': minor
'@forge-cms/runtime': minor
'@forge-cms/angular': minor
'@forge-cms/admin': minor
---

Advanced editorial authoring (spec 118). Additive and opt-in. Core: optional `admin.visibleWhen` on every field — a declarative, serialisable condition (`eq`, `ne`, `in`, `isSet`) over a sibling field in the same collection, group, array row or block — plus `evaluateFieldCondition`, `validateFieldConditions` and the `FieldCondition`/`FieldAdminOptions` types; `defineCollection`/`defineGlobal` now reject a malformed, unknown-sibling, self-referencing, cyclic or composite-target condition. Runtime: collection/global descriptions carry `visibleWhen`. Angular: `FieldMeta.visibleWhen`, `FieldVisibilityCondition` and a re-export of `evaluateFieldCondition`. Admin: the form hides fields whose condition does not hold (presentation only — hidden values are kept and submitted, and the server still validates and authorises them; a server error on a hidden field is explained instead of swallowed); selected relations get an **Open** link to the target document in a new tab at the admin's real mount path, and a target the lookup did not return is labelled "Unavailable document"; and `forgeAdminContentRoutes({ preview })` adds an editor **Preview** of the unsaved values through the existing preview endpoint (latest request wins, abortable, never persisted), with an optional per-collection host renderer (`FORGE_ADMIN_PREVIEW`). History and Preview are now code-split. English and Spanish messages included. Nothing changes for a schema or host that does not opt in.
