import type { ApiContext } from '@forge-cms/api';
import { getLogger } from '@forge-cms/core';
import type { AuthUser, CreateUserInput } from '@forge-cms/auth';
import { ForgeAuthError, UserMutationError } from '@forge-cms/auth';
import type { AnyForgeCmsRuntime } from './runtime.js';
import { assertCsrfSafe } from './csrf.js';
import { readBoundedJsonObject, resolveMaxBodyBytes } from './body.js';
import { authFailureResponse } from './auth-handlers.js';
import { isForgeError, toApiErrorBody } from './errors.js';

/**
 * The user-management surface of an auth adapter (`UsersCollectionAuthAdapter` implements it). The
 * handlers below are a thin transport over these methods — role rules, last-admin protection, hashing,
 * email normalisation and session revocation all stay in the adapter (spec 113).
 */
export interface UserAdminAuth {
  requireRole(request: Request, role: 'admin'): Promise<AuthUser>;
  listUsers(): Promise<AuthUser[]>;
  createUser(
    input: CreateUserInput
  ): Promise<
    { ok: true; user: AuthUser } | { ok: false; reason: Parameters<typeof authFailureResponse>[0] }
  >;
  updateUser(id: string, input: Partial<CreateUserInput>): Promise<AuthUser | null>;
  deleteUser(id: string): Promise<void>;
}

export interface UsersHandlerOptions<TEnv = unknown> {
  runtime: AnyForgeCmsRuntime<TEnv>;
  /** The largest accepted JSON body in bytes (default 8 KiB, same bound as login). */
  maxBodyBytes?: number;
}

const ROLES = ['admin', 'editor', 'viewer'] as const;

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

function fail(code: string, message: string, status: number): Response {
  return json({ error: { code, message } }, status);
}

function isUserAdmin(auth: unknown): auth is UserAdminAuth {
  const candidate = auth as Partial<UserAdminAuth> | null;
  return (
    typeof candidate?.requireRole === 'function' &&
    typeof candidate.listUsers === 'function' &&
    typeof candidate.createUser === 'function' &&
    typeof candidate.updateUser === 'function' &&
    typeof candidate.deleteUser === 'function'
  );
}

/** Origin check, then an admin-only gate. Returns the adapter, or the response to send. */
async function guard<TEnv>(
  context: ApiContext<TEnv>,
  options: UsersHandlerOptions<TEnv>
): Promise<UserAdminAuth | Response> {
  const auth = options.runtime.adapters.auth;
  if (!isUserAdmin(auth)) {
    return fail(
      'NOT_FOUND',
      'User management is not supported by the configured auth adapter',
      404
    );
  }
  try {
    assertCsrfSafe(context.request);
    await auth.requireRole(context.request, 'admin');
  } catch (err) {
    if (isForgeError(err)) return json(toApiErrorBody(err), err.status);
    if (err instanceof ForgeAuthError) {
      return err.code === 'forbidden'
        ? fail('FORBIDDEN', 'Forbidden', 403)
        : fail('UNAUTHORIZED', 'Unauthorized', 401);
    }
    // Any other failure here is a broken session lookup: treat the caller as unauthenticated, log metadata only.
    getLogger().error('Unexpected error authorising a users request', {
      error: err instanceof Error ? err.name : typeof err
    });
    return fail('UNAUTHORIZED', 'Unauthorized', 401);
  }
  return auth;
}

function mutationResponse(err: unknown, operation: string): Response {
  if (err instanceof UserMutationError) {
    const conflict = err.reason === 'last-admin' || err.reason === 'referenced';
    return conflict ? fail('CONFLICT', err.message, 409) : fail('INVALID_INPUT', err.message, 400);
  }
  if (isForgeError(err)) return json(toApiErrorBody(err), err.status);
  getLogger().error('Unexpected error in users handler', {
    operation,
    error: err instanceof Error ? err.name : typeof err
  });
  return fail('INTERNAL_ERROR', 'An unexpected error occurred', 500);
}

