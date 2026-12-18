---
'@forge-cms/admin': minor
---

Complete the English/Spanish admin (spec 114). The sign-up page and the status filter now follow the locale; Spanish shows its own text for server validation errors (`AdminMessages.fieldError(code, message)` — English keeps the server's message unchanged) instead of the English text with an internal field path. `forgeAdminAuthRoutes({ locale })` now applies to the sign-up route too. Arrays: a server field error now follows its row when the row is moved or removed instead of staying on the old index, and compact rows put Move up / Move down / Remove on the same line as the fields on wide screens (the DOM and tab order put the fields first). Default (non-compact) rows are unchanged.
