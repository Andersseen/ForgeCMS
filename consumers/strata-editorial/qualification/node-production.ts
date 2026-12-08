// Node production qualification of the BUILT consumer (dist/analog/server/index.mjs) on a durable libSQL
// file. Usage (after `pnpm build`): node --experimental-strip-types qualification/node-production.ts
//
// Every check is an assertion with an expected value; the run fails (exit 1) on the first mismatch list.
// Writes qualification/artifacts/http-<target>.json. Never retries a failed check.
// EXTERNAL_BASE=<url> QUALIFICATION_TARGET=workerd runs the HTTP matrix against local workerd (see README).
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

import { CANARIES, EDITORS } from '../scripts/fixture.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const SECRET = CANARIES.authSecret;
const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

function seed(databaseUrl: string): void {
  const run = spawnSync(process.execPath, ['--experimental-strip-types', 'scripts/seed.ts'], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl, AUTH_SECRET: SECRET },
    stdio: 'inherit'
  });
  if (run.status !== 0) throw new Error('seed failed');
}

async function startServer(
  port: number,
  env: Record<string, string>
): Promise<{ child: ChildProcess; log: string[] }> {
  const log: string[] = [];
  const child = spawn(process.execPath, ['dist/analog/server/index.mjs'], {
    cwd: ROOT,
    env: {
      PATH: process.env['PATH'] ?? '',
      PORT: String(port),
      HOST: '127.0.0.1',
      NODE_ENV: 'production',
      // The trusted public origin the deployment declares (spec 110). `null`-valued omission is a negative control.
      EDITORIAL_PUBLIC_ORIGIN: `http://127.0.0.1:${port}`,
      ...env
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout?.on('data', (chunk: Buffer) => log.push(chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => log.push(chunk.toString()));
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      await fetch(`http://127.0.0.1:${port}/api/health`);
      return { child, log };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  child.kill('SIGKILL');
  throw new Error(`server on ${port} did not start`);
}

async function stopServer(child: ChildProcess): Promise<{ code: number | null; ms: number }> {
  const started = performance.now();
  const exited = new Promise<number | null>((resolve) =>
    child.once('exit', (code) => resolve(code))
  );
  child.kill('SIGTERM');
  const timeout = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 10_000));
  const code = await Promise.race([exited, timeout]);
  if (code === 'timeout') {
    child.kill('SIGKILL');
    return { code: null, ms: performance.now() - started };
  }
  return { code, ms: performance.now() - started };
}

async function login(base: string, who: keyof typeof EDITORS): Promise<string> {
  const editor = EDITORS[who];
  const response = await fetch(`${base}/api/account/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ email: editor.email, password: editor.password })
  });
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  if (!response.ok || !cookie) throw new Error(`login ${who} failed: ${response.status}`);
  return cookie;
}

const get = (url: string, cookie?: string, extra: Record<string, string> = {}) =>
  fetch(url, { headers: { ...(cookie ? { cookie } : {}), ...extra }, redirect: 'manual' });

const post = (url: string, body: unknown, headers: Record<string, string>) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? NaN;
};

class SkipProcessSections extends Error {}

const work = mkdtempSync(join(tmpdir(), 'editorial-node-'));
const databaseUrl = `file:${join(work, 'editorial.db')}`;
const PORT = 4521;
// EXTERNAL_BASE: run the HTTP matrix against an already-running, freshly seeded server (local workerd).
// Process-level sections (RSS, logs, SIGTERM, database-down, missing profile) are Node-only and skipped.
const EXTERNAL = process.env['EXTERNAL_BASE'];
const TARGET = process.env['QUALIFICATION_TARGET'] ?? (EXTERNAL ? 'external' : 'node');
const base = EXTERNAL ?? `http://127.0.0.1:${PORT}`;
const evidence: Record<string, unknown> = { startedAt: new Date().toISOString(), target: TARGET };

try {
  if (!EXTERNAL) seed(databaseUrl);
  const { child, log } = EXTERNAL
    ? { child: undefined, log: [] as string[] }
    : await startServer(PORT, { DATABASE_URL: databaseUrl, AUTH_SECRET: SECRET });

  // --- Identity and isolation -------------------------------------------------------------------
  const ana = await login(base, 'ana');
  const ben = await login(base, 'ben');
  const ada = await login(base, 'ada');
  const vic = await login(base, 'vic');

  const doc = async (path: string, cookie?: string) => {
    const response = await get(`${base}${path}`, cookie);
    return {
      status: response.status,
      cc: response.headers.get('cache-control') ?? '',
      html: await response.text()
    };
  };

  const pub = await doc('/posts/welcome-to-the-desk');
  check(
    'anonymous reads a published post (200, public but always revalidated)',
    pub.status === 200 && pub.cc === 'public, no-cache',
    `${pub.status} ${pub.cc}`
  );
  check('anonymous document has no review island', !pub.html.includes('review-status-island'));

  for (const [name, cookie, path, status, canary] of [
    ['anonymous → Ana draft', undefined, '/posts/ana-draft-investigation', 404, CANARIES.anaDraft],
    ['viewer → Ana draft', vic, '/posts/ana-draft-investigation', 404, CANARIES.anaDraft],
    ['Ben → Ana draft (cross-user)', ben, '/posts/ana-draft-investigation', 404, CANARIES.anaDraft],
    ['Ana → Ben draft (cross-user)', ana, '/posts/ben-draft-column', 404, CANARIES.benDraft],
    ['Ana → own draft', ana, '/posts/ana-draft-investigation', 200, null],
    ['admin → Ben draft', ada, '/posts/ben-draft-column', 200, null]
  ] as const) {
    const result = await doc(path, cookie);
    const leaked = canary !== null && result.html.includes(canary);
    check(
      `SSR ${name}`,
      result.status === status && !leaked && result.cc.includes('private'),
      `${result.status} ${result.cc}${leaked ? ' LEAK' : ''}`
    );
  }
  const forbiddenNotFound = await doc('/posts/ana-draft-investigation', ben);
  const trueNotFound = await doc('/posts/does-not-exist', ben);
  check(
    'a hidden draft is indistinguishable from a missing post',
    forbiddenNotFound.status === trueNotFound.status &&
      forbiddenNotFound.html.replace(/ng-[\w-]+="[^"]*"/g, '').length > 0 &&
      trueNotFound.html.includes('Post not found') &&
      forbiddenNotFound.html.includes('Post not found')
  );

  const own = await doc('/posts/ana-draft-investigation', ana);
  const anaPostId = /postId&quot;:&quot;([^&]+)&quot;/.exec(own.html)?.[1] ?? '';
  check(
    'owner sees the draft canary and the review island',
    own.html.includes(CANARIES.anaDraft) && anaPostId !== ''
  );
  check(
    'island props carry only id + status',
    /data-strata-props="\{&quot;postId&quot;:&quot;[^&]+&quot;,&quot;initialStatus&quot;:&quot;draft&quot;\}"/.test(
      own.html
    )
  );
  check(
    'no email or session token in any document',
    ![pub.html, own.html].some(
      (html) => html.includes('@editorial.test') || html.includes('forge_session')
    )
  );

  // --- Controller API ---------------------------------------------------------------------------
  const apiList = await get(`${base}/api/editorial/posts`);
  const list = (await apiList.json()) as { data: { slug: string }[]; meta: unknown };
  check(
    'list envelope { data, meta }, published only',
    apiList.status === 200 &&
      Array.isArray(list.data) &&
      list.meta !== undefined &&
      list.data.every((p) => !p.slug.includes('draft'))
  );
  for (const [name, cookie, headers, status] of [
    ['anonymous', undefined, {}, 404],
    ['Ben (cross-user)', ben, {}, 404],
    [
      'forged bearer + identity headers',
      undefined,
      { authorization: 'Bearer forged.token.value', 'x-user-id': 'ana', 'x-forwarded-user': 'ana' },
      404
    ],
    ['owner', ana, {}, 200]
  ] as const) {
    const response = await get(
      `${base}/api/editorial/posts/${anaPostId}?user=ana&author=ana`,
      cookie,
      headers
    );
    const body = await response.text();
    check(
      `API read Ana draft: ${name}`,
      response.status === status && (status === 200 || !body.includes(CANARIES.anaDraft)),
      String(response.status)
    );
    if (status === 200)
      check(
        'API private response is not shared-cacheable',
        (response.headers.get('cache-control') ?? '').includes('no-store')
      );
  }
  // The conventional reader twin (/reader/:slug) reads through this route: published posts only, for everyone.
  for (const [name, cookie, slug, status] of [
    ['anonymous → published', undefined, 'welcome-to-the-desk', 200],
    ['anonymous → Ana draft', undefined, 'ana-draft-investigation', 404],
    ['Ben → Ana draft (cross-user)', ben, 'ana-draft-investigation', 404],
    ['Ana → own draft (drafts are not served here)', ana, 'ana-draft-investigation', 404]
  ] as const) {
    const response = await get(`${base}/api/editorial/reader/${slug}`, cookie);
    const body = await response.text();
    check(
      `reader API: ${name}`,
      response.status === status && !body.includes(CANARIES.anaDraft),
      String(response.status)
    );
  }
  const unknownApi = await get(`${base}/api/editorial/nope`);
  check(
    'unknown /api/editorial path → JSON 404 (owned boundary)',
    unknownApi.status === 404 && (unknownApi.headers.get('content-type') ?? '').includes('json')
  );

  // --- Mutations: CSRF, authorization, validation -----------------------------------------------
  const statusUrl = `${base}/api/editorial/posts/${anaPostId}/status`;
  const crossSite = await post(
    statusUrl,
    { status: 'published' },
    { cookie: ana, origin: 'https://evil.example' }
  );
  check('cross-site mutation with the session cookie → 403', crossSite.status === 403);
  const noOrigin = await post(statusUrl, { status: 'published' }, { cookie: ana });
  check('cookie mutation without Origin/Referer → 403', noOrigin.status === 403);
  const anon = await post(statusUrl, { status: 'published' }, { origin: base });
  check('anonymous mutation → 401', anon.status === 401);
  const benWrite = await post(statusUrl, { status: 'published' }, { cookie: ben, origin: base });
  check('Ben cannot publish Ana’s draft (404, nothing revealed)', benWrite.status === 404);
  const vicWrite = await post(statusUrl, { status: 'published' }, { cookie: vic, origin: base });
  check('viewer cannot publish (404)', vicWrite.status === 404);
  // Update access on its own: Ben can READ Ana's published post, so only ForgeCMS's update rule refuses him.
  const anaPublishedHtml = (await doc('/posts/welcome-to-the-desk', ana)).html;
  const anaPublishedId = /postId&quot;:&quot;([^&]+)&quot;/.exec(anaPublishedHtml)?.[1] ?? '';
  const benUnpublish = await post(
    `${base}/api/editorial/posts/${anaPublishedId}/status`,
    { status: 'draft' },
    { cookie: ben, origin: base }
  );
  check(
    'Ben cannot unpublish Ana’s published post (update rule alone)',
    anaPublishedId !== '' &&
      benUnpublish.status === 404 &&
      (await doc('/posts/welcome-to-the-desk')).status === 200
  );
  const invalid = await post(statusUrl, { status: 'archived' }, { cookie: ana, origin: base });
  check('invalid status → 400', invalid.status === 400);
  const stillDraft = await doc('/posts/ana-draft-investigation');
  check('after refused writes the draft is still private', stillDraft.status === 404);

  const publish = await post(statusUrl, { status: 'published' }, { cookie: ana, origin: base });
  const published = (await publish.json()) as { data?: { status?: string } };
  check(
    'owner publishes (200, { data })',
    publish.status === 200 && published.data?.status === 'published'
  );
  const nowPublic = await doc('/posts/ana-draft-investigation');
  check(
    'published post is now public',
    nowPublic.status === 200 && nowPublic.html.includes(CANARIES.anaDraft)
  );
  const unpublish = await post(statusUrl, { status: 'draft' }, { cookie: ana, origin: base });
  check('owner unpublishes', unpublish.status === 200);
  check(
    'unpublished post is private again',
    (await doc('/posts/ana-draft-investigation')).status === 404
  );

  // --- Native routes coexist --------------------------------------------------------------------
  const me = await get(`${base}/api/account/me`, ben);
  check('native H3 /api/account/me (ForgeCMS handleMe) still served', me.status === 200);
  check('native H3 /api/health still served', (await get(`${base}/api/health`)).status === 200);
  check('unknown document → 404', (await get(`${base}/no/such/page`)).status === 404);

  // --- Concurrency: identities never cross ------------------------------------------------------
  const identities = [
    {
      cookie: ana,
      path: '/posts/ana-draft-investigation',
      status: 200,
      mustNot: CANARIES.benDraft
    },
    {
      cookie: ben,
      path: '/posts/ana-draft-investigation',
      status: 404,
      mustNot: CANARIES.anaDraft
    },
    { cookie: ben, path: '/posts/ben-draft-column', status: 200, mustNot: CANARIES.anaDraft },
    { cookie: undefined, path: '/posts/ben-draft-column', status: 404, mustNot: CANARIES.benDraft },
    {
      cookie: ana,
      path: `/api/editorial/posts/${anaPostId}`,
      status: 200,
      mustNot: CANARIES.benDraft
    },
    {
      cookie: ben,
      path: `/api/editorial/posts/${anaPostId}`,
      status: 404,
      mustNot: CANARIES.anaDraft
    }
  ];
  const rssBefore = process.memoryUsage().rss;
  const latencies: number[] = [];
  let crossed = 0;
  const ROUNDS = 50;
  for (let round = 0; round < ROUNDS; round++) {
    await Promise.all(
      identities.map(async (probe) => {
        const started = performance.now();
        const response = await get(`${base}${probe.path}`, probe.cookie);
        const body = await response.text();
        latencies.push(performance.now() - started);
        if (response.status !== probe.status || body.includes(probe.mustNot)) crossed++;
      })
    );
  }
  check(
    `concurrency: ${ROUNDS * identities.length} interleaved requests, zero identity crossings`,
    crossed === 0,
    `crossings=${crossed}`
  );
  evidence['latencyMs'] = {
    requests: latencies.length,
    p50: Number(percentile(latencies, 50).toFixed(1)),
    p95: Number(percentile(latencies, 95).toFixed(1)),
    max: Number(Math.max(...latencies).toFixed(1))
  };
  evidence['harnessRssDeltaBytes'] = process.memoryUsage().rss - rssBefore;

  // --- Stale edits and pagination over HTTP (both targets) --------------------------------------
  {
    const send = (method: string, path: string, body: unknown, cookie: string) =>
      fetch(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/json', cookie, origin: base },
        body: JSON.stringify(body)
      });
    const created = await send('POST', '/api/editorial/posts', { title: 'Conflict probe' }, ana);
    const draft = ((await created.json()) as { data: { id: string; updatedAt: string } }).data;
    const path = `/api/editorial/posts/${draft.id}`;
    const results = await Promise.all(
      ['one', 'two', 'three', 'four'].map((title) =>
        send('PUT', path, { title, revision: draft.updatedAt }, ana)
      )
    );
    const statuses = results.map((r) => r.status).sort();
    check(
      'stale edit: of four concurrent saves of one revision exactly one commits, three get 409',
      statuses.join(',') === '200,409,409,409',
      statuses.join(',')
    );
    const refused = results.find((r) => r.status === 409);
    const refusal = (await refused?.json()) as { code?: string } | undefined;
    check(
      'a stale save is reported as CONCURRENT_MODIFICATION',
      refusal?.code === 'CONCURRENT_MODIFICATION',
      JSON.stringify(refusal)
    );
    const pageResponse = await get(`${base}/api/editorial/workspace?limit=1&offset=1`, ada);
    const page = (await pageResponse.json()) as {
      data: unknown[];
      meta: { total: number; limit: number; offset: number; hasNextPage: boolean };
    };
    check(
      'workspace pagination: one row, true total, next page announced',
      page.data.length === 1 && page.meta.total > 2 && page.meta.hasNextPage,
      JSON.stringify(page.meta)
    );
    const bad = await get(`${base}/api/editorial/workspace?limit=abc`, ada);
    check('workspace refuses a non-numeric page size (400)', bad.status === 400);
    await send('DELETE', path, undefined, ada);
  }

  // --- Session cookie attributes and sign-out everywhere (HTTP-level, both targets) -------------
  {
    const response = await fetch(`${base}/api/account/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ email: EDITORS.vic.email, password: EDITORS.vic.password })
    });
    const setCookie = response.headers.get('set-cookie') ?? '';
    check(
      'session cookie: HttpOnly, SameSite=Lax, Path=/, bounded Max-Age',
      /HttpOnly/i.test(setCookie) &&
        /SameSite=Lax/i.test(setCookie) &&
        /Path=\//.test(setCookie) &&
        /Max-Age=\d+/.test(setCookie),
      setCookie.replace(/forge_session=[^;]+/, 'forge_session=<redacted>')
    );
    const v1 = setCookie.split(';')[0] ?? '';
    const v2 = await login(base, 'vic');
    const everywhere = await post(
      `${base}/api/account/logout-everywhere`,
      {},
      { cookie: v1, origin: base }
    );
    check('sign out everywhere → 204', everywhere.status === 204, String(everywhere.status));
    check(
      'sign out everywhere ends the user’s OTHER session too (no per-session revocation exists)',
      (await get(`${base}/api/account/me`, v1)).status === 401 &&
        (await get(`${base}/api/account/me`, v2)).status === 401
    );
    check(
      'sign out everywhere does not touch other users',
      (await get(`${base}/api/account/me`, ben)).status === 200
    );
    check(
      'cross-site sign out everywhere → 403',
      (
        await post(
          `${base}/api/account/logout-everywhere`,
          {},
          { cookie: ben, origin: 'https://evil.example' }
        )
      ).status === 403
    );
  }

  if (child === undefined) throw new SkipProcessSections();

  // --- Server memory: steady state after a burst (observation, not a budget) ----------------------
  const serverRss = async () => {
    const ps = spawn('ps', ['-o', 'rss=', '-p', String(child.pid)]);
    let out = '';
    ps.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    await new Promise((resolve) => ps.on('exit', resolve));
    return Number(out.trim()) * 1024;
  };
  const rssA = await serverRss();
  for (let i = 0; i < 300; i++) await get(`${base}/posts/welcome-to-the-desk`);
  const rssB = await serverRss();
  for (let i = 0; i < 300; i++) await get(`${base}/posts/welcome-to-the-desk`);
  const rssC = await serverRss();
  evidence['serverRssBytes'] = { afterQualification: rssA, after300More: rssB, after600More: rssC };
  check(
    'server RSS does not keep growing across two equal bursts',
    rssC - rssB <= Math.max(rssB - rssA, 0) + 16 * 1024 * 1024,
    `${Math.round(rssA / 1e6)}→${Math.round(rssB / 1e6)}→${Math.round(rssC / 1e6)} MB`
  );

  // --- Logs never carry secrets or content ------------------------------------------------------
  const logText = log.join('');
  check(
    'server log contains no secret, email, canary or database path',
    ![SECRET, '@editorial.test', CANARIES.anaDraft, CANARIES.benDraft, work].some((s) =>
      logText.includes(s)
    )
  );

  // --- Structured diagnostics (Node only: asserts on the real server's own log) ------------------
  const hydrationUrl = `${base}/api/diagnostics/hydration`;
  const goodObservation = {
    hostSelector: 'review-status-island',
    outcome: 'committed',
    buildMismatch: false,
    discoveredBoundaries: 1,
    committedBoundaries: 1,
    elapsedMs: 4
  };
  check(
    'hydration endpoint: trusted-origin observation → 204',
    (
      await post(hydrationUrl, goodObservation, {
        origin: base,
        'x-request-id': 'hydration-probe-0001'
      })
    ).status === 204
  );
  check(
    'hydration endpoint: foreign Origin → 403, no Origin → 403',
    (await post(hydrationUrl, goodObservation, { origin: 'https://evil.example' })).status ===
      403 && (await post(hydrationUrl, goodObservation, {})).status === 403
  );
  check(
    'hydration endpoint: bad outcome → 400; oversize → 413; GET → not served',
    (await post(hydrationUrl, { ...goodObservation, outcome: 'owned' }, { origin: base }))
      .status === 400 &&
      (await post(hydrationUrl, { ...goodObservation, pad: 'x'.repeat(2000) }, { origin: base }))
        .status === 413 &&
      (await get(hydrationUrl)).status !== 200
  );
  const wrong = await post(
    `${base}/api/account/login`,
    { email: EDITORS.ben.email, password: 'wrong-password-123' },
    { origin: base }
  );
  check(
    'a failed login answers 401 (and is logged as auth.failure without identity)',
    wrong.status === 401,
    String(wrong.status)
  );
  // Hostile free text in every field must not reach the log.
  await post(
    hydrationUrl,
    {
      ...goodObservation,
      hostSelector: `evil-${CANARIES.anaDraft}`,
      failureCategory: CANARIES.authSecret,
      recoveryOutcome: EDITORS.ana.email
    },
    { origin: base, 'x-request-id': 'hostile"}{"event":"injected-line"}' }
  );
  const echoed =
    (await get(`${base}/api/health`, undefined, { 'x-request-id': 'forged\"id' })).headers.get(
      'x-request-id'
    ) ?? '';
  check(
    'a hostile x-request-id is replaced by a generated one (log-injection / header safety)',
    /^[A-Za-z0-9-]{8,64}$/.test(echoed) && !echoed.includes('forged'),
    echoed
  );
  const flood: number[] = [];
  for (let i = 0; i < 130; i++)
    flood.push((await post(hydrationUrl, goodObservation, { origin: base })).status);
  check(
    'hydration endpoint: a process-wide budget (120/min) answers 429 beyond it, never more log lines than the budget',
    flood.includes(429) && flood.filter((c) => c === 204).length <= 120,
    `204×${flood.filter((c) => c === 204).length} 429×${flood.filter((c) => c === 429).length}`
  );

  const stop = await stopServer(child);
  check(
    'graceful shutdown on SIGTERM',
    stop.code !== null,
    `${Math.round(stop.ms)} ms, code ${stop.code}`
  );
  evidence['shutdownMs'] = Math.round(stop.ms);

  {
    const text = log.join('');
    const events = text
      .split('\n')
      .filter((line) => line.startsWith('{'))
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as Record<string, unknown>];
        } catch {
          return [];
        }
      });
    const types = new Set(events.map((e) => e['event']));
    check(
      'diagnostics: startup, requests, auth failure, authorization refusal, hydration, db health and shutdown are logged',
      [
        'app.start',
        'request.complete',
        'auth.failure',
        'authz.refusal',
        'hydration',
        'db.health',
        'app.shutdown'
      ].every((t) => types.has(t)),
      [...types].join(',')
    );
    check(
      'diagnostics: every event has ts, event, build; request events carry outcome and duration',
      events.every(
        (e) =>
          typeof e['ts'] === 'string' &&
          typeof e['event'] === 'string' &&
          typeof e['build'] === 'string'
      ) &&
        events
          .filter((e) => e['event'] === 'request.complete')
          .every((e) => typeof e['outcome'] === 'string' && typeof e['durationMs'] === 'number')
    );
    const privateStrings = [
      SECRET,
      EDITORS.ana.email,
      EDITORS.ana.password,
      EDITORS.ben.email,
      CANARIES.anaDraft,
      CANARIES.benDraft,
      'forge_session',
      'evil-DRAFT',
      'injected-line',
      databaseUrl,
      'Bearer '
    ];
    const leaked = privateStrings.filter((value) => text.includes(value));
    check(
      'diagnostics: no secret, email, cookie, draft canary, hostile input or database path in any log line',
      leaked.length === 0,
      leaked.join(',')
    );
    const hostile = events
      .filter((e) => e['event'] === 'hydration')
      .every((e) =>
        ['review-status-island', 'post-document', 'reading-size-island', undefined].includes(
          e['host'] as string | undefined
        )
      );
    check(
      'diagnostics: browser-supplied hydration fields are reduced to closed vocabularies',
      hostile
    );
    evidence['diagnosticEventCounts'] = Object.fromEntries(
      [...types].map((t) => [String(t), events.filter((e) => e['event'] === t).length])
    );
  }

  // --- Unexpected failure and recovery ----------------------------------------------------------
  const missingDir = join(work, 'not-yet');
  const broken = await startServer(PORT + 1, {
    DATABASE_URL: `file:${join(missingDir, 'editorial.db')}`,
    AUTH_SECRET: SECRET
  });
  const brokenBase = `http://127.0.0.1:${PORT + 1}`;
  const health = await get(`${brokenBase}/api/health`);
  check('database unavailable: health 503', health.status === 503);
  const ssrFail = await get(`${brokenBase}/posts/welcome-to-the-desk`);
  const ssrBody = await ssrFail.text();
  check(
    'database unavailable: SSR → generic HTTP 500, no-store (Strata /ssr contract)',
    ssrFail.status === 500 &&
      (ssrFail.headers.get('cache-control') ?? '').includes('no-store') &&
      !/libsql|SQLITE|editorial\.db|stack|at \w+ \(/i.test(ssrBody),
    `${ssrFail.status}`
  );
  const apiFail = await get(`${brokenBase}/api/editorial/posts`);
  const apiFailBody = await apiFail.text();
  check(
    'database unavailable: API → { error } 500 without details',
    apiFail.status === 500 && apiFailBody === '{"error":"Internal server error"}',
    apiFailBody
  );
  const brokenLog = broken.log.join('');
  check(
    'failure log names the error class only (no path, no secret)',
    !brokenLog.includes(missingDir) && !brokenLog.includes(SECRET)
  );
  mkdirSync(missingDir, { recursive: true });
  seed(`file:${join(missingDir, 'editorial.db')}`);
  const recovered = await get(`${brokenBase}/posts/welcome-to-the-desk`);
  check('recovers without restart once the database is reachable', recovered.status === 200);
  await stopServer(broken.child);

  // --- Production refuses in-memory persistence ------------------------------------------------
  const noProfile = await startServer(PORT + 2, { AUTH_SECRET: SECRET });
  const noProfileHealth = await get(`http://127.0.0.1:${PORT + 2}/api/health`);
  const noProfileApi = await get(`http://127.0.0.1:${PORT + 2}/api/editorial/posts`);
  check(
    'no durable profile configured → refuses to serve (503/500), never in-memory',
    noProfileHealth.status === 503 && noProfileApi.status === 500
  );
  await stopServer(noProfile.child);

  // --- Throttle, trusted-proxy handling and unsafe configuration (Node only, own databases) -----
  {
    const throttleDb = `file:${join(work, 'throttle.db')}`;
    seed(throttleDb);
    const attempt = (
      b: string,
      headers: Record<string, string> = {},
      password = 'wrong-password-123'
    ) =>
      fetch(`${b}/api/account/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: b, ...headers },
        body: JSON.stringify({ email: EDITORS.ana.email, password })
      });
    const guarded = await startServer(PORT + 3, { DATABASE_URL: throttleDb, AUTH_SECRET: SECRET });
    const gb = `http://127.0.0.1:${PORT + 3}`;
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) {
      // A client-supplied X-Forwarded-For rotates every attempt; without a trusted proxy it must change nothing.
      codes.push((await attempt(gb, { 'x-forwarded-for': `198.51.100.${i + 1}` })).status);
    }
    check(
      'login throttle: wrong passwords are refused with 429 after the per-client budget; spoofed X-Forwarded-For does not reset it',
      codes.slice(0, 10).every((c) => c === 401) && codes.slice(10).every((c) => c === 429),
      codes.join(',')
    );
    const retry = await attempt(gb, {}, EDITORS.ana.password);
    check(
      'throttled even with the CORRECT password, with Retry-After, and the session cookie is not issued',
      retry.status === 429 &&
        Number(retry.headers.get('retry-after')) > 0 &&
        !retry.headers.get('set-cookie')
    );
    await stopServer(guarded.child);
    const restarted = await startServer(PORT + 3, {
      DATABASE_URL: throttleDb,
      AUTH_SECRET: SECRET
    });
    const afterRestart = await attempt(gb, {}, EDITORS.ana.password);
    check(
      'throttle counters survive a restart (persisted in the application database)',
      afterRestart.status === 429,
      String(afterRestart.status)
    );
    await stopServer(restarted.child);

    const throttleDb2 = `file:${join(work, 'throttle2.db')}`;
    seed(throttleDb2);
    const proxied = await startServer(PORT + 4, {
      DATABASE_URL: throttleDb2,
      AUTH_SECRET: SECRET,
      EDITORIAL_TRUST_PROXY: 'true'
    });
    const pb = `http://127.0.0.1:${PORT + 4}`;
    for (let i = 0; i < 10; i++) await attempt(pb, { 'x-forwarded-for': '203.0.113.7' });
    const sameClient = await attempt(pb, { 'x-forwarded-for': '203.0.113.7' });
    const otherClient = await attempt(pb, { 'x-forwarded-for': '203.0.113.8' });
    check(
      'trusted proxy (EDITORIAL_TRUST_PROXY=true): the budget is per forwarded client, not shared',
      sameClient.status === 429 && otherClient.status === 401,
      `${sameClient.status}/${otherClient.status}`
    );
    await stopServer(proxied.child);

    const unsafe: [string, Record<string, string>][] = [
      ['no trusted public origin', { EDITORIAL_PUBLIC_ORIGIN: '' }],
      [
        'a plain-http non-loopback public origin',
        { EDITORIAL_PUBLIC_ORIGIN: 'http://editorial.example' }
      ],
      ['a short AUTH_SECRET', { AUTH_SECRET: 'short' }]
    ];
    let slot = 5;
    for (const [label, override] of unsafe) {
      const server = await startServer(PORT + slot++, {
        DATABASE_URL: databaseUrl,
        AUTH_SECRET: SECRET,
        ...override
      });
      const root = `http://127.0.0.1:${PORT + slot - 1}`;
      const apiResponse = await get(`${root}/api/editorial/posts`);
      const body = await apiResponse.text();
      check(
        `production refuses to serve with ${label}`,
        apiResponse.status >= 500 &&
          !body.includes(SECRET) &&
          !server.log.join('').includes(SECRET),
        String(apiResponse.status)
      );
      await stopServer(server.child);
    }
    // A malformed origin stops the deployment at plugin initialization: the process never serves.
    let malformedServed = true;
    try {
      const bad = await startServer(PORT + slot++, {
        DATABASE_URL: databaseUrl,
        AUTH_SECRET: SECRET,
        EDITORIAL_PUBLIC_ORIGIN: 'not a url'
      });
      await stopServer(bad.child);
    } catch {
      malformedServed = false;
    }
    check(
      'a malformed public origin stops the process at startup (never serves)',
      !malformedServed
    );
    // An https public origin makes the cookie Secure.
    const secureDb = `file:${join(work, 'secure.db')}`;
    seed(secureDb);
    const secure = await startServer(PORT + slot, {
      DATABASE_URL: secureDb,
      AUTH_SECRET: SECRET,
      EDITORIAL_PUBLIC_ORIGIN: 'https://editorial.example'
    });
    const secureLogin = await fetch(`http://127.0.0.1:${PORT + slot}/api/account/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://editorial.example',
        'x-forwarded-proto': 'http'
      },
      body: JSON.stringify({ email: EDITORS.vic.email, password: EDITORS.vic.password })
    });
    check(
      'https public origin → Secure session cookie (X-Forwarded-Proto is not consulted)',
      secureLogin.status === 200 && /;\s*Secure/i.test(secureLogin.headers.get('set-cookie') ?? ''),
      String(secureLogin.status)
    );
    // The transport origin is NOT trusted: with a different trusted origin configured, a cookie-authenticated write
    // carrying the loopback Origin is refused before the service; the trusted Origin passes the CSRF stage.
    const secureCookie = (secureLogin.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const writeWith = (origin: string) =>
      fetch(`http://127.0.0.1:${PORT + slot}/api/editorial/posts/does-not-exist/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: secureCookie, origin },
        body: JSON.stringify({ status: 'published' })
      });
    const viaTransport = await writeWith(`http://127.0.0.1:${PORT + slot}`);
    const viaTrusted = await writeWith('https://editorial.example');
    check(
      'trusted origin only: the transport Origin is refused (403); the configured one reaches the service (not 403)',
      viaTransport.status === 403 && viaTrusted.status !== 403,
      `${viaTransport.status}/${viaTrusted.status}`
    );
    await stopServer(secure.child);
  }
} catch (error) {
  if (!(error instanceof SkipProcessSections)) throw error;
  console.log('(external target: process-level sections skipped)');
} finally {
  const failed = results.filter((r) => !r.ok);
  evidence['finishedAt'] = new Date().toISOString();
  evidence['checks'] = results;
  evidence['verdict'] = failed.length === 0 && results.length > 0 ? 'PASS' : 'FAIL';
  mkdirSync(join(ROOT, 'qualification/artifacts'), { recursive: true });
  writeFileSync(
    join(ROOT, `qualification/artifacts/http-${TARGET}.json`),
    JSON.stringify(evidence, null, 2)
  );
  rmSync(work, { recursive: true, force: true });
  console.log(
    `\n${results.length - failed.length}/${results.length} passed → ${String(evidence['verdict'])}`
  );
  if (failed.length > 0) process.exitCode = 1;
}
