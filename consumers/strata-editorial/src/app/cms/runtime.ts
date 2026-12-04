import '@strata-sc/server-components/server-only';

import { PASSWORD_HASHING_PRESETS, UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { D1DatabaseAdapter } from '@forge-cms/cloudflare';
import type { D1Database } from '@forge-cms/cloudflare';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import { DatabaseAuthThrottle, ForgeCmsRuntime } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';

import { configuredPublicOrigin } from '../../server/lib/public-origin';
import { collections } from './collections';

export interface EditorialEnv {
  /** Cloudflare D1 binding: selects the Cloudflare profile. */
  DB?: D1Database;
  /** libSQL URL (`file:/srv/editorial.db`, `libsql://…`): selects the portable Node profile. */
  DATABASE_URL?: string;
  /** Session signing secret, at least 32 bytes. Required outside `vite` dev. */
  AUTH_SECRET?: string;
  /** `true` only behind a reverse proxy that OVERWRITES X-Forwarded-For (deployment-owned, see deploy/). */
  EDITORIAL_TRUST_PROXY?: string;
  /** Failed+successful login attempts per CLIENT per 60 s (1..1000, default 10). */
  EDITORIAL_LOGIN_CLIENT_LIMIT?: string;
  /** Login attempts per ACCOUNT per 60 s (1..1000, default 30; keep it above the client limit). */
  EDITORIAL_LOGIN_ACCOUNT_LIMIT?: string;
}

export type EditorialRuntime = ForgeCmsRuntime<EditorialEnv>;
export type ProfileName = 'cloudflare' | 'portable' | 'development';

/**
 * Exactly one durable profile in production, or a startup error. In-memory persistence is reachable only
 * under the Vite dev server (`import.meta.dev`), never in a build: a misconfigured deployment refuses to
 * start instead of silently losing editorial data. Messages name variables, never values.
 *
 * No collection here uploads files, so the storage adapter holds nothing and makes no durability claim.
 */
export function resolveProfile(env: EditorialEnv, development: boolean): ProfileName {
  const hasD1 = env.DB !== undefined && env.DB !== null;
  const hasLibsql = typeof env.DATABASE_URL === 'string' && env.DATABASE_URL.trim() !== '';
  if (hasD1 && hasLibsql) {
    throw new Error(
      'Editorial profile is ambiguous: set either DB (D1) or DATABASE_URL (libSQL), not both.'
    );
  }
  if (hasD1) return 'cloudflare';
  if (hasLibsql) return 'portable';
  if (development) return 'development';
  throw new Error('No durable editorial profile: set DB (Cloudflare D1) or DATABASE_URL (libSQL).');
}

/**
 * One runtime per isolate, shared by the Nitro bundle (controllers, native routes) and the Angular SSR
 * bundle (Server Components). Strata documents that those bundles evaluate separate module copies, so a
 * module-local variable would build TWO runtimes (two libSQL connections, or two diverging in-memory
 * databases in dev). `Symbol.for` resolves to the same key in both copies and never crosses an isolate.
 *
 * This holds infrastructure only (adapters, schema). It never holds request state: the caller's identity
 * is derived from each request's own headers by `EditorialService.resolveEditor`.
 */
const RUNTIME_KEY = Symbol.for('forge-strata-editorial.runtime');
type RuntimeStore = { promise?: Promise<EditorialRuntime> };
const store = ((globalThis as Record<symbol, unknown>)[RUNTIME_KEY] ??= {}) as RuntimeStore;

/**
 * Password work factor per deployment profile (ForgeCMS 1.1, spec 105), chosen explicitly:
 *  - portable Node: the `node` preset, 600 000 PBKDF2-HMAC-SHA-256 iterations (OWASP), ≈ 45 ms per login.
 *    Hashes are written in the v2 format; a rollback BELOW @forge-cms/auth 1.1 could not verify them (this
 *    application never ran on 1.0 in production, so there is nothing to roll back to).
 *  - Cloudflare Workers: the `workers` preset, 100 000 (the 1.0 value; hashes stay in the legacy format and
 *    remain readable by 1.0). Higher counts risk the Workers CPU limit; raise only after measuring on the
 *    deployed plan.
 *  - development: the 1.0 default, so local runs and tests stay fast.
 * Hashes record their own iterations, so moving an account database between profiles keeps every login working:
 * a Node hash verified on Workers costs 6× the CPU, so never import a Node database into a Workers profile
 * without re-measuring.
 */
export function passwordHashingFor(profile: ProfileName) {
  return profile === 'portable' ? PASSWORD_HASHING_PRESETS.node : PASSWORD_HASHING_PRESETS.workers;
}

/**
 * Refuses an unsafe or incomplete PRODUCTION configuration at startup (names only, never values). Development
 * (the Vite dev server) is exempt. The trusted public origin must be https unless it is a loopback host.
 */
export function assertProductionConfig(
  env: EditorialEnv,
  profile: ProfileName,
  publicOrigin: string | undefined
): void {
  if (profile === 'development') return;
  const secret = env.AUTH_SECRET ?? '';
  if (new TextEncoder().encode(secret).byteLength < 32) {
    throw new Error('AUTH_SECRET is missing or shorter than 32 bytes.');
  }
  if (publicOrigin === undefined) {
    throw new Error(
      'EDITORIAL_PUBLIC_ORIGIN is required: cookie-authenticated writes need a trusted origin.'
    );
  }
  const { protocol, hostname } = new URL(publicOrigin);
  const loopback = hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]';
  if (protocol !== 'https:' && !loopback) {
    throw new Error('EDITORIAL_PUBLIC_ORIGIN must be https (http is accepted for loopback only).');
  }
}

