---
'@forge-cms/runtime': minor
'@forge-cms/auth': minor
---

Server onboarding foundations (spec 113). All additive:

- `adapters.storage` is optional when no collection has `upload: true` (`AdapterSetInput`); uploads without storage are refused when the runtime is created, and an omitted adapter is never initialised or silently replaced by memory.
- `handleBootstrapAdmin` and `AuthAdapter.bootstrapAdmin` provision the first administrator behind an installation secret (`x-forge-setup-secret`), never first-visitor-wins, with `409` once initialised and exactly one winner among concurrent requests. Public signup semantics are unchanged.
- `handleListUsers`/`handleCreateUser`/`handleUpdateUser`/`handleDeleteUser` expose the existing user-management API (admin only, CSRF-checked, bounded, hash-free).
- `createForgeRouter` and the optional `@forge-cms/runtime/h3` entry (`createForgeHandler`) serve the HTTP API from one catch-all route. Users, bootstrap, signup, login-code and versions routes are off unless enabled.
