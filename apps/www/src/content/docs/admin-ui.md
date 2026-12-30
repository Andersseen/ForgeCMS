---
title: Admin UI
description: The admin components you import, how to configure the sidebar, and the optional pages you can mount.
group: Client & deploy
order: 2
---

`@forge-cms/admin` is not a mounted black box — it is a set of Angular components and route helpers you
compose into your own router. The URLs, the guards and the API locations stay yours.

Peer dependencies: `@angular/cdk`, `@voltui/components`, `lumen-icons`, `rxjs` (plus Angular itself).

## Styles

Without its stylesheet the admin works but looks like plain HTML. Import the compiled one from your global CSS:

```css
@import '@forge-cms/admin/styles.css';
```

With the Angular CLI you can list it in `angular.json` instead: `"styles": ["@forge-cms/admin/styles.css", "src/styles.css"]`.

- **No Tailwind needed.** The file already contains everything the admin and its Volt UI components use, about 15 KB gzipped.
- **Your pages are not affected.** Every rule only matches inside an element with the class `forge-admin`, which the admin's components put on themselves. That includes the reset and the theme variables. Pages you mount inside the admin shell do
  get the admin's look; to use it elsewhere, add `class="forge-admin"` to a container. The one rule outside the admin removes the default `<body>` margin while the shell or a sign-in page fills the window.
- **Palette and style.** `provideVoltTheme({ color: 'sage', style: 'soft' })` in `app.config.ts` picks a Volt theme (colors `volt`, `ember`, `sage`, `dusk`, `glacier`; styles `sharp`, `soft`, `brutal`, `ghost`, `retro`).
- **Your own colors and font.** Set the variables on the admin after importing the file:

```css
.forge-admin {
  --primary: oklch(0.55 0.2 30);
  --font-sans: 'Inter', sans-serif;
}
.dark .forge-admin {
  --primary: oklch(0.75 0.15 30);
}
```

If your app already uses Tailwind 4 with Volt UI you can compile the admin's classes with your own build and skip this file. Both the reset and the theme are then global:

```css
@import 'tailwindcss';
@import '@voltui/components/themes.css';
@source '../node_modules/@forge-cms/admin/dist';
```

## Mounting the admin

The whole reusable admin — sign-in, shell, collections, the document editor and the users workspace —
is route composition, with no host-written CRUD or auth code:

```ts
// admin.routes.ts — lazy-loaded under whatever path you choose, e.g. `{ path: 'admin', loadChildren }`
import type { Routes } from '@angular/router';
import {
  ForgeAdminLayoutComponent,
  ForgeUsersWorkspaceComponent,
  forgeAdminAuthRoutes,
  forgeAdminContentRoutes
} from '@forge-cms/admin';
import { forgeAuthGuard } from '@forge-cms/angular';

export const ADMIN_ROUTES: Routes = [
  ...forgeAdminAuthRoutes({ signup: false }), // login (+ signup when true)
  {
    path: '',
    component: ForgeAdminLayoutComponent,
    canActivate: [forgeAuthGuard()],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'collections' },
      ...forgeAdminContentRoutes(), // collections, collections/:collection(/new|/:id)
      {
        path: 'users',
        component: ForgeUsersWorkspaceComponent,
        canActivate: [forgeAuthGuard({ roles: ['admin'] })]
      }
    ]
  }
];
```

The generic `users` collection is a read-only list with a link to that Users page: accounts are created, edited and
deleted there, because the content API refuses those writes for everyone. If you write the `GET /api/v1/collections`
route by hand, pass the runtime too, `describeCollections(runtime.getCollections(), runtime)`, so the admin can tell.

`forgeAdminContentRoutes()` and `forgeAdminAuthRoutes()` return **relative** subtrees, so they work
wherever you nest them. `/admin` is only the default _assumption_ the pieces make about where you did.

### Mounting somewhere other than `/admin`

Say the admin lives at `/studio` (or a nested `/ops/cms`). Tell the pieces that name a URL where that is,
using the same path everywhere:

