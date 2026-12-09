// Measures ONE reader journey implemented two ways, on the same build, server, database and post:
//
//   server-component   /posts/:slug    the article is rendered by the Strata Server Component; the browser
//                                      hydrates the two islands only
//   conventional       /reader/:slug   the same markup and the same two components as an ordinary Angular page;
//                                      the browser reads the post from /api/editorial/reader/:slug after hydration
//
//   pnpm build && node --experimental-strip-types qualification/performance.ts
//
// Journey: an anonymous reader opens a published article (cold cache), the article text is on screen, and the
// "Larger text" control responds.
//
// CLASSIFICATION: local measurement on one machine over loopback. No network latency, no TLS, no proxy, no
// compression in front of the server, one headless Chromium. The numbers compare the two implementations with
// each other under identical conditions; they are NOT production latencies and say nothing about other pages.
// The conventional twin follows this application's own convention (browser-owned pages that fetch after
// hydration); a conventional page that renders its data during SSR and transfers it was not built or measured.
// Writes qualification/artifacts/performance.json. It records; it does not judge: the only failures are
// sanity checks (both variants must show the same article).
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { chromium } from '@playwright/test';
import type { Browser } from '@playwright/test';

import { EDITORS } from '../scripts/fixture.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const PORT = 4770;
const BASE = `http://127.0.0.1:${PORT}`;
const ENTRY = join(ROOT, 'dist/analog/server/index.mjs');
const SLUG = 'performance-comparison-article';
const TITLE = 'A measured article';
const HTTP_WARMUP = 30;
const HTTP_SAMPLES = 300;
const BROWSER_SAMPLES = 20;

if (!existsSync(ENTRY)) {
  console.error('Build first: pnpm build');
  process.exit(2);
}

const work = mkdtempSync(join(tmpdir(), 'editorial-performance-'));
const AUTH_SECRET = Buffer.from(crypto.getRandomValues(new Uint8Array(48))).toString('base64url');
const env = {
  PATH: process.env['PATH'] ?? '',
  PORT: String(PORT),
  HOST: '127.0.0.1',
  NODE_ENV: 'production',
  EDITORIAL_PUBLIC_ORIGIN: BASE,
  DATABASE_URL: `file:${join(work, 'editorial.db')}`,
  AUTH_SECRET
};

type Variant = 'server-component' | 'conventional';
const VARIANTS: readonly Variant[] = ['server-component', 'conventional'];
const documentPath = (variant: Variant) =>
  variant === 'server-component' ? `/posts/${SLUG}` : `/reader/${SLUG}`;
const DATA_PATH = `/api/editorial/reader/${SLUG}`;

const failures: string[] = [];
const sanity = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures.push(name);
};

function summary(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]!;
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    n: sorted.length,
    min: round(sorted[0]!),
    median: round(at(0.5)),
    p95: round(at(0.95)),
    max: round(sorted[sorted.length - 1]!)
  };
}

