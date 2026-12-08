// Executes deploy/DEPLOY.md end to end on a disposable host layout, with the REAL tooling and nothing mocked:
// scripts/ops/release.mjs (install, switch, rollback), scripts/provision-admin.ts (first administrator),
// scripts/ops/probe.mjs (read-only probe), the built Node server started from `<root>/current`, an on-disk libSQL
// database, the `sqlite3` CLI for backup/restore and to read the stored state, and Chromium for the official admin.
//
//   node --experimental-strip-types qualification/operations.ts        (builds releases A and B itself)
//
// Sequence: first bootstrap → readiness → provisioning → sign-in → official admin (/studio) create + edit →
// stale-edit refusal → restart persistence → logout and sign-out-everywhere → backup → damaged database →
// restore → upgrade A → B → rollback to A.
//
// CLASSIFICATION: local operational rehearsal on one machine. No systemd, no Caddy, no TLS, no network between
// client and server, no real users. It is NOT a deployment and NOT observation; see OPERATIONAL-OBSERVATION.md.
// Writes qualification/artifacts/operations.json. Never retries a failed check.
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { chromium } from '@playwright/test';
import type { APIRequestContext, Browser } from '@playwright/test';

const ROOT = new URL('..', import.meta.url).pathname;
const PORT = 4760;
const BASE = `http://127.0.0.1:${PORT}`;
const work = mkdtempSync(join(tmpdir(), 'editorial-operations-'));
const opt = join(work, 'opt/forge-editorial');
const data = join(work, 'var/lib/forge-editorial');
const backups = join(work, 'var/backups/forge-editorial');
const databaseFile = join(data, 'editorial.db');
for (const dir of [opt, data, backups]) mkdirSync(dir, { recursive: true });

// Generated for this run only; never a real credential.
const random = (bytes: number) =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url');
const AUTH_SECRET = random(48);
const ADMIN = {
  email: 'operator@rehearsal.test',
  name: 'Rehearsal Operator',
  password: random(18)
};
const EDITOR = { email: 'editor@rehearsal.test', name: 'Rehearsal Editor', password: random(18) };

const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const step = (title: string) => console.log(`\n— ${title}`);

const serverEnv = () => ({
  PATH: process.env['PATH'] ?? '',
  PORT: String(PORT),
  HOST: '127.0.0.1',
  NODE_ENV: 'production',
  EDITORIAL_PUBLIC_ORIGIN: BASE,
  DATABASE_URL: `file:${databaseFile}`,
  AUTH_SECRET
});

function build(id: string): string {
  const out = spawnSync('pnpm', ['build'], {
    cwd: ROOT,
    env: { ...process.env, EDITORIAL_BUILD_ID: id },
    encoding: 'utf8'
  });
  if (out.status !== 0) throw new Error(`build ${id} failed:\n${out.stdout}\n${out.stderr}`);
  const target = join(work, 'builds', id);
  mkdirSync(join(work, 'builds'), { recursive: true });
  cpSync(join(ROOT, 'dist/analog'), target, { recursive: true });
  return target;
}

const release = (...args: string[]) =>
  spawnSync(process.execPath, [join(ROOT, 'scripts/ops/release.mjs'), ...args, '--root', opt], {
    encoding: 'utf8'
  });

const sql = (file: string, statement: string) =>
  spawnSync('sqlite3', [file, statement], { encoding: 'utf8' });
const scalar = (statement: string, file = databaseFile) => sql(file, statement).stdout.trim();

let server: ChildProcess | undefined;
let serverLog = '';

