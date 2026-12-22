import type { ApiContext } from '@forge-cms/api';
import { getLogger } from '@forge-cms/core';
import type { AuthFailureReason } from '@forge-cms/auth';
import { ForgeAuthError, buildLogoutCookie, buildSessionCookie } from '@forge-cms/auth';
import type { AnyForgeCmsRuntime } from './runtime.js';
import { assertCsrfSafe } from './csrf.js';
import { readBoundedJsonObject, resolveMaxBodyBytes } from './body.js';
import { RateLimitedError, isForgeError, toApiErrorBody } from './errors.js';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

function errorResponse(code: string, message: string, status: number): Response {
  return jsonResponse({ error: { code, message } }, status);
}

type AuthOperation =
  | 'login'
  | 'signup'
  | 'logout'
  | 'me'
  | 'login-code-request'
  | 'login-code-verify'
  | 'bootstrap-admin';

/**
 * Expected failures (typed `ForgeError`s: bad JSON, 413, 429, CSRF, …) are responses, never log lines.
 * An unexpected one is logged as metadata only — the operation and the error's class name — because an
 * adapter's, driver's or host throttle's error message can quote whatever it was handed: a password,
 * a token, a cookie, the request body (spec 069).
 */
function toErrorResponse(err: unknown, operation: AuthOperation): Response {
  if (isForgeError(err)) {
    const response = jsonResponse(toApiErrorBody(err), err.status);
    if (err instanceof RateLimitedError && err.retryAfterSeconds !== undefined) {
      response.headers.set('retry-after', String(err.retryAfterSeconds));
    }
    return response;
  }
  getLogger().error('Unexpected error in auth handler', {
    operation,
    error: err instanceof Error ? err.name : typeof err
  });
  return errorResponse('INTERNAL_ERROR', 'An unexpected error occurred', 500);
}

/**
 * Reason → HTTP response. Never leaks adapter/DB internals — see spec 053's error-mapping table.
 * Exported so a host route calling `auth.login`/`auth.createUser`/`auth.signup` directly (rather than
 * through `handleLogin`/`handleSignup`) maps the same `AuthActionResult` failure reasons the same way,
 * instead of re-implementing (and risking drifting from) this switch.
 */
export function authFailureResponse(reason: AuthFailureReason): Response {
  switch (reason) {
    case 'invalid-credentials':
      return errorResponse('UNAUTHORIZED', 'Invalid email or password', 401);
    case 'invalid-email':
      return errorResponse('INVALID_INPUT', 'Invalid email address', 400);
    case 'weak-password':
      return errorResponse('INVALID_INPUT', 'Password does not meet requirements', 400);
    case 'email-in-use':
      return errorResponse('UNIQUE_CONSTRAINT', 'Email is already in use', 409);
    case 'invalid-name':
      return errorResponse('INVALID_INPUT', 'Invalid name', 400);
    case 'invalid-code':
      return errorResponse('UNAUTHORIZED', 'Invalid or expired code', 401);
  }
}

/** One login, signup or login-code attempt, as handed to the host's {@link AuthAttemptThrottle} (spec 069). */
export interface AuthAttempt {
  action: 'login' | 'signup' | 'login-code-request' | 'login-code-verify' | 'bootstrap-admin';
  /**
   * The submitted email, trimmed and lower-cased — the same canonical form the users adapter looks up.
   * It is what was *submitted*: it says nothing about whether such an account exists.
   */
  identifier: string;
  /** The original request, for host policy (a client address, a tenant header, …). Its body is consumed. */
  request: Request;
}

export type AuthAttemptDecision =
  | { allowed: true }
  | {
      allowed: false;
      /** Seconds until a retry may succeed. Emitted as `Retry-After` when a finite number > 0. */
      retryAfterSeconds?: number;
    };

/**
 * A host-provided limiter for login/signup (spec 069). Forge calls it exactly once per well-formed
 * attempt — after the bounded body is parsed and before any credential lookup or password hashing —
 * with the same arguments whether or not the account exists. Forge keeps no counters: the host decides
 * the key(s) (identifier, client, tenant, a combination) and where the state lives (a Cloudflare Rate
 * Limiting binding, a proxy, an external service). A rejection is `429 RATE_LIMITED`; a throw or any
 * result other than `{ allowed: true | false }` fails closed as `500`.
 */
export type AuthAttemptThrottle = (
  attempt: AuthAttempt
) => AuthAttemptDecision | Promise<AuthAttemptDecision>;

