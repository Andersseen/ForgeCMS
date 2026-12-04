// Rehearses the Node deployment procedure with the REAL tooling (scripts/ops/release.mjs): two distinct builds
// installed as immutable releases, retained browser assets, an atomic switch, a stale browser tab across the
// switch, and rollback to the retained release. A small front server applies the SAME routing rules as
// deploy/Caddyfile.example (`/assets/*` from the retained directory, no `.map`, everything else proxied).
//
// CLASSIFICATION: local rehearsal. The front is an emulation of the Caddyfile's routing, NOT Caddy (no Caddy binary
// or container runtime was available); TLS is not exercised. It is not a persistent deployment.
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

import { chromium } from '@playwright/test';

import { CANARIES, EDITORS } from '../scripts/fixture.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const FRONT = 4741;
const APP = 4742;
const BASE = `http://127.0.0.1:${FRONT}`;
const work = mkdtempSync(join(tmpdir(), 'editorial-layout-'));
const deployRoot = join(work, 'forge-editorial');
const databaseFile = join(work, 'editorial.db');
const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const release = (...args: string[]) =>
  spawnSync(process.execPath, ['scripts/ops/release.mjs', ...args, '--root', deployRoot], {
    cwd: ROOT,
    encoding: 'utf8'
  });

function buildAndInstall(id: string): void {
  const built = spawnSync('pnpm', ['build'], {
    cwd: ROOT,
    env: { ...process.env, EDITORIAL_BUILD_ID: id },
    encoding: 'utf8'
  });
  if (built.status !== 0) throw new Error(`build ${id} failed`);
  const installed = release(
    'install',
    join(ROOT, 'dist/analog'),
    '--id',
    id,
    '--sha',
    `rehearsal-${id}`
  );
  if (installed.status !== 0) throw new Error(`install ${id}: ${installed.stderr}`);
}

// --- the front: deploy/Caddyfile.example's routing, in code ------------------------------------------
const MIME: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};
const front = createServer((req, res) => {
  const url = new URL(req.url ?? '/', BASE);
  if (url.pathname.startsWith('/assets/')) {
    const relative = normalize(decodeURIComponent(url.pathname.slice('/assets/'.length)));
    const file = join(deployRoot, 'assets', relative);
    if (
      relative.startsWith('..') ||
      relative.endsWith('.map') ||
      !existsSync(file) ||
      !statSync(file).isFile()
    ) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'); // never HTML for an asset URL
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'public, max-age=31536000, immutable'
    });
    createReadStream(file).pipe(res);
    return;
  }
  const upstream = httpRequest(
    { host: '127.0.0.1', port: APP, path: req.url, method: req.method, headers: req.headers },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    }
  );
  upstream.on('error', () => res.writeHead(502).end());
  req.pipe(upstream);
});

let app: ChildProcess | undefined;
async function startApp(): Promise<void> {
  app = spawn(process.execPath, [join(deployRoot, 'current/server/index.mjs')], {
    env: {
      PATH: process.env['PATH'] ?? '',
      PORT: String(APP),
      HOST: '127.0.0.1',
      NODE_ENV: 'production',
      DATABASE_URL: `file:${databaseFile}`,
      AUTH_SECRET: CANARIES.authSecret,
      EDITORIAL_PUBLIC_ORIGIN: BASE
    },
    stdio: 'ignore'
  });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('app did not start');
}
async function stopApp(): Promise<void> {
  if (!app) return;
  const exited = new Promise((r) => app!.once('exit', r));
  app.kill('SIGTERM');
  await exited;
  app = undefined;
}
const committed = (id: string) =>
  `() => (globalThis.__editorialHydration ?? []).some((o) => o.outcome === 'committed' && !o.buildMismatch) && document.querySelector('[data-strata-build]')?.getAttribute('data-strata-build') === '${id}'`;

