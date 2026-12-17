---
'@forge-cms/admin': minor
'@forge-cms/core': minor
'@forge-cms/angular': minor
---

Editorial UX foundations (spec 113). All additive: unified typed admin messages (`en`/`es`, `ForgeAdminConfig.locale`/`messages`, `provideForgeAdminI18n`) covering the shell, navigation and array/blocks controls, with the English default unchanged; `ForgeAdminConfig.brand` for the sidebar mark; accessible Move up/Move down for array and blocks rows with stable row identity; opt-in `admin: { layout: 'compact' }` on array fields (described to clients as `FieldMeta.layout`).
