---
title: Angular/Analog quickstart
description: From an empty folder to a working ForgeCMS admin in an Analog 3 app, with the API, the first administrator and sign-in.
group: Getting started
order: 1.5
---

**Start here.** In about ten minutes you go from an empty folder to an Analog app with an API, a sign-in page and an admin at `/admin` where you create, edit and publish posts.

Every file below is the real source of an example that CI installs from the packed tarballs into an empty project, type-checks, builds for production and then drives in a real browser
(`pnpm docs:verify:consumers`). A daily job also follows this page literally, with the `@latest` version of everything.

It uses development adapters (in-memory database and storage), so data resets when the server restarts; the [Deployment](/docs/deployment) guide makes it durable. If you do not want Angular or the
admin, use the [Server quickstart](/docs/server-quickstart) instead.

## 1. Create the app and install

You need **Node 22.18 or newer** and npm (any package manager works; the commands below use the one that comes with Node). This creates an Analog 3 app (Angular 22, Vite 8, TypeScript 6); the admin does not need Tailwind:

```sh
npm create analog@latest my-site -- --template latest --skipTailwind true
cd my-site
```

Then add Forge:

```sh
# ForgeCMS server packages. h3 must stay on 1.x: it is the version Analog's server (Nitro 2) runs.
npm install @forge-cms/core @forge-cms/db @forge-cms/auth @forge-cms/storage @forge-cms/api @forge-cms/runtime h3@^1.15
# Angular client, admin and the admin's peers
npm install @forge-cms/angular @forge-cms/admin @angular/cdk @voltui/components lumen-icons
# the linker's tooling and the Node types the server files use
npm install -D @babel/core @types/node
```

