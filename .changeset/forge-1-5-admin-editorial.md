---
'@forge-cms/admin': minor
'@forge-cms/core': minor
'@forge-cms/angular': minor
---

Editorial UX foundations (spec 113). All additive: unified typed admin messages (`en`/`es`, `ForgeAdminConfig.locale`/`messages`, `provideForgeAdminI18n`) covering the whole admin (shell, navigation, content list, editor, users, pickers, rich text and request errors; `describeAdminError` takes an optional catalogue), with the English default unchanged; `ForgeAdminConfig.brand` for the sidebar mark; accessible Move up/Move down for array and blocks rows with stable row identity; opt-in `admin: { layout: 'compact' }` on array fields (described to clients as `FieldMeta.layout`). `ForgeAdminConfig.editor: { width: 'wide' }` (also `forgeAdminContentRoutes()` consumers via route data) widens the create/edit dialog without CSS overrides.
