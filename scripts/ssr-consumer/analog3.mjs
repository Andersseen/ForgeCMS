// Analog 3 / Nitro 2 / H3 / Cloudflare workerd + D1 packed consumer (spec 114, roadmap V2-02).
//
// The tuple mirrors the real consumer (Andersseen/estetica-pm): Angular 22.3, `@analogjs/platform` 3.2 with
// `@analogjs/vite-plugin-angular` and `@analogjs/vite-plugin-nitro` (Nitro 2 = `nitropack`, H3 1.15), Vite 8,
// preset `cloudflare-module`, run under local workerd (`wrangler dev`) with a local D1 database.
//
// Forge comes only from packed tarballs. One catch-all route serves the whole API (`createForgeHandler`); an
// SSR page (`/pages/price`) reads D1 in its Analog server `load`.
//
//   warm  — one worker: first-admin bootstrap, login, CRUD, 401/403/404/405/413, CSRF, disabled endpoints.
//   cold  — a NEW worker process (a fresh isolate) on the persisted D1, whose very first request is the SSR
//           page: no API route has run before it. Then a concurrent burst.
//
// The cold phase runs the SAME build against three binding sources (a harness-only `FORGE_A3_SOURCE` var):
// `cloudflare` (`event.context.cloudflare?.env` — what API routes use) is expected to be EMPTY in an internal
// Analog load; `global` (`globalThis.__env__`) and `helper` (`resolveCloudflareEnv`) must read D1. A fourth
// isolate proves that a failed first initialisation is retried rather than cached.
// The Cloudflare evidence is local workerd/D1, not a remote deployment.

import { deepStrictEqual } from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertCleanConsumer } from '../certification/artifacts.mjs';
import { DEFAULT_INSTALL, TSCONFIG, fail, freePort, run, sleep, write } from './shared.mjs';

export const A3 = {
  angular: '22.3.3',
  angularBuild: '22.3.2',
  analog: '3.2.0',
  vite: '8.4.4',
  typescript: '6.0.3',
  babel: '8.1.2',
  h3: '1.15.11',
  wrangler: '4.175.0',
  rxjs: '7.8.2'
};

/** What `@analogjs/platform` 3 needs under strict peers, for any packed Analog 3 consumer. */
export const ANALOG_PEERS = {
  // Its content pipeline's non-optional peers.
  marked: '^18.0.0',
  'marked-gfm-heading-id': '^4.1.3',
  'marked-mangle': '^1.1.12',
  // The WebAssembly fallback of @angular/build's bundler (see verify-angular-compat).
  '@emnapi/core': '^1.7.1',
  '@emnapi/runtime': '^1.7.1'
};
export const ANALOG_PNPM = {
  peerDependencyRules: {
    allowedVersions: {
      '@napi-rs/wasm-runtime>@emnapi/core': '>=2.0.0-alpha.0 <2.0.0-beta.0',
      '@napi-rs/wasm-runtime>@emnapi/runtime': '>=2.0.0-alpha.0 <2.0.0-beta.0'
    }
  },
  // workerd and esbuild download/verify their native binaries in an install script.
  onlyBuiltDependencies: ['esbuild', 'workerd', 'lmdb', '@parcel/watcher', 'msgpackr-extract']
};

const PACKAGES = [
  '@forge-cms/core',
  '@forge-cms/db',
  '@forge-cms/auth',
  '@forge-cms/storage',
  '@forge-cms/api',
  '@forge-cms/runtime',
  '@forge-cms/cloudflare',
  '@forge-cms/angular'
];
const SETUP_TOKEN = 'a3-setup-token-0123456789abcdef0123456789abcdef';
const AUTH_SECRET = 'a3-auth-secret-0123456789abcdef0123456789abcdef';

