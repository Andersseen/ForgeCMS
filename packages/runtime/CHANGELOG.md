# @forge-cms/runtime

## 1.14.1

### Patch Changes

- 8be83f0: Fixes for things an editor could do that lost work or could only fail.
  - **A `locale` the collection or global does not declare is now a `400`** that lists the valid ones, when reading and writing, in the Local API and over HTTP. Before, a typo stored a translation nothing ever showed. It must match exactly, so `es-MX` no longer reads as `es`: map the visitor's language to one of your `locales` first. Translations already stored under another code are kept; the Collections guide shows how to find them.
  - **Creating in an `upload: true` collection over HTTP needs the file.** A JSON `POST` is a `400`; `runtime.create` in server code still accepts one. **New** in the admin asks for the file and no longer offers its URL, type or size as text boxes. A multipart create also accepts numbers, booleans, lists and per-language texts, sent as JSON.
  - **The generic list of a collection managed by the auth adapter is read-only** and links to the Users page. Its refusal no longer reads "You don't have permission". Hosts with their own `collections` route pass the runtime: `describeCollections(runtime.getCollections(), runtime)`.
  - **The alternative text of an image is asked for**, in the picker and in the media library, instead of being filled with the file name.
  - **The title of a row opens its document.**
  - @forge-cms/core@1.14.1
  - @forge-cms/db@1.14.1
  - @forge-cms/auth@1.14.1
  - @forge-cms/storage@1.14.1
  - @forge-cms/api@1.14.1

## 1.14.0

### Minor Changes