export interface AuthHandlerOptions<TEnv = unknown> {
  runtime: AnyForgeCmsRuntime<TEnv>;
  /** Omit the cookie's `Secure` attribute — only for local `http://` development. Defaults to `true`. */
  cookie?: { secure?: boolean };
  /**
   * Login/signup only: the host's attempt limiter. Omitted, nothing is throttled (unchanged behaviour).
   * Ignored by `handleLogout`/`handleMe`.
   */
  throttle?: AuthAttemptThrottle;
  /**
   * Login/signup only: the largest accepted JSON body, in bytes. Defaults to
   * `DEFAULT_AUTH_MAX_BODY_BYTES` (8 KiB); raise it only with `passwordPolicy.maxLength`. An integer
   * from 1 to 1 MiB; anything else makes the handler throw (a configuration error, not a response).
   */
  maxBodyBytes?: number;
  /**
   * Login-code request only (spec 112): runs the email send in the background — Cloudflare `ctx.waitUntil`,
   * Nitro `event.waitUntil` — so a known and an unknown address take the same time to answer. Without it
   * the send is awaited.
   */
  waitUntil?: (promise: Promise<unknown>) => void;
}

/** `Retry-After` must be a positive whole number of seconds; clamp absurd values to one day. */
const MAX_RETRY_AFTER_SECONDS = 24 * 60 * 60;

async function enforceThrottle(
  throttle: AuthAttemptThrottle | undefined,
  attempt: AuthAttempt
): Promise<void> {
  if (!throttle) return;
  const decision = (await throttle(attempt)) as Partial<AuthAttemptDecision> | null | undefined;
  if (decision?.allowed === true) return;
  if (decision?.allowed !== false) {
    throw new Error('The auth throttle returned neither { allowed: true } nor { allowed: false }');
  }
  const retry = 'retryAfterSeconds' in decision ? decision.retryAfterSeconds : undefined;
  const retryAfter =
    typeof retry === 'number' && Number.isFinite(retry) && retry > 0
      ? Math.min(Math.ceil(retry), MAX_RETRY_AFTER_SECONDS)
      : undefined;
  throw new RateLimitedError(retryAfter);
}

/** The canonical identifier handed to the throttle — the users adapter's own email normalisation. */
function canonicalIdentifier(email: string): string {
  return email.trim().toLowerCase();
}

export interface SignupHandlerOptions<TEnv = unknown> extends AuthHandlerOptions<TEnv> {
  /** Public signup is opt-in — no implicit default-on. */
  enabled: boolean;
  /**
   * Keep signup closed (`404`) until the installation has a user (spec 120). The first user of an empty
   * installation is its administrator, so set this wherever `handleBootstrapAdmin` guards that step with a
   * secret; `createForgeRouter` does. Needs an adapter with `hasUsers` (`UsersCollectionAuthAdapter`).
   */
  requireInitialized?: boolean;
}

/**
 * `POST` `{ email, password }` → `{ data: { user, token } }` (unchanged shape — Bearer-compatible)
 * plus a `Set-Cookie` that starts a browser session. `404` if the configured `AuthAdapter` doesn't
 * implement `login`.
 *
 * Order (spec 069): bounded body (`413`/`400`) → `options.throttle` (`429`) → `auth.login` → response.
 */
export async function handleLogin<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: AuthHandlerOptions<TEnv>
): Promise<Response> {
  const auth = options.runtime.adapters.auth;
  if (!auth.login) {
    return errorResponse('NOT_FOUND', 'Login is not supported by the configured auth adapter', 404);
  }

  // A bad `maxBodyBytes` is a host configuration error: thrown as is, never mapped to a response.
  const maxBytes = resolveMaxBodyBytes(options.maxBodyBytes);
  try {
    const body = await readBoundedJsonObject(context.request, { maxBytes });
    const email = typeof body['email'] === 'string' ? body['email'] : undefined;
    const password = typeof body['password'] === 'string' ? body['password'] : undefined;
    if (!email || !password) {
      return errorResponse('INVALID_INPUT', 'Missing email or password', 400);
    }

    await enforceThrottle(options.throttle, {
      action: 'login',
      identifier: canonicalIdentifier(email),
      request: context.request
    });
    const result = await auth.login(email, password);
    if (!result.ok) return authFailureResponse(result.reason);

    const response = jsonResponse({ data: { user: result.user, token: result.token } });
    response.headers.append(
      'set-cookie',
      buildSessionCookie(result.token, { secure: options.cookie?.secure ?? true })
    );
    return response;
  } catch (err) {
    return toErrorResponse(err, 'login');
  }
}

