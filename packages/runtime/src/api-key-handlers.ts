import type { ApiContext } from '@forge-cms/api';
import { getLogger } from '@forge-cms/core';
import type { ApiKey, AuthUser, CreateApiKeyInput, CreateApiKeyResult } from '@forge-cms/auth';
import { ForgeAuthError } from '@forge-cms/auth';
import { assertCsrfSafe } from './csrf.js';
import { readBoundedJsonObject, resolveMaxBodyBytes } from './body.js';
import { isForgeError, toApiErrorBody } from './errors.js';

/**
 * The machine-key records the management handlers operate on. `ApiKeyAuthAdapter` implements it as is;
 * the handlers add no cryptography, hashing, storage or scope semantics of their own (spec 116).
 */
export interface ApiKeyManager {
  createApiKey(input: CreateApiKeyInput): Promise<CreateApiKeyResult>;
  listApiKeys(): Promise<ApiKey[]>;
  getApiKey(id: string): Promise<ApiKey | null>;
  revokeApiKey(id: string): Promise<void>;
  deleteApiKey(id: string): Promise<void>;
}

/**
 * The *human* administrator gate. Pass the adapter that authenticates signed-in people (the users
 * adapter) — never a composite that also accepts machine keys. A machine principal is refused even if
 * the supplied gate would let it through.
 */
export interface ApiKeyAdminGate {
  requireRole(request: Request, role: 'admin'): Promise<AuthUser>;
}

/**
 * Explicit opt-in for the API-key management routes. Nothing here is discovered from the runtime's auth
 * adapter: a `CompositeAuthAdapter` deliberately does not expose its children's management methods.
 */
export interface ApiKeyManagementConfig {
  /** The key store, normally the same `ApiKeyAuthAdapter` instance that authenticates machine requests. */
  keys: ApiKeyManager;
  /** Authenticates the human administrator (the users adapter). */
  admin: ApiKeyAdminGate;
  /**
   * The scopes an administrator may grant. Only values the host's access rules actually check belong
   * here (e.g. via `hasScope`) — a scope no rule reads restricts nothing. Creation rejects any other value.
   */
  scopes: readonly string[];
  /** Also expose `DELETE /auth/api-keys/:id`. Default `false`: revoke, which keeps the audit record. */
  allowDelete?: boolean;
}

export interface ApiKeyHandlerOptions {
  config: ApiKeyManagementConfig;
  /** The largest accepted JSON body in bytes (default 8 KiB). */
  maxBodyBytes?: number;
}

/** Longest accepted key name, in characters. */
export const API_KEY_NAME_MAX_LENGTH = 100;

const NO_STORE = { 'cache-control': 'no-store' } as const;

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...NO_STORE }
  });
}

function fail(code: string, message: string, status: number): Response {
  return json({ error: { code, message } }, status);
}

/** Whitelist projection: only these fields ever leave the server, whatever the adapter record holds. */
function safeKey(key: ApiKey): Omit<ApiKey, 'metadata'> {
  return {
    id: key.id,
    name: key.name,
    prefix: key.prefix,
    scopes: [...key.scopes],
    createdAt: key.createdAt,
    ...(key.expiresAt !== undefined && { expiresAt: key.expiresAt }),
    ...(key.revokedAt !== undefined && { revokedAt: key.revokedAt }),
    ...(key.lastUsedAt !== undefined && { lastUsedAt: key.lastUsedAt })
  };
}

async function guard(
  context: ApiContext<unknown>,
  options: ApiKeyHandlerOptions
): Promise<ApiKeyManagementConfig | Response> {
  const { config } = options;
  try {
    assertCsrfSafe(context.request);
    const user = await config.admin.requireRole(context.request, 'admin');
    // Possession of a machine key never grants management access, whatever gate was wired.
    if (user.role !== 'admin') throw new ForgeAuthError('Forbidden', 'forbidden');
  } catch (err) {
    if (isForgeError(err)) return json(toApiErrorBody(err), err.status);
    if (err instanceof ForgeAuthError) {
      return err.code === 'forbidden'
        ? fail('FORBIDDEN', 'Forbidden', 403)
        : fail('UNAUTHORIZED', 'Unauthorized', 401);
    }
    getLogger().error('Unexpected error authorising an API-key request', {
      error: err instanceof Error ? err.name : typeof err
    });
    return fail('UNAUTHORIZED', 'Unauthorized', 401);
  }
  return config;
}

function unexpected(err: unknown, operation: string): Response {
  if (isForgeError(err)) return json(toApiErrorBody(err), err.status);
  // Metadata only: an adapter or driver message could quote request data.
  getLogger().error('Unexpected error in API-key handler', {
    operation,
    error: err instanceof Error ? err.name : typeof err
  });
  return fail('INTERNAL_ERROR', 'An unexpected error occurred', 500);
}

interface ValidatedCreate {
  name: string;
  scopes: string[];
  expiresAt?: string;
}

const CREATE_FIELDS = new Set(['name', 'scopes', 'expiresAt']);

