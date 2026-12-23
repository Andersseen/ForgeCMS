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
optimistic-concurrency check on globals (last write wins); localized fields use the global's own
`locales` (1.12; the `locales` option overrides them).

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

## Editorial workspace (1.9 candidate, spec 117)

Unpublished: built on `main` after 1.8's implementation, it cannot ship before 1.8.0 is published.

**Columns.** Opt in per collection: `forgeAdminContentRoutes({ lists: { posts: { columns: ['title', { field: 'price', label: 'Rate', width: '8rem' }], defaultSort: { field: 'price', order: 'asc' } } } })`.
Unknown field names are skipped and an empty result falls back to the default table (the first six fields after
the title). Without `lists` nothing changes. The **Columns** button lets an editor pick among the offered columns;
that choice is stored in this browser only and is a display preference, not a permission. The schema's
`admin.defaultColumns` remains an unused hint.

**Filters.** Offered only where the schema and every adapter agree: text/slug/email `contains`, `is`; number and date
`is`, greater/less (date-time: no `is`); boolean and select `is`. There is no "not equal" (its result for unset
values differs between adapters), nothing for rich text, composite, relation, upload or localized fields. All
predicates and the search are one server-side `and` group applied before pagination, so `totalDocs` is the real
count; at most 8 filters of at most 200 characters. Dates compare as the stored UTC instant.

**URL.** `?q=` search, `status=draft|published`, `sort=price` / `sort=-price`, `page=3`, repeated
`f=price:gte:10&f=tier:eq:pro`. Anything unknown or invalid is dropped; defaults are omitted; equivalent states
serialize identically. The URL never carries tokens or document content. Opening a document and closing it keeps
the query; back/forward and refresh restore the view; a different collection starts clean.

**Saved views.** Browser-local only (`localStorage`, `forge-cms:views:v1:<user>:<collection>`), at most 20, list
configuration only. Not shared, not synced across devices, and not available server-side or during SSR. Clearing site
data removes them.

**Bulk publish/unpublish.** Shown only to writers on a drafts collection. Select rows (select-all means the visible
page), at most 50; confirm; each document is changed by its own request carrying the revision of the row as listed,
at most four at a time. This is **not a transaction**: some can succeed while others fail, and the result lists
which. A document edited after the list loaded is left untouched and reported; retry covers failures, a conflict needs
a refreshed list. There is no bulk delete.

**History and recovery.** Collections with `versions: true` get a History button on an existing document. The host
must mount the versions routes (`createForgeRouter({ routes: { versions: true } })` or your own handlers —
`apps/www` mounts them); otherwise the panel says history is unavailable. Version data is exactly what the server
returns for the caller. Comparison is by field and deterministic; rich text is compared as plain text, relations and
uploads as ids. Restore needs confirmation, is conditional on the revision the editor loaded
(`Forge-Expected-Updated-At`, atomic with the write on every adapter), creates a new "Restored from version N"
version, and — if the form has unsaved edits — leaves them untouched and marks the form stale rather than
overwriting it.

**Evidence for this section.** Rendered component tests; one server contract (300 documents) on InMemory, libSQL and
local D1 in workerd; Playwright journeys in `apps/www/e2e/editorial-workspace.spec.ts` on Chromium and Firefox, plus an
axe run (WCAG 2.0/2.1 A and AA) on the list with selection and filter chips, the Filters/Views/Columns panels, the
history comparison and the restore confirmation in both themes, and a no-horizontal-overflow check at 390, 768, 1440
and 1920 px (Chromium). Keyboard behaviour asserted: Escape closes each panel and returns focus to its button.
**Not verified:** WebKit (this host cannot run it), packed-tarball consumers, Angular 21 behaviour beyond unit tests,
screenshots (none captured or attached), any human screen-reader testing, performance measurements, and the 1.8 pages
above.

## Advanced authoring (1.10 candidate, spec 118)

Unpublished and unreleased: built on `main` after 1.9's Version Packages merge, and it cannot ship before 1.9.0 is published.

**Conditional fields.** `defineField.text({ admin: { visibleWhen: { field: 'bookingType', operator: 'eq', value: 'external' } } })`
shows the field only while the sibling `bookingType` equals `'external'`. Operators: `eq`, `ne`, `in` (1–50 values),
`isSet`. The condition names a **sibling** in the same collection, group, array row or block, and a scalar control;
anything else (unknown sibling, itself, a cycle, a composite target, an unknown operator) throws from
`defineCollection`/`defineGlobal`. It reads the sibling's current value even if that sibling is hidden itself; a missing
value counts as unset. **It is presentation, not permission:** a hidden field keeps its value, is still submitted, and the
server still validates, hooks and access-checks it. If the server rejects a hidden field (for example it is required), the
form shows an alert naming it and asking the editor to change the controlling field. Nothing is cleared automatically.
Cross-row and cross-group conditions are not supported.

**Relation navigation.** A selected relation shows **Open**, which opens the target in a new tab at the admin's real
mount path (taken from the live URL, so a custom `basePath` works) and leaves the current form untouched. There is no link
when the content routes are not mounted or the target collection is not visible to the user. A document the batched label
lookup does not return is shown as "Unavailable document": it may be deleted or simply not readable, and the admin
does not say which. Opening grants nothing; the server decides what the target shows.

