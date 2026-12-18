# 116 — Media library, API-key administration and persistent settings (1.8)

- **Status:** in-progress
- **Author:** agent draft
- **Date:** 2026-12-18
- **Branch:** feat/forge-1-8-admin-platform
- **Affected packages/apps:** @forge-cms/runtime, @forge-cms/angular, @forge-cms/admin, docs

## Context / Why

V2-03 (Forge Admin Platform) still lacks three reusable pages that every real site otherwise rebuilds: a
media library over the existing upload collections, management of the existing machine API keys, and an
editor for site settings. The runtime already has everything underneath (upload collections and protected
file serving, `ApiKeyAuthAdapter`, Globals); what is missing is a safe HTTP surface for keys and the admin
screens. Spec 115 (PR #145, 1.7) owns the dashboard and mounted-destination navigation; this spec does not
touch either.

## Goal

A host can mount, independently and lazily, a Media Library, an API-key screen and a settings screen that
only work when the real server capability exists, all localised (en/es), with no new storage, token or
settings system.

## Non-goals

- A second file-storage engine, token/hash scheme, or settings database; page builder; V2-04.
- Editable server-owned configuration (`AUTH_SECRET`, trusted origins, CORS, rate limits, bindings,
  credentials). Not a Global's job; stays in host configuration.
- Byte-level upload progress (the transport does not expose it), bulk operations, folders/tags/rename.
- Changing the dashboard, `adminNavFor` or the mounted-destination logic of spec 115.

## Design

### Server (`@forge-cms/runtime`) — additive

`createForgeRouter({ routes: { apiKeys } })` (off unless set):

```ts
interface ApiKeyManagementConfig {
  keys: ApiKeyManager; // the ApiKeyAuthAdapter instance (create/list/get/revoke/delete)
  admin: ApiKeyAdminGate; // the *human* adapter, e.g. UsersCollectionAuthAdapter (requireRole)
  scopes: readonly string[]; // the scopes an administrator may grant — host-approved
  allowDelete?: boolean; // default false; revoke is the normal operation
}
```

`CompositeAuthAdapter` does not expose child management methods, so nothing is discovered from
`runtime.adapters.auth`: the two collaborators are passed explicitly. Routes under `{base}/auth/api-keys`:
`GET`, `POST`, `GET :id`, `POST :id/revoke`, `DELETE :id` (only with `allowDelete`). Every call: CSRF check
(`assertCsrfSafe`), `admin.requireRole(request, 'admin')`, and a refusal of any principal whose role is
not `admin` (a machine key never manages keys). Bounded JSON body; create accepts only
`name` (≤100), `scopes` (each must be in the host list) and `expiresAt` (future) — unknown fields (e.g.
`metadata`) are a 400. Responses are whitelisted projections (no hash, no metadata) with
`cache-control: no-store`; the plaintext secret appears only in the `201` of create. Revoke is idempotent.
The list's `meta` carries `{ scopes, canDelete }` so the UI offers exactly what the server accepts.

`GET {base}/v1/globals` returns the registered globals' field descriptions (`describeGlobals`) — the same
kind of schema description `/v1/collections` already publishes — so the settings screen can render a Global.

### Client (`@forge-cms/angular`)

`CmsApiService.listApiKeys / createApiKey / revokeApiKey / deleteApiKey / getGlobals` and the types
`ForgeApiKeySummary`, `ForgeApiKeyList`, `CreateForgeApiKeyInput`, `CreatedForgeApiKey`.

### Admin (`@forge-cms/admin`) — each lazy and independently mounted

- `forgeAdminMediaRoutes({ collections?, path? })` → `ForgeMediaLibraryComponent`. Eligible collections are
  those the server reports with `upload: true`, optionally restricted by the host. None → an unavailable
  state and no file request. Server-side paging (24/page), search (`contains` on `filename` or the first
  text field), type filter (only when `contentType` is declared), grid/list, real metadata only
  (filename, contentType, filesize, created_at; missing values are "Unknown", never invented), detail
  dialog, upload through `CmsApiService.uploadFile` (the host's upload limits apply; failures show the
  mapped reason, retry by choosing again), delete through the owning document (`deleteDocument`) so access,
  relation restrictions and storage cleanup are the server's. Previews are `<img>` of the collection's own
  file URL only for image content types; other types get a generic badge. Links only for same-origin paths
  or http(s). Latest-wins loading with abort.
- `forgeAdminApiKeyRoutes({ path? })` → `ForgeApiKeysComponent`: admin-only (no request for others), list
  with state (active / expired / revoked), create dialog (name, host scopes, optional expiry), a one-time
  secret `alertdialog` (read-only field, explicit Copy button with status text, explicit "I have stored the
  key"), revoke confirmation, optional delete. The secret lives in one signal, never in storage, URL, logs,
  or a list response, and is cleared on dismiss/destroy. A `404` renders "not enabled", not a dead page.
- `forgeAdminSettingsRoutes({ global, title?, locales?, path? })` → `ForgeSettingsComponent`: renders the
  chosen Global with the existing `forge-field-control`s, partial save of changed fields through
  `updateGlobal`, field errors, retry with values kept, unsaved-change guard (route + `beforeunload`),
  read-only for non-writers. No `global` → unavailable. The Global's own schema/access/validation apply; the
  server drops undeclared fields. Not supported: optimistic concurrency (the global endpoints have no
  precondition), localized-field locale discovery (the host passes `locales`).
- `forgeAdminPlatformNav({ basePath?, media?, apiKeys?, settings?, messages? })` returns the default
  navigation plus entries only for what the host says it mounted; assign it to `ForgeAdminConfig.nav`
  (an explicit hand-written `nav` simply does not use it). API keys are `adminOnly`. The layout's automatic
  navigation (`mountedAdminDestinations` / `adminNavFor`, spec 115) also recognises the default paths.

### Messages

~110 new `AdminMessages` keys, English and Spanish (`mediaPageTitle`, `apiKey…`, `settings…`, `nav…`).

## Implementation plan

- [x] runtime: handlers, router group, globals description route, tests
- [x] angular: client methods + types
- [x] admin: messages, three components, route helpers, nav helper, tests
- [x] API baseline, changeset, docs, STATE
- [ ] Packed-tarball consumer qualification (Node+libSQL+S3, Cloudflare D1/R2, Analog 3, minimal consumer, Estética PM checkout) — **not done in this change**
- [ ] Browser E2E and screenshots at 390/768/1440/1920, both themes — **not done in this change**
- [x] Merged `main` after PR #145; adopted `mountedAdminDestinations` for auto-nav
- [ ] Re-reconcile after 1.7.0 is published

## Test plan

Runtime: `api-key-handlers.test.ts` (off by default, 401/403 matrix over every operation, machine key refused,
cross-origin cookie write refused, secret once / never in list or get, validation + 413, idempotent revoke and
immediate 401 for the revoked key, delete gating, globals description). Admin: `media-library.test.ts`,
`api-keys.test.ts`, `settings.test.ts`, `platform-nav.test.ts`. Existing suites (i18n parity, source scan,
surface contract) must stay green.

## Acceptance criteria

1. API-key routes do not exist unless `routes.apiKeys` is set; every operation is 401/403 for anonymous,
   editor and machine principals.
2. The plaintext key is only in the create `201`; list/get never contain it or a hash.
3. A revoked key fails machine authentication on the next request.
4. The Media Library lists, searches, pages, uploads and deletes through existing endpoints; with no upload
   collection it makes no file request.
5. Settings saves only the chosen Global's declared fields and keeps typed values on failure.
6. `forgeAdminPlatformNav()` with nothing mounted equals the default navigation.
7. English and Spanish catalogues have identical keys.
8. `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, `pnpm check:api` green.

## Open questions

None blocking. Follow-ups: browser/consumer qualification (above), optimistic concurrency for globals,
reading Global locales from the server.

## Outcome

Code, unit/component tests and docs shipped on this branch; real-environment qualification is pending (see
the unchecked plan items and `docs/STATE.md`).
