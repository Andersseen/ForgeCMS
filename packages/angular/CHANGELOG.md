# @forge-cms/angular

## 1.14.1

### Patch Changes

- 8be83f0: Fixes for things an editor could do that lost work or could only fail.
  - **A `locale` the collection or global does not declare is now a `400`** that lists the valid ones, when reading and writing, in the Local API and over HTTP. Before, a typo stored a translation nothing ever showed. It must match exactly, so `es-MX` no longer reads as `es`: map the visitor's language to one of your `locales` first. Translations already stored under another code are kept; the Collections guide shows how to find them.
  - **Creating in an `upload: true` collection over HTTP needs the file.** A JSON `POST` is a `400`; `runtime.create` in server code still accepts one. **New** in the admin asks for the file and no longer offers its URL, type or size as text boxes. A multipart create also accepts numbers, booleans, lists and per-language texts, sent as JSON.
  - **The generic list of a collection managed by the auth adapter is read-only** and links to the Users page. Its refusal no longer reads "You don't have permission". Hosts with their own `collections` route pass the runtime: `describeCollections(runtime.getCollections(), runtime)`.
  - **The alternative text of an image is asked for**, in the picker and in the media library, instead of being filled with the file name.
  - **The title of a row opens its document.**
  - @forge-cms/core@1.14.1

## 1.14.0

### Patch Changes

- @forge-cms/core@1.14.0

## 1.13.1

### Patch Changes

- 86feda6: `<forge-rich-text>` no longer adds a space around each run of text, so punctuation next to bold, code or a link stays attached (`signal(),` instead of `signal() ,`).
  - @forge-cms/core@1.13.1

## 1.13.0

### Patch Changes

- b0ae230: `@forge-cms/admin/styles.css`: a compiled stylesheet, so the admin looks right without Tailwind in your app.

  ```css
  @import '@forge-cms/admin/styles.css';
  ```

  Before this, an admin installed by following the guides was plain HTML: nothing said that the templates need Tailwind. The rules only match inside the admin (each component now carries the class `forge-admin`), so your own pages keep their styles. Apps that already compile the admin's classes with their own Tailwind need no change.

- bc7d392: **Behaviour change over HTTP: a list without `limit` now returns the first 50 documents.** It used to return the whole collection, to anonymous visitors too, although the reference documented 50. The version history follows the same rule. If a client relied on getting everything, pass `limit` (up to 500) and follow `meta.hasNextPage` with `offset`. The Local API is unchanged: server code that omits `limit` still reads everything.
  - `limit=0` means "no documents, only the total" on every adapter. `InMemoryDatabaseAdapter` read it as "no limit", so development and production answered differently. The adapter contract suite checks it; a custom adapter that treats `0` as "no limit" now fails that suite.
  - `createForgeRouter` / `createForgeHandler` take `upload` (the limits `handleCreate` already had). Without it uploads stay unlimited, so set `upload: UPLOAD_PRESETS.conservative`.
  - `createForgeRouter` / `createForgeHandler` serve uploaded files at `{base}/media/<key>`, the URL an upload answers, with the owning document's read access. Before, that URL was a `404` unless you added a route. `files: false` turns it off.
  - `_storageKey`, the internal name of a stored object, is no longer in any response or in Local API reads with `overrideAccess: false`. Trusted server code still sees it.

- Updated dependencies [df668f2]
  - @forge-cms/core@1.13.0

## 1.12.0

### Minor Changes

- 0792f21: Advanced content modeling and localization (spec 121). No migration; stored values and the REST envelope are unchanged.
  - `blocks` fields declared with literal slugs are typed as a union discriminated by `blockType`, in core and in the Angular client. A stored row whose block no longer exists is an `UnknownBlock`, left in the `default` branch. New: `BlockRow`, `BlockInput`, `isBlock`.
  - Top-level `richtext`, and `text`/`textarea` inside a `group`, can be `localized`. A write that names a `locale` keeps the other locales and the omitted fields of such a group; `null` removes that translation. Localized fields inside `array`/`blocks` are still refused at startup.
  - New `defineField.decimal({ scale })`: exact amounts as strings, never rounded, stored as text. Queries accept `eq`, `ne` and `in`; ordering, `contains` and `sort` are a `400`.
  - Admin, in English and Spanish: an exact decimal input, language buttons for localized rich text and group text, and one line per language in previews and version comparison. A value saved before its field was localized is shown as the first language and kept.
  - Fixed: in the admin, a `select` inside a block or array row showed the placeholder instead of its stored option, and the analytics range select showed `24h` while listing 7 days.
  - `documentResource` takes a `locale`.
  - `runStructuredContentContractTests` for custom adapters.
  - The Angular client accepts `locale` in `getGlobal`, `updateGlobal` and `previewDocument`.

  **Check when upgrading:** typed block inputs now require the block's required fields and a declared slug (declare blocks with `defineBlock`, or `as const`), and a row must be narrowed before its fields are read. In the client types a nested field with an `access.read` rule is optional. `defineCollection`/`defineGlobal` refuse two blocks with one slug in a field, and a block field named `blockType`.

### Patch Changes

- Updated dependencies [0792f21]
  - @forge-cms/core@1.12.0

## 1.11.1

### Patch Changes

- Updated dependencies [c3be5d3]
  - @forge-cms/core@1.11.1

## 1.11.0

### Minor Changes

