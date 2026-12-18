---
'@forge-cms/runtime': minor
'@forge-cms/angular': minor
'@forge-cms/admin': minor
---

Media library, API-key administration and persistent settings (spec 116). Additive and opt-in. Runtime: `createForgeRouter({ routes: { apiKeys: { keys, admin, scopes, allowDelete? } } })` serves `/auth/api-keys` (list, create, get, revoke, optional delete) for signed-in administrators only — CSRF-checked, bounded, host-approved scopes, safe projections, `no-store`, the plaintext key only in the create response — plus `GET /v1/globals` (field descriptions); the handlers are also exported (`handleListApiKeys`, `handleCreateApiKey`, …). Angular: `CmsApiService.listApiKeys/createApiKey/revokeApiKey/deleteApiKey/getGlobals`. Admin: lazy route helpers `forgeAdminMediaRoutes()`, `forgeAdminApiKeyRoutes()`, `forgeAdminSettingsRoutes({ global })`, and `forgeAdminPlatformNav()` for navigation that lists only what a host mounted, all in English and Spanish. Nothing changes for a site that does not mount them.
