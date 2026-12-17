/**
 * `@forge-cms/runtime/h3` — the H3 / Nitro / Analog adapter (spec 113). Server-only and optional: `h3`
 * is an optional peer dependency and nothing in the package's main entry imports this file.
 *
 * One catch-all route replaces the handwritten per-endpoint files:
 *
 * ```ts
 * // src/server/routes/api/[...forge].ts
 * export default createForgeHandler({ getRuntime: (env) => getRuntime(env) });
 * ```
 */
import type { H3Event } from 'h3';
import { defineEventHandler, getRequestHeaders, getRequestURL, toWebRequest } from 'h3';
import { createForgeRouter, type ForgeRouterOptions } from './router.js';

export type { ForgeRouterOptions, ForgeRouterRoutes } from './router.js';

export interface ForgeH3Options<TEnv = unknown> extends Omit<
  ForgeRouterOptions<TEnv>,
  'getRuntime'
> {
  /**
   * Resolves the runtime for this request from the platform env. Per request, so a failed init can
   * retry and a module-level cache stays the host's explicit choice. `event` is the H3 event.
   */
  getRuntime: ForgeRouterOptions<TEnv>['getRuntime'];
  /**
   * Where the platform bindings live. Default: `event.context.cloudflare?.env` (Nitro `cloudflare-module`
   * and Cloudflare Pages). Return `undefined` on Node.
   */
  resolveEnv?: (event: H3Event) => TEnv;
}

/**
 * Builds the web `Request` for the event. Forge's bounded body reader may cancel an oversized body; h3
 * 1.15's Node adapter builds a stream without a `cancel` handler, which makes the next `data`/`end`
 * event throw an uncaught `Controller is already closed`. On Node this stream accepts cancellation
 * and discards the rest (pull-based, so unread bytes are never buffered); elsewhere it is `toWebRequest`.
 */
export function toForgeRequest(event: H3Event): Request {
  const req = event.node?.req;
  if (
    event.method === 'GET' ||
    event.method === 'HEAD' ||
    event.web?.request !== undefined ||
    req === undefined ||
    '__unenv__' in req
  ) {
    return toWebRequest(event);
  }

  let cancelled = false;
  req.pause();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      req.on('data', (chunk: Uint8Array) => {
        if (cancelled) return;
        controller.enqueue(chunk);
        if ((controller.desiredSize ?? 0) <= 0) req.pause();
      });
      req.on('end', () => {
        if (!cancelled) controller.close();
      });
      req.on('error', (err: unknown) => {
        if (!cancelled) controller.error(err);
      });
    },
    pull() {
      req.resume();
    },
    cancel() {
      cancelled = true;
      req.resume();
    }
  });
  const headers = new Headers();
  for (const [key, value] of Object.entries(getRequestHeaders(event))) {
    if (value !== undefined) headers.set(key, value);
  }
  return new Request(getRequestURL(event), {
    method: event.method,
    headers,
    body,
    duplex: 'half'
  } as RequestInit);
}

/**
 * The Cloudflare bindings (`env`) for an H3 event, wherever Nitro left them (spec 114).
 *
 * - An API route (`/api/**`) carries them on `event.context.cloudflare.env`.
 * - An *internal* Analog page-server load (`price.server.ts` `load({ event })`, run during SSR) executes on
 *   a context with no `cloudflare` key at all — verified on a brand-new workerd isolate — but the
 *   `cloudflare-module` entry leaves the same bindings on `globalThis.__env__` for the request.
 *
 * The global is consulted only when the context has none, and only if it is a non-null object. It is the one
 * binding set of this Worker deployment (never request input, never another tenant's), so concurrent
 * requests see the same value. There is deliberately no `process.env` fallback: a Worker without its
 * binding must fail, not silently run on something else. Returns `undefined` on Node.
 */
export function resolveCloudflareEnv<TEnv = unknown>(event: H3Event): TEnv | undefined {
  const fromContext = event.context.cloudflare?.env;
  if (fromContext !== undefined) return fromContext as TEnv;
  const shared = (globalThis as { __env__?: unknown }).__env__;
  return typeof shared === 'object' && shared !== null ? (shared as TEnv) : undefined;
}

function platformWaitUntil(event: H3Event): ((promise: Promise<unknown>) => void) | undefined {
  const fromEvent = (event as { waitUntil?: (promise: Promise<unknown>) => void }).waitUntil;
  if (typeof fromEvent === 'function') return fromEvent.bind(event);
  const cf = event.context.cloudflare as
    | { context?: { waitUntil?: (promise: Promise<unknown>) => void } }
    | undefined;
  const fromCloudflare = cf?.context?.waitUntil;
  return typeof fromCloudflare === 'function' ? fromCloudflare.bind(cf?.context) : undefined;
}

/**
 * An H3 event handler serving Forge's HTTP API from one catch-all route. Privileged groups
 * (`routes.users`, `routes.bootstrap`, `routes.signup`, `routes.loginCode`) are off unless enabled.
 * Responses — including every `Set-Cookie` — are returned as the handlers built them.
 */
export function createForgeHandler<TEnv = unknown>(options: ForgeH3Options<TEnv>) {
  const { resolveEnv, ...routerOptions } = options;
  const route = createForgeRouter<TEnv>(routerOptions);
  return defineEventHandler(async (event) => {
    const env = (resolveEnv ? resolveEnv(event) : event.context.cloudflare?.env) as TEnv;
    const waitUntil = platformWaitUntil(event);
    return route({
      request: toForgeRequest(event),
      env,
      source: event,
      ...(waitUntil !== undefined && { waitUntil })
    });
  });
}