function manifest(tarballs) {
  const ng = (name) => [`@angular/${name}`, A3.angular];
  return {
    name: 'forge-analog3-consumer',
    version: '0.0.0',
    private: true,
    type: 'module',
    // The pnpm CI uses (a newer global pnpm ignores the `pnpm` field below).
    packageManager: 'pnpm@10.11.0',
    dependencies: {
      ...Object.fromEntries(PACKAGES.map((name) => [name, tarballs[name]])),
      ...Object.fromEntries(
        [
          'common',
          'compiler',
          'core',
          'forms',
          'platform-browser',
          'platform-server',
          'router'
        ].map(ng)
      ),
      '@analogjs/content': A3.analog,
      '@analogjs/router': A3.analog,
      h3: A3.h3,
      rxjs: A3.rxjs,
      tslib: '^2.3.0'
    },
    devDependencies: {
      '@analogjs/platform': A3.analog,
      '@analogjs/vite-plugin-angular': A3.analog,
      '@analogjs/vite-plugin-nitro': A3.analog,
      '@angular/build': A3.angularBuild,
      '@angular/compiler-cli': A3.angular,
      '@babel/core': A3.babel,
      typescript: A3.typescript,
      vite: A3.vite,
      wrangler: A3.wrangler,
      ...ANALOG_PEERS
    },
    pnpm: {
      overrides: tarballs,
      ...ANALOG_PNPM
    }
  };
}

/** The consumer's `load` resolves the bindings from the source under test. */

/** The maintained example the documentation embeds (docs/examples/analog-cloudflare) — tested verbatim. */
const example = (file) =>
  readFileSync(join(process.cwd(), 'docs', 'examples', 'analog-cloudflare', file), 'utf8');

