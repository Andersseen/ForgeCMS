---
'@forge-cms/admin': minor
'@forge-cms/runtime': minor
'@forge-cms/core': patch
---

The product says and shows only what it does.

- The admin's default sidebar links **Collections** and **Users** only when their route is mounted under the layout, as it already did for the optional pages. Before, an admin without a users page still showed "Users", which led nowhere. If the layout's children are behind `loadChildren` it cannot tell, and both links stay. A `users` route mounted **outside** the layout's children loses its link: list it in `config.nav`. `DEFAULT_ADMIN_NAV` is unchanged.
- `runtime.init()` logs one warning when a collection sets `versions: { autosave: true }`, which has never had an effect.
- Every package README points to <https://forgecms.dev> and no longer mentions internal spec numbers.
