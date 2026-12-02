import type { H3Event } from 'h3';
import { getRequestHeaders, readRawBody } from 'h3';

import { getEditorialRuntime, nodeEnv } from '../../app/cms/runtime';
import type { EditorialEnv } from '../../app/cms/runtime';
import { configuredPublicOrigin, UNTRUSTED_ORIGIN } from './public-origin';

/** Login bodies are tiny; anything larger is refused before it is buffered (ForgeCMS spec 069 bound). */
export const MAX_AUTH_BODY_BYTES = 8 * 1024;

export function envOf(event: H3Event): EditorialEnv {
  const cloudflare = event.context['cloudflare'] as { env?: EditorialEnv } | undefined;
  return cloudflare?.env ?? nodeEnv();
}

export const runtimeFor = (event: H3Event) => getEditorialRuntime(envOf(event));

/**
 * `Secure` cookies follow the TRUSTED public origin's scheme, never `X-Forwarded-Proto`. An https public
 * origin therefore always yields `Secure` cookies, even if a proxy forgets to forward the scheme.
 */
export const secureCookies = (_event: H3Event) =>
  configuredPublicOrigin()?.startsWith('https:') === true;

/**
 * The request URL ForgeCMS's CSRF policy compares `Origin` with: the trusted public origin plus the actual
 * routed path and query. Without a configured origin it is a placeholder no browser can match, so
 * cookie-authenticated mutations fail closed (never `Host`, never `X-Forwarded-*`).
 */
export function trustedRequestUrl(event: H3Event): URL {
  const target = new URL(event.path ?? '/', 'http://placeholder.invalid');
  return new URL(
    `${target.pathname}${target.search}`,
    configuredPublicOrigin() ?? UNTRUSTED_ORIGIN
  );
}

function headersOf(event: H3Event): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(getRequestHeaders(event))) {
    if (typeof value === 'string') headers.set(name, value);
  }
  return headers;
}

/** A Web Request for ForgeCMS's handlers. Bodies over the bound answer `null` (the route returns 413). */
export async function webRequest(
  event: H3Event,
  maxBytes: number = MAX_AUTH_BODY_BYTES
): Promise<Request | null> {
  const headers = headersOf(event);
  const url = trustedRequestUrl(event);
  if (event.method === 'GET' || event.method === 'HEAD') {
    return new Request(url, { method: event.method, headers });
  }
  const declared = Number(headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  const raw = await readRawBody(event, false);
  const body = raw ? new Uint8Array(raw) : new Uint8Array();
  if (body.byteLength > maxBytes) return null;
  return new Request(url, { method: event.method, headers, body });
}

export const payloadTooLarge = () =>
  new Response(JSON.stringify({ error: 'Payload too large' }), {
    status: 413,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
