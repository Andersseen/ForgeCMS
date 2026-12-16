import type { CollectionDefinition, EmailSender, LoginCodeEmailTemplate } from '@forge-cms/core';
import { defineField } from '@forge-cms/core';
import { timingSafeEqual } from './password-hash.js';

/**
 * Opt-in "sign in with a one-time code sent by email" (spec 112). Default off: an adapter built without
 * `loginCode` behaves exactly as before and never creates the table below.
 */
export interface LoginCodeOptions {
  enabled: boolean;
  /** Required when `enabled`. Forge bundles no provider: the host passes its own transport. */
  emailSender?: EmailSender;
  /** How long a code is valid. Integer 60–3600; default 600 (10 minutes). */
  ttlSeconds?: number;
  /** Verification attempts before the code is burned. Integer 1–10; default 5. */
  maxAttempts?: number;
  /** Minimum time between two codes for one user, enforced server-side. Integer 0–600; default 60. */
  resendCooldownSeconds?: number;
  /** Overrides the default English email (`defaultLoginCodeEmail` from `@forge-cms/core`). */
  template?: LoginCodeEmailTemplate;
  /** Shown in the default email. */
  siteName?: string;
}

/** Per-call options of `requestLoginCode`. */
export interface LoginCodeRequestOptions {
  /**
   * Runs the email send in the background (Cloudflare `ctx.waitUntil`, Nitro `event.waitUntil`) so the
   * response time of a known and an unknown address is the same. Without it the send is awaited.
   */
  waitUntil?: (promise: Promise<unknown>) => void;
}

export interface ResolvedLoginCode {
  emailSender: EmailSender;
  ttlSeconds: number;
  maxAttempts: number;
  resendCooldownSeconds: number;
  template: LoginCodeEmailTemplate | undefined;
  siteName: string | undefined;
}

export const LOGIN_CODES_COLLECTION = '_forge_login_codes';

function intInRange(name: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(
      `UsersCollectionAuthAdapter: loginCode.${name} must be an integer between ${min} and ${max}.`
    );
  }
  return value;
}

/** Validates the option once, at construction. `undefined` when the feature is off. */
export function resolveLoginCode(
  options: LoginCodeOptions | undefined
): ResolvedLoginCode | undefined {
  if (!options?.enabled) return undefined;
  if (!options.emailSender || typeof options.emailSender.send !== 'function') {
    throw new Error('UsersCollectionAuthAdapter: loginCode.emailSender is required when enabled.');
  }
  return {
    emailSender: options.emailSender,
    ttlSeconds: intInRange('ttlSeconds', options.ttlSeconds ?? 600, 60, 3600),
    maxAttempts: intInRange('maxAttempts', options.maxAttempts ?? 5, 1, 10),
    resendCooldownSeconds: intInRange(
      'resendCooldownSeconds',
      options.resendCooldownSeconds ?? 60,
      0,
      600
    ),
    template: options.template,
    siteName: options.siteName
  };
}

/** Internal system collection, like `_forge_bootstrap`: every generic operation is denied. */
export function buildLoginCodesCollection(): CollectionDefinition {
  return {
    slug: LOGIN_CODES_COLLECTION,
    access: {
      read: () => false,
      create: () => false,
      update: () => false,
      delete: () => false
    },
    fields: {
      userId: defineField.text({ required: true }),
      codeHash: defineField.text({ required: true }),
      expiresAt: defineField.number({ required: true }),
      attempts: defineField.number({ required: true }),
      requestedAt: defineField.number({ required: true })
    }
  };
}

const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer): string {
  let hex = '';
  for (const byte of new Uint8Array(bytes)) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

/** One row per user: a new request overwrites the previous pending code. The user id is hashed. */
export async function loginCodeRowId(userId: string): Promise<string> {
  return `lc1_${toHex(await crypto.subtle.digest('SHA-256', encoder.encode(userId)))}`;
}

/** Six digits from a CSPRNG, uniform (rejection sampling — no modulo bias). */
export function generateLoginCode(): string {
  const range = 1_000_000;
  const limit = 0x1_0000_0000 - (0x1_0000_0000 % range);
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0]!;
    if (value < limit) return String(value % range).padStart(6, '0');
  }
}

export const LOGIN_CODE_SHAPE = /^\d{6}$/;

/**
 * The MAC key is derived from `AUTH_SECRET` under its own label, so it is unrelated to the key that signs
 * sessions: a code hash is useless without the secret, and the secret's other uses never touch it.
 */
export async function deriveLoginCodeKey(secret: string): Promise<CryptoKey> {
  const root = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const derived = await crypto.subtle.sign('HMAC', root, encoder.encode('forge:login-code:key:v1'));
  return crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign'
  ]);
}

/** `HMAC(key, "forge:login-code:v1\0" + userId + "\0" + code)`, hex. Binding the user id stops a row being replayed for another user. */
export async function hashLoginCode(key: CryptoKey, userId: string, code: string): Promise<string> {
  return toHex(
    await crypto.subtle.sign('HMAC', key, encoder.encode(`forge:login-code:v1\0${userId}\0${code}`))
  );
}

/** Constant-time comparison of two hex digests. */
export function digestsEqual(a: string, b: string): boolean {
  return timingSafeEqual(encoder.encode(a), encoder.encode(b));
}