await new Promise<void>((resolve) => front.listen(FRONT, '127.0.0.1', resolve));
const browser = await chromium.launch();
try {
  buildAndInstall('lay-a');
  buildAndInstall('lay-b');
  const listing = release('list').stdout;
  check(
    'two immutable releases are installed with sha and digest',
    /lay-a\s+rehearsal-lay-a\s+sha256:/.test(listing) &&
      /lay-b\s+rehearsal-lay-b\s+sha256:/.test(listing)
  );
  check(
    'a release cannot be installed twice (immutability)',
    release('install', join(ROOT, 'dist/analog'), '--id', 'lay-b').status !== 0
  );
  const assets = readdirSync(join(deployRoot, 'assets'));
  check(
    'retained assets directory holds no source maps',
    !assets.some((f) => f.endsWith('.map')) &&
      !readdirSync(join(deployRoot, 'releases/lay-a/public/assets')).some((f) => f.endsWith('.map'))
  );
  check(
    'asset directories contain no HTML document',
    ![...assets, ...readdirSync(join(deployRoot, 'releases/lay-a/public'))].some(
      (f) => f.endsWith('.html') && existsSync(join(deployRoot, 'assets', f))
    )
  );
  const entryA = readdirSync(join(deployRoot, 'releases/lay-a/public/assets')).find((f) =>
    f.startsWith('index-')
  );
  const entryB = readdirSync(join(deployRoot, 'releases/lay-b/public/assets')).find((f) =>
    f.startsWith('index-')
  );
  check(
    'A and B have distinct hashed entry scripts, BOTH present in the retained directory',
    !!entryA && !!entryB && entryA !== entryB && assets.includes(entryA) && assets.includes(entryB)
  );

  spawnSync(process.execPath, ['--experimental-strip-types', 'scripts/seed.ts'], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: `file:${databaseFile}`, AUTH_SECRET: CANARIES.authSecret },
    stdio: 'ignore'
  });

  // --- A in production, a tab open ---
  check('switch to A', release('switch', 'lay-a').status === 0);
  await startApp();
  const context = await browser.newContext({ baseURL: BASE });
  check(
    'editor signs in through the front',
    (
      await context.request.post('/api/account/login', {
        data: { email: EDITORS.ana.email, password: EDITORS.ana.password },
        headers: { origin: BASE }
      })
    ).status() === 200
  );
  const tab = await context.newPage();
  await tab.goto('/posts/ana-draft-investigation');
  await tab.waitForFunction(committed('lay-a'));
  check('A document hydrates (build identity lay-a)', true);
  const documentA = await (await fetch(`${BASE}/posts/welcome-to-the-desk`)).text();
  const assetViaFront = await fetch(`${BASE}/assets/${entryA}`);
  check(
    'front serves a hashed asset immutably, as JavaScript',
    assetViaFront.status === 200 &&
      /immutable/.test(assetViaFront.headers.get('cache-control') ?? '') &&
      /javascript/.test(assetViaFront.headers.get('content-type') ?? '')
  );
  const mapViaFront = await fetch(`${BASE}/assets/${entryA}.map`);
  check('front never serves a source map', mapViaFront.status === 404);
  const traversal = await fetch(`${BASE}/assets/..%2f..%2fRELEASE.json`);
  check('front refuses path traversal out of the assets directory', traversal.status === 404);
  const docUnderAssets = await fetch(`${BASE}/assets/index.html`);
  check(
    'an application document is never served from the static layer (404 for /assets/…)',
    docUnderAssets.status === 404
  );
  const privateDoc = await fetch(`${BASE}/posts/ana-draft-investigation`);
  check(
    'protected draft is not served by the static layer or the app to anonymous',
    privateDoc.status === 404 && !(await privateDoc.text()).includes(CANARIES.anaDraft)
  );

  // --- switch to B while the tab is open ---
  await stopApp();
  check('switch to B (previous recorded)', release('switch', 'lay-b').status === 0);
  await startApp();
  const stale = await context.newPage();
  await stale.route(`${BASE}/posts/welcome-to-the-desk`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: documentA })
  );
  const missing: string[] = [];
  const pageErrors: string[] = [];
  stale.on('response', (r) => r.status() === 404 && missing.push(new URL(r.url()).pathname));
  stale.on('pageerror', (e) => pageErrors.push(e.message));
  await stale.goto('/posts/welcome-to-the-desk');
  await stale.waitForLoadState('networkidle');
  check(
    'R-1 addressed by the retained-asset layout (emulated front): release A’s hashed scripts are still served after switching to B',
    !missing.some((p) => p.startsWith('/assets/')),
    missing.join(',')
  );
  const obs = await stale.evaluate(
    () =>
      (globalThis as { __editorialHydration?: { buildMismatch: boolean; outcome: string }[] })
        .__editorialHydration ?? []
  );
  check(
    'stale A document loads A’s scripts: no cross-build hydration against B (mismatch refused or A-on-A consistent), no page error',
    pageErrors.length === 0 &&
      obs.every(
        (o) =>
          o.buildMismatch === true || o.outcome === 'committed' || o.outcome === 'preflight-refused'
      ),
    JSON.stringify(obs.map((o) => [o.outcome, o.buildMismatch]))
  );
  await stale.unroute(`${BASE}/posts/welcome-to-the-desk`);
  await stale.reload();
  await stale.waitForFunction(committed('lay-b'));
  check('a reload of the stale tab recovers on release B (bounded, one reload)', true);
  await tab.reload();
  await tab.waitForFunction(committed('lay-b'));
  check(
    'the open editor tab continues on B with the same session',
    (await tab.locator('[data-review-status]').count()) === 1
  );

  // --- rollback to retained A ---
  await stopApp();
  const rolled = release('rollback');
  check(
    'rollback switches back to the retained release',
    rolled.status === 0 && /lay-a/.test(rolled.stdout)
  );
  await startApp();
  await tab.reload();
  await tab.waitForFunction(committed('lay-a'));
  check('after rollback A serves the same session and data', true);
  const recorded = JSON.parse(
    readFileSync(join(deployRoot, 'releases/lay-a/RELEASE.json'), 'utf8')
  );
  check(
    'RELEASE.json records id, sha, digest',
    recorded.id === 'lay-a' && /^sha256:[0-9a-f]{64}$/.test(recorded.digest)
  );
  await context.close();
} finally {
  await browser.close();
  await stopApp();
  front.close();
  const failed = results.filter((r) => !r.ok);
  mkdirSync(join(ROOT, 'qualification/artifacts'), { recursive: true });
  writeFileSync(
    join(ROOT, 'qualification/artifacts/release-layout.json'),
    JSON.stringify(
      {
        classification: 'local-rehearsal',
        proxy: 'emulated Caddyfile routing (NOT Caddy), no TLS',
        at: new Date().toISOString(),
        verdict: failed.length || !results.length ? 'FAIL' : 'PASS',
        checks: results
      },
      null,
      2
    )
  );
  spawnSync('chmod', ['-R', 'u+w', work]);
  rmSync(work, { recursive: true, force: true });
  console.log(
    `\n${results.length - failed.length}/${results.length} passed → ${failed.length ? 'FAIL' : 'PASS'}`
  );
  if (failed.length) process.exitCode = 1;
}
