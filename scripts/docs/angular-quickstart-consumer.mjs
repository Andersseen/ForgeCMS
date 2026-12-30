// The Angular/Analog quickstart consumer (spec 091, roadmap 0.12 / R04). Run by `pnpm docs:verify:consumers`.
//
// `docs/examples/analog-quickstart` — the text the quickstart page embeds — is copied into a CLEAN external
// project that installs Forge ONLY from the packed tarballs, with strict peers and no automatic peer
// installation, exactly the peers the documentation lists, and the official `angularLinker`, on the Angular 22 /
// Analog 3 / Vite 8 combination `npm create analog@latest` generates (pinned here; `follow-guides.mjs` runs the
// same page with the versions of the day). It must pass strict TypeScript and Angular's strict templates, build
// for production with Analog (`node-server`), and the built server must answer the documented routes: first
// admin, session cookie + CSRF, a draft/publish journey, an upload served through the files route, and the
// admin in a real browser.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { countUnlinkedDeclarations, findDuplicateStoreEntries } from '../angular-compat.mjs';
import { assertCleanConsumer } from '../certification/artifacts.mjs';
import { A3, ANALOG_PEERS, ANALOG_PNPM } from '../ssr-consumer/analog3.mjs';
import { NPMRC, freePort, jsFiles, loadChromium } from '../ssr-consumer/shared.mjs';
import { copyExample, repoRoot, run } from './shared.mjs';

const QUICKSTART_PACKAGES = [
  '@forge-cms/core',
  '@forge-cms/db',
  '@forge-cms/auth',
  '@forge-cms/storage',
  '@forge-cms/api',
  '@forge-cms/runtime',
  '@forge-cms/angular',
  '@forge-cms/admin'
];

/** Analog 3's tuple plus the admin's peers. */
const VERSIONS = { ...A3, analog: '3.2.1', voltui: '1.10.0', lumenIcons: '0.3.1', cdk: '22.3.5' };

const AUTH_SECRET = 'docs-quickstart-secret-0123456789abcdef-0123';
const SETUP_TOKEN = 'docs-quickstart-setup-token-0123456789';
const DEFAULTS = {
  admin: { email: 'admin@example.test', password: 'a-long-passphrase' },
  setupToken: SETUP_TOKEN
};

function fail(message) {
  throw new Error(message);
}

/** The dependency block the quickstart documents — nothing beyond it is installed. */
function manifest(tarballs) {
  const forge = Object.fromEntries(QUICKSTART_PACKAGES.map((name) => [name, tarballs[name]]));
  const ng = (name) => [`@angular/${name}`, VERSIONS.angular];
  return {
    name: 'forge-analog-quickstart',
    version: '0.0.0',
    private: true,
    type: 'module',
    dependencies: {
      ...forge,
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
      '@analogjs/content': VERSIONS.analog,
      '@analogjs/router': VERSIONS.analog,
      '@angular/cdk': VERSIONS.cdk,
      '@voltui/components': VERSIONS.voltui,
      'lumen-icons': VERSIONS.lumenIcons,
      h3: VERSIONS.h3,
      rxjs: VERSIONS.rxjs,
      tslib: '^2.3.0'
    },
    devDependencies: {
      '@analogjs/platform': VERSIONS.analog,
      '@analogjs/vite-plugin-angular': VERSIONS.analog,
      '@analogjs/vite-plugin-nitro': VERSIONS.analog,
      '@angular/build': VERSIONS.angularBuild,
      '@angular/compiler-cli': VERSIONS.angular,
      '@babel/core': VERSIONS.babel,
      '@types/node': '22.15.3',
      typescript: VERSIONS.typescript,
      vite: VERSIONS.vite,
      // Peers of the generated app itself (Analog's content pipeline), not of Forge.
      ...ANALOG_PEERS
    },
    packageManager: 'pnpm@10.11.0',
    pnpm: { overrides: forge, ...ANALOG_PNPM }
  };
}