**Preview.** `forgeAdminContentRoutes({ preview: true })` adds a **Preview** button for users who can write. It sends the
editor's unsaved values to the existing preview endpoint (`depth=1`) and shows the result in a dialog; nothing is saved,
published or stored in the browser, the form and its unsaved-changes state are unchanged, and a failed preview keeps every
typed value. Refresh re-requests; only the newest request may answer and a closed dialog aborts the request. The built-in
view lists the fields the server returned as text. For host rendering register a standalone component per collection:

```ts
forgeAdminContentRoutes({ preview: { renderers: { posts: PostPreviewComponent } } });
// PostPreviewComponent declares: document = input.required<Record<string, unknown>>(); collection = input<CollectionMeta>();
```

This is a preview of ForgeCMS data as the server returns it for the signed-in user, **not** a pixel-perfect preview of a
website and not a public link.

**Not yet verified:** real-browser journeys, screenshots, axe, WebKit, packed-tarball consumers and the Estética PM check
for these features; unit and component tests only.

## Translations and exact amounts (1.12, spec 121)

- A localized `richtext`, or `text`/`textarea` inside a group, gets the same language buttons as other localized fields. Each
  language has its own rich-text editor, so undo never brings one translation into another.
- A value saved before its field was localized is shown under the first language and kept on save.
- `decimal` is a text input with a decimal keyboard and a hint naming the currency and the decimals. What you type is sent as
  typed: a comma is not converted, the server explains the format. Lists and previews show the currency; decimal columns
  have no sort button, because the server cannot order them numerically.
- Preview and version comparison show one line per language.

## Rich text and media authoring (1.11 candidate, spec 119)

Unpublished and unreleased: built on `main` after 1.10's Version Packages merge, and it cannot ship before 1.10.0 is published.

**Editor.** A `richtext` field is edited with a real editor (ProseMirror, loaded only when a rich-text field is on screen,
in two lazy chunks: the editor component and the engine). It writes the existing open `RichTextNode` format, restricted
to the `forge-richtext-1` profile: paragraphs, headings 2–4, quotes, bulleted and numbered lists (nested up to 8 levels),
bold, italic, underline, inline code, links and images. Nothing is emitted until the editor changes something, and blocks
the editor did not touch are written back as the exact objects it read.

**Keyboard.** Ctrl/Cmd+B, I, U and E for the marks, Ctrl/Cmd+K for the link panel, Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z (or
Ctrl+Y) for undo/redo, Shift+Enter for a line break, Tab/Shift+Tab to indent and outdent **inside a list only** (elsewhere
Tab leaves the editor), Ctrl/Cmd+] / [ as alternatives, Alt+F10 to the toolbar. The toolbar is one tab stop (arrow keys,
Home and End move inside it), every button is named and toggles report `aria-pressed`. The block select is its own tab stop.

**Links.** The link panel validates the address with `checkRichTextHref`: `http:`, `https:`, `mailto:`, `tel:` and relative
paths only; `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, control characters, backslashes and `//host` are refused
with a message. "Open in a new tab" is explicit (`newTab: true`), and the renderer adds `rel="noopener noreferrer"`.

**Paste.** Pasted HTML is reduced to the profile (styles, classes, scripts, event attributes, images and unknown elements
are dropped; text is kept). Pasted or dropped files are ignored: images go through the image panel.

**Images.** `defineField.richtext({ media: { collection: 'media' } })` names an **upload** collection (the runtime refuses
anything else at startup). The image panel lists that collection's images (the first 24, through the normal list API and
its access rules) or uploads a new file through the existing upload endpoint, so its access, MIME and size limits apply.
Each image needs alt text, or an explicit **Decorative** flag; the admin never writes a description for you. The stored
node is a durable reference `{ type: 'image', collection, id, alt? | decorative? }`: no URL, signed URL or file data.
Without `media` there is no image tool. With it, a refused or failing upload or library read (no upload
rights, no storage, a disallowed type or size) shows the server's message in the panel; nothing is inserted, and the rest
of the editor keeps working. Images in a document are looked up in one batched request per 50 ids; one the lookup does not return is
shown as unavailable (deleted or not readable; the admin does not say which).

**Content it cannot represent.** A block with an unknown type, an unknown key or an unsafe shape is kept as a protected,
read-only block (labelled, movable and removable) and written back unchanged. "Edit as JSON" is always available, and a
value that is not a rich-text tree at all opens in JSON.

**Preview.** The editor Preview (1.10) now renders rich-text fields with `<forge-rich-text>` from `@forge-cms/angular`:
escaped text, refused links as plain text, images as labelled placeholders.

**Verified:** unit and rendered component tests (editor engine, editor component, accessibility suite, preview); every
`RICHTEXT_FIXTURES` document round-trips byte-for-byte through create, the Local API, REST, preview, update and
version restore on InMemory and libSQL, and on local D1 with R2 in workerd; image references survive an S3 (Garage)
restart in `apps/tiny-project`; a keyboard journey in `apps/tiny-project` (headings, marks, lists, a link, an image with alt
text, save, reload) passes on Chromium and Firefox with axe (WCAG 2 A/AA) on two editor states (link panel with an error, editor with content; default viewport, light), a no-overflow check at 390/768/1440/1920, and screenshots at those widths in light and dark. **Not verified:** WebKit (the browser cannot start on the Linux host used), a human screen-reader pass.
