// Helpers shared by the packed production SSR consumers (specs 078, 080, 081 — roadmap 0.9).
// `pnpm release:ssr` (scripts/verify-ssr-consumer.mjs) is the entry point; see there for what is proven.

import { execFileSync } from 'node:child_process';
import { resolveTarballs } from '../certification/artifacts.mjs';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';

/**
 * The Angular tuples a packed SSR consumer can run on (spec 103). `FORGE_SSR_TUPLE=angular-22` swaps the
 * Angular / Analog / Vite / TypeScript / Babel / VoltUI pieces; everything else is shared. Default: 21.
 */
const TUPLES = {
  'angular-21': {},
  'angular-22': {
    angular: '22.2.6',
    analog: '2.9.7',
    typescript: '6.0.3',
    vite: '8.3.8',
    // Angular 22.1+ links with Babel 8 (22.0.x still uses Babel 7).
    babel: '8.1.2',
    voltui: '1.3.3',
    lumenIcons: '0.3.1',
    cdk: '22.2.7'
  }
};
export const TUPLE = process.env.FORGE_SSR_TUPLE ?? 'angular-21';
if (!(TUPLE in TUPLES)) throw new Error(`unknown FORGE_SSR_TUPLE '${TUPLE}'`);

/** The versions the first-party apps use (the C03 `current` combination plus the SSR pieces). */
export const VERSIONS = {
  ...BASE_VERSIONS(),
  ...TUPLES[TUPLE]
};

function BASE_VERSIONS() {
  return {
    angular: '21.2.27',
    analog: '2.5.2',
    typescript: '5.9.2',
    rxjs: '7.8.2',
    vite: '7.1.4',
    babel: '7.29.0',
    h3: '1.15.0',
    zone: '0.15.1',
    wrangler: '4.91.0',
    voltui: '1.0.1',
    lumenIcons: '0.2.0',
    cdk: '21.2.10',
    // Non-optional peers of `@analogjs/platform` itself (its content pipeline), not of Forge.
    marked: '15.0.12',
    markedGfmHeadingId: '4.1.4',
    markedMangle: '1.1.13'
  };
}

/**
 * pnpm peer exceptions for the Angular 22 tuple only: the WebAssembly fallback of @angular/build's bundler
 * ships `@emnapi` 2.0.0 alphas outside @napi-rs/wasm-runtime's range. Nothing else is relaxed. Empty for Angular 21.
 */
export function peerRules() {
  if (TUPLE !== 'angular-22') return {};
  return {
    peerDependencyRules: {
      allowedVersions: {
        '@napi-rs/wasm-runtime>@emnapi/core': '>=2.0.0-alpha.0 <2.0.0-beta.0',
        '@napi-rs/wasm-runtime>@emnapi/runtime': '>=2.0.0-alpha.0 <2.0.0-beta.0'
      }
    }
  };
}

/** Every Forge package a packed consumer may install. Each fixture depends on the ones it uses. */
export const FORGE_PACKAGES = [
  '@forge-cms/core',
  '@forge-cms/db',
  '@forge-cms/auth',
  '@forge-cms/storage',
  '@forge-cms/s3',
  '@forge-cms/api',
  '@forge-cms/runtime',
  '@forge-cms/cloudflare',
  '@forge-cms/angular',
  '@forge-cms/admin'
];

export const repoRoot = process.cwd();
export const keep = process.env.FORGE_CMS_KEEP_SSR_TMP === '1';

export function run(command, args, cwd, env = {}) {
  console.log(`$ ${[command, ...args].join(' ')}`);
  execFileSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, CI: 'true', ...env }
  });
}

export function fail(message) {
  throw new Error(message);
}

export function write(dir, files) {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), content);
  }
}

/**
 * The tarballs of the given Forge packages (default: all ten SSR/admin-relevant ones) as a name → `file:` map. Under a
 * certification run (`FORGE_CERT_ARTIFACTS`) these are the one hash-checked artifact set; standalone they are packed
 * once into `dir` (scripts/certification/artifacts.mjs — the only place that runs `pnpm pack`).
 */
export function pack(dir, names = FORGE_PACKAGES) {
  return resolveTarballs(dir, names, { log: (line) => console.log(line) });
}