/** A cheap shape check, only so an obviously malformed field is a `400`; it says nothing about any account. */
function looksLikeEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function loginCodeAdapter<TEnv>(options: AuthHandlerOptions<TEnv>) {
  const auth = options.runtime.adapters.auth;
  return auth.loginCodeEnabled === true &&
    typeof auth.requestLoginCode === 'function' &&
    typeof auth.verifyLoginCode === 'function'
    ? auth
    : undefined;
}

const LOGIN_CODE_DISABLED = 'Sign-in codes are not enabled';

/**
 * `POST` `{ email }` → `200 { data: { ok: true } }` — the same answer for an unknown address, a request
 * inside the resend cooldown and a failed send, so it reveals nothing about which accounts exist (spec
 * 112). `404` unless the auth adapter has login codes enabled — decided before the body is read.
 *
 * Order: bounded body (`413`/`400`) → `options.throttle` (`429`, action `login-code-request`) → adapter.
 * Pre-auth, like {@link handleLogin}: no session cookie is involved, so there is nothing for CSRF to
 * ride on; the per-account budget is what stops a cross-site page mail-bombing an editor.
 */
export async function handleLoginCodeRequest<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: AuthHandlerOptions<TEnv>
): Promise<Response> {
  const auth = loginCodeAdapter(options);
  if (!auth) return errorResponse('NOT_FOUND', LOGIN_CODE_DISABLED, 404);

  const maxBytes = resolveMaxBodyBytes(options.maxBodyBytes);
  try {
    const body = await readBoundedJsonObject(context.request, { maxBytes });
    const email = typeof body['email'] === 'string' ? body['email'] : undefined;
    if (!email || !looksLikeEmail(email)) {
      return errorResponse('INVALID_INPUT', 'Invalid email address', 400);
    }

    await enforceThrottle(options.throttle, {
      action: 'login-code-request',
      identifier: canonicalIdentifier(email),
      request: context.request
    });
    await auth.requestLoginCode!(email, {
      ...(options.waitUntil !== undefined && { waitUntil: options.waitUntil })
    });
    return jsonResponse({ data: { ok: true } });
  } catch (err) {
    return toErrorResponse(err, 'login-code-request');
  }
}

/**
 * `POST` `{ email, code }` → `{ data: { user, token } }` + `Set-Cookie`, exactly as {@link handleLogin}
 * (same session, same cookie options), or `401` "Invalid or expired code" for every failure. `404` unless
 * login codes are enabled.
 *
 * Order: bounded body → `options.throttle` (`429`, action `login-code-verify`) → adapter.
 */
export async function handleLoginCodeVerify<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: AuthHandlerOptions<TEnv>
): Promise<Response> {
  const auth = loginCodeAdapter(options);
  if (!auth) return errorResponse('NOT_FOUND', LOGIN_CODE_DISABLED, 404);

  const maxBytes = resolveMaxBodyBytes(options.maxBodyBytes);
  try {
    const body = await readBoundedJsonObject(context.request, { maxBytes });
    const email = typeof body['email'] === 'string' ? body['email'] : undefined;
    const code = typeof body['code'] === 'string' ? body['code'] : undefined;
    if (!email || !code) {
      return errorResponse('INVALID_INPUT', 'Missing email or code', 400);
    }

    await enforceThrottle(options.throttle, {
      action: 'login-code-verify',
      identifier: canonicalIdentifier(email),
      request: context.request
    });
    const result = await auth.verifyLoginCode!(email, code);
    if (!result.ok) return authFailureResponse(result.reason);

    const response = jsonResponse({ data: { user: result.user, token: result.token } });
    response.headers.append(
      'set-cookie',
      buildSessionCookie(result.token, { secure: options.cookie?.secure ?? true })
    );
    return response;
  } catch (err) {
    return toErrorResponse(err, 'login-code-verify');
  }
}

/**
 * `POST` `{ email, password, name? }` → `{ data: { user, token } }` + `Set-Cookie`. Any other body
 * field (e.g. a `role`) is never read — role escalation through this endpoint is structurally
 * impossible, not merely hidden. `404` when `options.enabled` is `false` or the adapter doesn't
 * implement `signup` — decided before the body is read or the throttle is called.
 *
 * Order (spec 069): bounded body (`413`/`400`) → `options.throttle` (`429`) → `auth.signup` → response.
 */