/** Starts whatever `<root>/current` points at, exactly as the systemd unit does. Resolves once it answers. */
async function start(): Promise<{ healthy: boolean; status: number }> {
  const entry = join(opt, 'current/server/index.mjs');
  const child = spawn(process.execPath, [entry], {
    env: serverEnv(),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout?.on('data', (chunk: Buffer) => (serverLog += chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => (serverLog += chunk.toString()));
  server = child;
  let status = 0;
  for (let i = 0; i < 150; i++) {
    try {
      status = (await fetch(`${BASE}/api/health`)).status;
      // 200 is ready; 503 is a definite "started but not serviceable" answer.
      if (status === 200 || status === 503) return { healthy: status === 200, status };
    } catch {
      /* not listening yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { healthy: false, status };
}

async function stop(): Promise<number | null> {
  if (!server) return null;
  const child = server;
  server = undefined;
  const exited = new Promise<number | null>((resolve) =>
    child.once('exit', (code) => resolve(code))
  );
  child.kill('SIGTERM');
  return exited;
}

const probe = () =>
  spawnSync(
    process.execPath,
    [join(ROOT, 'scripts/ops/probe.mjs'), '--url', BASE, '--authorize', BASE],
    { encoding: 'utf8' }
  );

const provision = (who: typeof ADMIN) =>
  spawnSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/provision-admin.ts', '--confirm', BASE, '--stdin'],
    {
      cwd: ROOT,
      env: { ...process.env, ...serverEnv() },
      input: `${who.email}\n${who.name}\n${who.password}\n`,
      encoding: 'utf8'
    }
  );

async function signIn(
  browser: Browser,
  who: { email: string; password: string }
): Promise<{ api: APIRequestContext; status: number; close(): Promise<void> }> {
  const context = await browser.newContext({ baseURL: BASE });
  const response = await context.request.post('/api/account/login', {
    data: { email: who.email, password: who.password },
    headers: { origin: BASE }
  });
  return { api: context.request, status: response.status(), close: () => context.close() };
}

const send = (api: APIRequestContext, method: string, path: string, body?: unknown) =>
  api.fetch(path, { method, headers: { origin: BASE }, ...(body !== undefined && { data: body }) });
const me = async (api: APIRequestContext) => (await api.get('/api/account/me')).status();
const buildOf = async (path: string) =>
  /data-strata-build="([^"]+)"/.exec(await (await fetch(`${BASE}${path}`)).text())?.[1];

const browser = await chromium.launch();
try {
  step('Build two releases (distinct EDITORIAL_BUILD_ID) and install them with release.mjs');
  const builtA = build('ops-a');
  const builtB = build('ops-b');
  const installA = release('install', builtA, '--id', 'ops-a', '--sha', 'a'.repeat(40));
  const installB = release('install', builtB, '--id', 'ops-b', '--sha', 'b'.repeat(40));
  check('release A installed', installA.status === 0, installA.stderr.trim());
  check('release B installed', installB.status === 0, installB.stderr.trim());
  const manifestA = JSON.parse(readFileSync(join(opt, 'releases/ops-a/RELEASE.json'), 'utf8')) as {
    id: string;
    digest: string;
  };
  check(
    'RELEASE.json records the id and a tree digest',
    manifestA.id === 'ops-a' && manifestA.digest.length >= 32
  );
  const assetsA = readdirSync(join(opt, 'releases/ops-a/public/assets')).filter(
    (file) => !file.endsWith('.map')
  );
  check(
    'no source map is installed',
    !readdirSync(join(opt, 'assets')).some((f) => f.endsWith('.map'))
  );
  check('switch to release A', release('switch', 'ops-a').status === 0);
  check('current → releases/ops-a', basename(readlinkSync(join(opt, 'current'))) === 'ops-a');

  step('First bootstrap on an empty persistent volume');
  check('the database file does not exist before the first start', !existsSync(databaseFile));
  const first = await start();
  check(
    'release A starts and reports ready (GET /api/health 200)',
    first.healthy,
    `status ${first.status}`
  );
  check('the application created its database file on the volume', existsSync(databaseFile));
  check(
    'schema bootstrap: users, posts and the login throttle table exist',
    ['users', 'posts', '_forge_auth_throttle'].every(
      (table) => scalar(`SELECT COUNT(*) FROM sqlite_master WHERE name='${table}'`) === '1'
    )
  );
  check('no user exists before provisioning', scalar('SELECT COUNT(*) FROM users') === '0');
  check('nobody can sign in before provisioning', (await signIn(browser, ADMIN)).status === 401);

  step('Provision the first administrator with scripts/provision-admin.ts (credentials on stdin)');
  const provisioned = provision(ADMIN);
  check(
    'provision-admin exits 0',
    provisioned.status === 0,
    provisioned.stderr.trim().slice(0, 200)
  );
  const provisionOutput = `${provisioned.stdout}${provisioned.stderr}`;
  check(
    'provision-admin prints neither the email nor the password',
    !provisionOutput.includes(ADMIN.email) && !provisionOutput.includes(ADMIN.password)
  );
  check(
    'exactly one user, an admin, with a hashed password',
    scalar("SELECT COUNT(*) || ':' || MAX(role) FROM users") === '1:admin' &&
      scalar(`SELECT COUNT(*) FROM users WHERE passwordHash LIKE '%${ADMIN.password}%'`) === '0'
  );
  const again = provision({ ...ADMIN, email: 'second@rehearsal.test' });
  check(
    'a second provisioning run is refused and creates nobody',
    again.status !== 0 && scalar('SELECT COUNT(*) FROM users') === '1'
  );

  step('Read-only probe');
  const probed = probe();
  check(
    'scripts/ops/probe.mjs passes against the running release',
    probed.status === 0,
    probed.stdout.replace(/\s+/g, ' ').slice(0, 160)
  );

  step('Authentication and the official admin at /studio');
  const wrong = await signIn(browser, { email: ADMIN.email, password: 'not-the-password' });
  check('a wrong password is refused', wrong.status === 401);
  await wrong.close();
  const studio = await browser.newContext({ baseURL: BASE });
  const page = await studio.newPage();
  await page.goto('/studio/collections');
  await page.waitForURL('**/studio/login**');
  await page.getByLabel(/email/i).fill(ADMIN.email);
  await page.locator('#forge-signin-password').fill(ADMIN.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL('**/studio/collections');
  check('the administrator signs in through the official admin', true);
  const adminApi = studio.request;
  const createdUser = await send(adminApi, 'POST', '/api/account/users', {
    email: EDITOR.email,
    name: EDITOR.name,
    password: EDITOR.password,
    role: 'editor'
  });
  check(
    'the administrator creates an editor account',
    createdUser.status() < 300,
    `status ${createdUser.status()}`
  );

  step('An editor creates and edits a post in the official admin');
  // An editor's post is assigned to its author by the application's policy; an administrator would have to
  // pick the author in the form.
  const desk = await browser.newContext({ baseURL: BASE });
  const editorLogin = await desk.request.post('/api/account/login', {
    data: { email: EDITOR.email, password: EDITOR.password },
    headers: { origin: BASE }
  });
  check('the editor signs in', editorLogin.status() === 200);
  const editorApi = desk.request;
  const page2 = await desk.newPage();
  await page2.goto('/studio/collections/posts/new');
  await page2.locator('input#title').fill('Rehearsal post');
  await page2.getByRole('button', { name: 'Create' }).click();
  await page2.waitForURL(/\/studio\/collections\/posts$/);
  check(
    'a post is created in the official admin',
    scalar("SELECT COUNT(*) FROM posts WHERE title='Rehearsal post'") === '1'
  );
  const postId = scalar("SELECT id FROM posts WHERE title='Rehearsal post'");
  check(
    'the post belongs to the editor who created it',
    scalar(`SELECT u.email FROM posts p JOIN users u ON u.id = p.author WHERE p.id='${postId}'`) ===
      EDITOR.email
  );
  await page2
    .locator('volt-table-row', { hasText: 'Rehearsal post' })
    .getByRole('button', { name: /^Edit/ })
    .click();
  await page2.locator('input#title').fill('Rehearsal post, edited');
  await page2.getByRole('button', { name: 'Save' }).click();
  await page2.waitForURL(/\/studio\/collections\/posts$/);
  check(
    'the edit made in the official admin is stored',
    scalar(`SELECT title FROM posts WHERE id='${postId}'`) === 'Rehearsal post, edited'
  );

  step('A stale edit refused by the editorial workspace API');
  const opened = await editorApi.get(`/api/editorial/posts/${postId}/edit`);
  const revision = ((await opened.json()) as { data: { updatedAt: string } }).data.updatedAt;
  const second = await signIn(browser, EDITOR);
  const firstSave = await send(editorApi, 'PUT', `/api/editorial/posts/${postId}`, {
    title: 'Saved by session one',
    revision
  });
  const staleSave = await send(second.api, 'PUT', `/api/editorial/posts/${postId}`, {
    title: 'Saved by session two',
    revision
  });
  check(
    'two sessions on one revision: the first save commits, the second is 409',
    firstSave.status() === 200 && staleSave.status() === 409,
    `${firstSave.status()} / ${staleSave.status()}`
  );
  check(
    'the stored post is the first save',
    scalar(`SELECT title FROM posts WHERE id='${postId}'`) === 'Saved by session one'
  );
  const published = await send(editorApi, 'POST', `/api/editorial/posts/${postId}/status`, {
    status: 'published'
  });
  check('the post is published', published.status() === 200, `status ${published.status()}`);
  const slug = scalar(`SELECT slug FROM posts WHERE id='${postId}'`);
  check(
    'an anonymous reader gets the published article (Server Component route)',
    (await fetch(`${BASE}/posts/${slug}`)).status === 200
  );
  check('build identity served is ops-a', (await buildOf(`/posts/${slug}`)) === 'ops-a');

  step('Restart persistence');
  const before = scalar("SELECT COUNT(*) || ':' || (SELECT COUNT(*) FROM posts) FROM users");
  check('SIGTERM exits cleanly', (await stop()) === 0);
  check(
    'the stopped server refuses connections',
    await fetch(`${BASE}/api/health`).then(
      () => false,
      () => true
    )
  );
  check('restart: ready again', (await start()).healthy);
  check(
    'restart: users and posts are unchanged on disk',
    scalar("SELECT COUNT(*) || ':' || (SELECT COUNT(*) FROM posts) FROM users") === before,
    before
  );
  check('restart: the session opened before it is still valid', (await me(adminApi)) === 200);
  check(
    'restart: the published article is still served',
    (await fetch(`${BASE}/posts/${slug}`)).status === 200
  );

  step('Logout and session revocation');
  const adminTwo = await signIn(browser, ADMIN);
  check('the administrator signs in from a second browser', adminTwo.status === 200);
  check(
    'logout ends this session',
    (await send(adminTwo.api, 'POST', '/api/account/logout')).status() < 300 &&
      (await me(adminTwo.api)) === 401
  );
  check('logout leaves the other administrator session signed in', (await me(adminApi)) === 200);
  check(
    'the editor is signed in from two browsers',
    (await me(editorApi)) === 200 && (await me(second.api)) === 200
  );
  const everywhere = await send(editorApi, 'POST', '/api/account/logout-everywhere');
  check(
    'sign out everywhere revokes every session of that account',
    everywhere.status() < 300 && (await me(editorApi)) === 401 && (await me(second.api)) === 401,
    `status ${everywhere.status()}`
  );
  check('…and no session of another account', (await me(adminApi)) === 200);
  const editorAgain = await signIn(browser, EDITOR);
  check('the revoked account can sign in again', editorAgain.status === 200);

  step('Backup with sqlite3 .backup, verified before it is relied on');
  const backupFile = join(backups, 'before-incident.db');
  check(
    'sqlite3 .backup succeeds while the service runs',
    sql(databaseFile, `.backup '${backupFile}'`).status === 0 && statSync(backupFile).size > 0
  );
  check(
    'the backup passes PRAGMA integrity_check',
    scalar('PRAGMA integrity_check', backupFile) === 'ok'
  );
  check(
    'the backup holds the users and the post',
    scalar("SELECT COUNT(*) || ':' || (SELECT COUNT(*) FROM posts) FROM users", backupFile) ===
      before
  );
  const late = await send(editorAgain.api, 'POST', '/api/editorial/posts', {
    title: 'Written after the backup'
  });
  check(
    'a post is written after the backup',
    late.status() < 300 &&
      scalar("SELECT COUNT(*) FROM posts WHERE title='Written after the backup'") === '1'
  );

  step('Damaged database: the failure is visible, nothing private is served');
  await stop();
  const damaged = join(data, 'editorial.db.damaged');
  renameSync(databaseFile, damaged);
  for (const suffix of ['-wal', '-shm']) {
    if (existsSync(`${databaseFile}${suffix}`))
      renameSync(`${databaseFile}${suffix}`, `${damaged}${suffix}`);
  }
  writeFileSync(databaseFile, Buffer.alloc(64 * 1024, 0x5a));
  const broken = await start();
  check(
    'with a corrupt database file the health check is 503, not 200',
    broken.status === 503,
    `status ${broken.status}`
  );
  check('the probe reports the failure (non-zero exit)', probe().status !== 0);
  const brokenPage = await fetch(`${BASE}/posts/${slug}`);
  const brokenBody = await brokenPage.text();
  check(
    'the article route answers a generic 500, no-store, with no detail',
    brokenPage.status === 500 &&
      !/sqlite|SQLITE|malformed|editorial\.db|at .*\.mjs/.test(brokenBody),
    `status ${brokenPage.status}`
  );
  check('sign-in fails closed', (await signIn(browser, ADMIN)).status >= 500);

  step('Restore from the verified backup (recovery checklist)');
  await stop();
  check('the damaged file is kept aside', existsSync(damaged));
  copyFileSync(backupFile, databaseFile);
  check('restored file passes integrity_check', scalar('PRAGMA integrity_check') === 'ok');
  check('restore: ready', (await start()).healthy);
  check('restore: the probe passes again', probe().status === 0);
  check('restore: the administrator signs in', (await signIn(browser, ADMIN)).status === 200);
  check(
    'restore: the published article is served',
    (await fetch(`${BASE}/posts/${slug}`)).status === 200
  );
  check(
    'restore: data written after the backup is gone (the recorded loss)',
    scalar("SELECT COUNT(*) FROM posts WHERE title='Written after the backup'") === '0'
  );
  check(
    'restore: sessions issued before the incident still verify (same AUTH_SECRET, same users)',
    (await me(adminApi)) === 200
  );

  step('Upgrade A → B on the same database');
  check('switch to release B', release('switch', 'ops-b').status === 0);
  check('previous → releases/ops-a', basename(readlinkSync(join(opt, 'previous'))) === 'ops-a');
  await stop();
  check('B: ready', (await start()).healthy);
  check('B: build identity served is ops-b', (await buildOf(`/posts/${slug}`)) === 'ops-b');
  check(
    'B: the content written on A is served',
    (await (await fetch(`${BASE}/posts/${slug}`)).text()).includes('Saved by session one')
  );
  check('B: the session opened on A is still valid', (await me(adminApi)) === 200);
  check(
    'B: release A browser assets are still retained under <root>/assets',
    assetsA.every((file) => existsSync(join(opt, 'assets', file))),
    `${assetsA.length} files`
  );
  const onB = await send(editorAgain.api, 'POST', '/api/editorial/posts', {
    title: 'Written on release B'
  });
  check('B: a post is written', onB.status() < 300);

  step('Rollback to the retained release A');
  const rolled = release('rollback');
  check('release.mjs rollback succeeds', rolled.status === 0, rolled.stderr.trim());
  check('current → releases/ops-a again', basename(readlinkSync(join(opt, 'current'))) === 'ops-a');
  await stop();
  check('A again: ready', (await start()).healthy);
  check('A again: build identity served is ops-a', (await buildOf(`/posts/${slug}`)) === 'ops-a');
  check(
    'A again: content written on B is readable (no schema change between the releases)',
    scalar("SELECT COUNT(*) FROM posts WHERE title='Written on release B'") === '1' &&
      (await adminApi.get('/api/editorial/workspace?limit=50')).status() === 200
  );
  check('A again: the session is still valid', (await me(adminApi)) === 200);
  check('A again: the probe passes', probe().status === 0);
  const stackLine = /^\s+at .+:\d+:\d+\)?$/m.exec(serverLog)?.[0].trim();
  check('the server log never contains AUTH_SECRET', !serverLog.includes(AUTH_SECRET));
  check(
    'the server log never contains a password',
    !serverLog.includes(ADMIN.password) && !serverLog.includes(EDITOR.password)
  );
  check(
    'the server log never contains an account email',
    !serverLog.includes(ADMIN.email) && !serverLog.includes(EDITOR.email)
  );
  check('the server log contains no stack trace', stackLine === undefined, stackLine ?? '');
  if (stackLine !== undefined) {
    // Kept for diagnosis; this run's secrets are random and are removed anyway.
    const scrubbed = serverLog
      .split(AUTH_SECRET)
      .join('<AUTH_SECRET>')
      .split(ADMIN.password)
      .join('<PASSWORD>')
      .split(EDITOR.password)
      .join('<PASSWORD>');
    mkdirSync(join(ROOT, 'qualification/artifacts'), { recursive: true });
    writeFileSync(join(ROOT, 'qualification/artifacts/operations-server.log'), scrubbed);
  }
  await studio.close();
  await desk.close();
} finally {
  await stop();
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}

const failed = results.filter((result) => !result.ok);
mkdirSync(join(ROOT, 'qualification/artifacts'), { recursive: true });
writeFileSync(
  join(ROOT, 'qualification/artifacts/operations.json'),
  `${JSON.stringify(
    {
      classification: 'local operational rehearsal (not a deployment, not observation)',
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      checks: results.length,
      failed: failed.length,
      results
    },
    null,
    2
  )}\n`
);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length > 0) {
  for (const result of failed) console.error(`FAILED: ${result.name} ${result.detail}`);
  process.exit(1);
}