async function startServer(dir) {
  const entry = join(dir, 'dist', 'analog', 'server', 'index.mjs');
  if (!existsSync(entry)) fail(`no built server at ${entry}`);
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const logs = [];
  const child = spawn(process.execPath, [entry], {
    cwd: dir,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      NODE_ENV: 'production',
      AUTH_SECRET,
      SETUP_TOKEN
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', (chunk) => logs.push(String(chunk)));
  child.stderr.on('data', (chunk) => logs.push(String(chunk)));
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await fetch(`${origin}/api/v1/posts`);
      if (response.ok) return { child, origin, logs };
    } catch {
      // not listening yet
    }
    if (child.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill();
  fail(`the built server did not start:\n${logs.join('')}`);
}

const cookieOf = (response) => (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

/** The HTTP journey of the page. `admin` must not exist yet; `setupToken` is the server's `SETUP_TOKEN`. */
export async function exercise(origin, { admin: ADMIN, setupToken: SETUP_TOKEN } = DEFAULTS) {
  const same = { origin }; // cookie-authenticated writes need a same-origin Origin header (CSRF)
  const json = { 'content-type': 'application/json' };

  // Anonymous: public read works, identity does not exist, the metadata hides credential fields.
  const anonymous = await fetch(`${origin}/api/v1/posts`);
  if (anonymous.status !== 200) fail(`anonymous list: ${anonymous.status}`);
  if ((await fetch(`${origin}/api/auth/me`)).status !== 401) fail('anonymous /me must be 401');
  const metadata = await (await fetch(`${origin}/api/v1/collections`)).text();
  for (const secret of ['passwordHash', '_sessionVersion']) {
    if (metadata.includes(secret)) fail(`anonymous metadata lists ${secret}`);
  }

  // First admin: never for a visitor without the installation secret.
  const setup = { ...json, 'x-forge-setup-secret': SETUP_TOKEN };
  for (const headers of [json, { ...json, 'x-forge-setup-secret': 'not-the-setup-token-123' }]) {
    const refused = await fetch(`${origin}/api/auth/bootstrap`, {
      method: 'POST',
      headers,
      body: JSON.stringify(ADMIN)
    });
    if (refused.status !== 401) fail(`bootstrap without the setup token: ${refused.status}`);
  }
  const bootstrap = await fetch(`${origin}/api/auth/bootstrap`, {
    method: 'POST',
    headers: setup,
    body: JSON.stringify(ADMIN)
  });
  if (bootstrap.status !== 201) fail(`bootstrap: ${bootstrap.status}`);
  const bootstrapped = await bootstrap.json();
  if (bootstrapped.data.user.role !== 'admin') fail('the first user is not an admin');
  if (
    (
      await fetch(`${origin}/api/auth/bootstrap`, {
        method: 'POST',
        headers: setup,
        body: JSON.stringify(ADMIN)
      })
    ).status !== 409
  ) {
    fail('a second bootstrap must be refused');
  }

  // An oversized login body is refused with 413 and the Node server survives it.
  const oversized = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ email: ADMIN.email, password: 'x'.repeat(200_000) })
  }).catch((error) => fail(`the server dropped an oversized login body: ${error}`));
  if (oversized.status !== 413)
    fail(`an oversized login body must be 413, got ${oversized.status}`);

  // Sign in with the documented route.
  const loginResponse = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify(ADMIN)
  });
  if (loginResponse.status !== 200) fail(`login: ${loginResponse.status}`);
  const setCookie = loginResponse.headers.get('set-cookie') ?? '';
  if (!/HttpOnly/i.test(setCookie) || !setCookie.startsWith('forge_session=')) {
    fail(`the session cookie is not HttpOnly forge_session: ${setCookie}`);
  }
  const cookie = cookieOf(loginResponse);
  const me = await (await fetch(`${origin}/api/auth/me`, { headers: { cookie } })).json();
  const admin = me.data?.user ?? me.data;
  if (admin?.email !== ADMIN.email) fail(`/me does not return the admin: ${JSON.stringify(me)}`);

  // CSRF: a cookie-authenticated write from another origin is refused; the same origin is accepted.
  const post = { title: 'Hello Analog', author: admin.id, _status: 'draft' };
  const crossSite = await fetch(`${origin}/api/v1/posts`, {
    method: 'POST',
    headers: { ...json, cookie, origin: 'https://evil.example' },
    body: JSON.stringify(post)
  });
  if (crossSite.status !== 403) fail(`a cross-origin write must be 403, got ${crossSite.status}`);
  const created = await fetch(`${origin}/api/v1/posts`, {
    method: 'POST',
    headers: { ...json, cookie, ...same },
    body: JSON.stringify(post)
  });
  if (created.status !== 201) fail(`create: ${created.status} ${await created.text()}`);
  const draft = (await created.json()).data;

  // The draft is invisible to the public until it is published.
  const publicList = async () => (await (await fetch(`${origin}/api/v1/posts`)).json()).data;
  if ((await publicList()).length !== 0) fail('a draft is visible to the public');
  const published = await fetch(`${origin}/api/v1/posts/${draft.id}`, {
    method: 'PUT',
    headers: { ...json, cookie, ...same },
    body: JSON.stringify({ _status: 'published' })
  });
  if (published.status !== 200) fail(`publish: ${published.status} ${await published.text()}`);
  const visible = await publicList();
  if (visible.length !== 1 || visible[0].title !== 'Hello Analog')
    fail('the published post is not public');
  if (JSON.stringify(visible).includes('passwordHash'))
    fail('a public read leaked credential material');

  // Upload through the documented multipart route, served back through the media route. The route
  // passes `UPLOAD_PRESETS.conservative`. Inert fixtures.
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const send = (blob, name, headers) => {
    const form = new FormData();
    form.set('file', blob, name);
    return fetch(`${origin}/api/v1/media`, { method: 'POST', headers, body: form });
  };
  const upload = await send(new Blob([png], { type: 'image/png' }), 'pixel.png', {
    cookie,
    ...same
  });
  if (upload.status !== 201) fail(`upload: ${upload.status} ${await upload.text()}`);
  const media = (await upload.json()).data;
  if (typeof media.url !== 'string' || !media.url.startsWith('/api/media/')) {
    fail(`unexpected media url: ${media.url}`);
  }
  const file = await fetch(`${origin}${media.url}`);
  const served = new Uint8Array(await file.arrayBuffer());
  if (file.status !== 200 || served.length !== png.length || served.some((b, i) => b !== png[i]))
    fail('the uploaded file did not round-trip');
  if (file.headers.get('x-content-type-options') !== 'nosniff')
    fail('the media route must send nosniff');

  const markup = new Blob(['<!doctype html><p>inert</p>'], { type: 'text/html' });
  const html = await send(markup, 'page.html', { cookie, ...same });
  if (html.status !== 400) fail(`an HTML upload must be 400, got ${html.status}`);
  const disguised = await send(new Blob(['<p>inert</p>'], { type: 'image/png' }), 'page.png', {
    cookie,
    ...same
  });
  if (disguised.status !== 400) fail(`a mislabelled upload must be 400, got ${disguised.status}`);
  const nobody = await send(new Blob([png], { type: 'image/png' }), 'pixel.png', same);
  if (nobody.status !== 401) fail(`an anonymous upload must be 401, got ${nobody.status}`);

  // Logout ends the session.
  const out = await fetch(`${origin}/api/auth/logout`, {
    method: 'POST',
    headers: { cookie, ...same }
  });
  if (out.status !== 200 && out.status !== 204) fail(`logout: ${out.status}`);
  console.log(
    '  ✓ documented routes: first admin · session cookie · CSRF · draft→publish · upload → /api/media · logout'
  );
}