export async function handleSignup<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: SignupHandlerOptions<TEnv>
): Promise<Response> {
  if (!options.enabled) {
    return errorResponse('NOT_FOUND', 'Signup is disabled', 404);
  }

  const auth = options.runtime.adapters.auth;
  if (!auth.signup) {
    return errorResponse(
      'NOT_FOUND',
      'Signup is not supported by the configured auth adapter',
      404
    );
  }

  // A bad `maxBodyBytes` is a host configuration error: thrown as is, never mapped to a response.
  const maxBytes = resolveMaxBodyBytes(options.maxBodyBytes);
  try {
    const body = await readBoundedJsonObject(context.request, { maxBytes });
    const email = typeof body['email'] === 'string' ? body['email'] : undefined;
    const password = typeof body['password'] === 'string' ? body['password'] : undefined;
    const name = typeof body['name'] === 'string' ? body['name'] : undefined;
    if (!email || !password) {
      return errorResponse('INVALID_INPUT', 'Missing email or password', 400);
    }

    await enforceThrottle(options.throttle, {
      action: 'signup',
      identifier: canonicalIdentifier(email),
      request: context.request
    });
    // Users are only ever added to an empty installation, so a `true` here cannot go stale before `signup`.
    if (options.requireInitialized === true && auth.hasUsers && !(await auth.hasUsers())) {
      return errorResponse('NOT_FOUND', 'Signup is disabled', 404);
    }
    const result = await auth.signup({ email, password, ...(name !== undefined && { name }) });
    if (!result.ok) return authFailureResponse(result.reason);

    const response = jsonResponse({ data: { user: result.user, token: result.token } }, 201);
    response.headers.append(
      'set-cookie',
      buildSessionCookie(result.token, { secure: options.cookie?.secure ?? true })
    );
    return response;
  } catch (err) {
    return toErrorResponse(err, 'signup');
  }
}

/**
 * Clears the session cookie. Idempotent (`204` whether or not a session existed) and CSRF-checked
 * (a cross-site page can't force-clear a victim's session either). Does not — and cannot — revoke a
 * Bearer token held elsewhere; tokens are stateless. See spec 053's Non-goals.
 */
export async function handleLogout<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: AuthHandlerOptions<TEnv>
): Promise<Response> {
  try {
    assertCsrfSafe(context.request);
  } catch (err) {
    return toErrorResponse(err, 'logout');
  }

  const response = new Response(null, { status: 204 });
  response.headers.append(
    'set-cookie',
    buildLogoutCookie({ secure: options.cookie?.secure ?? true })
  );
  return response;
}

/**
 * `POST` → `204` + a cleared cookie, after ending **every** session of the signed-in user (spec 107,
 * "sign out everywhere"): each token issued to them before this call — on any device, cookie or Bearer —
 * is refused on its next use. `401` without a valid session, `404` when the configured auth adapter
 * cannot revoke (`AuthAdapter.revokeSessions` is optional). Same CSRF rule as {@link handleLogout}.
 */
export async function handleLogoutEverywhere<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: AuthHandlerOptions<TEnv>
): Promise<Response> {
  try {
    assertCsrfSafe(context.request);
  } catch (err) {
    return toErrorResponse(err, 'logout');
  }
  const auth = options.runtime.adapters.auth;
  if (typeof auth.revokeSessions !== 'function') {
    return errorResponse(
      'NOT_FOUND',
      'Session revocation is not supported by the configured auth adapter',
      404
    );
  }
  let userId: string;
  try {
    userId = (await auth.requireAuth(context.request)).id;
  } catch (err) {
    if (err instanceof ForgeAuthError) {
      return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
    }
    return toErrorResponse(err, 'logout');
  }
  try {
    await auth.revokeSessions(userId);
  } catch (err) {
    return toErrorResponse(err, 'logout');
  }
  const response = new Response(null, { status: 204 });
  response.headers.append(
    'set-cookie',
    buildLogoutCookie({ secure: options.cookie?.secure ?? true })
  );
  return response;
}

/** `GET` → `{ data: user }` from the session (cookie or Bearer), or `401`. */
export async function handleMe<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: AuthHandlerOptions<TEnv>
): Promise<Response> {
  try {
    const user = await options.runtime.adapters.auth.requireAuth(context.request);
    return jsonResponse({ data: user });
  } catch (err) {
    if (err instanceof ForgeAuthError) {
      return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
    }
    return toErrorResponse(err, 'me');
  }
}

/** The header carrying the installation secret on `POST` bootstrap requests (spec 113). */
export const BOOTSTRAP_SECRET_HEADER = 'x-forge-setup-secret';

/** A configured installation secret shorter than this is a configuration error, not a weak default. */
export const MIN_BOOTSTRAP_SECRET_LENGTH = 16;

