# Admin platform: media, API keys and settings

Three optional, lazy admin pages (spec 116, 1.8 candidate — **not published yet**; the version that first
contains them is the next minor after 1.6.0). Each one needs a real server capability; mount only the ones
you have. A site that mounts none of them is unchanged: no new routes, tables, requests or dependencies.

## Media library

Requires at least one collection with `upload: true` and a storage adapter (see the upload section of the
quickstart). Mount it under your admin layout:

```ts
import { forgeAdminContentRoutes, forgeAdminMediaRoutes } from '@forge-cms/admin';

children: [...forgeAdminContentRoutes(), ...forgeAdminMediaRoutes({ collections: ['media'] })];
```

- `collections` restricts which upload collections appear; omit it to offer every `upload: true` collection.
  With none, the page says so and requests nothing.
- Listing, search, type filter and paging run on the server (24 per page). Search uses `filename` when the
  collection declares it, otherwise its first text field; the image filter needs a declared `contentType`.
- Shown metadata is what the document stores (`filename`, `contentType`, `filesize`, `created_at`). A missing
  value is shown as "Unknown", never estimated. There is no storage-usage figure.
- Uploads go through `CmsApiService.uploadFile`, so your handler's `upload` limits (`UPLOAD_PRESETS`) and
  access rules decide. There is no byte-level progress: the page shows "Uploading…" then the outcome.
- Delete removes the owning document through the collection endpoint, so access rules, relation restrictions
  and storage cleanup are the server's. Files are previewed from the collection's own file URL; only image
  content types get an `<img>`, everything else a generic badge, and the file endpoint keeps serving
  anything executable as a sandboxed download.

## API keys

Needs `ApiKeyAuthAdapter` for machine requests **and** the users adapter for the administrators who manage
them. Enable the server routes explicitly:

```ts
createForgeRouter({
  getRuntime,
  routes: {
    users: true,
    apiKeys: {
      keys: apiKeyAdapter, // the same ApiKeyAuthAdapter instance used by CompositeAuthAdapter
      admin: usersAdapter, // human sessions only — never the composite
      scopes: ['posts:read', 'posts:write'], // what an administrator may grant
      allowDelete: false // default; revoke keeps the record
    }
  }
});
```

- `CompositeAuthAdapter` does not forward child management methods, hence the two explicit fields.
- Only administrators can call these routes (CSRF-checked, bounded body). A machine key — even one with many
  scopes — gets `401`.
- **Scopes restrict access only where your access rules check them** (`hasScope`). Do not list a scope no
  rule reads: it would look protective and do nothing.
- The plaintext key is returned once, by the create response (`cache-control: no-store`), shown once by the
  admin and never stored by it. It cannot be shown again; lose it and create a new key. Lists contain only
  name, identifier, scopes, dates and revocation state.
- Revocation is immediate for machine authentication and idempotent.

```ts
import { forgeAdminApiKeyRoutes } from '@forge-cms/admin';
children: [...forgeAdminApiKeyRoutes()];
```

Without `routes.apiKeys` the page reports "not enabled" and offers no create button.

## Settings

Settings are one **Global** you define; the admin only renders and saves it:

```ts
const siteSettings = defineGlobal({
  slug: 'site-settings',
  fields: { siteName: defineField.text({ required: true }), contactEmail: defineField.email() },
  access: { read: () => true, update: ({ user }) => user?.role === 'admin' }
});
```

```ts
import { forgeAdminSettingsRoutes } from '@forge-cms/admin';
children: [...forgeAdminSettingsRoutes({ global: 'site-settings' })];
```

Only fields the Global declares are accepted; values must be read by your application to matter. A Global
is for content-level, non-secret values. `AUTH_SECRET`, trusted origins, CORS, rate limits, bindings and
provider credentials stay in server configuration and are intentionally not editable here. Limits: no
optimistic-concurrency check on globals (last write wins); for localized fields pass `locales`.

## Navigation

With the default navigation, the layout shows Media, API keys and Settings automatically when their routes
(default paths `media`, `api-keys`, `settings`) are mounted directly under it (the same mechanism as the
dashboard). For routes behind `loadChildren` or with custom paths, use
`forgeAdminPlatformNav({ basePath, media, apiKeys, settings, messages })`, which returns the default
navigation plus an entry for each flag you set, in the admin language when you pass the active messages. Set the flags
to exactly what you mounted — nothing is discovered, so a link can never point at a missing route. A
hand-written `ForgeAdminConfig.nav` still wins. API keys are shown to administrators only.

## Migrating first-party app-local pages

Replace an app-local media/API/settings page by mounting the matching route helper and deleting the page;
remove any control that was not wired to a server behaviour rather than porting it.

## Verified and not verified

Unit and component tests cover the handlers (authorization matrix, secret exposure, revocation) and the
three screens (en, with a Spanish catalogue parity check). **Not yet verified:** packed-tarball consumers
(Node + libSQL + S3, Cloudflare workerd + D1/R2, Analog 3), browser journeys, screenshots at the four
widths, axe runs, and the Estética PM compatibility check.