- d821478: Rich-text and media authoring (spec 119). Additive; the stored rich-text format is unchanged and every existing value still validates and round-trips byte-for-byte. Core: the portable `forge-richtext-1` profile over the existing open `RichTextNode` tree — `parseRichTextProfile`, `inspectRichText`, `canonicalRichTextBlock`, `isRichTextContent` (now iterative: a deeply nested tree no longer overflows the stack), the link policy `checkRichTextHref` (http, https, mailto, tel and relative only; `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, control characters, backslashes and protocol-relative URLs are refused), the framework-independent render model `toRichTextRenderModel` and `richTextPlainText`, plus an optional `richtext({ media: { collection } })` that names the upload collection images come from. Runtime: such a `media` collection must be an upload collection (refused at startup otherwise), and descriptions carry it. Angular: the same helpers, `FieldMeta.media`, and an optional `<forge-rich-text>` renderer that never uses `innerHTML`, renders unsafe links as inert text, renders unknown nodes through a host renderer or a safe fallback, and resolves images through a host callback (no URLs are stored). Admin: the rich-text field is a real editor (ProseMirror, loaded lazily in its own chunks) with headings, quotes, lists, bold/italic/underline/inline code, links with an accessible panel and validation, images chosen from or uploaded to the configured upload collection with alt text or an explicit decorative flag, undo/redo, a single-tab-stop toolbar, safe paste, read-only mode and a lossless "Edit as JSON" view; content it cannot represent is kept as protected blocks and written back unchanged. The editor preview renders rich text with `<forge-rich-text>`. English and Spanish messages included. Testing: `RICHTEXT_FIXTURES`, a shared legacy/modern/unknown/unsafe/malformed fixture set, from `@forge-cms/testing/contracts`. Nothing changes for a schema or host that does not opt in, and no migration is needed.

### Patch Changes

- Updated dependencies [d821478]
  - @forge-cms/core@1.11.0

## 1.10.0

### Minor Changes

- 368b83f: Advanced editorial authoring (spec 118). Additive and opt-in. Core: optional `admin.visibleWhen` on every field — a declarative, serialisable condition (`eq`, `ne`, `in`, `isSet`) over a sibling field in the same collection, group, array row or block — plus `evaluateFieldCondition`, `validateFieldConditions` and the `FieldCondition`/`FieldAdminOptions` types; `defineCollection`/`defineGlobal` now reject a malformed, unknown-sibling, self-referencing, cyclic or composite-target condition. Runtime: collection/global descriptions carry `visibleWhen`. Angular: `FieldMeta.visibleWhen`, `FieldVisibilityCondition` and a re-export of `evaluateFieldCondition`. Admin: the form hides fields whose condition does not hold (presentation only — hidden values are kept and submitted, and the server still validates and authorises them; a server error on a hidden field is explained instead of swallowed); selected relations get an **Open** link to the target document in a new tab at the admin's real mount path, and a target the lookup did not return is labelled "Unavailable document"; and `forgeAdminContentRoutes({ preview })` adds an editor **Preview** of the unsaved values through the existing preview endpoint (latest request wins, abortable, never persisted), with an optional per-collection host renderer (`FORGE_ADMIN_PREVIEW`). History and Preview are now code-split. English and Spanish messages included. Nothing changes for a schema or host that does not opt in.

### Patch Changes

- Updated dependencies [368b83f]
  - @forge-cms/core@1.10.0

## 1.9.0

### Minor Changes

- 2943e0e: Professional editorial workspace and recovery (spec 117). Additive. Admin: URL-addressable list state (`q`, `status`, `sort`, `page`, repeated `f=field:op:value`, validated against the schema and bounded), schema-aware server-side filters (only operators every adapter implements identically), opt-in host columns through `forgeAdminContentRoutes({ lists })` plus a browser-local column chooser, browser-local saved views, bounded permission-aware bulk publish/unpublish with per-document results and the existing `expectedUpdatedAt` guard, and document history with field-aware comparison and a confirmed, revision-guarded restore (`ForgeDocumentHistoryComponent`, `diffVersions`). Angular: `CmsApiService.listDocumentVersions/getDocumentVersion/restoreDocumentVersion`, `ForgeDocumentVersion`. Runtime: `restoreVersion` and the restore route accept the optional `Forge-Expected-Updated-At` precondition (a stale restore is refused with 409 and writes nothing); collection descriptions report `versions: true`; and, with access enforced, a `where`/`sort` on a field the caller may not read is now refused with `INVALID_QUERY` instead of acting as an oracle for hidden values (trusted Local API calls are unchanged). Testing: `runEditorialQueryContractTests` / `editorialQueryCollection` in `@forge-cms/testing/contracts`. Nothing changes for a host that does not opt in, except the query-oracle refusal.

### Patch Changes

- @forge-cms/core@1.9.0

## 1.8.0

### Minor Changes

- c057fa4: Media library, API-key administration and persistent settings (spec 116). Additive and opt-in. Runtime: `createForgeRouter({ routes: { apiKeys: { keys, admin, scopes, allowDelete? } } })` serves `/auth/api-keys` (list, create, get, revoke, optional delete) for signed-in administrators only — CSRF-checked, bounded, host-approved scopes, safe projections, `no-store`, the plaintext key only in the create response — plus `GET /v1/globals` (field descriptions); the handlers are also exported (`handleListApiKeys`, `handleCreateApiKey`, …). Angular: `CmsApiService.listApiKeys/createApiKey/revokeApiKey/deleteApiKey/getGlobals`. Admin: lazy route helpers `forgeAdminMediaRoutes()`, `forgeAdminApiKeyRoutes()`, `forgeAdminSettingsRoutes({ global })`, and `forgeAdminPlatformNav()` for navigation that lists only what a host mounted, all in English and Spanish. Nothing changes for a site that does not mount them.

### Patch Changes

- @forge-cms/core@1.8.0

## 1.7.0

### Patch Changes

- @forge-cms/core@1.7.0

## 1.6.0

### Patch Changes

- @forge-cms/core@1.6.0

## 1.5.0

### Minor Changes

- 072d8f6: Editorial UX foundations (spec 113). All additive: unified typed admin messages (`en`/`es`, `ForgeAdminConfig.locale`/`messages`, `provideForgeAdminI18n`) covering the shell, navigation and array/blocks controls, with the English default unchanged; `ForgeAdminConfig.brand` for the sidebar mark; accessible Move up/Move down for array and blocks rows with stable row identity; opt-in `admin: { layout: 'compact' }` on array fields (described to clients as `FieldMeta.layout`).

### Patch Changes

- Updated dependencies [072d8f6]
  - @forge-cms/core@1.5.0

## 1.4.0

### Minor Changes

- ef78055: Opt-in sign in with a one-time code sent by email (spec 112). Nothing changes unless a host enables it.

  **core.** The `EmailSender`, `EmailMessage`, `LoginCodeEmailInput` and `LoginCodeEmailTemplate` types and `defaultLoginCodeEmail`. Forge depends on no email provider; the host passes the transport.

  **auth.** `UsersCollectionAuthAdapter({ loginCode: { enabled, emailSender, ttlSeconds, maxAttempts, resendCooldownSeconds, template, siteName } })` adds `requestLoginCode` and `verifyLoginCode`. Six-digit CSPRNG codes, stored only as an HMAC keyed from `AUTH_SECRET` and bound to the user (new `_forge_login_codes`, created by `syncSchema()` only when enabled), single use, expiring, burned after `maxAttempts`, replaced by a new request. Only existing users receive codes; the request answers identically for any address. The session is the same one `login` issues. `AuthFailureReason` gains `'invalid-code'`; `AuthAdapter` gains the optional `loginCodeEnabled`, `requestLoginCode`, `verifyLoginCode`.

  **runtime.** `handleLoginCodeRequest` and `handleLoginCodeVerify` (404 unless enabled). `AuthAttempt.action` widens to include `'login-code-request'` and `'login-code-verify'`; `DatabaseAuthThrottle` gains the `loginCodeRequestClient`, `loginCodeRequestAccount` and `loginCodeVerifyClient` budgets; `rateLimitBindingAuthThrottle` covers the new actions. A custom throttle that switches exhaustively on `action` needs a case for them only if the host enables login codes.

  **angular.** `CmsApiService.requestLoginCode` / `verifyLoginCode`, `ForgeAuthSession.requestLoginCode` / `verifyLoginCode`.

  **admin.** The sign-in page offers "Sign in with a code" when `forgeAdminAuthRoutes({ loginCode: true })` (or the `loginCode` input) is set, with a resend cooldown and "Use password instead". English and Spanish sign-in messages (`locale: 'es'`). The page is unchanged when the option is off.

### Patch Changes

- Updated dependencies [ef78055]
  - @forge-cms/core@1.4.0

## 1.3.0

### Minor Changes

- bbb54ed: Stale-edit protection reaches REST, the Angular client and the official admin (spec 111). All of it is
  optional and additive: an update that names no revision behaves exactly as before.
  - **`@forge-cms/runtime`**: `PUT /:collection/:id` accepts the `Forge-Expected-Updated-At` request header
    (`EXPECTED_UPDATED_AT_HEADER`) carrying the document's `updated_at` as it was read. It is forwarded to the
    existing atomic `update({ expectedUpdatedAt })`; a stale revision is `409 CONCURRENT_MODIFICATION` with
    nothing written. An empty, repeated or malformed header is `400 INVALID_INPUT`, never an unconditional
    write. Cross-origin browser clients must allow the header in their CORS configuration.
  - **`@forge-cms/angular`**: `updateDocument(…, { expectedUpdatedAt })` and
    `setDocumentStatus(…, { expectedUpdatedAt })` send it (as a header, never in the URL), including during
    SSR. New `isRevisionConflict(error)`, `ForgeUpdateOptions`, `ForgeUpdatePrecondition`.
  - **`@forge-cms/admin`**: the document editor saves against the revision it opened. A refused save keeps
    every typed value, says so with alert semantics and offers "Reload latest version", which asks before
    discarding unsaved changes. The list's publish/unpublish toggle is conditional on the listed row.
    `ForgeCollectionFormComponent` gains the `conflict` input and `reload` output.

### Patch Changes

- @forge-cms/core@1.3.0

## 1.2.0

### Patch Changes

- @forge-cms/core@1.2.0

## 1.1.0

### Patch Changes

- @forge-cms/core@1.1.0

## 1.0.0

### Major Changes

- 8e5ed0d: ForgeCMS 1.0 compatibility commitment. This is a version milestone, not a behavioural change: it introduces no new feature relative to the final `0.13.x`
  line. The stable public surface was frozen in `0.13.0` (U03) and the 0.12 certification work (R01–R04) supplies the evidence. From `1.0.0` the semver and
  deprecation rules in `docs/SUPPORT.md` apply.

### Patch Changes

- Updated dependencies [8e5ed0d]
  - @forge-cms/core@1.0.0

## 1.0.0-rc.2

### Patch Changes

- @forge-cms/core@1.0.0-rc.2

## 1.0.0-rc.1

### Patch Changes

- @forge-cms/core@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- ForgeCMS 1.0 compatibility commitment. This is a version milestone, not a behavioural change: it introduces no new feature relative to the final `0.13.x`
  line. The stable public surface was frozen in `0.13.0` (U03) and the 0.12 certification work (R01–R04) supplies the evidence. From `1.0.0` the semver and
  deprecation rules in `docs/SUPPORT.md` apply.

### Patch Changes

- Updated dependencies
  - @forge-cms/core@1.0.0-rc.0

## 0.13.4

### Patch Changes

- 47b0f72: Documentation only (roadmap 0.12 / R04, spec 091): the README shipped in every package now describes what the package is, who needs it, its stable entry points, its server/browser boundary and its support status.
  `@forge-cms/api`, `runtime`, `auth`, `storage`, `core` and `testing` no longer say the implemented CRUD runtime, request handling, authentication and storage are future work. No code, export, option or default changed.
- Updated dependencies [47b0f72]
  - @forge-cms/core@0.13.4

## 0.13.3

### Patch Changes

- @forge-cms/core@0.13.3

## 0.13.2

### Patch Changes

- @forge-cms/core@0.13.2

## 0.13.1

### Patch Changes

- @forge-cms/core@0.13.1

## 0.13.0

### Patch Changes

- @forge-cms/core@0.13.0

## 0.12.1

### Patch Changes

- 5383b69: Expose the existing `defineField.date({ withTime: true })` option in field metadata: `FieldDescription.withTime` (runtime `describeField`) and `FieldMeta.withTime` (Angular), so a client can render a date-time control for it. Additive and optional; the wire format is unchanged.
  - @forge-cms/core@0.12.1

## 0.12.0

### Patch Changes

- @forge-cms/core@0.12.0

## 0.11.0

### Patch Changes

- @forge-cms/core@0.11.0

## 0.10.2

### Patch Changes

- @forge-cms/core@0.10.2

## 0.10.1

### Patch Changes

- 3656284: Add opt-in public result transfer for server rendering (spec 080): `collectionResource(params, { transfer: 'public' })` and `documentResource(params, { transfer: 'public' })` serialize a successful, anonymous SSR result with Angular's `TransferState` so the first browser render hydrates from it instead of repeating the read. Only an anonymous client may opt in (`credentials: 'omit'`, no `authToken`, no forwarded `Authorization`); otherwise creating the resource throws a `TypeError`. Errors are never transferred, the state only lasts for the first hydration, and nothing changes for resources that do not opt in. New exported type `ForgeResourceOptions`.
  - @forge-cms/core@0.10.1

## 0.10.0

### Minor Changes

- 5ba2958: Server rendering with request-scoped identity (spec 078, roadmap 0.9 / S01).
  - New `@forge-cms/angular/server` subpath: `provideForgeCmsServer({ origin, forwardCookies?, forwardAuthorization? })`
    for the server render. Relative `baseUrl`/`authBaseUrl` resolve against the explicit `origin` (never the
    request's `Host`/`Forwarded` headers); identity is anonymous by default. Only the listed cookies of the
    **current** request are forwarded, and only to the configured origin; its `Authorization` header (opt-in)
    goes to that origin or `trustedOrigins`. Server requests never follow redirects. Read from Angular's standard `REQUEST`
    token inside each render's own injectors — no global request or user state.
  - On a server platform, `CmsApiService` holds the render open while a request runs (`PendingTasks`) and aborts
    its in-flight requests when the render's application is destroyed. Without `provideForgeCmsServer`, a
    server render's relative request rejects with `ForgeApiError({ kind: 'network', code: 'SERVER_ORIGIN_REQUIRED' })`
    instead of reaching `fetch`; an absolute one never consults `location`. Combining `authToken` with visitor
    forwarding throws; a `credentials: 'omit'` client never receives forwarded cookies.
  - `angularLinker()` (`@forge-cms/angular/vite`, re-exported by `@forge-cms/admin/vite`) now marks
    `@forge-cms/angular` and `@forge-cms/admin` as `ssr.noExternal`, so an SSR build links them too.

  Browser behavior is unchanged: `provideForgeCms()` keeps its relative `/api/v1` and `/api/auth` defaults and
  cookie credentials, and needs no server configuration. Hydration transfer is not part of this release.

### Patch Changes

- @forge-cms/core@0.10.0

## 0.9.3

### Patch Changes

- @forge-cms/core@0.9.3

## 0.9.2

### Patch Changes

- 19798ed: Angular resource reliability and proven peer ranges (spec 077, roadmap 0.8 C03).

  **Resources** (`collectionResource`, `documentResource`) — same public API, deterministic behaviour:
  - A superseded request (new params, `reload()`, params → `undefined`, owner destroyed, credential
    change) is **aborted** through its `AbortSignal`, and can never write `value`/`error`/`isLoading`
    afterwards — even with a custom transport that ignores the signal.
  - **Fixed:** when params became `undefined`, the in-flight request could still fill the resource
    afterwards. Idle now resets `value()` and `error()` and invalidates the request.
  - **Behaviour change:** `value()` resets to `undefined` when the request changes (another query, page,
    id) instead of showing the previous request's result while the new one loads. `reload()` (same
    request) still keeps the value while loading. A failure clears `value()`; an abort is never an
    `error()`. Nothing is retried.
  - **Credentials:** every sign-in, sign-up, sign-out (even a failed one), first `401` while signed in,
    or `refresh()` that finds another user immediately hides resource values and reloads them under the
    new identity; a request started as user A can never fill a resource after the switch. An
    `authToken` function that reads a signal is observed the same way.

  **Admin:** the document editor resets its unsaved-changes flag and save errors when the edited
  document changes (A → B, edit → new), and never shows document A while B loads.

  **Peers are now ranges proven by `pnpm release:compat`** (strict installs of packed tarballs, single
  Angular copy, `tsc` + `ngc` strict templates, linked production build):
  - `@forge-cms/angular`: `@angular/core`/`@angular/router` `^21.0.0 || ^22.0.0` (was exactly `21.2.10`).
  - `@forge-cms/admin`: `@angular/*` `^21.2.0`, `rxjs` `^7.8.0`, `@voltui/components` `^1.0.1`,
    `lumen-icons` `^0.2.0`, optional `@babel/core` `^7.28.0` and `vite` `^7.0.0 || ^8.0.0` (were exact
    pins that the first-party apps' own versions — VoltUI 1.1.0, rxjs 7.8.2, Vite 7.1.4 — did not satisfy).

  **New `@forge-cms/angular/vite`:** the Angular linker Vite plugin moved here from `@forge-cms/admin/vite`
  (which re-exports it unchanged), because a Vite/Analog app using only `@forge-cms/angular` also needs
  it — without it, its production build crashed with `JIT compiler unavailable`. Optional peers:
  `@angular/compiler-cli`, `@babel/core` (`^7.28.0 || ^8.0.0`; Angular 22 needs Babel 8), `vite`.
  - @forge-cms/core@0.9.2

## 0.9.1

### Patch Changes

- 5dbf847: Honest schema-to-wire types for the Angular client (spec 076, roadmap 0.8 C02). Patch level on purpose: the fixed group already moves to `0.9.0` through C01's pending minor changeset.
  - `@forge-cms/angular`: share the content model's **type** with the browser (`type SiteSchema = ForgeSchema<typeof collections, [typeof siteSettings]>`, from `import type`, so no server code is bundled) and call `injectForgeClient<SiteSchema>()`. Slugs, `where`/`sort` fields, create/update payloads and results are checked against what the HTTP API sends: ISO date strings, `depth: 1` targets that may be `null` (many: readable targets only), access-controlled fields optional, `access.read: []` fields absent, localized fields a per-locale map without `locale` and a string with it, write results that may be only `{ id }`. New types: `ForgeSchema`, `ForgeDocument`, `ForgeCreateInput`, `ForgeUpdateInput`, `ForgeWriteResult`, `ForgeGlobalDocument`, `ForgeGlobalInput`, `ForgeWhere`, `ForgeSort`, `ForgeQueryOptions`, `UntypedDocument` and friends. `@forge-cms/core` is now a (type-only) dependency.
  - **Migration:** `CmsApiService` is `CmsApiService<S = UntypedForgeSchema>`; `inject(CmsApiService)` is the untyped client (results `UntypedDocument`). The per-method response generic is removed — `getDocument<Post>(…)` no longer compiles: use the typed client, or treat results as untyped. `collectionResource<Post>(…)` becomes `collectionResource<SiteSchema, 'posts'>(…)` (or no type argument). Typed create/update results are `document | { id }`.
  - **Dates (demo finding 24):** a date is an ISO-8601 `toISOString()` string at rest, on Local API reads and on the wire. `@forge-cms/runtime` canonicalizes every valid date on write (top-level and nested; before, in-memory echoed the caller's text and a numeric timestamp read back as `null` on libSQL/D1). `@forge-cms/db`'s `fromDbValue` returns the canonical string instead of a `Date`. `@forge-cms/core`: `DateField` reads as `string`; the typed Local API input takes `Date | string` (`FieldInputValue`, `InferInputFields`). **Local API reads of dates on libSQL/D1 are now strings** — use `new Date(value)` where a `Date` is needed.
  - `@forge-cms/core`: `defineField.*` keep their options as literal types (`required`, `access`, `localized`, relation target and `many`, select options); `defineCollection`/`defineGlobal` keep a literal `drafts: true` (`DraftsFlag`); `FieldDefinition`'s options parameter is no longer constrained. A `required` localized field now rejects an empty per-locale map `{}`.
  - `@forge-cms/auth`: `defineUsersCollection()` keeps a literal slug (`'users'` by default) instead of `string`, so registries containing it keep typed slugs.
  - `@forge-cms/admin`: uses the untyped client (no behaviour change).

- Updated dependencies [5dbf847]
  - @forge-cms/core@0.9.1

## 0.9.0

### Minor Changes

- d1e486b: Configurable Angular transport and structured errors (spec 075, roadmap 0.8 C01 — the first npm `0.9.0` work).
  - `@forge-cms/angular`: every option of `provideForgeCms()` is optional (defaults unchanged: same-origin `/api/v1` and `/api/auth`, cookie credentials). New `credentials`, `trustedOrigins` and `transport` options; cookies and the Bearer token are sent only to relative URLs, the page's origin and listed origins. One URL joiner; every collection slug, document id, user id and global slug is encoded as one path segment. Every method takes an optional last `{ signal }`. Every failure is a `ForgeApiError` (`kind`: `http` | `network` | `aborted` | `invalid-response`, plus `status`, `code`, `details`); `ApiValidationError`, `ApiAuthError` and `ApiAuthActionError` are now its subclasses. Nothing is retried.
  - **Behavior changes:** `getCurrentUser()` resolves `null` only for a 401 and throws for a 403/5xx/network/malformed response, so `ForgeAuthSession` enters `'error'` instead of `'anonymous'` during an outage. A failed `ForgeAuthSession.logout()` keeps its error. An absolute base on another origin no longer receives credentials unless listed in `trustedOrigins`.
  - `@forge-cms/admin`: `describeAdminError` reads the structured status/kind (network, 403, 404, 409, 413, 429, 5xx); new `describeSessionError`, used by the sign-in and sign-up forms so an outage is never shown as a credential problem.

## 0.8.3

## 0.8.2

## 0.8.1

## 0.8.0

## 0.7.0

## 0.6.0

### Patch Changes

- d718fbd: Foundation hardening (spec 058): closes several confirmed access-bypass and concurrency gaps in
  alternate content paths that did not go through the normal Local API pipeline.

  `@forge-cms/runtime`:
  - Version history (`listVersions`/`getVersion`) now enforces the owning document's current read
    access, row-level policy, and draft visibility, and projects field-level hidden values out of
    returned snapshots — an untrusted caller could previously enumerate/read the history of a document
    they could not otherwise read or see hidden fields of.
  - `restoreVersion` now routes through the same `update()` pipeline as a normal write (access,
    field-write checks, validation, hooks, one labeled version) instead of writing through the adapter
    directly, bypassing all of that.
  - `preview()` (Local API and HTTP) now enforces create/update access, field-write access, and
    field-read projection, and forwards caller identity into relation population — previously it read
    the raw stored document and merged caller data with no access enforcement at all. The HTTP
    `handlePreview` handler now delegates to `preview()` instead of duplicating (and independently
    under-enforcing) the same logic; its unused `allowDraftPreview` option is removed.
  - Relation/upload population (`depth: 1`) now enforces the _target_ collection's own read/row/draft
    policy, not just field-level projection — a readable parent no longer grants visibility into an
    unreadable or draft target.
  - Relation integrity (cascade/set-null on delete) now enforces self-relations (previously silently
    skipped for same-collection relations), routes dependent mutations through the real delete/update
    pipeline (hooks, validation, versions, recursive relation integrity) with cycle protection, uses a
    real database query instead of a full-table scan for many-relation lookups, and rejects a
    `set-null` relation on a `required` field before any mutation instead of deep inside a partial
    cascade.
  - Globals now enforce draft visibility on read and support `depth: 1` relation population instead of
    silently ignoring it.

  `@forge-cms/auth` (`UsersCollectionAuthAdapter`):
  - Sessions are re-validated against the current user row on every request: a demoted or renamed
    user's session reflects the change immediately, and a deleted user's session is invalidated. A
    password change invalidates every session issued before it.
  - The first-admin bootstrap race (two concurrent signups both becoming admin) is closed using an
    atomic, unique-index-backed claim, scoped per users-collection.
  - The last-admin removal race is narrowed with a post-write re-verification and best-effort
    compensation; this is an explicitly bounded, non-atomic mitigation, not a full fix — see
    `docs/specs/058-foundation-hardening-runtime-policy-consistency.md` §7b for the documented residual
    gap.

  `@forge-cms/angular`:
  - `ForgeCmsConfig` gains an optional `authBaseUrl` so a host mounted under a custom path can
    configure the auth transport without replacing `CmsApiService` (previously every auth method
    hardcoded `/api/auth/*`, while content methods already honored `baseUrl`).
  - `getCollections()` now preserves the server's Forge error code/message instead of throwing a
    generic `Error`.

## 0.5.0

### Minor Changes

- 23dac05: Add Forge Analytics (spec 057): an experimental, opt-in Cloudflare Analytics Engine integration.
  `@forge-cms/cloudflare` gains `AnalyticsEngineWriter`/`NoopAnalyticsWriter` for writing pageviews and
  `AnalyticsEngineQueryClient` for reading aggregated summaries via the Analytics Engine SQL API,
  `@forge-cms/angular` gains a first-party pageview tracker (`provideForgeAnalytics`) and a query client
  for the admin UI, `@forge-cms/admin` gains a reusable `ForgeAnalyticsDashboardComponent` and
  `forgeAdminAnalyticsRoutes()`, and `@forge-cms/testing` gains `runAnalyticsWriterContractTests`.
  Nothing is added to `DEFAULT_ADMIN_NAV` — every piece is opt-in and wired up only where an app chooses
  to use it (see `apps/demo-aesthetics`).

### Patch Changes

- 255febb: Fix mismatched Angular peer dependency pins that caused pnpm to install a second, duplicate copy of `@angular/common`/`@angular/platform-browser` inside any app depending on `@forge-cms/admin` (e.g. `apps/demo-aesthetics`). The duplicate copy's DOM adapter was never initialized by `bootstrapApplication`, so `PlatformLocation.getBaseHrefFromDOM()` threw `Cannot read properties of null (reading 'getBaseHref')` at runtime — reproduced in production on `/login` at `forge-cms-demo.pages.dev`. `@forge-cms/admin` and `@forge-cms/angular` now pin `@angular/*` peers to `21.2.10`, matching every consumer app, and `@forge-cms/admin` now declares `@angular/platform-browser` as an explicit peer so it dedupes against the host app's copy instead of resolving its own via a transitive `@angular/cdk` peer requirement.

## 0.4.0

### Minor Changes

- 806e76b: feat: Angular/admin auth experience — session, guard, sign-in/up UI, users workspace (spec 054)
  - **`@forge-cms/angular` gains a cookie-first browser session.** Every `CmsApiService` request now
    sends `credentials: 'include'` (additive — same-origin fetch already did this by default; this is
    what makes a cross-origin deployment work once CORS allows it). No browser-session code path writes
    to `localStorage`/`sessionStorage` — the existing `authToken` Bearer path is unaffected, for
    machine/API-key consumers. New `signup()`/`logout()` methods alongside the existing `login()`
    (unchanged shape). `login`/`signup`/`logout` now throw the new `ApiAuthActionError` (`code`,
    `message`, `status`) carrying the server's own curated message instead of a generic string.
  - **New `ForgeAuthSession`** (`providedIn: 'root'`) — signals-based session state: `user`, `status`
    (`'loading' | 'authenticated' | 'anonymous' | 'error'`), `authenticated`, `loading`, `error`,
    `expired`, plus `login()`/`signup()`/`logout()` (none throw — check `authenticated()`/`error()`
    after) and `refresh()`/`ready()`. Bootstraps via exactly one `/api/auth/me` call regardless of how
    many guarded routes mount concurrently. A `401` on any request while authenticated flips the session
    to `anonymous`/`expired` without polling; a `403` never touches it.
  - **New `forgeAuthGuard(options?)`** — a functional `CanActivateFn`. Awaits the session's bootstrap,
    redirects an anonymous visitor to `signInPath` (default `/admin/login`) with a `returnUrl`, and
    — with `roles` — redirects an authenticated-but-unauthorized visitor to `forbiddenPath` (default
    `/admin`). UX only: every check is redundant with, never a substitute for, server-side enforcement.
  - **`@forge-cms/admin` gains `ForgeSignInComponent`/`ForgeSignUpComponent`** — reusable sign-in/sign-up
    pages (Volt UI, signals, accessible show/hide password toggle, `autocomplete`). Sign-up's input has
    no `role` field at all — structurally, not just visually, impossible to smuggle one through. **New
    `forgeAdminAuthRoutes({ signup? })`** mounts `login` (and `signup` only when explicitly enabled,
    matching `handleSignup`'s own opt-in default) with the same zero-assumption convention as
    `forgeAdminContentRoutes()`.
  - **New `ForgeUsersWorkspaceComponent`** — list/create/edit/delete users and reset a password
    (`updateUser(id, { password })`, already policy-checked), ported from `apps/www`'s app-local
    `UsersPage` onto the dedicated `/api/auth/users*` primitives (never the generic collection editor —
    `passwordHash` has no path to reach it). Adds last-admin UX on top: the sole admin's own
    delete/demote controls are disabled with an explanation, mirroring the new server-side invariant
    below.
  - **`ForgeAdminLayoutComponent`** now reads `ForgeAuthSession` instead of a hardcoded
    `localStorage.getItem('forge-auth-token')` check — its "Log out" button previously cleared only that
    local flag without ever calling the server logout endpoint, leaving the session cookie live; it now
    calls `session.logout()` for real. New `ForgeAdminConfig.signInPath` (default `/admin/login`)
    controls where "Log in" and the post-logout redirect go, for a host whose sign-in route predates
    `forgeAdminAuthRoutes()`'s convention.
  - **Last-admin invariant, `@forge-cms/auth`.** `UsersCollectionAuthAdapter.updateUser`/`deleteUser` now
    reject (a new `UserMutationError`, `reason: 'last-admin' | 'weak-password'`) any change that would
    leave the installation with zero admins — the sole admin demoting or deleting themselves, or being
    demoted/deleted by another admin — and reject a password-reset shorter than the configured policy
    (previously unchecked on `updateUser`, only on `createUser`/`signup`). A second admin makes both
    operations succeed normally again.
  - No behavior change to machine auth, the typed Local API, or any HTTP response shape for an existing,
    still-passing request. `apps/demo-aesthetics`'s own hand-rolled login/users UI is untouched — only its
    server `login.post.ts`/`me.get.ts` (previously hand-rolling `auth.login()`/`requireAuth()` directly and
    never setting a session cookie) were brought onto `handleLogin`/`handleMe`, and a new `logout.post.ts`
    added — required for the shared package's cookie-based client to work against that app at all.

## 0.3.0

## 0.2.0

### Minor Changes

- 7ec5e67: feat: embeddable content-admin orchestration — collections index, workspace, document editor (spec 052)
  - **`@forge-cms/admin`** gains a content-CRUD orchestration layer on top of the existing
    presentational components: `ForgeCollectionsIndexComponent` (every visible collection with a real
    document count and a link into its workspace), `ForgeCollectionWorkspaceComponent` (owns search,
    sort, status filter, and pagination query state, driving the existing `ForgeCollectionListComponent`
    via `collectionResource()`), `ForgeDocumentEditorComponent` (create/edit via `documentResource()`,
    validation-error mapping, and an unsaved-changes guard exposed as
    `canDeactivateForgeDocumentEditor`), `ForgeConfirmDialogComponent` (a reusable "are you sure?"
    overlay for delete), and `forgeAdminContentRoutes()` (the `collections`/`collections/:collection`
    route subtree, with the create/edit editor rendered as an overlay through the workspace's own
    `<router-outlet>`). `ForgeCollectionFormComponent` gained a `dirtyChange` output.
    `ForgeCollectionListComponent` now shows a title column (driven by a collection's `useAsTitle`)
    instead of always leading with a raw id, and its edit/delete icon buttons gained accessible names.
    None of the existing low-level components changed their own public signatures.
  - **`@forge-cms/core`**: `CollectionDefinition` gains an optional, purely additive
    `admin?: { label?, description?, useAsTitle?, defaultColumns? }` — presentational hints only, never
    validated against document data, never affecting the generated DB schema.
  - **`@forge-cms/runtime`**: `describeCollection` passes `admin.*` through to the client-facing
    `CollectionDescription` (preferring it over the existing slug-humanizing fallback).
  - **`@forge-cms/angular`**: `CollectionMeta` gains `useAsTitle`/`defaultColumns`; `CmsApiService`
    gains `setDocumentStatus()`, a thin convenience wrapper over `updateDocument` for a `drafts: true`
    document's `_status`.

  `apps/www` dogfoods the new layer (`collections.page.ts`/`collection-detail.page.ts` deleted in
  favor of `forgeAdminContentRoutes()`); `apps/demo-aesthetics` is unaffected (all changes are
  additive) and was not migrated. See
  [docs/specs/052-embeddable-content-admin.md](../docs/specs/052-embeddable-content-admin.md).

## 0.1.2

## 0.1.1

### Patch Changes

- d63d93f: feat: nested and/or queries, multi-field sort, findOne, and relation-array membership (spec 050)
  - **Nested boolean queries.** `DatabaseWhere` (`@forge-cms/db`) gains `{ and: [...] }` / `{ or: [...] }`
    groups that nest to arbitrary depth and compose with the existing field operators
    (`eq`/`ne`/`gt`/`gte`/`lt`/`lte`/`in`/`contains`). Existing flat queries (`{ status: 'published' }`)
    are unchanged and remain valid — `and`/`or` are additive, reserved top-level keys.
    `InMemoryDatabaseAdapter` (new `matchesWhere`), `LibSqlDatabaseAdapter` (drizzle `and`/`or`), and
    `D1DatabaseAdapter` (parenthesized parameterized SQL) all implement the same semantics, proven by a
    new shared cross-adapter query contract suite (`runDatabaseAdapterQueryContractTests`,
    `@forge-cms/testing/contracts`).
  - **`findOne()`** on the Local API (`ForgeCmsRuntime`/`operations.ts`, typed and untyped) returns the
    first matching document or `null` instead of throwing — the same access/hooks/drafts/populate
    pipeline as `find()`, with a real database-side `LIMIT 1` (no `count()` call, no fetch-then-slice).
  - **Multi-field sort.** `sort` accepts a field name (unchanged) or `{ field, order }[]` across
    `find`/`findOne` and all three adapters; stable tie-break (first field decides, ties fall through).
  - **Relation-array membership**: a new `containsValue` where-operator, valid only on `relation` fields,
    tests exact-element membership against a `relation({ many: true })` JSON array column —
    `Array.includes` in-process, `EXISTS (SELECT 1 FROM json_each(...) WHERE value = ?)` on libSQL/D1.
  - **Access-rule security, two fixes**: `mergeWhere` (`@forge-cms/runtime/access.ts`) now nests a
    consumer's `where` under the access constraint as `{ and: [accessConstraint, requestedWhere] }`
    instead of a shallow key-overwrite, so a consumer-supplied `or` can never escape row-level access
    control. Separately — and more seriously, caught by review before merge — an access constraint that
    legitimately resolves to `{ or: [] }` (a natural multi-tenant pattern: "this user belongs to zero
    tenants, so no branch of the read rule can ever be true") used to compile to _no SQL condition at all_
    on `LibSqlDatabaseAdapter`/`D1DatabaseAdapter`, returning every row instead of none — a real
    production auth-bypass on the only shipped SQL adapters, invisible on `InMemoryDatabaseAdapter` (which
    already got it right). Both are covered by regression tests, the second one run against a real libSQL
    database, not just InMemory.
  - **Validation, hardened after review**: `find`/`count`/`findOne` share one `validateWhere`/
    `validateSort` gate (`query-validation.ts`) that rejects unknown fields, a genuinely unknown operator
    name (including a typo mixed with a valid operator, e.g. `{ eq: 'a', contians: 'x' }`) while still
    allowing a fully non-operator-shaped object through as a bare equality value (matching a `json` field
    against a literal object — pre-existing, intentional behavior), `containsValue` on a non-relation
    field, and empty `and: []`/`or: []` groups, all as stable `ForgeError`s (400) — no adapter internals
    leak through, and a malformed sort entry (`?sort=[null]`) 400s instead of crashing into a 500.
    `_status` is now a valid sort/filter field on `drafts: true` collections. A `where` object mixing a
    flat key with `and`/`or` at the same level (`{ status: 'x', or: [...] }`) now correctly ANDs both
    instead of the flat key being silently dropped — this affects `matchesWhere` and both SQL builders too,
    not just validation.
  - **HTTP transport**: `?where=<url-encoded JSON>` carries a nested query (size-capped, strictly
    validated, 400 on malformed/oversized/non-object input); `sort=<url-encoded JSON array>` carries a
    multi-field sort. Existing flat `field=value`/`field[op]=value`/`sort=field&order=asc` query strings
    are unchanged.
  - **`@forge-cms/angular`**: `QueryOptions.where`/`sort` accept the same nested/multi-field shapes,
    serialized through the existing shared `buildQueryString` helper (existing flat-query URLs are
    byte-identical); `CmsApiService.findOne()` calls the list endpoint with `limit: 1`, no new server
    route.
  - **Typed Local API**: `TypedWhere` recurses through `and`/`or` keeping field-name narrowing at every
    level; `sort` accepts a typed multi-field list; `findOne` is fully typed.
  - `@forge-cms/core`'s `validateCollectionIdentifiers` now also rejects a field literally named `and`/
    `or` (reserved query keywords), the same way system field names are reserved.

## 0.1.0

## 0.0.2

## 0.2.0

### Minor Changes

- 1a9dec6: Refactor collection metadata: remove redundant `CollectionMeta.fields` and add `relation` metadata to `FieldMeta`. The admin form now renders `relation` fields and uses a native select for `select` fields.
- 83f3b66: Normalize all package versions to 0.1.0 before the first npm publish.

## 0.1.0

### Minor Changes

- Add `ApiAuthError` (thrown by write methods on a `401` response) and `CmsApiService.login(email, password)`.

### Patch Changes

- fa38e92: `createDocument`/`updateDocument` now throw `ApiValidationError` (with a `details: ApiFieldError[]` array) when the server responds with per-field validation errors, instead of a generic `Error`. Parses the actual response shape the write routes return today (`{ statusMessage, data: { errors } }`, via h3's `createError`) rather than the `{ error, details }` shape documented in ARCHITECTURE.md, which doesn't match reality for these two routes.
- fa38e92: Add `FieldMeta` and `CollectionMeta.fieldDefinitions` (field kind, label, required, select options) so clients can render schema-driven UI (tables, forms) instead of just field names. Additive — existing `CollectionMeta.fields: string[]` is unchanged.
- `toApiError` now parses the `{ error: string, details?: ApiFieldError[] }` envelope ARCHITECTURE.md documents, since `apps/www`'s write routes now delegate to `@forge-cms/runtime`'s handlers (which have always produced this shape) instead of hand-rolling h3 error responses. Supersedes the shape described in the `api-validation-error` changeset, which matched the old (now-removed) route implementation.