function optionalString(body: Record<string, unknown>, key: string): string | undefined | Response {
  const value = body[key];
  if (value === undefined) return undefined;
  return typeof value === 'string' ? value : fail('INVALID_INPUT', `Invalid ${key}`, 400);
}

function optionalRole(
  body: Record<string, unknown>
): (typeof ROLES)[number] | undefined | Response {
  const role = body['role'];
  if (role === undefined) return undefined;
  return ROLES.find((known) => known === role) ?? fail('INVALID_INPUT', 'Invalid role', 400);
}

async function readInput(
  context: ApiContext<unknown>,
  maxBodyBytes: number | undefined
): Promise<Partial<CreateUserInput> | Response> {
  const body = await readBoundedJsonObject(context.request, {
    maxBytes: resolveMaxBodyBytes(maxBodyBytes)
  });
  const email = optionalString(body, 'email');
  const password = optionalString(body, 'password');
  const name = optionalString(body, 'name');
  const role = optionalRole(body);
  for (const part of [email, password, name, role]) if (part instanceof Response) return part;
  return {
    ...(typeof email === 'string' && { email }),
    ...(typeof password === 'string' && { password }),
    ...(typeof name === 'string' && { name }),
    ...(typeof role === 'string' && { role })
  };
}

/** `GET` → `{ data: users }` (no password hashes). Admin only. */
export async function handleListUsers<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: UsersHandlerOptions<TEnv>
): Promise<Response> {
  const auth = await guard(context, options);
  if (auth instanceof Response) return auth;
  try {
    return json({ data: await auth.listUsers() }, 200);
  } catch (err) {
    return mutationResponse(err, 'users-list');
  }
}

/** `POST` `{ email, password, name?, role? }` → `201 { data: user }`. Role defaults to `viewer`. Admin only. */
export async function handleCreateUser<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: UsersHandlerOptions<TEnv>
): Promise<Response> {
  const auth = await guard(context, options);
  if (auth instanceof Response) return auth;
  try {
    const input = await readInput(context, options.maxBodyBytes);
    if (input instanceof Response) return input;
    if (!input.email || !input.password)
      return fail('INVALID_INPUT', 'Missing email or password', 400);
    const result = await auth.createUser({
      email: input.email,
      password: input.password,
      ...(input.name !== undefined && { name: input.name }),
      role: input.role ?? 'viewer'
    });
    if (!result.ok) return authFailureResponse(result.reason);
    return json({ data: result.user }, 201);
  } catch (err) {
    return mutationResponse(err, 'users-create');
  }
}

/** `PUT` `{ email?, password?, name?, role? }` → `{ data: user }`; `404` for an unknown id. Admin only. */
export async function handleUpdateUser<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: UsersHandlerOptions<TEnv>
): Promise<Response> {
  const id = context.params?.['id'];
  const auth = await guard(context, options);
  if (auth instanceof Response) return auth;
  if (!id) return fail('INVALID_INPUT', 'Missing user id', 400);
  try {
    const input = await readInput(context, options.maxBodyBytes);
    if (input instanceof Response) return input;
    const updated = await auth.updateUser(id, input);
    return updated ? json({ data: updated }, 200) : fail('NOT_FOUND', 'User not found', 404);
  } catch (err) {
    return mutationResponse(err, 'users-update');
  }
}

/** `DELETE` → `204`. `409` for the last admin or a user content still references. Admin only. */
export async function handleDeleteUser<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: UsersHandlerOptions<TEnv>
): Promise<Response> {
  const id = context.params?.['id'];
  const auth = await guard(context, options);
  if (auth instanceof Response) return auth;
  if (!id) return fail('INVALID_INPUT', 'Missing user id', 400);
  try {
    await auth.deleteUser(id);
    return new Response(null, { status: 204 });
  } catch (err) {
    return mutationResponse(err, 'users-delete');
  }
}