const APP = {
  'index.html': `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>Analog 3 consumer</title><base href="/" /></head>
<body><app-root></app-root><script type="module" src="/src/main.ts"></script></body></html>
`,
  'tsconfig.json': `${JSON.stringify(TSCONFIG, null, 2)}\n`,
  'tsconfig.app.json': `${JSON.stringify({ extends: './tsconfig.json' }, null, 2)}\n`,
  'vite.config.ts': example('vite.config.ts'),
  'wrangler.jsonc': example('wrangler.jsonc'),
  // The example's collections plus one structured article (spec 121).
  'src/server/collections.ts': example('src/server/collections.ts')
    .replace(
      'import { defineCollection, defineField }',
      'import { defineBlock, defineCollection, defineField }'
    )
    .replace(
      'export const collections = [users, prices];',
      `const hero = defineBlock({ slug: 'hero', fields: { title: defineField.text({ required: true }) } });
export const articles = defineCollection({
  slug: 'articles',
  locales: ['en', 'es'],
  fields: {
    body: defineField.richtext({ localized: true }),
    seo: defineField.group({ fields: { title: defineField.text({ localized: true }), noIndex: defineField.boolean() } }),
    layout: defineField.blocks({ blocks: [hero] }),
    price: defineField.decimal({ scale: 2, currency: 'EUR' })
  },
  access: { read: () => true }
});

export const collections = [users, prices, articles];`
    ),
  // The example verbatim, plus harness-only counters and a transient first-initialisation failure.
  'src/server/runtime.ts': example('src/server/runtime.ts')
    .replace('let built:', 'export let builds = 0;\nlet built:')
    .replace(
      'if (!env.DB) throw',
      "builds++;\n  if (process.env['FORGE_A3_FAIL_ONCE'] === '1' && builds === 1) throw new Error('transient init failure');\n  if (!env.DB) throw"
    ),
  // The documented page load, verbatim, as its own route (`/pages/example`).
  'src/app/pages/pages/example.server.ts': example('src/app/pages/pages/price.server.ts'),
  'src/app/pages/pages/example.page.ts': `import { injectLoad } from '@analogjs/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Component } from '@angular/core';
import { load } from './example.server';

@Component({
  selector: 'app-example',
  template: \`<main><p id="state">{{ data().failed ? 'FAILED' : 'OK' }}</p><ul>@for (row of data().rows; track row.nombre) { <li>{{ row.nombre }} — {{ row.precio }}</li> }</ul></main>\`
})
export default class ExamplePage {
  protected readonly data = toSignal(injectLoad<typeof load>(), { requireSync: true });
}
`,
  'src/server/routes/api/[...forge].ts': example('src/server/routes/api/[...forge].ts'),
  // Diagnostics for the cold-start investigation: which sources carry the bindings in THIS event.
  'src/server/diagnose.ts': `import type { H3Event } from 'h3';
import { resolveCloudflareEnv } from '@forge-cms/runtime/h3';
import type { ServerEnv } from './runtime';

// Harness-only selector (populated into process.env by nodejs_compat): which source the page load resolves from.
const sourceUnderTest = (process.env['FORGE_A3_SOURCE'] ?? 'helper') as 'cloudflare' | 'global' | 'helper';

export function diagnose(event: H3Event) {
  const cf = event.context['cloudflare']?.env as ServerEnv | undefined;
  const global = (globalThis as { __env__?: ServerEnv }).__env__;
  return {
    eventContextCloudflare: cf !== undefined,
    globalEnv: global !== undefined,
    contextKeys: Object.keys(event.context).sort().join(',')
  };
}

export function bindings(event: H3Event): ServerEnv | undefined {
  const cf = event.context['cloudflare']?.env as ServerEnv | undefined;
  const global = (globalThis as { __env__?: ServerEnv }).__env__;
  if (sourceUnderTest === 'cloudflare') return cf;
  if (sourceUnderTest === 'global') return global;
  return resolveCloudflareEnv<ServerEnv>(event);
}
`,
  'src/app/pages/pages/price.server.ts': `import type { PageServerLoad } from '@analogjs/router';
import { bindings, diagnose } from '../../../server/diagnose';
import { builds, getRuntime } from '../../../server/runtime';

export const load = async ({ event }: PageServerLoad) => {
  const diag = diagnose(event);
  try {
    const env = bindings(event);
    if (!env) throw new Error('no bindings in this event');
    const runtime = await getRuntime(env);
    const { docs } = await runtime.find({ collection: 'prices', sort: 'position', limit: 100 });
    return { rows: docs.map((d) => ({ nombre: String(d['nombre']), precio: String(d['precio'] ?? '') })), failed: false, builds, diag };
  } catch (error) {
    return { rows: [] as { nombre: string; precio: string }[], failed: true, error: String(error), builds, diag };
  }
};
`,
  'src/app/pages/pages/price.page.ts': `import { injectLoad } from '@analogjs/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Component } from '@angular/core';
import { load } from './price.server';

@Component({
  selector: 'app-price',
  template: \`
    <main>
      <h1>Prices</h1>
      <p id="state">{{ data().failed ? 'FAILED' : 'OK' }}</p>
      <ul>@for (row of data().rows; track row.nombre) { <li>{{ row.nombre }} — {{ row.precio }}</li> }</ul>
      <pre id="diag">{{ diag() }}</pre>
    </main>
  \`
})
export default class PricePage {
  protected readonly data = toSignal(injectLoad<typeof load>(), { requireSync: true });
  protected diag(): string {
    return JSON.stringify({ diag: this.data().diag, builds: this.data().builds, error: (this.data() as { error?: string }).error });
  }
}
`,
  'src/app/pages/index.page.ts': `import { Component } from '@angular/core';

@Component({ selector: 'app-home', template: '<h1>Analog 3 consumer</h1>' })
export default class HomePage {}
`,
  'src/app/app.component.ts': `import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({ selector: 'app-root', imports: [RouterOutlet], template: '<router-outlet />' })
export class AppComponent {}
`,
  'src/app/app.config.ts': `import { provideFileRouter, requestContextInterceptor } from '@analogjs/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideZonelessChangeDetection, type ApplicationConfig } from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideFileRouter(),
    provideHttpClient(withFetch(), withInterceptors([requestContextInterceptor])),
    provideClientHydration()
  ]
};
`,
  'src/app/app.config.server.ts': `import { mergeApplicationConfig } from '@angular/core';
import { provideServerRendering } from '@angular/platform-server';
import { appConfig } from './app.config';

export const config = mergeApplicationConfig(appConfig, { providers: [provideServerRendering()] });
`,
  'src/main.ts': `import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';

bootstrapApplication(AppComponent, appConfig).catch((error: unknown) => console.error(error));
`,
  'src/main.server.ts': `import '@angular/platform-server/init';
import { provideServerContext } from '@analogjs/router/server';
import type { ServerContext } from '@analogjs/router/tokens';
import { bootstrapApplication, type BootstrapContext } from '@angular/platform-browser';
import { renderApplication } from '@angular/platform-server';
import { AppComponent } from './app/app.component';
import { config } from './app/app.config.server';

export function bootstrap(context: BootstrapContext) {
  return bootstrapApplication(AppComponent, config, context);
}

export default async function render(url: string, document: string, serverContext: ServerContext) {
  return renderApplication(bootstrap, {
    document,
    url,
    platformProviders: [provideServerContext(serverContext)]
  });
}
`,
  'src/vite-env.d.ts': `/// <reference types="vite/client" />\n`
};