```ts
const MOUNT = '/studio';

export const ADMIN_ROUTES: Routes = [
  ...forgeAdminAuthRoutes({ signup: true, basePath: MOUNT }),
  {
    path: '',
    component: ForgeAdminLayoutComponent,
    data: { config: { title: 'Studio', basePath: MOUNT } satisfies ForgeAdminConfig },
    canActivate: [forgeAuthGuard({ signInPath: `${MOUNT}/login`, forbiddenPath: MOUNT })],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'collections' },
      ...forgeAdminContentRoutes(),
      {
        path: 'users',
        component: ForgeUsersWorkspaceComponent,
        canActivate: [
          forgeAuthGuard({ roles: ['admin'], signInPath: `${MOUNT}/login`, forbiddenPath: MOUNT })
        ]
      }
    ]
  }
];
```

- `basePath` (`ForgeAdminConfig.basePath` and `forgeAdminAuthRoutes({ basePath })`) is a same-app
  absolute path; a trailing slash is ignored. It roots the breadcrumbs, the built-in nav, the default
  sign-in path (`{basePath}/login`), and where sign-in/sign-up land. A return URL is honoured only if
  it is `basePath` itself or a real child (`/studio/...`) — never `/admin/...`, `/studio-evil`,
  `//host` or `https://…`. `forgeAdminAuthRoutes` throws on an invalid value.
- `forgeAuthGuard()` takes the existing `signInPath` / `forbiddenPath` options (defaults
  `/admin/login` and `/admin`).
- The layout's config is also found by the collections index when you set it as route `data.config`
  on the layout route, as above.
- Where the **APIs** live is a separate matter and only `provideForgeCms()` knows it:
  `provideForgeCms({ baseUrl: '/content-api', authBaseUrl: '/account-api', credentials: 'include' })`.
  The admin package contains no API URL of its own.
- Use `withComponentInputBinding()` in `provideRouter(...)`: route `data` reaches the sign-in page and
  the layout as component inputs.

## Configuring the shell

```ts
import { type ForgeAdminConfig } from '@forge-cms/admin';

const adminConfig: ForgeAdminConfig = {
  title: 'Lumea Admin',
  nav: [
    {
      label: 'Content',
      items: [
        { label: 'Dashboard', routerLink: '/admin', icon: 'dashboard', exact: true },
        { label: 'Bookings', routerLink: '/admin/collections/bookings', icon: 'collections' },
        { label: 'Media', routerLink: '/admin/media', icon: 'media' }
      ]
    },
    {
      label: 'Access',
      items: [{ label: 'Users', routerLink: '/admin/users', icon: 'users', adminOnly: true }]
    }
  ]
};
```

| Key                | Default            | Effect                                                                         |
| ------------------ | ------------------ | ------------------------------------------------------------------------------ |
| `title`            | `ForgeCMS`         | Sidebar heading.                                                               |
| `basePath`         | `/admin`           | Mount root (above).                                                            |
| `nav`              | what is mounted    | Sidebar groups. Your links are used as written — spell the mount into them.    |
| `collections`      | all                | Slugs (`{ slug }`) shown on the collections index, in that order.              |
| `signInPath`       | `{basePath}/login` | "Log in" link and post-logout destination (e.g. a branded top-level `/login`). |
| `logo`, `features` | —                  | **Deprecated, no effect.** Kept for compatibility; removed after 1.0.          |

