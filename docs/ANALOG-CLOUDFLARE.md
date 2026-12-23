# Analog 3 + Cloudflare (D1) quickstart

For an existing or new **Angular 22 / Analog 3** site on **Cloudflare Workers + D1**. The files below are the maintained example in
[`docs/examples/analog-cloudflare`](examples/analog-cloudflare); `pnpm release:ssr:analog3` installs ForgeCMS from packed tarballs into a fresh project made of exactly these files, builds it, and runs
it under local workerd with a local D1 (see [SUPPORT.md](SUPPORT.md#supported-ranges-versus-tested-versions) for what that does and does not certify). It covers the server side and the SSR page; the
[Angular/Analog quickstart](QUICKSTART.md) covers the browser app and the admin screens.

**Not covered here:** Nitro 3 / H3 2 (a different event API), a remote Cloudflare deployment, uploads (this CMS has none — no `storage` adapter is configured, and any upload attempt fails loudly with
`NO_STORAGE`). Portable Node (libSQL + S3) and server-only setups are in [QUICKSTART.md](QUICKSTART.md).

## 1. Packages

```bash
pnpm add @forge-cms/core @forge-cms/db @forge-cms/auth @forge-cms/api @forge-cms/runtime @forge-cms/cloudflare @forge-cms/angular h3
```

`h3` (`^1.15`) is an optional peer of `@forge-cms/runtime`; only the `@forge-cms/runtime/h3` entry imports it. Add `@forge-cms/admin` (and its Angular peers) when you mount the admin, and import its stylesheet from your global CSS: `@import '@forge-cms/admin/styles.css';`.

## 2. Vite + Nitro (Analog 3 uses three plugins)

<!-- snippet: docs/examples/analog-cloudflare/vite.config.ts -->

```ts
import analog from '@analogjs/platform';
import angular from '@analogjs/vite-plugin-angular';
import nitro from '@analogjs/vite-plugin-nitro';
import { defineConfig } from 'vite';
import { angularLinker } from '@forge-cms/angular/vite';

export default defineConfig({
  build: { target: ['es2022'] },
  resolve: { mainFields: ['module'] },
  plugins: [
    // ForgeCMS ships partial Ivy code, which has to be linked at build time.
    angularLinker(),
    analog(),
    angular({ liveReload: false }),
    nitro({
      ssr: true,
      prerender: { routes: [] },
      // Nitro options sit at the same level as the Analog ones.
      preset: 'cloudflare-module',
      // Cloudflare configuration lives in `wrangler.jsonc`; Nitro does not generate its own.
      cloudflare: { deployConfig: false, nodeCompat: true },
      // The admin panel is client-only.
      routeRules: {
        '/admin/**': { ssr: false },
        '/api/**': { headers: { 'x-robots-tag': 'noindex' } }
      }
    })
  ]
});
```

## 3. Cloudflare

<!-- snippet: docs/examples/analog-cloudflare/wrangler.jsonc -->

```jsonc
{
  "name": "my-forge-site",
  "main": "./dist/analog/server/index.mjs",
  "compatibility_date": "2026-05-15",
  "compatibility_flags": ["nodejs_compat"],
  // Static files are served without running the Worker.
  "assets": { "directory": "./dist/analog/public", "binding": "ASSETS" },
  // `wrangler d1 create my-forge-site`, then paste the id. Secrets: `wrangler secret put AUTH_SECRET`
  // and `wrangler secret put SETUP_TOKEN` (each at least 32 / 16 characters).
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "my-forge-site",
      "database_id": "00000000-0000-0000-0000-000000000000"
    }
  ]
}
```

## 4. Collections and runtime

<!-- snippet: docs/examples/analog-cloudflare/src/server/collections.ts -->

```ts
import { defineUsersCollection } from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';

export const users = defineUsersCollection();

// Public read; writes need an editor (the router's default `writeRoles`).
export const prices = defineCollection({
  slug: 'prices',
  fields: {
    nombre: defineField.text({ required: true }),
    // Free text on purpose: "Consultar", "Desde 45 €", "17/14 €".
    precio: defineField.text(),
    position: defineField.number()
  },
  access: { read: () => true }
});

export const collections = [users, prices];
```

<!-- snippet: docs/examples/analog-cloudflare/src/server/runtime.ts -->

```ts
import { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { D1DatabaseAdapter, type D1Database } from '@forge-cms/cloudflare';
import { ForgeCmsRuntime } from '@forge-cms/runtime';
import { collections } from './collections';

export interface ServerEnv {
  DB?: D1Database;
  AUTH_SECRET?: string;
  SETUP_TOKEN?: string;
}

// One isolate, one binding set: cache the promise, but never a rejected one (the next request retries).
let built: Promise<ForgeCmsRuntime<ServerEnv>> | undefined;

export function getRuntime(env: ServerEnv): Promise<ForgeCmsRuntime<ServerEnv>> {
  built ??= build(env).catch((error: unknown) => {
    built = undefined;
    throw error;
  });
  return built;
}

// Built on the first request: Workers does not allow I/O at module load.
async function build(env: ServerEnv): Promise<ForgeCmsRuntime<ServerEnv>> {
  if (!env.DB) throw new Error('Missing D1 binding "DB"');
  const database = new D1DatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter().init({ ...env, userDatabase: database });
  // No `storage`: this CMS has no uploads.
  const runtime = new ForgeCmsRuntime<ServerEnv>({
    collections,
    adapters: { database, auth },
    env
  });
  runtime.init();
  await runtime.syncSchema();
  return runtime;
}
```

## 5. One route for the whole API

<!-- snippet: docs/examples/analog-cloudflare/src/server/routes/api/[...forge].ts -->

```ts
import { UPLOAD_PRESETS } from '@forge-cms/runtime';
import { createForgeHandler } from '@forge-cms/runtime/h3';
import { getRuntime, type ServerEnv } from '../../runtime';

// The whole HTTP API — content, auth, users, first-administrator setup — from one route.
export default createForgeHandler<ServerEnv>({
  getRuntime: (env) => getRuntime(env),
  // Without this an upload has no size or type limit.
  upload: UPLOAD_PRESETS.conservative,
  routes: {
    users: true,
    // The installation secret is a Worker binding, read per request.
    bootstrap: { secret: (env) => env.SETUP_TOKEN }
  }
});
```

This serves `/api/v1/:collection…`, uploaded files at `/api/media/…`, `/api/v1/collections`, `/api/auth/login|logout|me`, and — because you enabled them — `/api/auth/users…` and `/api/auth/bootstrap`. **Every privileged group is off
unless you list it** (`users`, `bootstrap`, `signup`, `loginCode`, `versions`); a disabled route answers `404`. Session cookies are `Secure` by default; pass `cookieSecure: false` only for plain
`http://` development.

### First administrator

`POST /api/auth/bootstrap` with `{ "email", "password" }` and the header `x-forge-setup-secret: <SETUP_TOKEN>` creates the first administrator **once**: a wrong or missing secret is `401`, a second
attempt is `409`, and concurrent attempts produce exactly one winner. The secret is a Worker secret read per request (`wrangler secret put SETUP_TOKEN`, at least 16 characters); a missing or short
secret is a configuration error, never an open endpoint. Remove `bootstrap` from `routes` once you have an administrator.

## 6. Reading D1 from a server-rendered page

<!-- snippet: docs/examples/analog-cloudflare/src/app/pages/pages/price.server.ts -->

```ts
import type { PageServerLoad } from '@analogjs/router';
import { resolveCloudflareEnv } from '@forge-cms/runtime/h3';
import { getRuntime, type ServerEnv } from '../../../server/runtime';

// Runs during SSR. An internal page load has no `event.context.cloudflare`, so use the helper.
export const load = async ({ event }: PageServerLoad) => {
  try {
    const env = resolveCloudflareEnv<ServerEnv>(event);
    if (!env) throw new Error('No Cloudflare bindings in this request');
    const runtime = await getRuntime(env);
    const { docs } = await runtime.find({ collection: 'prices', sort: 'position', limit: 100 });
    return {
      rows: docs.map((d) => ({ nombre: String(d['nombre']), precio: String(d['precio'] ?? '') })),
      failed: false
    };
  } catch (error) {
    // Better to show no prices than outdated ones.
    console.error('Could not load prices', error);
    return { rows: [], failed: true };
  }
};
```

### Why `resolveCloudflareEnv` (cold start)

An Analog page's `.server.ts` `load` runs _inside_ the Nitro request for the page, on an internal event that carries **no** `event.context.cloudflare` — measured on a brand-new workerd isolate whose first request
was `GET /pages/price`, before any API route ran: the context keys were only `_nitro, matchedRoute, nitro, params`, while `globalThis.__env__` held the bindings. `event.context.cloudflare?.env` is therefore
empty there, although it works in `/api/**` routes. `resolveCloudflareEnv(event)` returns the context value when present and otherwise that Nitro global — accepted only when it is a non-null object, never
from `process.env`, and `undefined` on Node. `getRuntime` caches the build promise per isolate but drops a rejected one, so a failed first initialisation is retried by the next request (both are asserted by
the certified consumer). This looks like an Analog/Nitro limitation (internal loads do not receive the platform context); no upstream report has been filed.

## 7. The admin in Spanish, with the wide editor

<!-- snippet: docs/examples/analog-cloudflare/src/app/admin.routes.ts -->

```ts
import type { Routes } from '@angular/router';
import {
  forgeAdminAuthRoutes,
  forgeAdminContentRoutes,
  ForgeAdminLayoutComponent
} from '@forge-cms/admin';
import { forgeAuthGuard } from '@forge-cms/angular';

// The Spanish, wide-editor admin. `locale` and `messages` override any built-in text; collection and
// field labels are yours and are never translated for you.
const config = { locale: 'es', editor: { width: 'wide' } } as const;

export const ADMIN_ROUTES: Routes = [
  ...forgeAdminAuthRoutes({ locale: 'es' }),
  {
    path: '',
    component: ForgeAdminLayoutComponent,
    data: { config },
    canActivate: [forgeAuthGuard()],
    children: [...forgeAdminContentRoutes()]
  }
];
```

`locale: 'es'` translates every ForgeCMS-owned string (menus, tables, buttons, dialogs, validation, pickers, users); `messages` overrides any single one. Your collection and field labels are yours.
`editor.width: 'wide'` gives long structured arrays room; set `admin: { layout: 'compact' }` on an array of scalar fields to put each row's fields side by side. (This file is documented, not compiled by the
certified consumer; the same configuration runs in `apps/www`, whose Playwright suite drives it in English and Spanish.)

## Migrating an existing handwritten integration (optional)

Nothing here is forced: the per-route files and the `@forge-cms/runtime` handlers keep working. To adopt the router:

| You have                                                         | Replace with                                                               |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `routes/api/v1/[collection]*.ts` (5 files), `collections.get.ts` | `createForgeHandler` (the file above)                                      |
| `routes/api/auth/{login,logout,me}.*.ts`                         | the same handler                                                           |
| `routes/api/auth/users*.ts` (admin user management)              | `routes: { users: true }`                                                  |
| a custom first-admin route                                       | `routes: { bootstrap: { secret: (env) => env.SETUP_TOKEN } }`              |
| repeated `toWebRequest` / CSRF / bounded-body helpers            | built in (`toForgeRequest` also makes an oversized body safe on Node's h3) |
| a dummy `InMemoryStorageAdapter` for a CMS with no uploads       | delete it: `adapters: { database, auth }`                                  |
| `event.context.cloudflare?.env ?? globalThis.__env__` in loads   | `resolveCloudflareEnv(event)`                                              |

Keep any route that does something ForgeCMS does not (a sitemap, a preview-robots middleware). A file under `routes/api/` that is more specific than `[...forge].ts` still wins in Nitro.
