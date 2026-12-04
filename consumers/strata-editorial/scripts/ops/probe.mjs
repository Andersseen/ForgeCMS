#!/usr/bin/env node
// READ-ONLY health and identity probe for a deployed editorial application. Safe to run daily.
//   node scripts/ops/probe.mjs --url https://editorial.example --authorize https://editorial.example
//
// It sends only GET requests, no cookies, no credentials. It cannot seed, create, change or delete anything,
// and it never touches the synthetic fixture. `--authorize` must repeat the target URL: the operator names the
// deployment they mean (this is a SAFETY check, not authentication). Output is one JSON object on stdout:
// classification "deployed-probe". It is automated traffic: never count it as editors, actions or views.
import { performance } from 'node:perf_hooks';

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const url = flag('url');
if (!url || flag('authorize') !== url) {
  console.error('probe: pass --url <origin> and the same value as --authorize');
  process.exit(2);
}
const origin = new URL(url).origin;
const timed = async (path, init) => {
  const started = performance.now();
  try {
    const response = await fetch(`${origin}${path}`, { redirect: 'manual', ...init });
    const text = await response.text();
    return {
      status: response.status,
      ms: Math.round(performance.now() - started),
      headers: response.headers,
      text
    };
  } catch (error) {
    return {
      status: 0,
      ms: Math.round(performance.now() - started),
      headers: new Headers(),
      text: '',
      error: error.name
    };
  }
};

const health = await timed('/api/health');
const home = await timed('/');
const list = await timed('/api/editorial/posts');
const workspaceApi = await timed('/api/editorial/workspace');
const doc = await timed('/posts/__probe-does-not-exist__');
// Build identity: read from the first PUBLISHED article's document (public, read-only), if any exists yet.
const firstSlug = (() => {
  try {
    const slug = JSON.parse(list.text)?.data?.[0]?.slug;
    return typeof slug === 'string' && /^[a-z0-9-]{1,120}$/.test(slug) ? slug : null;
  } catch {
    return null;
  }
})();
const build = firstSlug
  ? (/data-strata-build="([^"]{1,64})"/.exec((await timed(`/posts/${firstSlug}`)).text)?.[1] ??
    null)
  : null;
const listBody = (() => {
  try {
    return JSON.parse(list.text);
  } catch {
    return null;
  }
})();

const checks = {
  health: health.status === 200,
  homeServed: home.status === 200,
  publishedListEnvelope:
    list.status === 200 &&
    Array.isArray(listBody?.data) &&
    typeof listBody?.meta?.total === 'number',
  publishedListRevalidates: /no-cache|no-store/.test(list.headers.get('cache-control') ?? ''),
  protectedWorkspaceRefusesAnonymous: workspaceApi.status === 401,
  missingDocumentIs404: doc.status === 404,
  correlationHeader: /^[A-Za-z0-9-]{8,64}$/.test(health.headers.get('x-request-id') ?? ''),
  noStackOrPathInErrors: !/at \w+ \(|node_modules|\.mjs:\d+/.test(doc.text + workspaceApi.text)
};
const record = {
  classification: 'deployed-probe',
  at: new Date().toISOString(),
  origin,
  mutated: false,
  buildIdentity: build,
  latencyMs: { health: health.ms, home: home.ms, list: list.ms },
  checks,
  ok: Object.values(checks).every(Boolean)
};
console.log(JSON.stringify(record, null, 2));
process.exit(record.ok ? 0 : 1);