export const ng = (name) => [`@angular/${name}`, VERSIONS.angular];

/** Strict peers, no automatic peer installation (the C03 foundation). */
export const NPMRC = 'strict-peer-dependencies=true\nauto-install-peers=false\n';

/**
 * How a consumer installs Forge. The default is the packed-tarball mode every certification run uses; the explicit
 * real-registry mode (`scripts/registry/`, roadmap L02) passes `{ npmrc, args: [], registryVersion, afterInstall }`.
 */
export const DEFAULT_INSTALL = Object.freeze({ npmrc: NPMRC, args: ['--prefer-offline'] });

/** The `assertCleanConsumer` options an install mode implies. */
export const registryOptions = (install) =>
  install.registryVersion === undefined ? {} : { registryVersion: install.registryVersion };

export const TSCONFIG = {
  compilerOptions: {
    target: 'ES2022',
    module: 'ESNext',
    moduleResolution: 'bundler',
    lib: ['ES2022', 'DOM'],
    strict: true,
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
    skipLibCheck: true,
    isolatedModules: true,
    types: []
  },
  angularCompilerOptions: { strictTemplates: true, strictInjectionParameters: true },
  include: ['src/**/*.ts']
};

/** The Angular + Analog + Vite build tools every SSR consumer needs (none of them are Forge peers). */
export function buildTools() {
  return {
    '@analogjs/platform': VERSIONS.analog,
    '@analogjs/vite-plugin-angular': VERSIONS.analog,
    '@angular/build': VERSIONS.angular,
    '@angular/compiler-cli': VERSIONS.angular,
    '@babel/core': VERSIONS.babel,
    typescript: VERSIONS.typescript,
    vite: VERSIONS.vite,
    // Non-optional peers of `@analogjs/platform` itself (its content pipeline).
    marked: VERSIONS.marked,
    'marked-gfm-heading-id': VERSIONS.markedGfmHeadingId,
    'marked-mangle': VERSIONS.markedMangle,
    // Not Forge peers: the WebAssembly fallback of @angular/build's bundler (see verify-angular-compat).
    '@emnapi/core': '^1.7.1',
    '@emnapi/runtime': '^1.7.1'
  };
}

export function jsFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((file) => /\.m?js$/.test(file))
    .map((file) => join(dir, file));
}

/**
 * A free port below the range the system hands out by itself (32768 and up on Linux). A port from `listen(0)` comes
 * from that range, so between closing the probe and starting the server any outgoing connection, or one of the
 * ports Wrangler opens for itself, could take it: "Address already in use" on main, 2026-12-30.
 */
export async function freePort() {
  for (let attempt = 0; attempt < 50; attempt++) {
    const port = 20000 + Math.floor(Math.random() * 10000);
    const free = await new Promise((resolve) => {
      const probe = createServer();
      probe.once('error', () => resolve(false));
      probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
    });
    if (free) return port;
  }
  throw new Error('No free port found between 20000 and 29999');
}

/** Playwright from a first-party app that already pins it (the packed consumers deliberately have none). */
export async function loadChromium() {
  const require = createRequire(join(repoRoot, 'apps', 'tiny-project', 'package.json'));
  return require('@playwright/test').chromium;
}

/** `@axe-core/playwright`'s AxeBuilder, from the same app that provides Playwright (spec 103). */
export function loadAxeBuilder() {
  const require = createRequire(join(repoRoot, 'apps', 'tiny-project', 'package.json'));
  const axe = require('@axe-core/playwright');
  return axe.default ?? axe.AxeBuilder ?? axe;
}

/** WCAG 2.2 AA (with the A / 2.1 levels it includes) — the tag set of every admin scan. */
export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Scans `page` as it is now; any violation fails with its rule id and selectors. `target-size` is excluded
 * for the same reason as tiny-project's golden path (spec 086): the fixture ships no admin stylesheet, so
 * controls are at browser-default size. It runs unexcluded in apps/demo-aesthetics.
 */