/**
 * What a visitor sees (spec 122): `computed` runs in the page. Reading computed styles is the point: a stylesheet that
 * is missing, not loaded or not matching leaves a usable page that every role- and text-based check still passes.
 */
const computed = (locator, properties) =>
  locator.evaluate((element, names) => {
    const style = getComputedStyle(element);
    return Object.fromEntries(names.map((name) => [name, style[name]]));
  }, properties);

const TRANSPARENT = 'rgba(0, 0, 0, 0)';

/** The host's own page keeps the browser's (or its own) styles: nothing of the admin's reset or theme reaches it. */
async function assertHostUntouched(page) {
  const heading = await computed(page.locator('h1'), ['fontSize', 'fontWeight', 'marginTop']);
  if (heading.fontSize !== '32px' || heading.fontWeight !== '700' || heading.marginTop === '0px')
    fail(`the admin stylesheet restyles the host's <h1>: ${JSON.stringify(heading)}`);
  const list = await computed(page.locator('ul').first(), ['listStyleType']);
  if (list.listStyleType !== 'disc') fail('the admin stylesheet restyles the host lists');
  const body = await computed(page.locator('body'), ['marginTop', 'backgroundColor']);
  if (body.marginTop !== '8px' || body.backgroundColor !== TRANSPARENT)
    fail(`the admin stylesheet restyles the host's <body>: ${JSON.stringify(body)}`);
  const primary = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--primary')
  );
  if (primary !== '') fail(`the admin theme defines --primary for the whole page: ${primary}`);
}

