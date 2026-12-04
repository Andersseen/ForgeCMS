import { createError, getRouterParam } from 'h3';
import type { H3Event } from 'h3';
import type { ApiContext } from '@forge-cms/api';
import type { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { assertCsrfSafe, CsrfError, isForgeError, readBoundedJsonObject } from '@forge-cms/runtime';

import { envOf, runtimeFor, trustedRequestUrl, webRequest } from './session';

/** Content bodies are text documents; the bound keeps an anonymous caller from making a route buffer megabytes. */
export const MAX_CONTENT_BODY_BYTES = 1024 * 1024;

/** A route parameter, percent-decoded as ONE path segment (the Angular client encodes ids with encodeURIComponent). */
export function routeParam(event: H3Event, name: string): string {
  const raw = getRouterParam(event, name);
  if (raw === undefined) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * The `ApiContext` for ForgeCMS's published CRUD handlers (`handleList` … `handleDelete`). The URL is built from
 * the TRUSTED public origin (never Host / X-Forwarded-*), so the handlers' own CSRF check compares `Origin` with
 * `EDITORIAL_PUBLIC_ORIGIN`. Every handler runs the Local API with `overrideAccess: false` and the resolved user:
 * there is no generic privileged endpoint here. `null` = body over the bound (the route answers 413).
 */
export async function contentContext(
  event: H3Event,
  params: Record<string, string>
): Promise<ApiContext | null> {
  const request = await webRequest(event, MAX_CONTENT_BODY_BYTES);
  return request ? { request, params, env: envOf(event) } : null;
}

export const tooLarge = () =>
  new Response(
    JSON.stringify({ error: { code: 'payload_too_large', message: 'Payload too large' } }),
    {
      status: 413,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
    }
  );

/** A headers-only request carrying the trusted URL: authentication runs before any body is buffered. */
function authRequest(event: H3Event): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(event.node?.req?.headers ?? {})) {
    if (typeof value === 'string') headers.set(name, value);
  }
  return new Request(trustedRequestUrl(event), { method: event.method, headers });
}

/** Resolves the auth adapter and asserts an ADMIN caller, with the CSRF check first (users administration). */
export async function requireAdminAuth(event: H3Event): Promise<UsersCollectionAuthAdapter> {
  const runtime = await runtimeFor(event);
  const auth = runtime.adapters.auth as UsersCollectionAuthAdapter;
  const request = authRequest(event);
  try {
    assertCsrfSafe(request);
    await auth.requireRole(request, 'admin');
  } catch (error) {
    if (error instanceof CsrfError) {
      throw createError({ statusCode: 403, statusMessage: 'Cross-site request rejected' });
    }
    const forbidden = error instanceof Error && error.message === 'Forbidden';
    throw createError({
      statusCode: forbidden ? 403 : 401,
      statusMessage: forbidden ? 'Forbidden' : 'Unauthorized'
    });
  }
  return auth;
}

/** A bounded JSON object body for the users routes (same 8 KiB bound as login). */
export async function readUserBody(event: H3Event): Promise<Record<string, unknown>> {
  const request = await webRequest(event);
  if (!request) throw createError({ statusCode: 413, statusMessage: 'Payload too large' });
  try {
    return await readBoundedJsonObject(request);
  } catch (error) {
    if (isForgeError(error))
      throw createError({ statusCode: error.status, statusMessage: error.message });
    throw error;
  }
}

export function optionalString(body: Record<string, unknown>, key: string): string | undefined {
  const value = body[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string')
    throw createError({ statusCode: 400, statusMessage: `Invalid ${key}` });
  return value;
}

const ROLES = ['admin', 'editor', 'viewer'] as const;

export function optionalRole(body: Record<string, unknown>): (typeof ROLES)[number] | undefined {
  const role = body['role'];
  if (role === undefined) return undefined;
  const known = ROLES.find((candidate) => candidate === role);
  if (!known) throw createError({ statusCode: 400, statusMessage: 'Invalid role' });
  return known;
}