In an existing app: the admin supports Angular 21.2+ and 22, with Analog 2.5+ ([support matrix](https://github.com/Andersseen/ForgeCMS/blob/main/docs/SUPPORT.md)). On Angular 21 use `@babel/core` 7;
on Angular 22 use `@babel/core` 8, `@voltui/components` 1.3.2+ and `lumen-icons` 0.3.1+.

## 2. Configure Vite

`@forge-cms/angular` and `@forge-cms/admin` ship Angular partial-Ivy code. The build must link it, or production crashes with `JIT compiler unavailable`. Add the linker Forge ships, and turn server
rendering off:

<!-- snippet: docs/examples/analog-quickstart/vite.config.ts -->

```ts
/// <reference types="vitest" />

import { defineConfig } from 'vite';
import analog from '@analogjs/platform';
import angular from '@analogjs/vite-plugin-angular';
import nitro from '@analogjs/vite-plugin-nitro';
import { angularLinker } from '@forge-cms/admin/vite';

// https://vitejs.dev/config/
export default defineConfig(() => ({
  build: {
    target: ['es2022']
  },
  resolve: {
    mainFields: ['module']
  },
  plugins: [
    // Forge ships partial-Ivy code; the official linker compiles it at build time.
    angularLinker(),
    analog(),
    angular(),
    // `ssr: false`: the pages render in the browser. The API routes run on the server either way.
    nitro({ ssr: false })
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['src/test-setup.ts'],
    include: ['**/*.spec.ts'],
    reporters: ['default']
  }
}));
```

Analog 3 needs its three plugins: without `nitro()` there is no server, and so no API. `ssr: false` keeps this quickstart a browser app with an API; the [SSR guide](/docs/ssr) turns on server rendering.

The server files use Node's types, so add them to the `compilerOptions` of `tsconfig.json`:

```json
// tsconfig.json (add)
{
  "compilerOptions": {
    "types": ["node"]
  }
}
```

## 3. Load the admin's styles

The admin ships its own compiled stylesheet, so you do not need Tailwind. Import it from the global stylesheet of the app, which its `index.html` already loads:

<!-- snippet: docs/examples/analog-quickstart/src/styles.css -->

```css
/* The admin's compiled stylesheet: no Tailwind needed, and it only matches elements of the admin. */
@import '@forge-cms/admin/styles.css';

/* Your site's own styles go here. */
html,
body {
  display: block;
  height: 100%;
}
```

Your own pages keep their styles: every rule is limited to the admin. Colors and theme options are in [Admin UI](/docs/admin-ui#styles).

## 4. Collections and the runtime (server)

Put server code under `src/server`. The collections define users, an upload-enabled `media` collection and `posts` with drafts:

<!-- snippet: docs/examples/analog-quickstart/src/server/collections.ts -->

```ts
import { defineUsersCollection } from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';

export const users = defineUsersCollection();

export const media = defineCollection({
  slug: 'media',
  upload: true,
  admin: { useAsTitle: 'filename' },
  fields: {
    filename: defineField.text({ required: true }),
    url: defineField.text(),
    contentType: defineField.text(),
    filesize: defineField.number(),
    alt: defineField.text({ label: 'Alternative text' })
  },
  access: {
    read: () => true,
    create: ({ user }) => user?.role === 'admin' || user?.role === 'editor',
    update: ({ user }) => user?.role === 'admin' || user?.role === 'editor',
    delete: ({ user }) => user?.role === 'admin'
  }
});

export const posts = defineCollection({
  slug: 'posts',
  drafts: true,
  admin: { useAsTitle: 'title', defaultColumns: ['title', 'author'] },
  fields: {
    title: defineField.text({ required: true }),
    slug: defineField.slug({ unique: true, autoGenerate: true, sourceField: 'title' }),
    body: defineField.richtext(),
    cover: defineField.upload({ collection: 'media' }),
    author: defineField.relation({ collection: 'users', required: true })
  },
  access: {
    read: () => true,
    create: ({ user }) => user?.role === 'admin' || user?.role === 'editor',
    update: ({ user }) => user?.role === 'admin' || user?.role === 'editor',
    delete: ({ user }) => user?.role === 'admin'
  }
});

export const collections = [users, media, posts];
```

The runtime joins them with a database, an auth and a storage adapter:

<!-- snippet: docs/examples/analog-quickstart/src/server/runtime.ts -->

```ts
import { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { DatabaseAuthThrottle, ForgeCmsRuntime } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { collections } from './collections';

let server: ReturnType<typeof buildServer> | undefined;

/** Built on the first request (not at module load) and shared afterwards. */
export function getServer() {
  server ??= buildServer();
  return server;
}

async function buildServer() {
  // Signs the session tokens: at least 32 bytes of randomness, the same value on every start.
  const secret = process.env['AUTH_SECRET'];
  if (!secret) throw new Error('AUTH_SECRET is not set. Start the app with your .env file.');
  const env = { AUTH_SECRET: secret };

  // DEVELOPMENT ADAPTERS: everything is lost when the server restarts. A real deployment uses a durable
  // profile (D1 + R2, or libSQL + S3): see the Deployment guide.
  const database = new InMemoryDatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter().init({ ...env, userDatabase: database });

  const runtime = new ForgeCmsRuntime({
    collections,
    adapters: { database, auth, storage: new InMemoryStorageAdapter() },
    env
  });
  runtime.init();
  await runtime.syncSchema();

  // Sign-in attempt limits, kept in the same database.
  const authThrottle = new DatabaseAuthThrottle({ database });
  await authThrottle.syncSchema();
  return { runtime, authThrottle };
}
```

It is built on the first request: Cloudflare Workers forbid async I/O at module scope, and this shape works everywhere.

## 5. Mount the API

One catch-all route serves the whole HTTP API. Name the file exactly `[...forge].ts`:

<!-- snippet: docs/examples/analog-quickstart/src/server/routes/api/[...forge].ts -->

```ts
import { UPLOAD_PRESETS } from '@forge-cms/runtime';
import { createForgeHandler } from '@forge-cms/runtime/h3';
import { defineEventHandler, getRequestIP } from 'h3';
import { getServer } from '../../runtime';

// The whole HTTP API from one route: content, uploads, files, sign-in and first-administrator setup.
export default defineEventHandler(async (event) => {
  const { runtime, authThrottle } = await getServer();
  // The socket address. Behind a reverse proxy you trust, use getRequestIP(event, { xForwardedFor: true }).
  const client = getRequestIP(event) ?? 'unknown';

  return createForgeHandler({
    getRuntime: () => runtime,
    // At most 10 sign-in attempts per client and 30 per account, per minute.
    throttle: authThrottle.forClient(client),
    // Images and PDF up to 10 MiB. Without this an upload has no size or type limit.
    upload: UPLOAD_PRESETS.conservative,
    // `Secure` in production (serve it over HTTPS), plain for local development.
    cookieSecure: process.env['NODE_ENV'] === 'production',
    routes: {
      // Creates the first administrator, only for whoever knows SETUP_TOKEN; 409 once any user exists.
      bootstrap: { secret: () => process.env['SETUP_TOKEN'] },
      // The Users page of the admin: list, create, edit and delete accounts. Administrators only.
      users: true
    }
  })(event);
});
```

You now have the content API (`/api/v1/:collection`), sign-in (`/api/auth/login`, `/logout`, `/me`), uploaded files (`/api/media/…`) and `/api/auth/bootstrap`. The first user ever created is always an
administrator, so creating it must not be open to whoever finds the site first: `bootstrap` requires your `SETUP_TOKEN`. `users: true` adds the account routes the Users page calls (`/api/auth/users`), which answer administrators only. Every other route group (sign-up, versions, API keys) is off until you list it;
see [REST API](/docs/rest-api).

## 6. The Angular side: providers, routes, admin

Mounting the admin takes a route file with the sign-in page, a guarded shell, the collections workspace, the media library and the users page:

<!-- snippet: docs/examples/analog-quickstart/src/app/admin.routes.ts -->

```ts
import type { Routes } from '@angular/router';
import {
  ForgeAdminLayoutComponent,
  ForgeUsersWorkspaceComponent,
  forgeAdminAuthRoutes,
  forgeAdminContentRoutes,
  forgeAdminMediaRoutes
} from '@forge-cms/admin';
import { forgeAuthGuard } from '@forge-cms/angular';

export const ADMIN_ROUTES: Routes = [
  // /admin/login
  ...forgeAdminAuthRoutes(),
  {
    path: '',
    component: ForgeAdminLayoutComponent,
    data: { config: { title: 'My site' } },
    canActivate: [forgeAuthGuard()],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'collections' },
      // /admin/collections, /admin/collections/:collection, …/new, …/:id
      ...forgeAdminContentRoutes(),
      // /admin/media: every uploaded file, and where to upload more
      ...forgeAdminMediaRoutes(),
      // /admin/users: accounts and roles, for administrators
      {
        path: 'users',
        component: ForgeUsersWorkspaceComponent,
        canActivate: [forgeAuthGuard({ roles: ['admin'] })]
      }
    ]
  }
];
```

`provideForgeCms()` is the one place that names the APIs. Replace the generated `app.config.ts`:

<!-- snippet: docs/examples/analog-quickstart/src/app/app.config.ts -->

```ts
import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { withComponentInputBinding } from '@angular/router';
import { provideFileRouter, withExtraRoutes } from '@analogjs/router';
import { provideVoltTheme } from '@voltui/components';
import { provideForgeCms } from '@forge-cms/angular';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideFileRouter(
      // The admin reads its route data through component inputs: this feature is required.
      withComponentInputBinding(),
      withExtraRoutes([
        {
          path: 'admin',
          loadChildren: () => import('./admin.routes').then((m) => m.ADMIN_ROUTES)
        }
      ])
    ),
    provideVoltTheme({ color: 'volt', style: 'soft' }),
    // The only place that names the APIs. These are the defaults, written out for clarity.
    provideForgeCms({ baseUrl: '/api/v1', authBaseUrl: '/api/auth', credentials: 'include' })
  ]
};
```

Replace the generated root component, whose centered layout would squeeze the admin:

<!-- snippet: docs/examples/analog-quickstart/src/app/app.ts -->

```ts
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  // No styles here: they would also apply around the admin, which uses the whole window.
  template: `<router-outlet />`
})
export class App {}
```

And replace the generated welcome page with one that lists the published posts:

<!-- snippet: docs/examples/analog-quickstart/src/app/pages/index.page.ts -->

```ts
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { collectionResource } from '@forge-cms/angular';

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  template: `
    <h1>My site</h1>
    <a routerLink="/admin">Admin</a>
    @if (posts.error(); as error) {
      <p>{{ error.message }}</p>
    } @else if (posts.value(); as page) {
      <ul>
        @for (post of page.docs; track post.id) {
          <li>{{ post['title'] }}</li>
        } @empty {
          <li>No published posts yet.</li>
        }
      </ul>
    } @else {
      <p>Loading…</p>
    }
  `
})
export default class Home {
  // Anonymous read of published posts through the typed client.
  protected readonly posts = collectionResource(() => ({
    collection: 'posts',
    sort: 'title',
    limit: 20
  }));
}
```

`forgeAuthGuard()` sends an anonymous visitor to `/admin/login?returnUrl=…` and only honours a `returnUrl` under the mount root. It is UX; the server decides. To mount somewhere else, or add
public sign-up, see [Admin UI](/docs/admin-ui#mounting-somewhere-other-than-admin) and the [small project guide](/docs/small-project-guide).

## 7. Run it and log in

Create the two secrets, then start the app:

```sh
echo "AUTH_SECRET=$(openssl rand -base64 32)" > .env
echo "SETUP_TOKEN=$(openssl rand -hex 24)" >> .env
```

```sh
npm run dev
```

In a second terminal, in the same folder, create the first admin (a wrong or missing token is `401`, a second call `409`):

```sh
curl -X POST http://localhost:5173/api/auth/bootstrap \
  -H 'content-type: application/json' \
  -H "x-forge-setup-secret: $(sed -n 's/^SETUP_TOKEN=//p' .env)" \
  -d '{"email":"admin@example.com","password":"a-long-passphrase"}'
```

Open <http://localhost:5173/admin>: you are redirected to `/admin/login`; sign in and you land on `/admin/collections`, where the `posts` workspace lets you create, edit, publish and delete, generated
from the definition above. Visitors to `/` see only published posts.

Two more pages are in the sidebar:

- **Media** lists the uploaded files and uploads new ones. After an image it asks for its alternative text. A post's `cover` field can upload one too, or pick one from here.
- **Users** creates the accounts of the rest of your team and gives each one a role: `editor` writes content, `viewer` only reads it. The generic `users` collection is a read-only list that points here.

For a production build:

```sh
npm run build
```

```sh
NODE_ENV=production node --env-file=.env dist/analog/server/index.mjs
```

`NODE_ENV=production` makes the session cookie `Secure`, so serve it over HTTPS.

The complete source is in the [example directory](https://github.com/Andersseen/ForgeCMS/tree/main/docs/examples/analog-quickstart).

## Where next

- A durable database and file storage, and deployment to Cloudflare or Node: [Deployment](/docs/deployment).
- Public sign-up, drafts and the long walkthrough: [Small project guide](/docs/small-project-guide).
- Server rendering and public hydration: [Server rendering](/docs/ssr). The typed client: [Angular client](/docs/angular-client).
- Something failing: `JIT compiler unavailable`, `401` vs `403`, CSRF? [Troubleshooting](/docs/troubleshooting).