async function assertButtonStyled(button, where) {
  const style = await computed(button, ['backgroundColor', 'color', 'borderRadius', 'height']);
  if (style.backgroundColor === TRANSPARENT || style.backgroundColor === 'rgb(239, 239, 239)')
    fail(`${where}: the main button has no theme background: ${JSON.stringify(style)}`);
  if (style.borderRadius === '0px' || Number.parseFloat(style.height) < 28)
    fail(`${where}: the main button is unstyled: ${JSON.stringify(style)}`);
}

async function assertShellStyled(page) {
  const viewport = page.viewportSize();
  const sidebar = await page.locator('volt-sidebar aside').first().boundingBox();
  if (!sidebar || sidebar.width < 180 || sidebar.width > 320 || sidebar.x !== 0)
    fail(`the sidebar is not a side column: ${JSON.stringify(sidebar)}`);
  if (sidebar.height !== viewport.height) fail(`the sidebar is ${sidebar.height}px high`);
  const main = await page.locator('#forge-admin-main').boundingBox();
  if (!main || main.x < sidebar.width) fail('the content is not beside the sidebar');
  // Only what the page mounts: a link to a route that does not exist leads nowhere (spec 125).
  const links = await page.locator('volt-sidebar nav a').allInnerTexts();
  const mounted = 'Collections,Media,Users';
  if (
    links
      .map((text) => text.trim())
      .sort()
      .join() !== mounted
  )
    fail(`the sidebar must link exactly what the quickstart mounts (${mounted}): ${links}`);
}

/** Screenshots for a person to look at; CI uploads them. */
async function screenshot(page, name) {
  const dir = join(repoRoot, '.quality', 'quickstart');
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `${name}.png`) });
}

// A real 1×1 PNG: the browser has to decode it, not only the server accept it.
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** What an editor does next, by clicking: upload an image, describe it, see it in a new record (spec 128). */
async function uploadsAnImage(page, origin) {
  const file = { mimeType: 'image/png', buffer: Buffer.from(PIXEL, 'base64') };
  await page.goto(`${origin}/admin/collections`);
  await page.getByRole('link', { name: 'Media', exact: true }).click();
  await page.waitForURL(`${origin}/admin/media`);
  await page.getByLabel('Upload file').setInputFiles({ ...file, name: 'door.png' });
  const details = page.getByRole('dialog');
  const alt = details.getByLabel('Alternative text');
  await alt.waitFor();
  if ((await alt.inputValue()) !== '') fail('the alternative text must start empty');
  await screenshot(page, 'admin-media-alt');
  await alt.fill('A red door');
  await details.getByRole('button', { name: 'Save description' }).click();
  await details.getByText('Description saved.').waitFor();
  await details.getByRole('button', { name: 'Close' }).click();
  const thumbnail = page.locator('[data-forge-media-item] img').first();
  await thumbnail.evaluate((image) => image.decode());

  // The generic form of the same collection: a file, never a box for its address or size.
  await page.goto(`${origin}/admin/collections/media/new`);
  const form = page.getByRole('dialog');
  await form.locator('input[type="file"]').waitFor();
  for (const name of ['url', 'contentType', 'filesize']) {
    if ((await form.locator(`#${name}`).count()) > 0) fail(`New media lets a person type ${name}`);
  }
  await screenshot(page, 'admin-media-new');
  await form.locator('input[type="file"]').setInputFiles({ ...file, name: 'window.png' });
  await form.locator('input#alt').fill('A blue window');
  await form.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(`${origin}/admin/collections/media`);
  // A row's title opens its document.
  await page.getByRole('button', { name: 'window.png', exact: true }).click();
  await page.waitForURL(/\/admin\/collections\/media\/[^/]+$/);
  await page.getByRole('dialog').waitFor();
}