export interface BootstrapAdminHandlerOptions<TEnv = unknown> extends AuthHandlerOptions<TEnv> {
  /**
   * The installation secret, or a function resolving it per request. The function receives the request's
   * platform `env`, so a Cloudflare binding can be read (`(env) => env.SETUP_TOKEN`); one that ignores its
   * argument keeps working. The caller must present it in the `x-forge-setup-secret` header. At least 16 characters.
   * Required unless `insecureAllowWithoutSecret` is set.
   */
  secret?: string | ((env: TEnv) => string | undefined | Promise<string | undefined>);
  /**
   * DEVELOPMENT ONLY. Accepts bootstrap requests with no secret, so whoever reaches the endpoint first
   * becomes administrator. Never set it in a deployed environment. It must be `true` explicitly; there
   * is no environment sniffing.
   */
  insecureAllowWithoutSecret?: boolean;
  /**
   * Also sign the new administrator in: the response carries `token` and a session cookie. Default
   * `false` — the response is the user only and no cookie is set.
   */
  startSession?: boolean;
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

/** Constant-time equality over SHA-256 digests: no length or prefix of the secret leaks through timing. */
async function secretsMatch(presented: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(presented), digest(expected)]);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/**
 * `POST` `{ email, password, name? }` + `x-forge-setup-secret` → `201 { data: { user } }`: provisions the
 * FIRST administrator (spec 113). Unlike public signup it is never first-visitor-wins: it needs the
 * installation secret (or the explicit development relaxation), never reads a role from the body, and
 * creates nothing once the install has any user — `409` for every later request, including the loser of
 * a concurrent race (the adapter's atomic first-admin claim; nothing of a losing request persists).
 *
 * Order: configuration check (throws) → `404` without adapter support → bounded body (`413`/`400`) →
 * `options.throttle` (`429`) → secret (`401`, one generic answer for missing and wrong) → adapter → response.
 * The secret is checked before initialisation state is revealed, so an unauthenticated caller learns nothing.
 */
export async function handleBootstrapAdmin<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: BootstrapAdminHandlerOptions<TEnv>
): Promise<Response> {
  if (options.secret === undefined && options.insecureAllowWithoutSecret !== true) {
    throw new Error(
      'handleBootstrapAdmin needs `secret` (the installation secret) or an explicit `insecureAllowWithoutSecret: true` (development only).'
    );
  }
  const auth = options.runtime.adapters.auth;
  if (!auth.bootstrapAdmin) {
    return errorResponse(
      'NOT_FOUND',
      'Bootstrap is not supported by the configured auth adapter',
      404
    );
  }
  const maxBytes = resolveMaxBodyBytes(options.maxBodyBytes);
  const expected =
    typeof options.secret === 'function' ? await options.secret(context.env) : options.secret;
  if (options.insecureAllowWithoutSecret !== true) {
    if (expected === undefined || expected.length < MIN_BOOTSTRAP_SECRET_LENGTH) {
      throw new Error(
        `The installation secret must be set and at least ${MIN_BOOTSTRAP_SECRET_LENGTH} characters long.`
      );
    }
  }

  try {
    assertCsrfSafe(context.request);
    const body = await readBoundedJsonObject(context.request, { maxBytes });
    const email = typeof body['email'] === 'string' ? body['email'] : undefined;
    const password = typeof body['password'] === 'string' ? body['password'] : undefined;
    const name = typeof body['name'] === 'string' ? body['name'] : undefined;
    if (!email || !password) {
      return errorResponse('INVALID_INPUT', 'Missing email or password', 400);
    }

    await enforceThrottle(options.throttle, {
      action: 'bootstrap-admin',
      identifier: canonicalIdentifier(email),
      request: context.request
    });

    if (options.insecureAllowWithoutSecret !== true && expected !== undefined) {
      const presented = context.request.headers.get(BOOTSTRAP_SECRET_HEADER);
      if (presented === null || !(await secretsMatch(presented, expected))) {
        return errorResponse('UNAUTHORIZED', 'Invalid setup credentials', 401);
      }
    }

    const result = await auth.bootstrapAdmin({
      email,
      password,
      ...(name !== undefined && { name })
    });
    if (!result.ok) {
      if (result.reason === 'already-initialized') {
        return errorResponse('CONFLICT', 'This installation is already initialized', 409);
      }
      return authFailureResponse(result.reason);
    }

    const response = jsonResponse(
      {
        data:
          options.startSession === true
            ? { user: result.user, token: result.token }
            : { user: result.user }
      },
      201
    );
    if (options.startSession === true) {
      response.headers.append(
        'set-cookie',
        buildSessionCookie(result.token, { secure: options.cookie?.secure ?? true })
      );
    }
    return response;
  } catch (err) {
    return toErrorResponse(err, 'bootstrap-admin');
  }
}