function validateCreate(
  body: Record<string, unknown>,
  allowedScopes: readonly string[]
): ValidatedCreate | Response {
  // No mass assignment: `metadata`, `secret`, `id`, `revokedAt`, … are never accepted.
  for (const key of Object.keys(body)) {
    if (!CREATE_FIELDS.has(key)) return fail('INVALID_INPUT', `Unknown field '${key}'`, 400);
  }
  const name = body['name'];
  if (typeof name !== 'string' || name.trim() === '' || name.length > API_KEY_NAME_MAX_LENGTH) {
    return fail('INVALID_INPUT', 'Invalid name', 400);
  }

  const rawScopes = body['scopes'];
  const scopes: string[] = [];
  if (rawScopes !== undefined) {
    if (!Array.isArray(rawScopes)) return fail('INVALID_INPUT', 'Invalid scopes', 400);
    for (const scope of rawScopes) {
      if (typeof scope !== 'string' || !allowedScopes.includes(scope)) {
        return fail('INVALID_INPUT', 'Unsupported scope', 400);
      }
      if (!scopes.includes(scope)) scopes.push(scope);
    }
  }

  const expiresAt = body['expiresAt'];
  if (expiresAt !== undefined) {
    if (typeof expiresAt !== 'string' || expiresAt.length > 40) {
      return fail('INVALID_INPUT', 'Invalid expiresAt', 400);
    }
    const parsed = new Date(expiresAt);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      return fail('INVALID_INPUT', 'expiresAt must be a future date', 400);
    }
  }
  return {
    name: name.trim(),
    scopes,
    ...(typeof expiresAt === 'string' && { expiresAt: new Date(expiresAt).toISOString() })
  };
}

/**
 * `GET` → `{ data: ApiKey[], meta: { scopes, canDelete } }`. Safe metadata only — never a hash or secret.
 * `meta.scopes` is the host's approved vocabulary, so the admin offers exactly what creation accepts.
 */
export async function handleListApiKeys(
  context: ApiContext<unknown>,
  options: ApiKeyHandlerOptions
): Promise<Response> {
  const config = await guard(context, options);
  if (config instanceof Response) return config;
  try {
    const keys = await config.keys.listApiKeys();
    keys.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return json(
      {
        data: keys.map(safeKey),
        meta: { scopes: [...config.scopes], canDelete: config.allowDelete === true }
      },
      200
    );
  } catch (err) {
    return unexpected(err, 'api-keys-list');
  }
}

/** `GET :id` → `{ data: ApiKey }`; `404` for an unknown id. */
export async function handleGetApiKey(
  context: ApiContext<unknown>,
  options: ApiKeyHandlerOptions
): Promise<Response> {
  const id = context.params?.['id'];
  const config = await guard(context, options);
  if (config instanceof Response) return config;
  if (!id) return fail('INVALID_INPUT', 'Missing key id', 400);
  try {
    const key = await config.keys.getApiKey(id);
    return key ? json({ data: safeKey(key) }, 200) : fail('NOT_FOUND', 'API key not found', 404);
  } catch (err) {
    return unexpected(err, 'api-keys-get');
  }
}

/**
 * `POST` `{ name, scopes?, expiresAt? }` → `201 { data: { apiKey, secret } }`. This is the only response
 * that ever carries the plaintext key, and it is marked `no-store`.
 */
export async function handleCreateApiKey(
  context: ApiContext<unknown>,
  options: ApiKeyHandlerOptions
): Promise<Response> {
  const config = await guard(context, options);
  if (config instanceof Response) return config;
  try {
    const body = await readBoundedJsonObject(context.request, {
      maxBytes: resolveMaxBodyBytes(options.maxBodyBytes)
    });
    const input = validateCreate(body, config.scopes);
    if (input instanceof Response) return input;
    const result = await config.keys.createApiKey(input);
    return json({ data: { apiKey: safeKey(result.apiKey), secret: result.secret } }, 201);
  } catch (err) {
    return unexpected(err, 'api-keys-create');
  }
}

/**
 * `POST :id/revoke` → `{ data: ApiKey }`. Idempotent: revoking a revoked key keeps its original
 * `revokedAt`. Revocation is immediate for machine authentication.
 */
export async function handleRevokeApiKey(
  context: ApiContext<unknown>,
  options: ApiKeyHandlerOptions
): Promise<Response> {
  const id = context.params?.['id'];
  const config = await guard(context, options);
  if (config instanceof Response) return config;
  if (!id) return fail('INVALID_INPUT', 'Missing key id', 400);
  try {
    // Checked first: the adapter throws a plain Error for a missing id, which must be a 404, not a 500.
    if ((await config.keys.getApiKey(id)) === null) {
      return fail('NOT_FOUND', 'API key not found', 404);
    }
    await config.keys.revokeApiKey(id);
    const key = await config.keys.getApiKey(id);
    return key ? json({ data: safeKey(key) }, 200) : fail('NOT_FOUND', 'API key not found', 404);
  } catch (err) {
    return unexpected(err, 'api-keys-revoke');
  }
}

/** `DELETE :id` → `204`. Only routed when `allowDelete` is set. */
export async function handleDeleteApiKey(
  context: ApiContext<unknown>,
  options: ApiKeyHandlerOptions
): Promise<Response> {
  const id = context.params?.['id'];
  const config = await guard(context, options);
  if (config instanceof Response) return config;
  if (config.allowDelete !== true) return fail('NOT_FOUND', 'Not found', 404);
  if (!id) return fail('INVALID_INPUT', 'Missing key id', 400);
  try {
    await config.keys.deleteApiKey(id);
    return new Response(null, { status: 204 });
  } catch (err) {
    return unexpected(err, 'api-keys-delete');
  }
}