/** Parses an optional integer limit; anything outside 1..1000 is a CONFIGURATION error (names only, no values). */
export function parseLimit(name: string, raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') return fallback;
  const value = /^[0-9]{1,4}$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isInteger(value) || value < 1 || value > 1000) {
    throw new Error(`${name} must be an integer between 1 and 1000.`);
  }
  return value;
}

export function throttleLimits(env: EditorialEnv) {
  const loginClient = parseLimit(
    'EDITORIAL_LOGIN_CLIENT_LIMIT',
    env.EDITORIAL_LOGIN_CLIENT_LIMIT,
    10
  );
  const loginAccount = parseLimit(
    'EDITORIAL_LOGIN_ACCOUNT_LIMIT',
    env.EDITORIAL_LOGIN_ACCOUNT_LIMIT,
    30
  );
  return {
    loginClient: { limit: loginClient, windowSeconds: 60 },
    loginAccount: { limit: loginAccount, windowSeconds: 60 }
  };
}

const throttles = new WeakMap<object, DatabaseAuthThrottle>();

/** The durable (database-backed) login/signup throttle of this runtime's database. */
export function throttleFor(runtime: EditorialRuntime): DatabaseAuthThrottle {
  const throttle = throttles.get(runtime);
  if (!throttle) throw new Error('Runtime was not built by getEditorialRuntime.');
  return throttle;
}

export function getEditorialRuntime(env: EditorialEnv): Promise<EditorialRuntime> {
  store.promise ??= buildRuntime(env).catch((error: unknown) => {
    // A failed start (bad profile, unreachable database) must not poison the isolate forever.
    store.promise = undefined;
    throw error;
  });
  return store.promise;
}

let developmentOverride: boolean | undefined;

/** Test-only: drop the isolate's runtime; `development: true` lets a unit test run in memory. */
export function resetEditorialRuntimeForTests(options: { development?: boolean } = {}): void {
  store.promise = undefined;
  developmentOverride = options.development;
}

/** `import.meta.dev` is `true` only under the Vite dev server and `false` in every build. */
const isDevelopment = (): boolean =>
  developmentOverride ?? (import.meta as { dev?: boolean }).dev === true;

async function buildRuntime(env: EditorialEnv): Promise<EditorialRuntime> {
  const development = isDevelopment();
  const profile = resolveProfile(env, development);
  const database =
    profile === 'cloudflare'
      ? new D1DatabaseAdapter()
      : profile === 'portable'
        ? new LibSqlDatabaseAdapter(env.DATABASE_URL ?? '')
        : new InMemoryDatabaseAdapter();

  assertProductionConfig(env, profile, configuredPublicOrigin());
  const auth = new UsersCollectionAuthAdapter({
    devMode: development,
    passwordHashing: passwordHashingFor(profile)
  }).init({
    ...env,
    userDatabase: database
  });
  const runtime = new ForgeCmsRuntime<EditorialEnv>({
    collections,
    adapters: { database, auth, storage: new InMemoryStorageAdapter() },
    env
  });
  runtime.init();
  await runtime.syncSchema();
  // Durable, application-owned attempt counters in the SAME database (hashed keys, no email or address stored).
  const throttle = new DatabaseAuthThrottle({ database, limits: throttleLimits(env) });
  await throttle.syncSchema();
  throttles.set(runtime, throttle);
  void throttle.prune().catch(() => undefined);
  return runtime;
}

/** The Node profile's configuration: only the keys this app reads, from the process environment. */
export function nodeEnv(): EditorialEnv {
  const env: EditorialEnv = {};
  const source = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  if (source?.['DATABASE_URL'] !== undefined) env.DATABASE_URL = source['DATABASE_URL'];
  if (source?.['AUTH_SECRET'] !== undefined) env.AUTH_SECRET = source['AUTH_SECRET'];
  if (source?.['EDITORIAL_TRUST_PROXY'] !== undefined)
    env.EDITORIAL_TRUST_PROXY = source['EDITORIAL_TRUST_PROXY'];
  if (source?.['EDITORIAL_LOGIN_CLIENT_LIMIT'] !== undefined)
    env.EDITORIAL_LOGIN_CLIENT_LIMIT = source['EDITORIAL_LOGIN_CLIENT_LIMIT'];
  if (source?.['EDITORIAL_LOGIN_ACCOUNT_LIMIT'] !== undefined)
    env.EDITORIAL_LOGIN_ACCOUNT_LIMIT = source['EDITORIAL_LOGIN_ACCOUNT_LIMIT'];
  return env;
}