export function buildAnalog3Consumer({ workDir, tarballs, install = DEFAULT_INSTALL }) {
  const dir = join(workDir, 'analog3-app');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify(manifest(tarballs), null, 2)}\n`);
  write(dir, APP);
  writeFileSync(join(dir, '.npmrc'), install.npmrc);
  assertCleanConsumer(dir, 'Analog 3 consumer');
  run('pnpm', ['install', ...install.args], dir);
  run('pnpm', ['exec', 'vite', 'build', '--logLevel', 'warn'], dir);
  return dir;
}

async function startWorker(dir, persist, vars = {}) {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const logs = [];
  const child = spawn(
    join(dir, 'node_modules', '.bin', 'wrangler'),
    [
      'dev',
      '--local',
      '--ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--persist-to',
      persist,
      '--var',
      `AUTH_SECRET:${AUTH_SECRET}`,
      '--var',
      `SETUP_TOKEN:${SETUP_TOKEN}`,
      ...Object.entries(vars).flatMap(([key, value]) => ['--var', `${key}:${value}`]),
      '--show-interactive-dev-session=false'
    ],
    {
      cwd: dir,
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true
    }
  );
  child.stdout.on('data', (c) => logs.push(String(c)));
  child.stderr.on('data', (c) => logs.push(String(c)));
  // Ready = the port accepts connections. Deliberately NOT a request to a Forge route or page: the
  // first request of the cold phase must be the SSR page itself.
  for (let attempt = 0; attempt < 300; attempt++) {
    const ready = await fetch(`${origin}/__forge_probe_not_found__`, { redirect: 'manual' }).then(
      () => true,
      () => false
    );
    if (ready) break;
    if (child.exitCode !== null) fail(`wrangler exited early:\n${logs.join('')}`);
    await sleep(200);
  }
  return {
    origin,
    logs,
    async stop() {
      if (child.exitCode === null && child.pid !== undefined) {
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch {
          // already gone
        }
        await sleep(1500);
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // already gone
        }
      }
    }
  };
}

const json = (origin, path, init = {}) =>
  fetch(`${origin}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', origin, ...(init.headers ?? {}) },
    redirect: 'manual'
  });

function expectStatus(response, expected, label) {
  if (response.status !== expected) fail(`${label}: expected ${expected}, got ${response.status}`);
}