let server: ChildProcess | undefined;
async function start(): Promise<void> {
  const child = spawn(process.execPath, [ENTRY], { env, stdio: 'ignore' });
  server = child;
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).status === 200) return;
    } catch {
      /* not listening yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('the server did not become ready');
}
async function stop(): Promise<void> {
  if (!server) return;
  const child = server;
  server = undefined;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await exited;
}
const rssMb = (): number =>
  Math.round(
    (Number(
      spawnSync('ps', ['-o', 'rss=', '-p', String(server?.pid)], { encoding: 'utf8' }).stdout
    ) /
      1024) *
      10
  ) / 10;

async function timed(path: string): Promise<{ ms: number; status: number; body: Buffer }> {
  const started = performance.now();
  const response = await fetch(`${BASE}${path}`);
  const body = Buffer.from(await response.arrayBuffer());
  return { ms: performance.now() - started, status: response.status, body };
}

/** One fresh server per variant and round, so the resident memory belongs to that variant's traffic alone. */
async function httpRound(variant: Variant) {
  await start();
  const paths =
    variant === 'server-component' ? [documentPath(variant)] : [documentPath(variant), DATA_PATH];
  for (let i = 0; i < HTTP_WARMUP; i++) for (const path of paths) await timed(path);
  const rssBefore = rssMb();
  const samples = new Map<string, number[]>(paths.map((path) => [path, []]));
  const journey: number[] = [];
  const bytes = new Map<string, { identity: number; gzip: number }>();
  for (let i = 0; i < HTTP_SAMPLES; i++) {
    let total = 0;
    for (const path of paths) {
      const result = await timed(path);
      if (result.status !== 200) throw new Error(`${path} answered ${result.status}`);
      samples.get(path)!.push(result.ms);
      total += result.ms;
      if (i === 0) {
        bytes.set(path, {
          identity: result.body.byteLength,
          gzip: gzipSync(result.body).byteLength
        });
      }
    }
    journey.push(total);
  }
  const rssAfter = rssMb();
  await stop();
  return { paths, samples, journey, bytes, rssBefore, rssAfter };
}

/** Runs in the page before any script: records when the article heading exists and when the control responds. */
const PAGE_PROBE = `(() => {
  const marks = (window.__marks = {});
  const tick = () => {
    if (marks.article === undefined) {
      const heading = document.querySelector('#post h1');
      if (heading && heading.textContent && heading.textContent.trim() !== '') marks.article = performance.now();
    }
    if (marks.responded === undefined) {
      const control = document.querySelector('[data-reading-size]');
      if (control && control.getAttribute('aria-pressed') === 'true') marks.responded = performance.now();
    }
    if (marks.article === undefined || marks.responded === undefined) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) marks.lcp = entry.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}
})()`;

interface BrowserSample {
  readonly articleMs: number;
  readonly respondedMs: number;
  readonly fcpMs: number;
  readonly lcpMs: number;
  readonly domContentLoadedMs: number;
  readonly requests: number;
  readonly transferBytes: number;
  readonly scriptTransferBytes: number;
  readonly scriptMs: number;
  readonly taskMs: number;
  readonly jsHeapMb: number;
  readonly requestKinds: Readonly<Record<string, number>>;
}

async function browserSample(
  browser: Browser,
  variant: Variant,
  cpuThrottle: number
): Promise<BrowserSample> {
  // A new context per sample: empty HTTP cache, no cookies, no storage (a first visit).
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  await page.addInitScript(PAGE_PROBE);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Performance.enable');
  if (cpuThrottle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle });
  const kinds = new Map<string, string>();
  const requestKinds: Record<string, number> = {};
  let requests = 0;
  let transferBytes = 0;
  let scriptTransferBytes = 0;
  cdp.on('Network.requestWillBeSent', (event) => {
    requests++;
    const kind = event.type ?? 'Other';
    kinds.set(event.requestId, kind);
    requestKinds[kind] = (requestKinds[kind] ?? 0) + 1;
  });
  cdp.on('Network.loadingFinished', (event) => {
    transferBytes += event.encodedDataLength;
    if (kinds.get(event.requestId) === 'Script') scriptTransferBytes += event.encodedDataLength;
  });

  await page.goto(documentPath(variant), { waitUntil: 'commit' });
  // Clicked as soon as the control exists. On the Server Component page that is before hydration: Angular's
  // event replay delivers it once the island is live, so "responded" is the moment the control really works.
  await page.click('[data-reading-size]');
  await page.waitForFunction(
    () => (window as unknown as { __marks: { responded?: number } }).__marks.responded !== undefined
  );
  await page.waitForLoadState('networkidle');
  const marks = await page.evaluate(() => {
    const own = (window as unknown as { __marks: Record<string, number> }).__marks;
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return {
      article: own['article'] ?? -1,
      responded: own['responded'] ?? -1,
      lcp: own['lcp'] ?? -1,
      fcp: fcp ? fcp.startTime : -1,
      dcl: navigation.domContentLoadedEventEnd,
      title: document.querySelector('#post h1')?.textContent?.trim() ?? '',
      paragraphs: document.querySelectorAll('#post > p').length
    };
  });
  const metrics = new Map(
    (await cdp.send('Performance.getMetrics')).metrics.map((metric) => [metric.name, metric.value])
  );
  await context.close();
  if (marks.title !== TITLE || marks.paragraphs !== PARAGRAPHS.length) {
    throw new Error(`${variant}: rendered "${marks.title}" with ${marks.paragraphs} paragraphs`);
  }
  return {
    articleMs: marks.article,
    respondedMs: marks.responded,
    fcpMs: marks.fcp,
    lcpMs: marks.lcp,
    domContentLoadedMs: marks.dcl,
    requests,
    transferBytes,
    scriptTransferBytes,
    scriptMs: (metrics.get('ScriptDuration') ?? 0) * 1000,
    taskMs: (metrics.get('TaskDuration') ?? 0) * 1000,
    jsHeapMb: (metrics.get('JSHeapUsedSize') ?? 0) / (1024 * 1024),
    requestKinds
  };
}