export async function expectAccessible(page, state) {
  const AxeBuilder = loadAxeBuilder();
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .disableRules(['target-size'])
    .analyze();
  if (results.violations.length > 0) {
    const summary = results.violations.map((v) => ({
      rule: v.id,
      impact: v.impact,
      targets: v.nodes.map((node) => node.target.join(' '))
    }));
    fail(`axe violations in ${state}: ${JSON.stringify(summary)}`);
  }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The parsed `ng-state` JSON of a server-rendered page (Angular's own serialization). */
export function transferState(html, label) {
  const match = /<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (!match) return {};
  try {
    return JSON.parse(match[1]);
  } catch (error) {
    fail(`${label}: ng-state is not valid JSON (${error})`);
  }
}

export const forgeEntries = (state) =>
  Object.entries(state).filter(([key]) => key.startsWith('forge:public:'));

// ---------------------------------------------------------------------------------------------------------
// Production browser bundle measurement (spec 089). Opt-in: nothing is written unless FORGE_BUNDLE_REPORT
// names a file, so the certification runs (which only care that the bundle is clean) are unchanged.

const gzipSize = (buffer) => gzipSync(buffer, { level: 9 }).length;
const brotliSize = (buffer) =>
  brotliCompressSync(buffer, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11 } }).length;

/** Script URLs the entry HTML loads eagerly: module scripts and modulepreload links (the initial JS). */
function initialScripts(clientDir) {
  const indexHtml = join(clientDir, 'index.html');
  if (!existsSync(indexHtml)) return [];
  const html = readFileSync(indexHtml, 'utf8');
  const urls = [
    ...html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g),
    ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g),
    ...html.matchAll(/<link[^>]+href="([^"]+)"[^>]+rel="modulepreload"/g)
  ].map((match) => match[1]);
  return [...new Set(urls)].map((url) => join(clientDir, url.replace(/^\//, '')));
}

/**
 * The size of the PRODUCTION browser output in `clientDir`: every JavaScript file, the eagerly loaded
 * subset, the largest chunk, and — for each `markers` entry — the smallest chunk containing that text
 * (a string that survives minification, e.g. a template label).
 */
export function measureClientBundle(clientDir, markers = {}) {
  const files = jsFiles(clientDir).map((file) => {
    const buffer = readFileSync(file);
    return {
      file: file.slice(clientDir.length + 1),
      text: buffer.toString('utf8'),
      bytes: buffer.length,
      gzip: gzipSize(buffer),
      brotli: brotliSize(buffer)
    };
  });
  if (files.length === 0) fail(`no JavaScript in ${clientDir}`);
  const sum = (list, key) => list.reduce((total, entry) => total + entry[key], 0);
  const initialSet = new Set(
    initialScripts(clientDir).map((file) => file.slice(clientDir.length + 1))
  );
  const initial = files.filter((entry) => initialSet.has(entry.file));
  const largest = (list) => list.reduce((a, b) => (b.bytes > a.bytes ? b : a));
  const strip = ({ file, bytes, gzip, brotli }) => ({ file, bytes, gzip, brotli });
  const markerChunks = {};
  for (const [name, text] of Object.entries(markers)) {
    const hits = files.filter((entry) => entry.text.includes(text));
    markerChunks[name] =
      hits.length === 0
        ? null
        : {
            ...strip(hits.reduce((a, b) => (b.bytes < a.bytes ? b : a))),
            initial: hits.some((hit) => initialSet.has(hit.file))
          };
  }
  return {
    jsFiles: files.length,
    totalJs: { bytes: sum(files, 'bytes'), gzip: sum(files, 'gzip'), brotli: sum(files, 'brotli') },
    initialJs: {
      files: initial.length,
      bytes: sum(initial, 'bytes'),
      gzip: sum(initial, 'gzip'),
      brotli: sum(initial, 'brotli')
    },
    largestChunk: strip(largest(files)),
    largestInitialChunk: initial.length > 0 ? strip(largest(initial)) : null,
    markerChunks
  };
}

/** Appends `label`'s measurement to the FORGE_BUNDLE_REPORT file, when one is named. */
export function recordBundle(label, clientDir, markers = {}) {
  const target = process.env.FORGE_BUNDLE_REPORT;
  if (!target) return;
  const report = existsSync(target)
    ? JSON.parse(readFileSync(target, 'utf8'))
    : { schema: 1, consumers: {} };
  report.consumers[label] = measureClientBundle(clientDir, markers);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`  ✓ measured the ${label} production browser bundle → ${target}`);
}
