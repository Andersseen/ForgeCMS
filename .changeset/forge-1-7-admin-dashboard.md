---
'@forge-cms/admin': minor
---

Reusable admin dashboard and capability-aware navigation (spec 115). Additive: `forgeAdminDashboardRoutes()` mounts `{admin}/dashboard` (also exported as `ForgeAdminDashboardComponent`, `loadDashboardSummary`), a summary of the content the signed-in user can read — total, published and draft documents and per-collection counts — taken only from list pagination metadata (`limit: 1`, never a downloaded page), in English and Spanish. A count that cannot be loaded shows as unavailable instead of zero. The default navigation now adds Dashboard and Analytics links only when those routes are mounted under the layout (`mountedAdminDestinations`, `adminNavFor(basePath, labels, mounted)`); an explicit `ForgeAdminConfig.nav` is unchanged and with nothing optional mounted the navigation is identical to before. The `@voltui/components` peer range stays `^1.0.1`; the admin's own development build and compatibility matrix now include Volt UI 1.6.0.
