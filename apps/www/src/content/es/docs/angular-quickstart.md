---
title: Guía de inicio con Angular y Analog
description: De una carpeta vacía a un panel de administración de ForgeCMS que funciona en una app Analog 3, con la API, el primer administrador y el inicio de sesión.
group: Getting started
order: 1.5
---

**Empieza aquí.** En unos diez minutos pasas de una carpeta vacía a una app Analog con API, página de inicio de sesión y un panel en `/admin` donde creas, editas y publicas entradas.

Cada archivo de esta página es el código real de un ejemplo que la integración continua instala en un proyecto vacío, comprueba con TypeScript, compila para producción y maneja en un navegador real
(`pnpm docs:verify:consumers`). Además, una tarea diaria sigue la guía al pie de la letra con la versión `@latest` de todo.

Usa adaptadores de desarrollo (base de datos y archivos en memoria), así que los datos se pierden al reiniciar el servidor; la guía de [Deployment](/docs/deployment) (en inglés) los hace permanentes. Si no quieres
Angular ni el panel, usa el [Server quickstart](/docs/server-quickstart) (en inglés).

## 1. Crear la app e instalar

Necesitas **Node 22.18 o posterior** y npm (sirve cualquier gestor de paquetes; los comandos usan el que viene con Node). Esto crea una app Analog 3 (Angular 22, Vite 8, TypeScript 6); el panel no necesita Tailwind:

```sh
npm create analog@latest my-site -- --template latest --skipTailwind true
cd my-site
```

Después añade Forge:

```sh
# ForgeCMS server packages. h3 must stay on 1.x: it is the version Analog's server (Nitro 2) runs.
npm install @forge-cms/core @forge-cms/db @forge-cms/auth @forge-cms/storage @forge-cms/api @forge-cms/runtime h3@^1.15
# Angular client, admin and the admin's peers
npm install @forge-cms/angular @forge-cms/admin @angular/cdk @voltui/components lumen-icons
# the linker's tooling and the Node types the server files use
npm install -D @babel/core @types/node
```