const PARAGRAPHS = Array.from(
  { length: 12 },
  (_, index) =>
    `Paragraph ${index + 1}. The desk reviews every story before it is published, and each revision is kept so an editor can see what changed and why. ` +
    'This text is synthetic and exists only to give the measured article a realistic length.'
);

let browser: Browser | undefined;
try {
  // Seed the synthetic accounts, then write and publish the measured article through the application itself.
  const seeded = spawnSync('pnpm', ['seed'], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: 'utf8'
  });
  if (seeded.status !== 0) throw new Error(`seed failed:\n${seeded.stdout}\n${seeded.stderr}`);
  await start();
  browser = await chromium.launch();
  {
    const context = await browser.newContext({ baseURL: BASE });
    const headers = { origin: BASE };
    const login = await context.request.post('/api/account/login', {
      data: { email: EDITORS.ana.email, password: EDITORS.ana.password },
      headers
    });
    const created = await context.request.post('/api/editorial/posts', {
      data: {
        title: TITLE,
        slug: SLUG,
        summary: 'One article, rendered two ways.',
        text: PARAGRAPHS.join('\n\n')
      },
      headers
    });
    const id = ((await created.json()) as { data?: { id?: string } }).data?.id ?? '';
    const published = await context.request.post(`/api/editorial/posts/${id}/status`, {
      data: { status: 'published' },
      headers
    });
    await context.close();
    sanity(
      'the measured article is written and published through the application',
      login.status() === 200 && created.status() === 201 && published.status() === 200,
      `${login.status()}/${created.status()}/${published.status()}`
    );
  }
  const scDocument = (await timed(documentPath('server-component'))).body.toString();
  const conventionalDocument = (await timed(documentPath('conventional'))).body.toString();
  sanity(
    'the Server Component document contains the article text',
    scDocument.includes('Paragraph 12.')
  );
  sanity(
    'the conventional document does not contain the article text (it is fetched after hydration)',
    !conventionalDocument.includes('Paragraph 12.')
  );
  await stop();
  if (failures.length > 0) throw new Error('sanity checks failed before measuring');

  // HTTP: two rounds per variant in mirrored order, each on a fresh server process.
  console.log(
    `\n— HTTP (loopback, sequential, ${HTTP_WARMUP} warm-up + ${HTTP_SAMPLES} samples per round)`
  );
  const http: Record<string, unknown> = {};
  const rounds = new Map<Variant, Awaited<ReturnType<typeof httpRound>>[]>(
    VARIANTS.map((variant) => [variant, []])
  );
  for (const variant of [
    'server-component',
    'conventional',
    'conventional',
    'server-component'
  ] as const) {
    rounds.get(variant)!.push(await httpRound(variant));
  }
  for (const variant of VARIANTS) {
    const both = rounds.get(variant)!;
    const first = both[0]!;
    const perRequest = Object.fromEntries(
      first.paths.map((path) => [
        path,
        {
          ms: summary(both.flatMap((round) => round.samples.get(path)!)),
          bytes: first.bytes.get(path)
        }
      ])
    );
    const journey = summary(both.flatMap((round) => round.journey));
    const totalBytes = first.paths.reduce(
      (sum, path) => ({
        identity: sum.identity + first.bytes.get(path)!.identity,
        gzip: sum.gzip + first.bytes.get(path)!.gzip
      }),
      { identity: 0, gzip: 0 }
    );
    http[variant] = {
      requestsForContent: first.paths.length,
      serverTimeForContentMs: journey,
      bytesForContent: totalBytes,
      perRequest,
      serverRssMb: both.map((round) => ({
        afterWarmup: round.rssBefore,
        afterSamples: round.rssAfter
      }))
    };
    console.log(
      `${variant.padEnd(17)} ${first.paths.length} request(s)  median ${journey.median} ms  p95 ${journey.p95} ms  ` +
        `${totalBytes.identity} B (${totalBytes.gzip} B gzip)  RSS ${both.map((round) => `${round.rssBefore}→${round.rssAfter}`).join(', ')} MB`
    );
  }

  // Browser: cold first visits, variants interleaved so drift affects both alike.
  await start();
  const browserResults: Record<string, unknown> = {};
  for (const profile of [
    { name: 'unthrottled', cpu: 1 },
    { name: 'cpu-4x-slowdown', cpu: 4 }
  ]) {
    console.log(
      `\n— Chromium, cold cache, ${profile.name} (${BROWSER_SAMPLES} first visits per variant)`
    );
    const samples = new Map<Variant, BrowserSample[]>(VARIANTS.map((variant) => [variant, []]));
    for (const variant of VARIANTS) await browserSample(browser, variant, profile.cpu); // warm the server paths
    for (let i = 0; i < BROWSER_SAMPLES; i++) {
      for (const variant of i % 2 === 0 ? VARIANTS : [...VARIANTS].reverse()) {
        samples.get(variant)!.push(await browserSample(browser, variant, profile.cpu));
      }
    }
    const perVariant: Record<string, unknown> = {};
    for (const variant of VARIANTS) {
      const list = samples.get(variant)!;
      const of = (pick: (sample: BrowserSample) => number) => summary(list.map(pick));
      const result = {
        articleVisibleMs: of((s) => s.articleMs),
        controlRespondedMs: of((s) => s.respondedMs),
        firstContentfulPaintMs: of((s) => s.fcpMs),
        largestContentfulPaintMs: of((s) => s.lcpMs),
        domContentLoadedMs: of((s) => s.domContentLoadedMs),
        scriptMs: of((s) => s.scriptMs),
        mainThreadTaskMs: of((s) => s.taskMs),
        jsHeapMb: of((s) => s.jsHeapMb),
        requests: of((s) => s.requests),
        transferBytes: of((s) => s.transferBytes),
        scriptTransferBytes: of((s) => s.scriptTransferBytes),
        requestKinds: list[0]!.requestKinds
      };
      perVariant[variant] = result;
      console.log(
        `${variant.padEnd(17)} article ${result.articleVisibleMs.median}/${result.articleVisibleMs.p95} ms  ` +
          `responds ${result.controlRespondedMs.median}/${result.controlRespondedMs.p95} ms  ` +
          `script ${result.scriptMs.median}/${result.scriptMs.p95} ms  ` +
          `${result.requests.median} requests  ${result.transferBytes.median} B  heap ${result.jsHeapMb.median} MB`
      );
    }
    browserResults[profile.name] = perVariant;
  }
  console.log('(pairs are median/p95)');

  mkdirSync(join(ROOT, 'qualification/artifacts'), { recursive: true });
  writeFileSync(
    join(ROOT, 'qualification/artifacts/performance.json'),
    `${JSON.stringify(
      {
        classification:
          'local comparison of two implementations of one journey (loopback, no TLS, no compression, one machine); not production latency',
        journey:
          'anonymous reader opens a published article with a cold cache and uses the reading-size control',
        variants: {
          'server-component': documentPath('server-component'),
          conventional: `${documentPath('conventional')} + ${DATA_PATH}`
        },
        notMeasured: [
          'a conventional page that renders its data during SSR (transfer state)',
          'network latency, TLS, a compressing proxy',
          'Firefox, WebKit, real devices',
          'the Cloudflare Pages profile',
          'signed-in readers'
        ],
        environment: {
          node: process.version,
          platform: `${process.platform}-${process.arch}`,
          cpu: cpus()[0]?.model ?? 'unknown',
          cores: cpus().length,
          memoryGb: Math.round(totalmem() / 1024 ** 3),
          chromium: browser.version()
        },
        article: { paragraphs: PARAGRAPHS.length, characters: PARAGRAPHS.join('').length },
        http,
        browser: browserResults
      },
      null,
      2
    )}\n`
  );
  console.log('\nWrote qualification/artifacts/performance.json');
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
  console.error(error);
} finally {
  await browser?.close();
  await stop();
  rmSync(work, { recursive: true, force: true });
}
process.exit(failures.length === 0 ? 0 : 1);