The default nav lists only routes you mounted under the layout: **Collections** (`forgeAdminContentRoutes()`), an admin-only
**Users** (a `users` route) and the [optional pages](#optional-admin-pages). If those routes sit behind `loadChildren`, the layout cannot see
them: it keeps Collections and Users and leaves the optional pages out, so pass your own `nav`. For a page of your own, add it to `nav`
(the `dashboard`, `media`, `api`, `settings` and `analytics` icons are drawn by the package). `adminOnly: true` hides an item from
non-admins.

## Document list

```html
<forge-collection-list
  [collection]="collection()"
  [documents]="documents()"
  [meta]="meta()"
  [sort]="sort()"
  [readOnly]="!canWrite()"
  (create)="openCreate()"
  (edit)="openEdit($event)"
  (delete)="remove($event)"
  (sortChange)="sort.set($event)"
  (pageChange)="page.set($event)"
  (statusChange)="publish($event)"
/>
```

Schema-driven: it renders columns from the collection metadata, with per-kind cells (dates, booleans,
relations, uploads as thumbnails, richtext as plain text), sorting, pagination, and — on a
`drafts: true` collection — a status column with publish-in-place. Filters, saved views, bulk
actions and history are in [Editorial workspace](/docs/editorial-workspace).

## Schema-driven form

```html
<forge-collection-form
  [fields]="collection().fieldDefinitions"
  [initialValue]="editing() ?? {}"
  [fieldErrors]="fieldErrors()"
  submitLabel="Save"
  (save)="submit($event)"
  (cancel)="close()"
/>
```

The form is a loop over `ForgeFieldControlComponent`, which recurses into itself for `group`,
`array` and `blocks` — so arbitrary nesting renders, with add/remove row and a block-type picker.
Values flow strictly upward: a nested control emits, the owning branch merges into a fresh object and
re-emits, so the form value stays immutable.

Widgets: `ForgeRelationPickerComponent` (server-side search), `ForgeUploadPickerComponent` (preview,
upload, library), `ForgeRichTextEditorComponent` ([rich text](/docs/rich-text) with links and images).

`fieldErrors` takes `{ fieldName: message }` — map it from an `ApiValidationError`'s `details` to
show server-side validation inline.

### Two people editing one document

The editor remembers the revision it loaded and sends it with every save. If someone else saved in between,
the save is refused: the form keeps what was typed, an alert says "Someone else saved this document after you
opened it…", and **Reload latest version** loads the stored document after a confirmation that the typed changes
will be discarded. Nothing is overwritten or merged automatically. The list's publish toggle is protected the
same way and refreshes the list when it is refused. This needs `@forge-cms/runtime` 1.3 on the server; an older
server ignores the header and behaves as before.

## State components

`PageHeaderComponent`, `LoadingStateComponent`, `ErrorStateComponent`, `EmptyStateComponent` — so a
page that lists documents does not have to reinvent four states.

## Helpers

```ts
import {
  documentLabel,
  documentImageUrl,
  richTextToPlainText,
  shortId,
  truncate
} from '@forge-cms/admin';
```

`documentLabel(doc)` picks a human label from a document (title, name, filename, …) — useful in
relation pickers and breadcrumbs.

## Optional admin pages

Each page is a lazy route you add next to the content routes. A page you do not mount costs nothing, and the default
navigation shows only the ones mounted directly under the layout.

```ts
import {
  forgeAdminApiKeyRoutes,
  forgeAdminContentRoutes,
  forgeAdminDashboardRoutes,
  forgeAdminMediaRoutes,
  forgeAdminSettingsRoutes
} from '@forge-cms/admin';

children: [
  ...forgeAdminContentRoutes(),
  ...forgeAdminDashboardRoutes(),
  ...forgeAdminMediaRoutes({ collections: ['media'] }),
  ...forgeAdminApiKeyRoutes(),
  ...forgeAdminSettingsRoutes({ global: 'site-settings' })
];
```

| Page      | Since | What it needs                                                                                                                                     |
| --------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard | 1.7   | Nothing else. It shows document counts for what the signed-in user can read.                                                                      |
| Media     | 1.8   | A collection with `upload: true` and a storage adapter. See [Uploads](/docs/uploads).                                                             |
| API keys  | 1.8   | `routes.apiKeys` in `createForgeRouter`, and an administrator. The key is shown once, when it is created. See [Machine auth](/docs/machine-auth). |
| Settings  | 1.8   | A global that holds your settings. Keep secrets in server configuration, never in a global.                                                       |

The [admin platform guide](https://github.com/Andersseen/ForgeCMS/blob/main/docs/ADMIN-PLATFORM.md) has the server options
of each page. Forge Analytics (`forgeAdminAnalyticsRoutes()`) is public but **experimental** and outside the 1.x stability
guarantee.

## Language

The admin is in English by default. Set `locale: 'es'` in `ForgeAdminConfig` and in `forgeAdminAuthRoutes()` for Spanish,
or pass `messages` to change individual texts.

## What is not included

Shared saved views, bulk delete, scheduled publishing and approval workflows are not in the package yet. The
[roadmap](/docs/roadmap) shows what comes next.

## Building against it

Both admin packages compile in Angular's **partial** mode, so the consuming app's build must run the
Angular linker. Use the one ForgeCMS ships — do not copy a private plugin:

```ts
// vite.config.ts
import { angularLinker } from '@forge-cms/admin/vite'; // or '@forge-cms/angular/vite' — the same plugin

export default defineConfig({ plugins: [angularLinker() /* , analog() … */] });
```

It needs `@angular/compiler-cli`, `@babel/core` and `vite` (all optional peers). Without the linker,
production AOT builds crash at runtime with `Error: JIT compiler unavailable`.