- 59f8d58: `runtime.init()` is enough to serve requests when the tables already exist.
  - Before, only `syncSchema()` told the database adapter about your collections, and it also inspects the whole schema. A Worker had to pay for that on every start, or every query threw "Collection 'x' not registered". `init()` now registers all of them (versions, globals, uploads and the auth adapters' own tables included) without a query, so `syncSchema()` can move to your deployment.
  - New optional methods: `DatabaseAdapter.registerCollections(collections)` and `AuthAdapter.registerCollections()`. Custom adapters without them work as before.
  - `syncSchema()` is unchanged and is still the only thing that creates tables and refuses drift. If you skip it and a table is missing, the first query fails with the database's own error (`no such table`) instead of "not registered".
  - `InMemoryDatabaseAdapter` enforces unique fields from `init()`, not only after `syncSchema()`.

### Patch Changes

- Updated dependencies [59f8d58]
  - @forge-cms/db@1.14.0
  - @forge-cms/auth@1.14.0
  - @forge-cms/storage@1.14.0
  - @forge-cms/core@1.14.0
  - @forge-cms/api@1.14.0

## 1.13.1

### Patch Changes

- @forge-cms/core@1.13.1
- @forge-cms/db@1.13.1
- @forge-cms/auth@1.13.1
- @forge-cms/storage@1.13.1
- @forge-cms/api@1.13.1

## 1.13.0

### Minor Changes

- df668f2: The product says and shows only what it does.
  - The admin's default sidebar links **Collections** and **Users** only when their route is mounted under the layout, as it already did for the optional pages. Before, an admin without a users page still showed "Users", which led nowhere. If the layout's children are behind `loadChildren` it cannot tell, and both links stay. A `users` route mounted **outside** the layout's children loses its link: list it in `config.nav`. `DEFAULT_ADMIN_NAV` is unchanged.
  - `runtime.init()` logs one warning when a collection sets `versions: { autosave: true }`, which has never had an effect.
  - Every package README points to <https://forgecms.dev> and no longer mentions internal spec numbers.

- bc7d392: **Behaviour change over HTTP: a list without `limit` now returns the first 50 documents.** It used to return the whole collection, to anonymous visitors too, although the reference documented 50. The version history follows the same rule. If a client relied on getting everything, pass `limit` (up to 500) and follow `meta.hasNextPage` with `offset`. The Local API is unchanged: server code that omits `limit` still reads everything.
  - `limit=0` means "no documents, only the total" on every adapter. `InMemoryDatabaseAdapter` read it as "no limit", so development and production answered differently. The adapter contract suite checks it; a custom adapter that treats `0` as "no limit" now fails that suite.
  - `createForgeRouter` / `createForgeHandler` take `upload` (the limits `handleCreate` already had). Without it uploads stay unlimited, so set `upload: UPLOAD_PRESETS.conservative`.
  - `createForgeRouter` / `createForgeHandler` serve uploaded files at `{base}/media/<key>`, the URL an upload answers, with the owning document's read access. Before, that URL was a `404` unless you added a route. `files: false` turns it off.
  - `_storageKey`, the internal name of a stored object, is no longer in any response or in Local API reads with `overrideAccess: false`. Trusted server code still sees it.

### Patch Changes

- Updated dependencies [df668f2]
- Updated dependencies [bc7d392]
  - @forge-cms/core@1.13.0
  - @forge-cms/db@1.13.0
  - @forge-cms/api@1.13.0
  - @forge-cms/auth@1.13.0
  - @forge-cms/storage@1.13.0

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
  - @forge-cms/db@1.12.0
  - @forge-cms/api@1.12.0
  - @forge-cms/auth@1.12.0
  - @forge-cms/storage@1.12.0

## 1.11.1

### Patch Changes

- c3be5d3: Security and reliability fixes (spec 120). No data migration. Upgrade all `@forge-cms/*` packages together.

  **Access control.** Field `access` rules now apply at every depth: fields inside `group`, `array` and `blocks` are filtered from every read (REST, Local API with `overrideAccess: false`, populated relations, versions, globals) and refused on write with `403`; before, only top-level rules were enforced. A partial save that omits a protected nested value keeps it. Version history no longer follows from being able to read the document: the read rule is applied to each version, and on a `drafts: true` collection unpublished versions need update access (or a write role when the collection has no `access.update`). A query returned by `access.create` is enforced on the final document, after defaults and hooks (`403`, nothing written); before, it was ignored. With `createForgeRouter`, configuring `routes.bootstrap` keeps public signup closed until the first administrator exists; before, the first public signup became administrator without the installation secret. `handleSignup` takes the same option as `requireInitialized`, backed by the optional `AuthAdapter.hasUsers()`.

  **Queries.** Filters mean the same on InMemory, libSQL and D1: `null` matches missing values, `ne` is the exact opposite of `eq` (so it now includes documents without a value on libSQL and D1), `contains` is literal text (`%` and `_` are no longer wildcards, and D1's 50-byte pattern limit no longer applies). Unknown operators, `in` without a list, values of the wrong type and inherited names such as `constructor` are answered with a typed `400`; before, some were a `500` and some matched nothing.

  **Admin.** Localized titles, cells, relation labels and pickers show a translation (the admin's language, then the collection's default, then any) instead of `[object Object]` or an id. The Analytics link is shown to administrators only, like its endpoint.

  **What may need your attention:** callers that relied on writing a protected nested field, on creating documents outside their own `access.create` query, on non-editors reading draft versions, on the first public signup becoming administrator while `routes.bootstrap` is configured, or on `%`/`_` as wildcards will see different results. If you copied the `bootstrap-admin` route from an earlier Small project guide or Angular quickstart, replace it with `handleBootstrapAdmin` and an installation secret.

- Updated dependencies [c3be5d3]
  - @forge-cms/core@1.11.1
  - @forge-cms/db@1.11.1
  - @forge-cms/auth@1.11.1
  - @forge-cms/api@1.11.1
  - @forge-cms/storage@1.11.1

## 1.11.0

### Minor Changes

- d821478: Rich-text and media authoring (spec 119). Additive; the stored rich-text format is unchanged and every existing value still validates and round-trips byte-for-byte. Core: the portable `forge-richtext-1` profile over the existing open `RichTextNode` tree — `parseRichTextProfile`, `inspectRichText`, `canonicalRichTextBlock`, `isRichTextContent` (now iterative: a deeply nested tree no longer overflows the stack), the link policy `checkRichTextHref` (http, https, mailto, tel and relative only; `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, control characters, backslashes and protocol-relative URLs are refused), the framework-independent render model `toRichTextRenderModel` and `richTextPlainText`, plus an optional `richtext({ media: { collection } })` that names the upload collection images come from. Runtime: such a `media` collection must be an upload collection (refused at startup otherwise), and descriptions carry it. Angular: the same helpers, `FieldMeta.media`, and an optional `<forge-rich-text>` renderer that never uses `innerHTML`, renders unsafe links as inert text, renders unknown nodes through a host renderer or a safe fallback, and resolves images through a host callback (no URLs are stored). Admin: the rich-text field is a real editor (ProseMirror, loaded lazily in its own chunks) with headings, quotes, lists, bold/italic/underline/inline code, links with an accessible panel and validation, images chosen from or uploaded to the configured upload collection with alt text or an explicit decorative flag, undo/redo, a single-tab-stop toolbar, safe paste, read-only mode and a lossless "Edit as JSON" view; content it cannot represent is kept as protected blocks and written back unchanged. The editor preview renders rich text with `<forge-rich-text>`. English and Spanish messages included. Testing: `RICHTEXT_FIXTURES`, a shared legacy/modern/unknown/unsafe/malformed fixture set, from `@forge-cms/testing/contracts`. Nothing changes for a schema or host that does not opt in, and no migration is needed.

### Patch Changes

- Updated dependencies [d821478]
  - @forge-cms/core@1.11.0
  - @forge-cms/api@1.11.0
  - @forge-cms/auth@1.11.0
  - @forge-cms/db@1.11.0
  - @forge-cms/storage@1.11.0

## 1.10.0

### Minor Changes

- 368b83f: Advanced editorial authoring (spec 118). Additive and opt-in. Core: optional `admin.visibleWhen` on every field — a declarative, serialisable condition (`eq`, `ne`, `in`, `isSet`) over a sibling field in the same collection, group, array row or block — plus `evaluateFieldCondition`, `validateFieldConditions` and the `FieldCondition`/`FieldAdminOptions` types; `defineCollection`/`defineGlobal` now reject a malformed, unknown-sibling, self-referencing, cyclic or composite-target condition. Runtime: collection/global descriptions carry `visibleWhen`. Angular: `FieldMeta.visibleWhen`, `FieldVisibilityCondition` and a re-export of `evaluateFieldCondition`. Admin: the form hides fields whose condition does not hold (presentation only — hidden values are kept and submitted, and the server still validates and authorises them; a server error on a hidden field is explained instead of swallowed); selected relations get an **Open** link to the target document in a new tab at the admin's real mount path, and a target the lookup did not return is labelled "Unavailable document"; and `forgeAdminContentRoutes({ preview })` adds an editor **Preview** of the unsaved values through the existing preview endpoint (latest request wins, abortable, never persisted), with an optional per-collection host renderer (`FORGE_ADMIN_PREVIEW`). History and Preview are now code-split. English and Spanish messages included. Nothing changes for a schema or host that does not opt in.

### Patch Changes

- Updated dependencies [368b83f]
  - @forge-cms/core@1.10.0
  - @forge-cms/api@1.10.0
  - @forge-cms/auth@1.10.0
  - @forge-cms/db@1.10.0
  - @forge-cms/storage@1.10.0

## 1.9.0

### Minor Changes

- 2943e0e: Professional editorial workspace and recovery (spec 117). Additive. Admin: URL-addressable list state (`q`, `status`, `sort`, `page`, repeated `f=field:op:value`, validated against the schema and bounded), schema-aware server-side filters (only operators every adapter implements identically), opt-in host columns through `forgeAdminContentRoutes({ lists })` plus a browser-local column chooser, browser-local saved views, bounded permission-aware bulk publish/unpublish with per-document results and the existing `expectedUpdatedAt` guard, and document history with field-aware comparison and a confirmed, revision-guarded restore (`ForgeDocumentHistoryComponent`, `diffVersions`). Angular: `CmsApiService.listDocumentVersions/getDocumentVersion/restoreDocumentVersion`, `ForgeDocumentVersion`. Runtime: `restoreVersion` and the restore route accept the optional `Forge-Expected-Updated-At` precondition (a stale restore is refused with 409 and writes nothing); collection descriptions report `versions: true`; and, with access enforced, a `where`/`sort` on a field the caller may not read is now refused with `INVALID_QUERY` instead of acting as an oracle for hidden values (trusted Local API calls are unchanged). Testing: `runEditorialQueryContractTests` / `editorialQueryCollection` in `@forge-cms/testing/contracts`. Nothing changes for a host that does not opt in, except the query-oracle refusal.

### Patch Changes

- @forge-cms/auth@1.9.0
- @forge-cms/db@1.9.0
- @forge-cms/storage@1.9.0
- @forge-cms/core@1.9.0
- @forge-cms/api@1.9.0

## 1.8.0

### Minor Changes

- c057fa4: Media library, API-key administration and persistent settings (spec 116). Additive and opt-in. Runtime: `createForgeRouter({ routes: { apiKeys: { keys, admin, scopes, allowDelete? } } })` serves `/auth/api-keys` (list, create, get, revoke, optional delete) for signed-in administrators only — CSRF-checked, bounded, host-approved scopes, safe projections, `no-store`, the plaintext key only in the create response — plus `GET /v1/globals` (field descriptions); the handlers are also exported (`handleListApiKeys`, `handleCreateApiKey`, …). Angular: `CmsApiService.listApiKeys/createApiKey/revokeApiKey/deleteApiKey/getGlobals`. Admin: lazy route helpers `forgeAdminMediaRoutes()`, `forgeAdminApiKeyRoutes()`, `forgeAdminSettingsRoutes({ global })`, and `forgeAdminPlatformNav()` for navigation that lists only what a host mounted, all in English and Spanish. Nothing changes for a site that does not mount them.

### Patch Changes

- @forge-cms/core@1.8.0
- @forge-cms/db@1.8.0
- @forge-cms/auth@1.8.0
- @forge-cms/storage@1.8.0
- @forge-cms/api@1.8.0

## 1.7.0

### Patch Changes

- @forge-cms/core@1.7.0
- @forge-cms/db@1.7.0
- @forge-cms/auth@1.7.0
- @forge-cms/storage@1.7.0
- @forge-cms/api@1.7.0

## 1.6.0

### Minor Changes

- cab4787: `@forge-cms/runtime/h3` exports `resolveCloudflareEnv(event)` (spec 114). On Cloudflare an _internal_ Analog page-server load (`price.server.ts` `load({ event })`, run during SSR) executes on a context with no `cloudflare` key — verified on a brand-new workerd isolate with Analog 3.2, Nitro 2, H3 1.15 and local D1 — so `event.context.cloudflare?.env` is empty there even though API routes have it. The helper returns `event.context.cloudflare.env` when present and otherwise the bindings Nitro's `cloudflare-module` entry leaves on `globalThis.__env__`, accepted only when it is a non-null object. It never reads `process.env`, and returns `undefined` on Node. `createForgeHandler`'s default is unchanged.

  `handleBootstrapAdmin` / `createForgeRouter` `routes.bootstrap.secret` may now be `(env) => string | undefined`: the function receives the request's platform `env` (a Cloudflare binding such as `env.SETUP_TOKEN`), which its documentation already promised but could not do. A zero-argument function or a string keeps working; a missing or too-short secret is still a configuration error, never an open endpoint.

### Patch Changes

- @forge-cms/core@1.6.0
- @forge-cms/db@1.6.0
- @forge-cms/auth@1.6.0
- @forge-cms/storage@1.6.0
- @forge-cms/api@1.6.0

## 1.5.0

### Minor Changes

- 072d8f6: Server onboarding foundations (spec 113). All additive:
  - `adapters.storage` is optional when no collection has `upload: true` (`AdapterSetInput`); uploads without storage are refused when the runtime is created, and an omitted adapter is never initialised or silently replaced by memory.
  - `handleBootstrapAdmin` and `AuthAdapter.bootstrapAdmin` provision the first administrator behind an installation secret (`x-forge-setup-secret`), never first-visitor-wins, with `409` once initialised and exactly one winner among concurrent requests. Public signup semantics are unchanged.
  - `handleListUsers`/`handleCreateUser`/`handleUpdateUser`/`handleDeleteUser` expose the existing user-management API (admin only, CSRF-checked, bounded, hash-free).
  - `createForgeRouter` and the optional `@forge-cms/runtime/h3` entry (`createForgeHandler`) serve the HTTP API from one catch-all route. Users, bootstrap, signup, login-code and versions routes are off unless enabled.

### Patch Changes

- Updated dependencies [072d8f6]
- Updated dependencies [072d8f6]
  - @forge-cms/core@1.5.0
  - @forge-cms/auth@1.5.0
  - @forge-cms/api@1.5.0
  - @forge-cms/db@1.5.0
  - @forge-cms/storage@1.5.0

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
  - @forge-cms/auth@1.4.0
  - @forge-cms/api@1.4.0
  - @forge-cms/db@1.4.0
  - @forge-cms/storage@1.4.0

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
- @forge-cms/db@1.3.0
- @forge-cms/auth@1.3.0
- @forge-cms/storage@1.3.0
- @forge-cms/api@1.3.0

## 1.2.0

### Minor Changes

- 98fb90e: Security and editorial reliability (spec 110). All changes are additive or tighten behavior that was unsafe.
  - **Upload bounds.** With `upload.maxFileSize` (or the new `upload.maxBodyBytes`) the multipart body is counted
    while it is read and refused with `413 PAYLOAD_TOO_LARGE` instead of being buffered first. `maxBodyBytes`
    defaults to `maxFileSize` + 1 MiB. With no limit configured nothing changes: there is still no default cap.
  - **Content check.** With `upload.mimeTypes`, a PNG, JPEG, GIF, WebP, AVIF or PDF whose leading bytes do not
    match its declared type is `400`.
  - **New preset** `UPLOAD_PRESETS.conservative` (10 MiB, raster images and PDF) and the `UploadLimits` type.
  - **File delivery.** `handleFile` always sends `X-Content-Type-Options: nosniff`, and serves HTML, SVG, XML,
    scripts and other non-media types as sandboxed downloads. `inlineContentTypes` opts a type back in. This
    does not cover a public bucket or CDN URL.
  - **Storage keys** no longer contain path separators or control characters from the file name.
  - **Malformed or aborted multipart bodies** are `400` instead of `500`.
  - **`update({ expectedUpdatedAt })`** commits only if the document is still at that revision, checked
    atomically with the write; otherwise `409 CONCURRENT_MODIFICATION`. Omitting it keeps the old behavior.
  - **Hook failures** are logged through the Forge logger with the phase, collection and error class/code only,
    never the error's message, stack or properties.

### Patch Changes

- @forge-cms/core@1.2.0
- @forge-cms/db@1.2.0
- @forge-cms/auth@1.2.0
- @forge-cms/storage@1.2.0
- @forge-cms/api@1.2.0

## 1.1.0

### Minor Changes

- 8e597ae: ForgeCMS 1.1.0 — roadmap V2-01 (Foundation, Security & Release Governance) and Angular 22 for the admin.

  **Admin on Angular 22 (spec 103).** The `@angular/{cdk,common,compiler-cli,core,forms,platform-browser,router}` peers widen from `^21.2.0` to `^21.2.0 || ^22.0.0`, the optional `@babel/core` peer to `^7.28.0 || ^8.0.0` (Angular 22.1+ links with Babel 8), and `lumen-icons` to `^0.2.0 || ^0.3.0`. Angular 21 consumers are unaffected; `@voltui/components` stays `^1.0.1` (install 1.3.2+ on Angular 22, with `lumen-icons` 0.3.1+).

  **Admin accessibility (spec 104).** A "Skip to main content" link, a labelled `Admin` navigation landmark, a breadcrumb `nav` list with `aria-current="page"`, and a `main` landmark around the routed page and the sign-in/sign-up pages (dropped when the host already provides a `main` landmark). Focus moves to the main region when a navigation would strand it on `<body>`. "Log in", "Exit" and each sidebar entry are a single Tab stop. No API or configuration change.

  **Password work factor and rehash-on-login (spec 105).** `UsersCollectionAuthAdapter` gains `passwordHashing: { iterations }` (PBKDF2-HMAC-SHA256; default 100 000, unchanged) and the presets `PASSWORD_HASHING_PRESETS.workers` (100 000, sized for the Cloudflare Workers Free plan's 10 ms CPU) and `.node` (600 000). A raised work factor writes versioned hashes (`$pbkdf2-sha256$i=…`); every older hash, including 1.0's, keeps verifying and is upgraded on the user's next successful login (compare-and-set, sessions kept). At the default nothing stored changes, so a rollback to 1.0 keeps working.

  **Certified login/signup throttles (spec 106).** `@forge-cms/runtime` adds `DatabaseAuthThrottle` (portable: counters in the application's own database — libSQL, D1 including Pages — compare-and-set increments, keys stored as digests, `prune()`, `forClient()` for routes that know the client address) and `rateLimitBindingAuthThrottle` (Cloudflare Workers Rate Limiting bindings). Both use the documented keys (login per client and per account, signup per client). Handlers without `throttle` are unchanged.

  **Session revocation (spec 107).** `AuthAdapter` gains the optional `revokeSessions(userId)`; `UsersCollectionAuthAdapter` implements it with the existing `_sessionVersion` mechanism, and `@forge-cms/runtime` adds `handleLogoutEverywhere` ("sign out everywhere": every earlier session of the signed-in user, cookie or Bearer, is refused on its next request). `handleLogout` is unchanged. The 1.x revocation policy is documented in the browser-auth guide.

### Patch Changes

- Updated dependencies [8e597ae]
  - @forge-cms/auth@1.1.0
  - @forge-cms/core@1.1.0
  - @forge-cms/db@1.1.0
  - @forge-cms/storage@1.1.0
  - @forge-cms/api@1.1.0

## 1.0.0

### Major Changes

- 8e5ed0d: ForgeCMS 1.0 compatibility commitment. This is a version milestone, not a behavioural change: it introduces no new feature relative to the final `0.13.x`
  line. The stable public surface was frozen in `0.13.0` (U03) and the 0.12 certification work (R01–R04) supplies the evidence. From `1.0.0` the semver and
  deprecation rules in `docs/SUPPORT.md` apply.

### Patch Changes

- Updated dependencies [8e5ed0d]
  - @forge-cms/core@1.0.0
  - @forge-cms/db@1.0.0
  - @forge-cms/auth@1.0.0
  - @forge-cms/storage@1.0.0
  - @forge-cms/api@1.0.0

## 1.0.0-rc.2

### Patch Changes

- @forge-cms/core@1.0.0-rc.2
- @forge-cms/db@1.0.0-rc.2
- @forge-cms/auth@1.0.0-rc.2
- @forge-cms/storage@1.0.0-rc.2
- @forge-cms/api@1.0.0-rc.2

## 1.0.0-rc.1

### Patch Changes

- @forge-cms/core@1.0.0-rc.1
- @forge-cms/db@1.0.0-rc.1
- @forge-cms/auth@1.0.0-rc.1
- @forge-cms/storage@1.0.0-rc.1
- @forge-cms/api@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- ForgeCMS 1.0 compatibility commitment. This is a version milestone, not a behavioural change: it introduces no new feature relative to the final `0.13.x`
  line. The stable public surface was frozen in `0.13.0` (U03) and the 0.12 certification work (R01–R04) supplies the evidence. From `1.0.0` the semver and
  deprecation rules in `docs/SUPPORT.md` apply.

### Patch Changes

- Updated dependencies
  - @forge-cms/core@1.0.0-rc.0
  - @forge-cms/db@1.0.0-rc.0
  - @forge-cms/auth@1.0.0-rc.0
  - @forge-cms/storage@1.0.0-rc.0
  - @forge-cms/api@1.0.0-rc.0

## 0.13.4

### Patch Changes

- 47b0f72: Documentation only (roadmap 0.12 / R04, spec 091): the README shipped in every package now describes what the package is, who needs it, its stable entry points, its server/browser boundary and its support status.
  `@forge-cms/api`, `runtime`, `auth`, `storage`, `core` and `testing` no longer say the implemented CRUD runtime, request handling, authentication and storage are future work. No code, export, option or default changed.
- Updated dependencies [47b0f72]
  - @forge-cms/core@0.13.4
  - @forge-cms/db@0.13.4
  - @forge-cms/auth@0.13.4
  - @forge-cms/storage@0.13.4
  - @forge-cms/api@0.13.4

## 0.13.3

### Patch Changes

- c2a124f: Collection and global metadata (`GET /api/content/collections`, `describeCollections`) no longer lists fields that no role can read or write (`access: { read: [], write: [] }`), such as the users collection's `passwordHash` and `_sessionVersion`. Found by the R03 staging rehearsal; no data was ever exposed, only the field names.
  - @forge-cms/core@0.13.3
  - @forge-cms/db@0.13.3
  - @forge-cms/auth@0.13.3
  - @forge-cms/storage@0.13.3
  - @forge-cms/api@0.13.3

## 0.13.2

### Patch Changes

- @forge-cms/auth@0.13.2
- @forge-cms/db@0.13.2
- @forge-cms/storage@0.13.2
- @forge-cms/core@0.13.2
- @forge-cms/api@0.13.2

## 0.13.1

### Patch Changes

- 430bf68: Fixes found by measuring reliability (roadmap 0.12 / R02, spec 089):
  - `@forge-cms/db`, `@forge-cms/cloudflare`: a page request with an `offset` and no `limit` — `GET /api/v1/<collection>?offset=N`, or `find({ offset })` — failed with a SQL syntax error on the libSQL and D1 adapters (SQLite rejects `OFFSET` without `LIMIT`) while the in-memory adapter served it. Both adapters now page correctly; the shared query contract covers it for every adapter.
  - `@forge-cms/runtime`: relation population looked up every distinct target of a page in ONE `id in (…)`. Cloudflare D1 allows 100 bound parameters per statement, so a depth-1 page referencing more than 100 distinct targets (50 rows × 3 tags from 150 tags) failed with "too many SQL variables" (a 500). Lookups are now chunked at 80 distinct ids per statement: database calls grow with the number of distinct targets, never with the number of rows.
  - `@forge-cms/runtime`: an unexpected dependency failure in an HTTP handler, or a failed storage cleanup, no longer logs the original error object or message. A database driver or storage SDK error can quote a connection string, key id or token; the log now carries the error's class name and short machine code only (as the auth handlers already did, spec 069). HTTP responses were already generic.
  - `@forge-cms/testing`: contract helpers shared by the concurrency suites are now unit-tested, and the winner-dependent assertions are index-based. No change to what the contracts assert.

- Updated dependencies [430bf68]
  - @forge-cms/db@0.13.1
  - @forge-cms/auth@0.13.1
  - @forge-cms/storage@0.13.1
  - @forge-cms/core@0.13.1
  - @forge-cms/api@0.13.1

## 0.13.0

### Patch Changes

- @forge-cms/core@0.13.0
- @forge-cms/db@0.13.0
- @forge-cms/auth@0.13.0
- @forge-cms/storage@0.13.0
- @forge-cms/api@0.13.0

## 0.12.1

### Patch Changes

- 5383b69: Expose the existing `defineField.date({ withTime: true })` option in field metadata: `FieldDescription.withTime` (runtime `describeField`) and `FieldMeta.withTime` (Angular), so a client can render a date-time control for it. Additive and optional; the wire format is unchanged.
  - @forge-cms/core@0.12.1
  - @forge-cms/db@0.12.1
  - @forge-cms/auth@0.12.1
  - @forge-cms/storage@0.12.1
  - @forge-cms/api@0.12.1

## 0.12.0

### Patch Changes

- @forge-cms/core@0.12.0
- @forge-cms/db@0.12.0
- @forge-cms/auth@0.12.0
- @forge-cms/storage@0.12.0
- @forge-cms/api@0.12.0

## 0.11.0

### Patch Changes

- Updated dependencies [0c1b62c]
  - @forge-cms/storage@0.11.0
  - @forge-cms/auth@0.11.0
  - @forge-cms/db@0.11.0
  - @forge-cms/core@0.11.0
  - @forge-cms/api@0.11.0

## 0.10.2

### Patch Changes

- Updated dependencies [8e6941f]
  - @forge-cms/db@0.10.2
  - @forge-cms/auth@0.10.2
  - @forge-cms/core@0.10.2
  - @forge-cms/storage@0.10.2
  - @forge-cms/api@0.10.2

## 0.10.1

### Patch Changes

- @forge-cms/core@0.10.1
- @forge-cms/db@0.10.1
- @forge-cms/auth@0.10.1
- @forge-cms/storage@0.10.1
- @forge-cms/api@0.10.1

## 0.10.0

### Patch Changes

- @forge-cms/core@0.10.0
- @forge-cms/db@0.10.0
- @forge-cms/auth@0.10.0
- @forge-cms/storage@0.10.0
- @forge-cms/api@0.10.0

## 0.9.3

### Patch Changes

- Updated dependencies [5aa0bfe]
  - @forge-cms/db@0.9.3
  - @forge-cms/auth@0.9.3
  - @forge-cms/core@0.9.3
  - @forge-cms/storage@0.9.3
  - @forge-cms/api@0.9.3

## 0.9.2

### Patch Changes

- @forge-cms/core@0.9.2
- @forge-cms/db@0.9.2
- @forge-cms/auth@0.9.2
- @forge-cms/storage@0.9.2
- @forge-cms/api@0.9.2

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
  - @forge-cms/db@0.9.1
  - @forge-cms/auth@0.9.1
  - @forge-cms/api@0.9.1
  - @forge-cms/storage@0.9.1

## 0.9.0

### Patch Changes

- @forge-cms/core@0.9.0
- @forge-cms/db@0.9.0
- @forge-cms/auth@0.9.0
- @forge-cms/storage@0.9.0
- @forge-cms/api@0.9.0

## 0.8.3

### Patch Changes

- 3acc19a: `runtime.reconcileStorage()` is now a no-op that returns an empty report when no collection is
  upload-enabled. It used to throw `Collection '_forge_storage_intents' not registered` on such a site,
  because `syncSchema()` only creates the intents table where uploads exist. Found by the roadmap 0.7
  M03 upgrade/backup rehearsal (spec 073), whose recovery runbook runs `reconcileStorage()` after every
  restore.
  - @forge-cms/core@0.8.3
  - @forge-cms/db@0.8.3
  - @forge-cms/auth@0.8.3
  - @forge-cms/storage@0.8.3
  - @forge-cms/api@0.8.3

## 0.8.2

### Patch Changes

- dc7fd17: Reviewed migrations (spec 072, roadmap 0.7 M02). You can now apply the changes `syncSchema()` refuses
  (renames, backfills, enabling drafts, index replacements) as ordered, reviewed, declarative migrations:

  ```ts
  import { defineMigration } from '@forge-cms/db';

  const migrations = [
    defineMigration({
      id: '20260929_001_posts_headline_to_title',
      description: 'Rename posts.headline to title',
      destructive: true,
      statements: [{ sql: 'ALTER TABLE "posts" RENAME COLUMN "headline" TO "title"' }]
    })
  ];
  const report = await runtime.runMigrations(migrations, { allowDestructive: true });
  ```

  - Each migration commits as **one transaction** together with its entry in the new `_forge_migrations`
    ledger, on libSQL (`client.batch(…, 'write')`) and D1 (`batch()`). A migration that already ran is
    skipped, an edited one fails with `MIGRATION_CHECKSUM_MISMATCH`, and a reordered or removed one fails
    with `MIGRATION_HISTORY_MISMATCH` before anything runs. Two concurrent runners cannot both run the
    same position.
  - Failures are typed (`MigrationError`) and truthful: rolled back and recorded as failed, applied
    (including after a lost response), or outcome unknown. A failed migration runs again only with
    `retryFailed`/`replaceFailed`; destructive ones need `allowDestructive`.
  - `runtime.runMigrations()` reports `planSchema()` before and after, and runs the safe `syncSchema()`
    remainder. A post-flight problem is reported as committed, never as rolled back.
  - `runtime.planMigrations()` and `runtime.readMigrationHistory()` give read-only preflight and history.
  - `resetBaseline` replaces spec 070's manual `DELETE FROM "_forge_schema"` for semantic conversions.
  - New optional `DatabaseAdapter.runMigrations?()`/`readMigrationHistory?()`, implemented by
    `LibSqlDatabaseAdapter` and `D1DatabaseAdapter`. Custom adapters keep compiling; InMemory reports
    `MIGRATION_UNSUPPORTED`.
  - `@forge-cms/testing/contracts` adds `runMigrationContractTests`.

  `syncSchema()` and `init()` are unchanged and never run migrations. There are no down migrations and
  no CLI.

- Updated dependencies [dc7fd17]
  - @forge-cms/db@0.8.2
  - @forge-cms/auth@0.8.2
  - @forge-cms/storage@0.8.2
  - @forge-cms/core@0.8.2
  - @forge-cms/api@0.8.2

## 0.8.1

### Patch Changes

- @forge-cms/core@0.8.1
- @forge-cms/db@0.8.1
- @forge-cms/auth@0.8.1
- @forge-cms/storage@0.8.1
- @forge-cms/api@0.8.1

## 0.8.0

### Minor Changes

- c1537c1: Detect schema drift and plan safe upgrades (spec 070, roadmap 0.7 M01).

  **Behaviour change:** on libSQL and D1, `syncSchema()` no longer reports success for a database it
  did not bring in line. It plans first. Fresh tables and safe additive changes run as one
  transaction. Anything that needs a reviewed migration throws `SchemaDriftError` with **nothing
  executed**, in any table. Examples: a removed field, a type change, `localized` or relation `many`
  toggled, a new required field on a non-empty table, `drafts`/`upload` enabled on a non-empty table,
  `unique` ⇄ `index` on the same field, a stale unique index, or a new unique index over duplicate rows.
  Renames are never guessed. Check a deployed database with `runtime.planSchema()` before upgrading; see
  `docs/SCHEMA-UPGRADES.md`.
  - `@forge-cms/db`:
    - `SchemaPlan`, `SchemaChange`, `SchemaChangeKind`, `SchemaChangeClassification`,
      `SchemaDriftError`, `isSchemaDriftError`, `formatSchemaPlan`, `mergeSchemaPlans` and
      `SCHEMA_BASELINE_TABLE`;
    - optional `DatabaseAdapter.planSchema(collections)`;
    - `planSqliteSchema`/`syncSqliteSchema` over a `SqliteSchemaExecutor`;
    - `desiredTableSchema` (the one model DDL and planning share).
    - `LibSqlDatabaseAdapter` and `InMemoryDatabaseAdapter` implement `planSchema` (InMemory's plan is
      always empty).
    - A new internal table, `_forge_schema`, records each table's semantic baseline (kind, localized,
      cardinality, target, required, default).
    - `generateAddColumnSql` is deprecated.
  - `@forge-cms/cloudflare`: `D1DatabaseAdapter` implements `planSchema` and plans before `syncSchema`.
  - `@forge-cms/auth`: optional `AuthAdapter.planSchema()`, implemented by
    `UsersCollectionAuthAdapter` (`_forge_bootstrap`), `ApiKeyAuthAdapter` (`_forge_api_keys`) and
    `CompositeAuthAdapter`.
  - `@forge-cms/runtime`: `ForgeCmsRuntime.planSchema()` covers collections, globals, versions,
    storage intents and the auth adapter's tables. `syncSchema()` refuses before touching any table.
    Spec 062's duplicate-version diagnostic is unchanged.
  - `@forge-cms/testing`: `runSchemaDriftContractTests` (from `@forge-cms/testing/contracts`).

### Patch Changes

- Updated dependencies [c1537c1]
  - @forge-cms/db@0.8.0
  - @forge-cms/auth@0.8.0
  - @forge-cms/storage@0.8.0
  - @forge-cms/core@0.8.0
  - @forge-cms/api@0.8.0

## 0.7.0

### Minor Changes

- 0d39736: Bound authentication abuse and certify the auth surface (spec 069, roadmap 0.6 H04).

  **Breaking for misconfigured deployments:** without `devMode: true`, `UsersCollectionAuthAdapter` and
  `SignedTokenAuthAdapter` now refuse an `AUTH_SECRET` shorter than 32 bytes (UTF-8). A missing secret
  never enables development mode: replace `devMode: !env.AUTH_SECRET` with an explicit development
  signal (for Analog/Nitro, `import.meta.dev === true`). Generate a secret with `openssl rand -base64 48`.
  - `@forge-cms/auth`: `PasswordPolicy.maxLength` (default 1024, at most 4096; the same string-length
    definition as `minLength`, validated at construction). Passwords outside the policy are refused
    before hashing on create, signup and `updateUser`; an over-long login password is
    `invalid-credentials` before any lookup. An unknown email now performs the same single PBKDF2
    verification as a wrong password (against a fixed dummy hash). Emails over 254 characters are
    `invalid-email`; names over 256 characters are the new `invalid-name` reason (also a
    `UserMutationError` reason, with `invalid-email`, for `updateUser`). Forge's own signed tokens over
    8192 characters and API keys over 128 characters after the prefix are refused before any decode,
    HMAC, hash or database lookup. `PasswordPolicy` and `UsersCollectionAuthAdapterOptions` are exported.
  - `@forge-cms/runtime`: `handleLogin`/`handleSignup` read the body through the new
    `readBoundedJsonObject` (8 KiB by default, `maxBodyBytes` to change it; a stream cap, not just
    `Content-Length`) and answer `413 PAYLOAD_TOO_LARGE`. The optional `throttle` option
    (`AuthAttemptThrottle`) lets a host plug in its own limiter, called once per attempt before any
    credential work; a denial is `429 RATE_LIMITED` with an optional validated `Retry-After`. New
    `PayloadTooLargeError`, `RateLimitedError`, and `ForgeErrorCode` members `PAYLOAD_TOO_LARGE` and
    `RATE_LIMITED`. A JSON `null` auth body is now a `400` (it was a `500`). Unexpected auth failures are
    logged as `{ operation, error }` (the error's class name) only, never the error message.

### Patch Changes

- Updated dependencies [0d39736]
  - @forge-cms/auth@0.7.0
  - @forge-cms/core@0.7.0
  - @forge-cms/db@0.7.0
  - @forge-cms/storage@0.7.0
  - @forge-cms/api@0.7.0

## 0.6.0

### Minor Changes

- 1c22996: Auth-managed collections can no longer be mutated through generic collection CRUD (spec 061). This
  closes the last open part of roadmap H02: the users collection could still be created into, updated and
  deleted through `runtime.create/update/delete` and `POST/PUT/PATCH/DELETE /api/v1/users`, bypassing
  everything `UsersCollectionAuthAdapter` enforces — the last-admin invariant, first-admin provisioning,
  password hashing, email normalisation and session versioning. A trusted `runtime.delete({ collection:
'users', id })` removed the only administrator; a hand-rolled `withAuthFields` users collection let an
  editor promote themselves to admin.

  **Behaviour change (breaking for anyone who wrote users through the generic content API).**
  `AuthAdapter` gains one optional method, `managesCollection?(slug): boolean`. Adapters that keep users
  in a Forge collection declare it: `UsersCollectionAuthAdapter` claims exactly its configured
  `collection` (not the literal `'users'`), and `CompositeAuthAdapter` claims whatever any child claims.
  `@forge-cms/runtime` then refuses every `create`/`update`/`delete` of a claimed collection — Local API
  with `overrideAccess` `true` (the default) or `false`, and HTTP — with the new
  `AuthManagedCollectionError`: HTTP `403`, code `AUTH_MANAGED_COLLECTION`, the same message for every
  caller and for a document that does not exist. The refusal happens before hooks, access checks and any
  read or write, so it has no side effects. `restoreVersion` and relation cascade/set-null are covered too;
  deleting a document that a managed collection references with `onDelete: 'cascade' | 'set-null'` is now
  rejected up front (`400`) instead of writing into it. Reads, other collections and adapters that omit
  `managesCollection` (`ExternalAuthAdapter`, `SignedTokenAuthAdapter`, `ApiKeyAuthAdapter`,
  `InMemoryAuthAdapter`, custom adapters) are unaffected. Use `createUser` / `updateUser` / `deleteUser` /
  `signup` (and the host's `/api/auth/users*` routes) for user lifecycle. Custom non-auth fields on a
  managed collection (`avatar`, `jobTitle`, …) are therefore read-only through Forge's generic surface.
  Direct `DatabaseAdapter` access is trusted low-level infrastructure and remains below this guarantee.

  **Also fixed (found while auditing auth-owned fields).** `updateUser(id, { password })` threw `Unknown
column '_sessionVersion'` on libSQL and D1 — the session-freshness counter was written but never
  declared, so a password change did not work on any SQL backend, and InMemory returned the counter on
  every read. `AUTH_USER_FIELDS` now declares `_sessionVersion` (number, unreadable and unwritable by every
  role) next to `passwordHash`, so `withAuthFields()` / `defineUsersCollection()` create the column, the
  additive `syncSchema` migration adds it to existing tables, and it is hidden from reads. Existing rows
  need no backfill (a missing value means `0`). `withAuthFields()` now lets an explicit declaration win
  per field.

- 55bea49: Deleting a user through the auth adapter now respects content references (spec 065).
  - **`UsersCollectionAuthAdapter.deleteUser()` refuses a referenced user.** Before, it deleted the row
    directly, so a `posts.author → users` relation (or a many relation, or a global's relation) could be
    left pointing at a missing user. It now throws `UserMutationError` with the new reason
    **`'referenced'`** while any supported relation/upload field of a collection or global still names the
    user. This is restrict only: references are never cleared or cascaded. Change or remove them, then
    retry. The first-party `/api/auth/users/:id` routes already map `UserMutationError` to `409`.
  - **One atomic batch.** The relation guards (`assertCount … equals 0`, the same ones a content delete
    uses) and the spec-059 last-admin `deleteIf` commit in a single `atomicWrite`. A reference written by
    another client while the delete is in flight makes the delete fail, never both commit. A read-only
    preflight only produces the "still referenced N times" message. Deleting a missing user stays a
    no-op.
  - **Automatic wiring.** `ForgeCmsRuntime` hands the guard to the auth adapter at construction through
    the new optional `AuthAdapter.setManagedDeleteGuard(collection, guard)` (type `ManagedDeleteGuard`).
    This is infrastructure wiring; application code does not call it and needs no setup change.
    `CompositeAuthAdapter` forwards it to every child that manages the collection. Adapters that manage
    no collection are unaffected.
  - **Breaking for one configuration:** a custom `AuthAdapter` whose `managesCollection()` claims a
    collection that relation/upload fields reference, but which does not implement
    `setManagedDeleteGuard`, now makes the runtime refuse to start. Such an adapter cannot protect those
    references when it deletes.
  - A user collection whose referrers need more than 24 assertions, or an auth adapter whose
    `userDatabase` is not the content database, fails the delete closed with an explicit error.
  - `@forge-cms/testing/contracts`: `runAuthManagedDeleteContractTests` and `authManagedDeleteSchema`, a
    two-writer contract (run on InMemory, on-disk libSQL and local D1).

- b2c32c3: Versioned documents and their history can no longer diverge (spec 062).
  - **One atomic write.** On a `versions`-enabled collection, `create()` writes the document and version 1,
    and `update()` / `restoreVersion()` write the document change and its new snapshot, in one
    `DatabaseAdapter.atomicWrite()` batch. If the snapshot cannot be written the document change is rolled
    back too (previously the document could be created or changed with no matching history).
  - **Unique version identity.** The internal `_versions_<collection>` table gets a unique
    `(documentId, versionNumber)` index. `syncSchema()` adds it (plus an internal `snapshotFormat` column)
    additively. **Upgrade note:** a database that already holds duplicate version numbers for one document —
    possible only from the old concurrent-update race — cannot get the index; `syncSchema()` then fails with a
    message listing the duplicates and a query to inspect them. Forge never deletes, renumbers or merges
    history for you: decide which rows to keep, fix them (after a backup), restart.
  - **Concurrent updates conflict instead of silently overwriting.** Two updates of the same versioned
    document racing from the same state: one commits, the other rejects with the new
    `ConcurrentModificationError` (HTTP `409`, code `CONCURRENT_MODIFICATION`) and writes nothing. Forge does
    not retry it for you (`before*` hooks may already have run) — re-read and resubmit. `afterChange` /
    `afterOperation` only run for a committed write.
  - **Full snapshots.** `Version.data` of an automatic snapshot is now the full restorable content — every
    declared field (`null` when unset) plus `_status` on drafts collections — instead of just the update's
    patch. It never contains `id`, `created_at`, `updated_at` or `_storageKey`, and a restore never rewrites
    them. Snapshots written before this release keep their old (patch) shape and restore only the fields
    they contain.
  - **Restore** still runs the normal update pipeline, now with only the fields that actually change, so
    field-level write rules apply to what the restore modifies. A full snapshot that predates a
    now-required field fails current validation instead of producing an invalid document.
  - Re-creating a document with the id of a deleted document whose history is still retained is refused
    with `UniqueConstraintError` (`fields: ['id']`) instead of adopting that history.
  - Manual `createVersion()` retries its version-number allocation (at most 3 attempts) and otherwise
    throws `ConcurrentModificationError`; it still stores `data` verbatim.
  - Versioned collections now require a `DatabaseAdapter` implementing `atomicWrite()` (every built-in
    adapter does); `syncSchema()` refuses otherwise.

  `@forge-cms/testing/contracts` adds `runVersionHistoryContractTests`, the deterministic two-writer and
  fault-injection suite used against InMemory, libSQL and real local D1.

- 2f25944: Globals and localization now behave as documented (spec 066, roadmap D04 part 1).
  - **Global access queries are enforced.** An `access.read`/`access.update` rule that returns a query
    (e.g. `{ region: 'eu' }`) used to be treated as "allowed". Now a read of a row the query does not
    match returns `null` (HTTP `404`, as for an unconfigured global). An update needs the stored row to
    match (`403`), and such a rule can no longer authorize the first write, because there is no row to
    match yet.
  - **Global writes after the first are partial**, like a collection `update()`:
    - omitted fields keep their stored values;
    - `defaultValue`s and the draft status apply only to the first write (before, a write without
      `_status` put a published global back to draft, and defaulted fields were reset);
    - validation runs on the merged document, so a required field no longer has to be re-sent;
    - `beforeValidate` hooks receive `previousData`;
    - `slug` fields with `autoGenerate` are generated.
  - **Simultaneous first writes to a global:** exactly one commits. The other gets `409
CONCURRENT_MODIFICATION` instead of an internal unique-constraint error that named the
    `_global_<slug>` table.
  - **Localized globals.** `defineGlobal({ locales: [...] })`, plus `locale` on
    `getGlobalDocument`/`updateGlobalDocument` and `?locale=` on the global HTTP routes. Writing one
    locale keeps the others. Two simultaneous per-locale edits (each written with `locale`) cannot silently drop one: the
    second gets a `409`. An undeclared locale is a `400`.
  - **Localization works on libSQL and D1.** A `localized` field's per-locale map was bound as a plain
    column value, so every write failed on SQL adapters. It is now stored as JSON in a TEXT column (new
    `encodeFieldValue`/`decodeFieldValue` in `@forge-cms/db`, used by both SQL adapters).
  - **Refused at startup** instead of accepted and broken:
    - a localized field with no `locales` declared;
    - a localized field of a kind other than `text`/`textarea`;
    - a localized field nested in `group`/`array`/`blocks`;
    - `access.create`/`access.delete` or delete hooks on a global.
  - `InMemoryDatabaseAdapter` (and the D1 unit-test mock) now reject a second row with an existing `id`
    as a unique conflict, as libSQL and D1 always did.
  - `@forge-cms/testing/contracts`: `runGlobalLifecycleContractTests` and `globalLifecycleGlobals`, a
    two-writer contract (run on InMemory, on-disk libSQL and local D1). The DatabaseAdapter contract adds
    a localized round-trip and a duplicate-id case.

- 3703fb7: Relation lifecycle is now atomic and race-safe (spec 064).
  - **`atomicWrite` gains `assertCount`** (`@forge-cms/db`, InMemory, libSQL, D1): a read-only
    precondition `{ type: 'assertCount', collection, where?, equals }` that fails the whole batch with
    `AtomicWriteConditionError` unless exactly `equals` rows match at that point of the batch. It is the
    cross-collection guard spec 060 left open. `equals` must be a non-negative integer (`RangeError`).
  - **Deletes commit their whole relation graph in one batch.** `runtime.delete()` plans every cascade,
    set-null and restrict consequence with reads only. It then runs all before-hooks and validation, and
    commits the set-null updates, the cascaded deletes, the root delete and "no reference remains"
    assertions in one `atomicWrite`. A late hook, validation or database failure no longer leaves earlier
    cascade steps committed. A reference created concurrently makes the delete fail with `409
CONCURRENT_MODIFICATION`, and so does a dependent edited since it was planned. Restrict is judged
    against the final state: a referrer deleted in the same plan does not block. A plan needing more than
    25 operations is refused before any hook or write; it is never chunked.
  - **Writes validate relation targets.** `create`/`update`/`updateGlobal` refuse a relation or upload
    value naming a missing document (`400 INVALID_INPUT`, one `count` per target collection). They also
    carry an `assertCount` in the same batch as the write, and as the version snapshot on a versioned
    collection. A target deleted concurrently is a `409`. Updates validate only the relation values they
    change.
  - **Upload fields restrict**, and **a global's relation/upload fields restrict**, deletion of their
    target.
  - **Breaking — unsupported reference shapes are refused at startup.** The `ForgeCmsRuntime` constructor
    throws for any of these:
    - a `relation`/`upload` inside `group`/`array`/`blocks`;
    - a localized `relation`/`upload` (which could never be written);
    - a relation to an unregistered collection;
    - a global relation with `onDelete` other than `restrict`;
    - `cascade`/`set-null` onto an auth-managed collection.
      Migration: lift the reference to a top-level field, or keep the id in a `text`/`json` field as an
      explicit unchecked reference. Persisted data is never touched.
  - `ConcurrentModificationError` accepts an optional `message`. `validateRelationSchema` is exported.
    `handleCascadeDelete`/`handleSetNullOnDelete`/`checkDeleteRestrictions` are deprecated (not atomic;
    no longer used by `runtime.delete()`). `findOrphanedDocuments` also reports `upload` fields.
  - `@forge-cms/testing/contracts`: new `assertCount` cases in the atomic-write contract (it now also
    uses an `atomic_refs` table) and a new `runRelationLifecycleContractTests` two-writer suite
    (`createBatchHold`, `relationLifecycleCollections`).

- 8dcdba8: Upload storage lifecycle is durable, and file reads respect access (spec 067, roadmap D04 part 2).
  - **Durable storage intents.** Forge records, in the database, every step where an object could end
    up owned by no document:
    - **Upload:** an intent is written before the object is stored, and removed in the same batch that
      creates the document.
    - **Delete:** an intent is written in the same batch that deletes the document, and removed once
      the object is deleted.

    Before, a crash or a failed cleanup at either step left an orphaned object with only a log line. New
    `runtime.reconcileStorage(options)` / `reconcileStorage(runtime, options)` works the intents off. It
    never deletes an owned object, gives in-flight uploads a grace period (`DEFAULT_UPLOAD_GRACE_MS`,
    1 hour), and is safe to run concurrently. `runtime.syncSchema()` creates the
    `_forge_storage_intents` table when any collection is upload-enabled.

  - **`handleFile` applies read access.** A key is served only as the file of the upload document that
    records it as `_storageKey`, and only if the caller may read that document (collection and row
    access, drafts). Before, anyone could fetch any key in storage, including the files of private and
    draft documents and objects Forge does not own. Keys with no owning document, including uploads
    recorded before `_storageKey` existed, now return `404`. Authenticated hits are
    `cache-control: private, no-store`, and a storage error no longer echoes its message to the client.
  - **Upload deletes count their storage intents** against the 25-operation atomic batch limit.
  - **Locale edits of a collection document** merge under a compare-and-set, as spec 066 did for
    globals. Two simultaneous edits of different locales can no longer both succeed while one is lost;
    the second gets `409`.
  - Cleanup failures are logged with the key and error message only, never the error object.
  - `@forge-cms/testing/contracts`: `runLocaleMergeContractTests` and `localeMergeCollections`.

- e5151aa: **Security:** callers can no longer write Forge-owned document metadata (spec 063).
  - **`_storageKey` belongs to the upload pipeline.** Before, anyone with update + delete access on one
    upload document could `PATCH { "_storageKey": "<another object's key>" }` and then delete the
    document, which deleted the **other** object from storage. Now `create`, `update`, `preview`,
    `restoreVersion`, `updateGlobalDocument` and every HTTP handler refuse `_storageKey`, whether or not
    `overrideAccess` is set. Only the multipart upload flow records it, through an internal path that is
    not exported.
  - **Deletion only uses `_storageKey`.** Spec 051's fallback that derived the object key from `url` is
    removed, because `url` is an editable field and could point at another document's file. **Upgrade
    note:** deleting an upload document that has no `_storageKey` (created from JSON, or recorded before
    storage keys existed) no longer deletes any object; Forge logs a warning and the object must be
    removed by hand.
  - **`id`, `created_at` and `updated_at`.**
    - A create containing `created_at`, `updated_at` or `_storageKey` returns
      `400 INVALID_INPUT` ("Field '<key>' is managed by Forge and cannot be written"), and nothing is
      written.
    - An update or preview may contain these keys only with their stored values. Those echoes are
      dropped (a `null` counts as not set), so clients that send back the whole document they read keep
      working, and the adapter now
      stamps a new `updated_at`. On libSQL/D1, a stale `updated_at` sent back this way used to overwrite
      the new stamp.
    - A caller-chosen `id` on create is refused over HTTP and with `overrideAccess: false`. Trusted Local
      API code can still pass a non-empty string `id` for seeds and imports.
  - **Hooks.** `beforeValidate`/`beforeChange` hooks (collections and globals) may change content and
    `_status`, not these keys. A hook that changes one fails the operation with an internal error (500).
    Hooks no longer see a trusted create's explicit `id` or the upload key in `data`; both appear on the
    returned `doc`.
  - `_status` stays writable on `drafts` collections and globals.
  - `runtime.adapters.database` remains the raw layer outside every CMS check.
  - No new exports.

- c3aa6a8: Writes honour access consistently (spec 068).
  - **Write responses respect read access.** A create, update or delete run with
    `overrideAccess: false` returns only `{ id }` when the caller may not read the result: the read rule
    denies it, its query does not match, or it is a draft they cannot see. Before, the full document came
    back.
    - An access-checked `delete()` returned the raw stored row, including read-denied fields.
    - A global update returned a global its read rule hid.
    - Readable results are unchanged: they go through the normal read preparation, so read-denied
      fields are removed. Trusted calls and the HTTP envelope (`{ data }`) are unchanged.
  - **Update/delete access queries hold at the write.** A query-returning `update`/`delete` rule (and a
    global's `update` rule) is now also part of the write's own condition (`updateIf`/`deleteIf`
    `targetMatches`), for plain, versioned and cascading writes. A document moved out of the caller's
    scope between the access check and the write is a `409 CONCURRENT_MODIFICATION`, with nothing
    written. Before, the write applied.
  - `@forge-cms/testing/contracts`: `runWriteAccessContractTests`, `writeAccessSchema` and
    `createWriteHold` (hold one database's next write, whatever primitive it uses).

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

- Updated dependencies [31bae06]
- Updated dependencies [1c22996]
- Updated dependencies [55bea49]
- Updated dependencies [664ad5b]
- Updated dependencies [d718fbd]
- Updated dependencies [2f25944]
- Updated dependencies [3703fb7]
- Updated dependencies [b2c32c3]
  - @forge-cms/db@0.6.0
  - @forge-cms/auth@0.6.0
  - @forge-cms/core@0.6.0
  - @forge-cms/storage@0.6.0
  - @forge-cms/api@0.6.0

## 0.5.0

### Patch Changes

- @forge-cms/auth@0.5.0
- @forge-cms/db@0.5.0
- @forge-cms/storage@0.5.0
- @forge-cms/core@0.5.0
- @forge-cms/api@0.5.0

## 0.4.0

### Minor Changes

- ab38c7b: fix: small-project readiness audit — passwordHash leak through populated relations, field ordering, Vite linker export, sign-up link (spec 055)

  Found and fixed while building a deliberately tiny external-style ForgeCMS consumer
  (`apps/tiny-project`, spec 055) whose whole point is a `post.author -> users` relation on
  `defineUsersCollection()` — exactly the shape that exposed every one of these:
  - **`@forge-cms/runtime`: `depth: 1` relation/upload population leaked every field of the related
    document, including one explicitly marked `access.read: []`** (e.g. `passwordHash` on any
    `defineUsersCollection()`/`withAuthFields()` collection) — `populateRecords`/`populateRecord`
    fetched the related row directly from the database adapter and embedded it as-is, never running it
    through `filterReadableFields`. Both now take an optional 4th `PopulateOptions` argument
    (`{ user?, overrideAccess? }`, new public export); when `overrideAccess: false` the populated
    document is filtered against _its own_ collection's field-level rules before being embedded, the
    same way the top-level document already is. `operations.ts`'s `find`/`findByID`/`findOne` and
    `handlers.ts`'s `handlePreview` now pass this through — every anonymous/restricted read that
    populates a relation is covered. A trusted Local API call (`overrideAccess` default `true`) is
    unaffected, matching every other operation's existing trust model. Both public function signatures
    are backward compatible — the new parameter is optional and defaults to today's behavior.
  - **`@forge-cms/core`: `DocumentMeta`/`CollectionInput` gain an optional `_status?: 'draft' |
'published'`** — the typed Local API previously had no way to type-check setting or reading
    `_status` on a `drafts: true` collection (`defineCollection`'s current signature widens a literal
    `drafts: true` to `boolean`, so a conditional type keyed on it could never narrow), forcing an `as
Record<string, unknown>` cast for the single most basic draft/publish workflow. Additive; no runtime
    change.
  - **`@forge-cms/auth`: `withAuthFields()` no longer puts `passwordHash` first in field order.** It
    used to spread `AUTH_USER_FIELDS` before the caller's own fields, so `passwordHash` was always the
    _first_ declared field on the merged collection — and `@forge-cms/admin`'s
    `ForgeRelationPickerComponent` searches whichever field comes first among `text`/`slug`/`email`
    kinds. A `relation({ collection: 'users' })` field silently searched by password hash instead of
    email. `passwordHash` now lands after every field the caller actually declared (still overridable —
    a caller that declares its own `passwordHash` keeps it, in whatever position they put it).
  - **`@forge-cms/admin`: the Vite linker plugin is now a public export**, `@forge-cms/admin/vite`
    (`import { angularLinker } from '@forge-cms/admin/vite'`) — previously every consuming app had to
    hand-copy `vite-plugins/angular-linker.ts` from `apps/www` or hit a production-only `JIT compiler
unavailable` crash (DEMO-FINDINGS finding 13). `@angular/compiler-cli`, `@babel/core`, and `vite`
    are now optional peer dependencies (only needed if this subpath is actually imported — no warning
    for a consumer that doesn't use it). `apps/www` and `apps/demo-aesthetics` both dropped their local
    copy in favor of this export, proving it in place.
  - **`@forge-cms/admin`: `forgeAdminAuthRoutes({ signup: true })`'s "Sign up" link now actually
    reaches `/signup`.** `ForgeSignInComponent`'s `[routerLink]` resolves relative to its own activated
    route (`login`); the unprefixed `signUpPath: 'signup'` data value appended as _login's own child_
    (`/admin/login/signup`, never a registered route — silently caught by the app's `**` wildcard and
    bounced to `/`) instead of reaching the sibling `signup` route. Now `'../signup'`.

  No behavior change for any existing caller that doesn't pass the new `PopulateOptions` argument or
  set `_status` — every existing test in the repo (914 unit tests across all packages/apps, the full
  Playwright suites for `apps/www` and `apps/demo-aesthetics`, and `pnpm release:verify`'s packed
  consumer checks) passes unmodified. See
  [docs/specs/055-small-project-readiness-audit.md](../docs/specs/055-small-project-readiness-audit.md).

### Patch Changes

- Updated dependencies [806e76b]
- Updated dependencies [ab38c7b]
  - @forge-cms/auth@0.4.0
  - @forge-cms/core@0.4.0
  - @forge-cms/api@0.4.0
  - @forge-cms/db@0.4.0
  - @forge-cms/storage@0.4.0

## 0.3.0

### Minor Changes

- 69f7aa9: feat: browser auth foundation — cookie sessions, login/signup/logout/me, CSRF protection (spec 053)
  - **Cookie sessions.** `UsersCollectionAuthAdapter` and `SignedTokenAuthAdapter`'s shared
    `extractToken` now falls back to a `forge_session` HttpOnly cookie (`@forge-cms/auth`'s new
    `cookie.ts`: `SESSION_COOKIE_NAME`, `parseCookieToken`, `buildSessionCookie`, `buildLogoutCookie`)
    when no `Authorization` header is present — a page refresh authenticates from the cookie alone, no
    client JS required. `ApiKeyAuthAdapter` (machine auth) keeps its own independent, Bearer-only
    `extractToken`, unaffected.
  - **`@forge-cms/runtime` gains reusable `handleLogin`/`handleSignup`/`handleLogout`/`handleMe`**
    (`auth-handlers.ts`) — transport-only handlers with the same envelope/error-mapping conventions as
    every other handler. `handleLogin`/`handleSignup` return `{ data: { user, token } }` (unchanged,
    Bearer-compatible) plus a `Set-Cookie`. `handleSignup` is opt-in (`enabled: boolean`) and 404s
    otherwise. `handleLogout` clears the cookie (`204`, idempotent, client-state-only — tokens are
    stateless).
  - **CSRF protection.** New `assertCsrfSafe`/`CsrfError`, wired unconditionally into
    `resolveRequest`/`resolveGlobalRequest` (so every mutating collection/global request is covered —
    including a collection with its own function-based `access`, like `defineUsersCollection()` itself,
    not just routes gated by static roles — and not just the new auth endpoints) and `handlePreview`.
    Rejects a `POST`/`PUT`/`PATCH`/`DELETE` authenticated only by the ambient session cookie (no valid
    `Authorization: Bearer`) whose `Origin`/`Referer` doesn't match the request's own host. A request
    authenticated via `Authorization: Bearer` is never subject to the check. `apps/www`'s and
    `apps/demo-aesthetics`'s admin user-management routes (which call the auth adapter directly, bypassing
    `handlers.ts`) get the same protection via a new/consolidated `requireAdminAuth()` helper.
  - **`UsersCollectionAuthAdapter` hardening:** email lookups/storage are normalized (trim + lowercase);
    a configurable password policy (`passwordPolicy: { minLength }`, default 8) is enforced on
    `createUser`/the new `signup()`; the very first user ever created — via either method — is always
    bootstrapped to `admin`, so a fresh install can never end up with a non-admin as its only user;
    duplicate-email rejection is now race-safe (catches the database's `UniqueConstraintError`, not just
    an in-process pre-check); a `collection` constructor option lets the adapter target a renamed `users`
    collection. **Breaking:** `login()` and `createUser()` now return
    `AuthActionResult` (`{ ok: true, token, user } | { ok: false, reason }`) instead of
    `{ token, user } | null` — `reason` is one of `invalid-credentials` / `invalid-email` /
    `weak-password` / `email-in-use`, which `handleLogin`/`handleSignup` map to distinct HTTP statuses.
    **`SignedTokenAuthAdapter.login()` is also affected** by the same `AuthActionResult` change (forced
    by the new optional `login?` member on `AuthAdapter` itself) — any consumer calling it directly needs
    the same `{ ok: true/false }` handling.
  - **New `signup(input: PublicSignupInput)`** for public self-service signup — `PublicSignupInput` has
    no `role` field at all, so a client cannot smuggle a role through the server API, not just through a
    UI that hides the field.
  - **New `defineUsersCollection()`** (`@forge-cms/auth`) — the recommended `users` collection shape:
    required+unique `email`, a `role` select defaulting to `viewer` (write-restricted to
    `access: { write: ['admin'] }` — without this a self-service `viewer` could write their own `role` to
    `admin` through the generic collection route), `passwordHash` via the existing `withAuthFields()`, and
    sensible default `access` (any authenticated user reads/updates their own record; only an admin
    creates, updates any record, or deletes). Opinionated, not mandatory — `withAuthFields()` still works
    standalone for a hand-rolled `users` collection.
  - **`@forge-cms/auth` package fix:** `@forge-cms/db` moves from `devDependencies` to `dependencies` — a
    real (not type-only) import of it was added for race-safe duplicate-email handling, and a
    `devDependency` is never installed for a published package's real consumers.
  - **`ExternalAuthAdapter` hardening:** `extractToken` now reuses the shared, cookie-aware parser
    instead of its own weaker regex. A network failure or a `5xx` from the validation service now throws
    (surfaces as `500`) instead of silently returning `null` (which would have looked like an ordinary
    `401`) — same "don't mask an outage as unauthenticated" rule spec 049 applied elsewhere. An explicit
    `4xx` still returns `null`.
  - `@forge-cms/cloudflare`: new `test/workers/human-auth.test.ts` proves `defineUsersCollection()` +
    `UsersCollectionAuthAdapter` against a real local D1 binding — the generated `passwordHash` column
    and unique `email` index actually work, not just against a mock.
  - No behavior change to machine auth (`ApiKeyAuthAdapter`), the typed Local API, or any success-response
    envelope shape. `apps/www`'s existing Bearer/`localStorage` client and all its e2e specs are
    unaffected — the cookie is strictly additive. (`apps/www`'s `login.post.ts`/`me.get.ts` error
    responses move from an ad hoc h3 shape to the standard Forge error envelope as a side effect of
    becoming thin wrappers — harmless in practice, since the client only checks `response.status` there.)

### Patch Changes

- Updated dependencies [69f7aa9]
  - @forge-cms/auth@0.3.0
  - @forge-cms/core@0.3.0
  - @forge-cms/db@0.3.0
  - @forge-cms/storage@0.3.0
  - @forge-cms/api@0.3.0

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

### Patch Changes

- Updated dependencies [7ec5e67]
  - @forge-cms/core@0.2.0
  - @forge-cms/api@0.2.0
  - @forge-cms/auth@0.2.0
  - @forge-cms/db@0.2.0
  - @forge-cms/storage@0.2.0

## 0.1.2

### Patch Changes

- 8a31e33: fix: real-Cloudflare-runtime integration testing surfaces and fixes two production-parity bugs (spec 051)
  - **`@forge-cms/cloudflare`** gains a real-local-Cloudflare-Workers-runtime integration suite
    (`pnpm test:cloudflare`, `@cloudflare/vitest-plugin` — Miniflare/workerd, real D1 + R2 bindings, no
    account/credentials/remote resources), kept separate from the existing fast mock-based `pnpm test`.
    It proves — against real bindings, not only the hand-rolled mock — D1 schema sync (incl. idempotent
    repeat calls and the spec-049 shared-`ApiKeyAuthAdapter`-instance coexistence guarantee), compound
    unique indexes, the full nested `and`/`or`/multi-sort/`containsValue` query contract (reusing the
    existing shared contract suites, not duplicating them), the spec-050 empty-OR access-constraint
    deny-all fix, JSON/relation/API-key-scope round-tripping, `ApiKeyAuthAdapter`'s full lifecycle,
    `CompositeAuthAdapter` correctly propagating a real D1 failure instead of downgrading it to a 401,
    one full real-Worker-runtime HTTP request/response path, additive schema evolution, and
    binding-validation error messages against a real Miniflare `env` shape — plus the `StorageAdapter`
    contract and specifics against a real local R2 binding.
  - **Bug fix (`@forge-cms/db`):** real D1's raw unique-constraint error message carries a trailing
    diagnostic suffix (`table.col1, table.col2: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_UNIQUE)`)
    that the D1 test mock never reproduced. `parseSqliteUniqueConstraintMessage` naively split on `.`/`,`
    without stripping it, corrupting the last column's name in a compound-unique conflict — which would
    have leaked that diagnostic text into `UniqueConstraintError.fields` and the public HTTP error
    response's `details`. Fixed, with a new dedicated unit test file, and fed back into the D1 mock so
    this bug class is now caught by the fast unit suite too.
  - **Bug fix (`@forge-cms/runtime`):** deleting an upload-enabled document's underlying storage object
    used to happen only in `handlers.ts` (the HTTP layer) — a direct Local API caller (server code, a
    hook, a seed script) orphaned the object. Moved into `operations.ts`'s `deleteDocument` itself
    (storage deleted only after the database delete succeeds, never on a denied/failed delete,
    best-effort/log-only on cleanup failure); `handlers.ts`'s `handleDelete` dropped its now-duplicate
    copy.
  - **Packaging fix (`@forge-cms/cloudflare`):** `@forge-cms/storage` was missing from `dependencies`
    even though `r2.adapter.ts` imports its types (it only worked via pnpm hoisting) — added. Removed the
    unused `drizzle-orm` devDependency (the adapter hand-builds SQL).

- Updated dependencies [8a31e33]
  - @forge-cms/db@0.1.2
  - @forge-cms/auth@0.1.2
  - @forge-cms/core@0.1.2
  - @forge-cms/storage@0.1.2
  - @forge-cms/api@0.1.2

## 0.1.1

### Patch Changes

- f88372c: fix: harden auth error semantics, API-key lifecycle, and DB-adapter schema sync (spec 049)
  - **Fixed a severe schema-sync bug**: `InMemoryDatabaseAdapter`, `LibSqlDatabaseAdapter`, and
    `D1DatabaseAdapter` all cleared their internal collection registry on every `syncSchema()` call. When
    `ApiKeyAuthAdapter` shares a `DatabaseAdapter` instance with the main runtime (the documented/tested
    wiring), `ForgeCmsRuntime.syncSchema()` calling `auth.syncSchema?.()` after registering consumer
    collections would wipe them out — breaking every subsequent D1/libSQL operation and silently
    disabling InMemory's unique-constraint enforcement. `syncSchema()` now upserts by slug instead.
  - `CompositeAuthAdapter.requireAuth()` no longer swallows every exception from a child adapter — only
    an expected `ForgeAuthError` falls through to the next strategy; an unexpected error (a DB outage, a
    misconfiguration) propagates instead of becoming a misleading `401`.
  - `@forge-cms/runtime`'s HTTP handlers (`authorize`/`resolveOptionalUser`/`handlePreview`) apply the
    same rule at the boundary that matters most: a non-`ForgeAuthError` from `auth.requireAuth()` now
    surfaces as `500`, not `401` or a silently-anonymous `200`.
  - `AuthAdapter` gains an optional `canHandleToken?(token: string): boolean` — `CompositeAuthAdapter`
    consults it to skip a strategy that obviously doesn't own a token (no DB round-trip, no HMAC verify
    wasted); `ApiKeyAuthAdapter` and the signed-token-based adapters implement it. Fully backward
    compatible — adapters without it are always attempted, exactly as before.
  - `ApiKeyAuthAdapter.createApiKey` now validates input (non-empty `name`, a parseable/future
    `expiresAt`) and normalizes `scopes` (trim, drop empty, dedupe, preserve order). `revokeApiKey` is
    idempotent (preserves the original `revokedAt` rather than sliding it forward). `lastUsedAt` writes
    are throttled (5 min default, `lastUsedAtThrottleMs` option) instead of firing on every request.
  - `_forge_*` is now a reserved collection/global-slug prefix: `defineCollection`/`defineGlobal` reject
    a consumer definition that collides with a Forge-internal system collection like `_forge_api_keys`.
  - No behavior change to human auth, the typed Local API, or any existing adapter contract beyond the
    fixes above.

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

- Updated dependencies [f88372c]
- Updated dependencies [d63d93f]
  - @forge-cms/core@0.1.1
  - @forge-cms/db@0.1.1
  - @forge-cms/auth@0.1.1
  - @forge-cms/api@0.1.1
  - @forge-cms/storage@0.1.1

## 0.1.0

### Minor Changes

- a2c5837: feat: add typed collection Local API (spec 047)
  - `ForgeCmsRuntime` now takes a second, defaulted type parameter that preserves the registered
    collection schemas: `find`/`findByID`/`count`/`create`/`update`/`delete`/`preview` infer typed
    collection slugs (autocomplete + compile-time rejection of unknown slugs), typed write payloads
    (unknown fields/wrong value types are compile errors), and typed returned documents (declared
    fields plus `id`/`created_at`/`updated_at`) — with **zero runtime behavior change**.
  - `@forge-cms/core` gains the small reusable type utilities this relies on: `CollectionRegistry`,
    `CollectionSlug`, `CollectionBySlug`, `CollectionDocument`, `CollectionInput`, `DocumentMeta`,
    reusing `CollectionData`/`InferFields`/`FieldValue` rather than a parallel type system.
  - `defineField.json<TValue>()` is now generic — a compile-time-only annotation that carries a
    consumer-provided type through `CollectionData`/`CollectionDocument` (`defineField.json()` still
    infers `unknown`, exactly as before; no runtime JSON-shape validation is added).
  - `sort` and `where` keys on `find`/`count` are constrained to the collection's declared fields plus
    standard document metadata, so `sort: 'doesNotExist'` is a compile error.
  - Fully backward compatible: a broad/untyped `CollectionDefinition[]` registry, or
    `new ForgeCmsRuntime<TEnv>(...)` given only an environment type, still compiles and still accepts
    any collection string, returning a loosely-typed (not `any`) document — the same shape the Local
    API always returned. Adapters (`DatabaseAdapter`/`D1DatabaseAdapter`/`LibSqlDatabaseAdapter`/
    `InMemoryDatabaseAdapter`) and HTTP handlers required no generic redesign — the handler-facing
    runtime type is pinned to accept any collection registry, since request-time collection slugs are
    plain strings that can never be statically narrowed.

### Patch Changes

- 73050f1: feat: add machine auth (API keys) alongside human auth (spec 048)
  - `@forge-cms/auth` gains `ApiKeyAuthAdapter` — a generic, secure machine-credential primitive.
    Secrets are 256-bit random values from Web Crypto (`crypto.getRandomValues`), never persisted;
    only a SHA-256 digest is stored, compared in constant time. The plaintext secret
    (`<prefix>_<id>_<secret>`, prefix configurable, default `'forge'`) is returned exactly once, at
    creation; `listApiKeys`/`getApiKey` never expose the hash or plaintext. Keys support generic
    `scopes: string[]` and consumer-defined `metadata`, plus `expiresAt`/`revokedAt` — an expired or
    revoked key fails authentication the same generic, non-leaking way an unrecognized one does.
    Persists through the configured `DatabaseAdapter` in an internal system collection
    (`_forge_api_keys`) that is never part of a consumer's `config.collections`, so it cannot be
    reached through generic `/api/v1/*` CRUD.
  - `@forge-cms/auth` gains `CompositeAuthAdapter`, so an application can authenticate human sessions
    and machine API keys through one configured `AuthAdapter` (`new CompositeAuthAdapter([userAuth,
apiKeyAuth])`) with no adapter-specific branching anywhere in `@forge-cms/runtime`.
  - `@forge-cms/auth` gains `hasScope`/`hasAnyScope`/`hasAllScopes` — lightweight helpers over
    `user.scopes`, so existing `access` functions can express `hasScope(user, 'articles:read')`
    exactly like a role check. Scopes are opaque consumer strings; there is no scope-name registry and
    no automatic scope-to-CRUD mapping.
  - `AuthUser` (`@forge-cms/auth`) and the structurally-identical `CmsUser` (`@forge-cms/core`) both
    gain an optional `scopes?: string[]`. `AuthAdapter` gains an optional
    `syncSchema?(): Promise<void>` lifecycle hook, now called by `ForgeCmsRuntime.syncSchema()` — this
    is what lets `ApiKeyAuthAdapter` provision its own table with no manual SQL. Both changes are
    additive and backward compatible; every existing adapter keeps working unchanged.
  - No consumer/domain-specific concepts (projects, catalogs, translations, locales) were added — this
    is a fully generic machine-auth foundation, per the standing rule from spec 044.

- Updated dependencies [73050f1]
- Updated dependencies [a2c5837]
  - @forge-cms/auth@0.1.0
  - @forge-cms/core@0.1.0
  - @forge-cms/api@0.1.0
  - @forge-cms/db@0.1.0
  - @forge-cms/storage@0.1.0

## 0.0.2

### Patch Changes

- 18f25f8: feat: add collection-level compound indexes and unique constraints (spec 046)
  - `CollectionDefinition` gains `indexes?: { fields: string[]; unique?: boolean }[]` for constraints
    spanning more than one field (field order is the generated column order). Single-field
    `unique`/`index` on a field keep working unchanged.
  - `defineCollection` validates index definitions (empty `fields`, unknown field, duplicated field,
    duplicate equivalent indexes) and rejects them with a clear message.
  - `@forge-cms/db`'s `resolveCollectionIndexes`/`generateIndexSql` centralize deterministic SQL index
    generation (`idx_<collection>_<field...>`), shared by `D1DatabaseAdapter` and `LibSqlDatabaseAdapter`
    so the two SQLite-backed adapters cannot diverge.
  - `InMemoryDatabaseAdapter` now registers collections on `syncSchema` and enforces the same
    single-field and compound unique-index semantics as D1/libSQL (including SQLite's "NULL is never
    equal to NULL" exemption), closing a real dev/test-vs-production gap.
  - A unique conflict from any adapter surfaces as the same typed error: `@forge-cms/db`'s
    `UniqueConstraintError` at the adapter boundary, translated by `@forge-cms/runtime`'s operations
    layer into its own `UniqueConstraintError` (`ForgeError`, `409`, code `UNIQUE_CONSTRAINT`, carrying
    `collection`/`fields`) — the same HTTP handlers that already map every other `ForgeError` need no
    changes to return `409` for it.
  - `@forge-cms/testing/contracts` gains `runDatabaseAdapterConstraintContractTests`, run from all three
    adapters' test suites (InMemory, real libSQL, and a D1 mock that now enforces unique indexes for
    real) to prove identical behavior across adapters.

- Updated dependencies [18f25f8]
  - @forge-cms/core@0.0.2
  - @forge-cms/db@0.0.2
  - @forge-cms/api@0.0.2
  - @forge-cms/auth@0.0.2
  - @forge-cms/storage@0.0.2

## 0.1.0

### Minor Changes

- 83f3b66: Normalize all package versions to 0.1.0 before the first npm publish.

### Patch Changes

- a759660: Fix `handleUpdate` partial validation so that required fields already present on the stored record are not required to be resent in a PUT body.
- Updated dependencies [2b5d6da]
- Updated dependencies [83f3b66]
  - @forge-cms/db@0.1.0
  - @forge-cms/core@0.1.0
  - @forge-cms/api@0.1.0
  - @forge-cms/storage@0.1.0
  - @forge-cms/auth@0.2.0

## 0.0.1

### Patch Changes

- 3029071: Coerce list-filter query params to the field's declared type (number/boolean) in `handleList`, so `?price=99` and `?published=true` match against real numeric/boolean values instead of comparing strings. Invalid values (e.g. `?price=abc`) now return a 400 with a clear error message.
- Updated dependencies [44956ef]
- Updated dependencies
  - @forge-cms/db@0.0.1
  - @forge-cms/auth@0.1.0