/** The second person of the team: created on the Users page, and able to sign in. */
async function addsASecondUser(page, origin) {
  const editor = { email: 'editor@example.test', password: 'another-long-passphrase' };
  await page.goto(`${origin}/admin/collections/users`);
  await page.getByText('This is a read-only list').waitFor();
  if ((await page.getByRole('button', { name: 'New', exact: true }).count()) > 0)
    fail('the generic users list offers a New that can only fail');
  await page.getByRole('link', { name: 'Go to Users' }).click();
  await page.waitForURL(`${origin}/admin/users`);
  await page.getByRole('button', { name: 'New User' }).click();
  await page.locator('#forge-user-name').fill('Second Person');
  await page.locator('#forge-user-email').fill(editor.email);
  await page.locator('#forge-user-password').fill(editor.password);
  await page.locator('#forge-user-role').selectOption('editor');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('cell', { name: editor.email }).waitFor();
  await screenshot(page, 'admin-users');
  const login = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(editor)
  });
  if (login.status !== 200) fail(`the second user cannot sign in: ${login.status}`);
  if ((await login.json()).data.user.role !== 'editor') fail('the second user is not an editor');
}

/** Expects a published post titled "Hello Analog" and an existing `admin`. */
export async function browser(origin, { admin: ADMIN } = DEFAULTS) {
  const chromium = await loadChromium();
  const browser = await chromium.launch();
  try {
    const page = await (
      await browser.newContext({
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 2,
        colorScheme: 'light'
      })
    ).newPage();
    const problems = [];
    page.on('console', (message) => {
      // The anonymous `GET /api/auth/me` is an expected 401: the browser logs it as a failed resource load.
      if (/status of 401/.test(message.text())) return;
      // Information `vite dev` prints for any app with `@defer` (follow-guides.mjs drives the dev server too).
      if (/NG0751/.test(message.text())) return;
      if (message.type() === 'error' || /NG0\d+|JIT compiler/.test(message.text())) {
        problems.push(message.text());
      }
    });
    page.on('pageerror', (error) => problems.push(error.message));

    await page.goto(`${origin}/`);
    await page.getByText('Hello Analog').waitFor();
    await assertHostUntouched(page);
    // The guard sends an anonymous visitor to the sign-in page, remembering where they were going.
    await page.goto(`${origin}/admin/collections`);
    await page.waitForURL(/\/admin\/login\?returnUrl=/);
    await page.locator('#forge-signin-email').fill(ADMIN.email);
    await page.locator('#forge-signin-password').fill(ADMIN.password);
    const signIn = page.getByRole('button', { name: /sign in|log in/i });
    await screenshot(page, 'admin-login');
    await assertButtonStyled(signIn, 'sign-in');
    await signIn.click();
    await page.waitForURL(`${origin}/admin/collections`);
    await page.getByText(/posts/i).first().waitFor();
    await screenshot(page, 'admin-collections');
    await assertShellStyled(page);
    await page.goto(`${origin}/admin/collections/posts`);
    await page.getByText('Hello Analog').first().waitFor();
    await screenshot(page, 'admin-posts');
    await assertButtonStyled(page.getByRole('button', { name: /^new|create/i }).first(), 'posts');
    await page.goto(`${origin}/admin/collections/posts/new`);
    await page.getByRole('dialog').waitFor();
    await screenshot(page, 'admin-editor');
    await uploadsAnImage(page, origin);
    await addsASecondUser(page, origin);
    // Leaving the admin inside the same page load must not leave its styles behind.
    await page.goto(`${origin}/admin/collections`);
    await page.getByRole('link', { name: 'Exit' }).click();
    await page.getByRole('heading', { name: 'My site' }).waitFor();
    await assertHostUntouched(page);
    if (problems.length > 0) fail(`browser problems:\n${problems.join('\n')}`);
  } finally {
    await browser.close();
  }
  console.log(
    '  ✓ browser: public page · admin guard → /admin/login → sign in → /admin/collections (no console errors) · image uploaded and described · second user created · admin styled · host page untouched'
  );
}