/** Phase A: the H3 adapter under real Nitro + workerd + D1. */
async function warm(origin) {
  // Unauthenticated: reads of public content work, writes are 401, privileged routes are guarded.
  expectStatus(await json(origin, '/api/v1/prices'), 200, 'public list');
  expectStatus(await json(origin, '/api/v1/nope'), 404, 'unknown collection');
  expectStatus(
    await json(origin, '/api/v1/prices', { method: 'POST', body: '{"nombre":"x"}' }),
    401,
    'anonymous write'
  );
  expectStatus(await json(origin, '/api/auth/users'), 401, 'anonymous users list');
  expectStatus(await json(origin, '/api/v1/prices', { method: 'PATCH' }), 405, 'bad method');
  expectStatus(
    await json(origin, '/api/auth/signup', { method: 'POST', body: '{}' }),
    404,
    'signup is disabled by default'
  );

  // First administrator: refused without the installation secret, then provisioned once.
  const bootstrap = (secret) =>
    json(origin, '/api/auth/bootstrap', {
      method: 'POST',
      headers: secret ? { 'x-forge-setup-secret': secret } : {},
      body: JSON.stringify({ email: 'admin@example.test', password: 'correct-horse-battery-9' })
    });
  const refused = await bootstrap(undefined);
  if (refused.status < 400 || refused.status >= 500)
    fail(`bootstrap without secret: ${refused.status}`);
  expectStatus(await bootstrap(SETUP_TOKEN), 201, 'bootstrap');
  expectStatus(await bootstrap(SETUP_TOKEN), 409, 'second bootstrap');

  // Login: Set-Cookie must survive the adapter; CSRF: a cross-site write is rejected.
  const login = await json(origin, '/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@example.test', password: 'correct-horse-battery-9' })
  });
  expectStatus(login, 200, 'login');
  const cookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  if (!cookie.includes('=')) fail('login did not forward Set-Cookie');
  const auth = { cookie };
  expectStatus(
    await json(origin, '/api/v1/prices', {
      method: 'POST',
      headers: { ...auth, origin: 'https://evil.example' },
      body: '{"nombre":"x"}'
    }),
    403,
    'cross-origin write (CSRF)'
  );

  // CRUD with a revision precondition.
  const rows = [
    ['Limpieza facial', '55 €', 1],
    ['Mesoterapia', 'Consultar', 2],
    ['Depilación láser', '17/14 €', 3]
  ];
  let first;
  for (const [nombre, precio, position] of rows) {
    const created = await json(origin, '/api/v1/prices', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ nombre, precio, position })
    });
    expectStatus(created, 201, `create ${nombre}`);
    first ??= (await created.json()).data;
  }
  const opened = String(
    (await (await json(origin, `/api/v1/prices/${first.id}`)).json()).data.updated_at
  );
  const put = (revision, nombre) =>
    json(origin, `/api/v1/prices/${first.id}`, {
      method: 'PUT',
      headers: { ...auth, 'forge-expected-updated-at': revision },
      body: JSON.stringify({ nombre })
    });
  expectStatus(await put(opened, 'Limpieza facial'), 200, 'write with the current revision');
  expectStatus(await put(opened, 'second session'), 409, 'write with a stale revision');

  // Request size limit: an oversized JSON body is refused, the worker keeps serving.
  const big = await json(origin, '/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'a@b.c', password: 'x'.repeat(200_000) })
  });
  if (big.status !== 413 && big.status !== 400) fail(`oversized body: ${big.status}`);
  expectStatus(await json(origin, '/api/v1/prices'), 200, 'still serving after the oversized body');

  // Structured, translated content and an exact amount on D1 (spec 121).
  const paragraph = (text) => [{ type: 'paragraph', children: [{ type: 'text', text }] }];
  const article = await json(origin, '/api/v1/articles?locale=en', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      body: paragraph('Open'),
      seo: { title: 'Summer', noIndex: true },
      layout: [{ blockType: 'hero', title: 'Hi' }],
      price: '19.9'
    })
  });
  expectStatus(article, 201, 'create a structured article');
  const articlePath = `/api/v1/articles/${(await article.json()).data.id}`;
  const putArticle = (query, body) =>
    json(origin, `${articlePath}${query}`, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify(body)
    });
  expectStatus(
    await putArticle('?locale=es', { body: paragraph('Abierto'), seo: { title: 'Verano' } }),
    200,
    'translate the article'
  );
  expectStatus(await putArticle('', { price: 19.9 }), 400, 'a number as an exact amount');
  const { data: translated } = await (await json(origin, `${articlePath}?locale=es`)).json();
  deepStrictEqual(
    [translated.body, translated.seo, translated.layout, translated.price],
    [
      paragraph('Abierto'),
      { title: 'Verano', noIndex: true },
      [{ blockType: 'hero', title: 'Hi' }],
      '19.90'
    ]
  );

  // Users administration needs the admin session and CSRF.
  expectStatus(await json(origin, '/api/auth/users', { headers: auth }), 200, 'users (admin)');
  const meta = await json(origin, '/api/v1/collections', { headers: auth });
  if (meta.status !== 200) fail(`collection metadata: ${meta.status}`);
  console.log(
    '  warm phase: H3 routes, auth, CSRF, revisions, size limit OK on Nitro 2 + workerd + D1'
  );
}

function decodeDiag(html) {
  const match = /<pre id="diag"[^>]*>([^<]*)<\/pre>/.exec(html);
  return match ? JSON.parse(match[1].replaceAll('&quot;', '"')) : undefined;
}