En una app que ya existe: el panel admite Angular 21.2+ y 22, con Analog 2.5+ ([versiones compatibles](https://github.com/Andersseen/ForgeCMS/blob/main/docs/SUPPORT.md), en inglés). Con Angular 21 usa `@babel/core` 7;
con Angular 22 usa `@babel/core` 8, `@voltui/components` 1.3.2+ y `lumen-icons` 0.3.1+.

## 2. Configurar Vite

`@forge-cms/angular` y `@forge-cms/admin` se publican como código Angular parcialmente compilado (partial Ivy). La compilación de tu app tiene que enlazarlo; si no, en producción falla con `JIT compiler unavailable`. Añade el
enlazador que trae Forge y desactiva el renderizado en el servidor:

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

Analog 3 necesita sus tres plugins: sin `nitro()` no hay servidor y, por tanto, no hay API. Con `ssr: false` esta guía se queda en una app de navegador con una API; la [guía de SSR](/docs/ssr) (en inglés) activa el renderizado en el servidor.

Los archivos del servidor usan los tipos de Node, así que añádelos a `compilerOptions` en `tsconfig.json`:

```json
// tsconfig.json (add)
{
  "compilerOptions": {
    "types": ["node"]
  }
}
```

## 3. Cargar los estilos del panel

El panel trae su propia hoja de estilos ya compilada, así que no necesitas Tailwind. Impórtala desde la hoja de estilos global de la app, que su `index.html` ya carga:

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

Tus páginas conservan sus estilos: todas las reglas se limitan al panel. Los colores y las opciones del tema están en [Admin UI](/docs/admin-ui#styles) (en inglés).

## 4. Colecciones y runtime (servidor)

El código del servidor va en `src/server`. Las colecciones definen los usuarios, una colección `media` que acepta archivos y las entradas (`posts`) con borradores:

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

El runtime las une con un adaptador de base de datos, uno de autenticación y uno de archivos:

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

Se construye en la primera petición: Cloudflare Workers no permite operaciones asíncronas de entrada y salida al cargar el módulo, y esta forma funciona en todas partes.

## 5. Montar la API

Una sola ruta sirve toda la API HTTP. El archivo se tiene que llamar exactamente `[...forge].ts`:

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

Ya tienes la API de contenido (`/api/v1/:collection`), el inicio de sesión (`/api/auth/login`, `/logout`, `/me`), los archivos subidos (`/api/media/…`) y `/api/auth/bootstrap`. El primer usuario que se crea es siempre
administrador, así que no puede crearlo cualquiera que encuentre la web antes que tú: `bootstrap` exige tu `SETUP_TOKEN`. `users: true` añade las rutas de cuentas que usa la página Users (`/api/auth/users`), que solo responden a los administradores.
Los demás grupos de rutas (registro, versiones, claves de API) están desactivados hasta que los incluyas; consulta la [REST API](/docs/rest-api) (en inglés).

## 6. La parte de Angular: proveedores, rutas y panel

Para montar el panel hace falta un archivo de rutas con la página de inicio de sesión, un marco protegido, el espacio de colecciones, la biblioteca de medios y la página de usuarios:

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

`provideForgeCms()` es el único lugar que nombra las API. Sustituye el `app.config.ts` generado:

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

Sustituye el componente raíz generado, porque su diseño centrado estrecharía el panel:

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

Y sustituye la página de bienvenida por una que muestre las entradas publicadas:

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

`forgeAuthGuard()` envía a quien no ha iniciado sesión a `/admin/login?returnUrl=…` y solo acepta un `returnUrl` que esté dentro del panel. Es una ayuda para la interfaz: quien decide es el servidor. Para montarlo en otra ruta o
añadir un registro público, consulta [Admin UI](/docs/admin-ui#mounting-somewhere-other-than-admin) (en inglés) y la [guía para un proyecto pequeño](/es/docs/small-project-guide).

## 7. Arrancar e iniciar sesión

Crea los dos secretos y arranca la app:

```sh
echo "AUTH_SECRET=$(openssl rand -base64 32)" > .env
echo "SETUP_TOKEN=$(openssl rand -hex 24)" >> .env
```

```sh
npm run dev
```

En otra terminal, en la misma carpeta, crea el primer administrador (con un token incorrecto o sin él responde `401`; una segunda vez, `409`):

```sh
curl -X POST http://localhost:5173/api/auth/bootstrap \
  -H 'content-type: application/json' \
  -H "x-forge-setup-secret: $(sed -n 's/^SETUP_TOKEN=//p' .env)" \
  -d '{"email":"admin@example.com","password":"a-long-passphrase"}'
```

Abre <http://localhost:5173/admin>: te lleva a `/admin/login`; inicia sesión y llegas a `/admin/collections`, donde el espacio de `posts` te permite crear, editar, publicar y borrar, generado
a partir de la definición de arriba. Quien visita `/` solo ve las entradas publicadas.

En el menú lateral hay dos páginas más:

- **Media** muestra los archivos subidos y sube otros nuevos. Después de subir una imagen te pide su texto alternativo. El campo `cover` de una entrada también puede subir una imagen o elegirla de aquí.
- **Users** crea las cuentas del resto del equipo y da un rol a cada una: `editor` escribe contenido y `viewer` solo lo lee. La colección genérica `users` es una lista de solo lectura que lleva a esta página.

El panel también está en español: indica `locale: 'es'` como se explica en [Admin UI](/docs/admin-ui) (en inglés).

Para compilar para producción:

```sh
npm run build
```

```sh
NODE_ENV=production node --env-file=.env dist/analog/server/index.mjs
```

`NODE_ENV=production` hace que la cookie de sesión sea `Secure`, así que sirve la app por HTTPS.

El código completo está en el [directorio del ejemplo](https://github.com/Andersseen/ForgeCMS/tree/main/docs/examples/analog-quickstart).

## Adónde ir después

- Base de datos y archivos permanentes, y despliegue en Cloudflare o Node: [Deployment](/docs/deployment) (en inglés).
- Registro público, borradores y el recorrido largo: [guía para un proyecto pequeño](/es/docs/small-project-guide).
- Renderizado en el servidor e hidratación: [Server rendering](/docs/ssr) (en inglés). El cliente tipado: [Angular client](/docs/angular-client) (en inglés).
- ¿Algo falla? `JIT compiler unavailable`, `401` frente a `403`, CSRF: [Troubleshooting](/docs/troubleshooting) (en inglés).