/**
 * `tarballs` maps each Forge package to its `file:` tarball (packed mode, the default) or to an exact registry version
 * (`scripts/registry/registry-consumers.mjs`). `install` swaps the `.npmrc`, the `pnpm install` arguments and adds an
 * `afterInstall(dir)` hook for the registry mode; the default is unchanged.
 */
export async function verifyAngularQuickstart({
  workDir,
  tarballs,
  install = { npmrc: NPMRC, args: ['--prefer-offline'] }
}) {
  const dir = join(workDir, 'angular');
  mkdirSync(dir, { recursive: true });
  copyExample('analog-quickstart', dir);
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify(manifest(tarballs), null, 2)}\n`);
  writeFileSync(join(dir, '.npmrc'), install.npmrc);

  assertCleanConsumer(dir, 'Angular/Analog quickstart', {
    ...(install.registryVersion !== undefined && { registryVersion: install.registryVersion })
  });
  run('pnpm', ['install', ...install.args], dir);
  install.afterInstall?.(dir);
  const duplicates = findDuplicateStoreEntries(readdirSync(join(dir, 'node_modules', '.pnpm')));
  if (duplicates.length > 0) fail(`more than one Angular copy: ${JSON.stringify(duplicates)}`);

  run('pnpm', ['exec', 'tsc', '-p', 'tsconfig.json', '--noEmit'], dir);
  run('pnpm', ['exec', 'ngc', '-p', 'tsconfig.app.json', '--noEmit'], dir);
  run('pnpm', ['exec', 'vite', 'build', '--logLevel', 'warn'], dir);

  const client = jsFiles(join(dir, 'dist', 'analog', 'public'));
  if (client.length === 0) fail('no client bundle');
  const code = client.map((file) => readFileSync(file, 'utf8')).join('\n');
  const unlinked = countUnlinkedDeclarations(code);
  if (unlinked > 0) fail(`${unlinked} unlinked partial-Ivy declarations in the browser bundle`);
  for (const forbidden of ['ForgeCmsRuntime', 'defineEventHandler', AUTH_SECRET]) {
    if (code.includes(forbidden)) fail(`the browser bundle contains '${forbidden}'`);
  }
  console.log(
    '  ✓ production build: strict TS + strict templates; browser bundle fully linked, no server code'
  );

  const server = await startServer(dir);
  try {
    await exercise(server.origin);
    await browser(server.origin);
    await install.browserChecks?.(server.origin);
    const output = server.logs.join('');
    for (const problem of ['JIT compiler unavailable', 'NG0', 'ERROR', 'Unhandled']) {
      if (output.includes(problem)) fail(`the server logged '${problem}':\n${output}`);
    }
  } finally {
    server.child.kill();
  }
  console.log(
    `\nAngular/Analog quickstart passed (Angular ${VERSIONS.angular}, Analog ${VERSIONS.analog}, Vite ${VERSIONS.vite}, TypeScript ${VERSIONS.typescript}).`
  );
}