/** Phase B: a brand-new isolate whose FIRST request is the SSR page. */
async function cold(dir, persist, source, vars = {}) {
  const worker = await startWorker(dir, persist, { FORGE_A3_SOURCE: source, ...vars });
  const first = await fetch(`${worker.origin}/pages/price`);
  const html = await first.text();
  const diag = decodeDiag(html);
  const ok = first.status === 200 && html.includes('Mesoterapia') && html.includes('17/14');
  return { ok, status: first.status, diag, source, worker, html };
}

export async function verifyAnalog3Consumer({ workDir, tarballs, install = DEFAULT_INSTALL }) {
  const dir = buildAnalog3Consumer({ workDir, tarballs, install });
  const persist = join(workDir, 'a3-state');
  mkdirSync(persist, { recursive: true });

  const warmWorker = await startWorker(dir, persist);
  try {
    await warm(warmWorker.origin);
  } finally {
    await warmWorker.stop();
  }

  // 1. The limitation: the API-route source is empty inside an internal Analog load.
  const viaContext = await cold(dir, persist, 'cloudflare');
  await viaContext.worker.stop();
  console.log(
    `  cold, source=cloudflare: ok=${viaContext.ok} diag=${JSON.stringify(viaContext.diag)}`
  );
  if (viaContext.ok || viaContext.diag?.diag?.eventContextCloudflare !== false) {
    fail('expected event.context.cloudflare to be absent in an internal Analog page load');
  }

  // 2. The raw Nitro global and the maintained helper read D1 on the very first request of a new isolate.
  for (const source of ['global', 'helper']) {
    const result = await cold(dir, persist, source);
    try {
      console.log(`  cold, source=${source}: ok=${result.ok} diag=${JSON.stringify(result.diag)}`);
      if (!result.ok)
        fail(`cold-start SSR (${source}) did not read D1\n${result.worker.logs.join('')}`);
      if (source === 'helper') {
        const burst = await Promise.all(
          Array.from({ length: 12 }, () =>
            fetch(`${result.worker.origin}/pages/price`).then((r) => r.text())
          )
        );
        for (const html of burst) {
          if (!html.includes('Mesoterapia'))
            fail('a concurrent request after the cold start lost data');
        }
        const builds = decodeDiag(burst.at(-1) ?? '')?.builds;
        if (builds !== 1) fail(`the runtime was built ${builds} times in one isolate`);
        console.log(`  concurrent burst OK; runtime built once (builds=${builds})`);
      }
    } finally {
      await result.worker.stop();
    }
  }

  // 2b. The documented example page, verbatim, as the first request of yet another new isolate.
  const documented = await startWorker(dir, persist);
  try {
    const html = await (await fetch(`${documented.origin}/pages/example`)).text();
    if (!html.includes('Mesoterapia') || !html.includes('OK')) {
      fail(
        `the documented page load did not read D1 on a cold isolate\n${documented.logs.join('')}`
      );
    }
    console.log('  cold, documented example page (docs/examples/analog-cloudflare): OK');
  } finally {
    await documented.stop();
  }

  // 3. A failed first initialisation is not cached: the next request builds again and succeeds.
  const flaky = await startWorker(dir, persist, {
    FORGE_A3_SOURCE: 'helper',
    FORGE_A3_FAIL_ONCE: '1'
  });
  try {
    const url = `${flaky.origin}/pages/price`;
    const firstHtml = await (await fetch(url)).text();
    if (!firstHtml.includes('FAILED')) fail('the injected init failure was not surfaced');
    const secondHtml = await (await fetch(url)).text();
    if (!secondHtml.includes('Mesoterapia'))
      fail('a rejected initialisation was cached (no retry)');
    console.log(`  failed init retried: builds=${decodeDiag(secondHtml)?.builds}`);
  } finally {
    await flaky.stop();
  }

  console.log(
    `\nAnalog 3 consumer passed (Angular ${A3.angular}, Analog ${A3.analog}, Vite ${A3.vite}, H3 ${A3.h3}, Nitro 2 cloudflare-module, wrangler ${A3.wrangler}, local workerd + D1).`
  );
}
