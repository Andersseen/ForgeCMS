import type { CollectionDefinition } from '@forge-cms/core';
import { defaultLoginCodeEmail, defineField, getLogger } from '@forge-cms/core';
import type {
  AtomicWriteOperation,
  DatabaseAdapter,
  DatabaseRecord,
  SchemaPlan,
  WriteCondition
} from '@forge-cms/db';
import {
  ATOMIC_WRITE_MAX_OPERATIONS,
  isAtomicWriteConditionError,
  isUniqueConstraintError
} from '@forge-cms/db';
import type {
  AuthActionResult,
  BootstrapAdminResult,
  AuthAdapter,
  AuthSession,
  AuthUser,
  ManagedDeleteGuard,
  PublicSignupInput
} from './index.js';
import { ForgeAuthError, UserMutationError } from './index.js';
import {
  extractToken,
  issueToken,
  looksLikeSignedToken,
  resolveSigningSecret,
  validateSession
} from './token-signer.js';
import type { UserRole } from './roles.js';
import { hasAnyRole } from './roles.js';
import {
  hashPassword,
  needsRehash,
  resolvePasswordHashing,
  verifyPassword,
  type PasswordHashParams,
  type PasswordHashingOptions
} from './password-hash.js';
import type { LoginCodeOptions, LoginCodeRequestOptions, ResolvedLoginCode } from './login-code.js';
import {
  LOGIN_CODES_COLLECTION,
  LOGIN_CODE_SHAPE,
  buildLoginCodesCollection,
  deriveLoginCodeKey,
  digestsEqual,
  generateLoginCode,
  hashLoginCode,
  loginCodeRowId,
  resolveLoginCode
} from './login-code.js';

export interface UsersCollectionAuthEnv {
  AUTH_SECRET?: string;
  userDatabase?: DatabaseAdapter;
}

/**
 * Password length rules (spec 069). Length is the JavaScript string length (UTF-16 code units) for both
 * bounds, on every path: create, signup, password change and login. A password is never truncated.
 */
export interface PasswordPolicy {
  /** Defaults to 8. An integer ≥ 1. */
  minLength?: number;
  /**
   * Defaults to 1024 — far above any password-manager output or passphrase. An integer between
   * `minLength` and 4096. Bounds the input of every PBKDF2 operation: longer passwords are refused
   * before hashing, and a longer login password fails as invalid credentials before any lookup.
   * Lowering it below a stored password locks that user out until `updateUser` sets a new one.
   */
  maxLength?: number;
}

export interface UsersCollectionAuthAdapterOptions {
  /**
   * Explicit local-development opt-in: without `AUTH_SECRET`, sign sessions with Forge's built-in,
   * publicly known dev secret, and accept a secret shorter than 32 bytes. Never derive it from a
   * missing secret (`devMode: !env.AUTH_SECRET` turns a forgotten production secret into a public one).
   */
  devMode?: boolean;
  passwordPolicy?: PasswordPolicy;
  /**
   * The password work factor (spec 105). Defaults to 100 000 PBKDF2-HMAC-SHA-256 iterations — the 1.0
   * value, sized for the Cloudflare Workers Free plan. Use `PASSWORD_HASHING_PRESETS.node` (600 000) on a
   * Node server or a paid Workers plan. Existing hashes keep verifying; a hash below the configured work
   * factor is upgraded on the user's next successful login.
   */
  passwordHashing?: PasswordHashingOptions;
  /** Defaults to `'users'` — must match the slug passed to `defineUsersCollection()`/`withAuthFields()`. */
  collection?: string;
  /**
   * Opt-in sign-in with a one-time code sent by email (spec 112). Omitted (the default) nothing changes:
   * no table, no methods that work, no route that answers.
   */
  loginCode?: LoginCodeOptions;
}

export interface CreateUserInput {
  email: string;
  password: string;
  name?: string;
  role?: 'admin' | 'editor' | 'viewer';
}

/** What every new user row starts from; the role is decided by the provisioning path. */
interface NewAccount {
  email: string;
  name: string;
  passwordHash: string;
}

const DEFAULT_COLLECTION = 'users';
const DEFAULT_MIN_PASSWORD_LENGTH = 8;
const DEFAULT_MAX_PASSWORD_LENGTH = 1024;
/** No configuration may lift the password bound above this (spec 069). */
const PASSWORD_LENGTH_CEILING = 4096;
/** RFC 5321's limit on a forward path. A longer address can never be delivered to. */
const MAX_EMAIL_LENGTH = 254;
/** Names travel inside every session token, so they are bounded to keep tokens bounded (spec 069). */
const MAX_NAME_LENGTH = 256;
const BOOTSTRAP_COLLECTION = '_forge_bootstrap';
/**
 * The last-admin invariant as a storage-level precondition (spec 059): a row currently in the admin set
 * may only be removed from it (deleted, or given a non-admin role) while at least one OTHER admin
 * remains — decided by the database inside the write itself, scoped to the write's own collection.
 */
const LAST_ADMIN_GUARD: WriteCondition = {
  keepAtLeast: { where: { role: 'admin' }, others: 1 }
};
/** Matches `@forge-cms/core`'s own `email` field validator (`validation.ts`'s `email_format` check). */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeUser(record: DatabaseRecord): AuthUser {
  const { passwordHash: _ignored, _sessionVersion: _ignoredVersion, ...rest } = record;
  void _ignored;
  void _ignoredVersion;
  return rest as unknown as AuthUser;
}

/** `_sessionVersion` defaults to `0` for any row written before spec 058 — no migration needed. */
function sessionVersionOf(record: DatabaseRecord): number {
  return (record._sessionVersion as number | undefined) ?? 0;
}

/** Case/whitespace-insensitive email lookups and storage — `Foo@Bar.com` and `foo@bar.com` are one user. */
function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(email);
}

function isValidName(name: string | undefined): boolean {
  return name === undefined || name.length <= MAX_NAME_LENGTH;
}

interface PasswordLimits {
  min: number;
  max: number;
}

/** Validates a configured policy once, at construction, so a bad policy never reaches a request. */
function resolvePasswordLimits(policy: PasswordPolicy | undefined): PasswordLimits {
  const min = policy?.minLength ?? DEFAULT_MIN_PASSWORD_LENGTH;
  const max = policy?.maxLength ?? Math.max(DEFAULT_MAX_PASSWORD_LENGTH, min);
  if (!Number.isInteger(min) || min < 1) {
    throw new Error('UsersCollectionAuthAdapter: passwordPolicy.minLength must be an integer ≥ 1.');
  }
  if (!Number.isInteger(max) || max < min || max > PASSWORD_LENGTH_CEILING) {
    throw new Error(
      `UsersCollectionAuthAdapter: passwordPolicy.maxLength must be an integer between minLength ` +
        `(${min}) and ${PASSWORD_LENGTH_CEILING}.`
    );
  }
  return { min, max };
}

function meetsPasswordPolicy(password: string, limits: PasswordLimits): boolean {
  return password.length >= limits.min && password.length <= limits.max;
}

/**
 * Internal system collection whose sole purpose is a unique-index-backed compare-and-swap for the
 * first-admin bootstrap race (spec 058 §7a). Deliberately not built via `defineCollection()` — its
 * identifier validation rejects the reserved `_forge_` prefix for *consumer* collections, and this is
 * the one legitimate internal user of it, matching `ApiKeyAuthAdapter`'s `_forge_api_keys` pattern.
 */
function buildBootstrapCollection(): CollectionDefinition {
  return {
    slug: BOOTSTRAP_COLLECTION,
    access: {
      read: () => false,
      create: () => false,
      update: () => false,
      delete: () => false
    },
    fields: {
      slot: defineField.text({ required: true, unique: true })
    }
  };
}

/**
 * Auth adapter backed by a real `users` collection in the configured database.
 * Passwords are hashed with PBKDF2 (Web Crypto) and never stored or returned in plain text.
 */
export class UsersCollectionAuthAdapter implements AuthAdapter {
  readonly name = 'users-collection';
  private secret?: string;
  private db?: DatabaseAdapter;
  private collection: string;
  private readonly devMode: boolean;
  private readonly passwordLimits: PasswordLimits;
  private readonly hashParams: PasswordHashParams;
  private readonly loginCode: ResolvedLoginCode | undefined;
  private loginCodeKey?: Promise<CryptoKey>;
  /** `true` when `loginCode.enabled` — the runtime's login-code handlers answer `404` otherwise. */
  readonly loginCodeEnabled: boolean;

  constructor(options: UsersCollectionAuthAdapterOptions = {}) {
    this.loginCode = resolveLoginCode(options.loginCode);
    this.loginCodeEnabled = this.loginCode !== undefined;
    this.devMode = options.devMode ?? false;
    this.passwordLimits = resolvePasswordLimits(options.passwordPolicy);
    this.hashParams = resolvePasswordHashing(options.passwordHashing);
    this.collection = options.collection ?? DEFAULT_COLLECTION;
  }

  init(env?: UsersCollectionAuthEnv): this {
    this.secret = resolveSigningSecret(
      'UsersCollectionAuthAdapter',
      env?.AUTH_SECRET,
      this.devMode
    );

    if (env?.userDatabase !== undefined) {
      // The last-admin invariant (spec 059) and first-admin provisioning (spec 060) are decided by the
      // database. A custom adapter that predates `updateIf`/`deleteIf`/`atomicWrite` cannot make them
      // safe, so fail here — before any affected operation can run — rather than at the first demotion
      // or the first signup. (TypeScript implementers get this at compile time.)
      const { updateIf, deleteIf, atomicWrite } = env.userDatabase as Partial<DatabaseAdapter>;
      if (
        typeof updateIf !== 'function' ||
        typeof deleteIf !== 'function' ||
        typeof atomicWrite !== 'function'
      ) {
        throw new Error(
          `UsersCollectionAuthAdapter requires a DatabaseAdapter that implements updateIf(), deleteIf() ` +
            `and atomicWrite() (conditional and atomic writes, specs 059/060) to enforce the last-admin ` +
            `invariant and first-admin provisioning atomically; ` +
            `'${String(env.userDatabase.name ?? 'an unnamed adapter')}' does not.`
        );
      }
      this.db = env.userDatabase;
    }
    return this;
  }

  private getSecret(): string {
    if (!this.secret) {
      throw new Error('UsersCollectionAuthAdapter not initialized. Call init() first.');
    }
    return this.secret;
  }

  private getDb(): DatabaseAdapter {
    if (!this.db)
      throw new Error('UsersCollectionAuthAdapter not initialized. Call init() with userDatabase.');
    return this.db;
  }

  extractToken(request: Request): string | null {
    return extractToken(request);
  }

  /** Cheap format check for `CompositeAuthAdapter` routing — see `AuthAdapter.canHandleToken`. */
  canHandleToken(token: string): boolean {
    return looksLikeSignedToken(token);
  }

  /**
   * This adapter owns the lifecycle of exactly one collection — the configured `collection` option, not
   * the literal `'users'` (spec 061). `@forge-cms/runtime` refuses generic content CRUD on it; the
   * canonical mutation surface is {@link createUser}/{@link updateUser}/{@link deleteUser}/{@link signup}.
   */
  managesCollection(slug: string): boolean {
    return slug === this.collection;
  }

  private readonly deleteGuards: ManagedDeleteGuard[] = [];

  /**
   * Runtime wiring (spec 065) — see `AuthAdapter.setManagedDeleteGuard`. `ForgeCmsRuntime` calls it at
   * construction; afterwards {@link deleteUser} commits the guard's relation assertions in the same batch
   * as the delete. Accepts only this adapter's own collection. Guards **accumulate**: when several runtimes
   * share this adapter, every one of them is enforced, so a later runtime whose schema references nothing
   * can never lift an earlier one's protection. A `UsersCollectionAuthAdapter` used without a runtime has
   * no guard and deletes exactly as before.
   */
  setManagedDeleteGuard(collection: string, guard: ManagedDeleteGuard): boolean {
    if (collection !== this.collection) return false;
    if (!this.deleteGuards.includes(guard)) this.deleteGuards.push(guard);
    return true;
  }

  /** The internal tables this adapter owns; the users table is the consumer's collection. */
  private internalCollections(): CollectionDefinition[] {
    return [buildBootstrapCollection(), ...(this.loginCode ? [buildLoginCodesCollection()] : [])];
  }

  /** Registers the internal tables without touching the database (spec 127). */
  registerCollections(): void {
    this.db?.registerCollections?.(this.internalCollections());
  }

  /** Provisions `_forge_bootstrap`'s unique-index-backed bootstrap slot (spec 058 §7a). */
  async syncSchema(): Promise<void> {
    await this.ensureBootstrapSchema(this.getDb());
    if (this.loginCode) await this.getDb().syncSchema([buildLoginCodesCollection()]);
  }

  /**
   * Drift plan for `_forge_bootstrap` (spec 070). The users table itself is the consumer's collection
   * and is planned with the rest of them. A database without `planSchema` contributes an empty plan.
   */
  async planSchema(): Promise<SchemaPlan> {
    const db = this.getDb();
    return (await db.planSchema?.(this.internalCollections())) ?? { changes: [], blocking: false };
  }

  /**
   * Registers `_forge_bootstrap` on first use so {@link createFirstAdmin} works even for a
   * `UsersCollectionAuthAdapter` used standalone (not through `ForgeCmsRuntime.syncSchema()`, which
   * would otherwise be the only caller of {@link syncSchema}) — some real adapters (libSQL, D1) throw
   * outright on a write to a never-synced collection, rather than merely skipping unique-index
   * enforcement the way `InMemoryDatabaseAdapter` does, so this cannot be left to the consumer to
   * remember. Memoized per adapter instance; `syncSchema` is additive/idempotent, so a duplicate call
   * (e.g. this instance's own explicit `syncSchema()` running after a lazy call already happened) is
   * harmless.
   */
  private bootstrapSchemaReady = false;
  private async ensureBootstrapSchema(db: DatabaseAdapter): Promise<void> {
    if (this.bootstrapSchemaReady) return;
    await db.syncSchema([buildBootstrapCollection()]);
    this.bootstrapSchemaReady = true;
  }

  /**
   * Provisions the first administrator as ONE atomic write (spec 060): the `_forge_bootstrap` claim and
   * the admin user commit together or not at all. Of any number of concurrent first callers the database
   * lets exactly one batch commit — the claim's unique index rejects every other — and a failure of the
   * user insert (a duplicate email, a database error) rolls the claim back with it, so a failed first
   * creation can never consume the bootstrap opportunity (spec 058 §7a committed the claim first and
   * created the user second, leaving a claim with no administrator behind it).
   *
   * The claim is keyed by `this.collection`, not a single fixed value: `_forge_bootstrap` is one table
   * shared by every `UsersCollectionAuthAdapter` instance pointed at the same database, and more than one
   * can legitimately coexist there (the `collection` constructor option exists precisely so a consumer
   * can target a renamed/second `users`-like collection) — each one's "first admin" is a property of
   * *its own* users table, not of the database as a whole.
   *
   * `'lost-claim'` means another caller provisioned the first admin (nothing of this batch persisted);
   * `'email-in-use'` means the user insert conflicted (the claim was rolled back too). Any other failure
   * propagates: nothing persisted, so the next attempt can still become the administrator.
   */
  private async createFirstAdmin(
    db: DatabaseAdapter,
    account: NewAccount
  ): Promise<DatabaseRecord | 'lost-claim' | 'email-in-use'> {
    await this.ensureBootstrapSchema(db);
    try {
      const [, created] = await db.atomicWrite([
        { type: 'create', collection: BOOTSTRAP_COLLECTION, data: { slot: this.collection } },
        { type: 'create', collection: this.collection, data: { ...account, role: 'admin' } }
      ]);
      if (created?.type !== 'create') {
        throw new Error(
          'atomicWrite returned an unexpected result for the first-admin batch — the batch itself may ' +
            'already have committed (claim and admin user persisted); check the users collection before retrying'
        );
      }
      return created.record;
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        if (err.collection === BOOTSTRAP_COLLECTION) return 'lost-claim';
        if (err.collection === this.collection) return 'email-in-use';
      }
      throw err;
    }
  }

  /**
   * Inserts a new user. The very first user of a fresh install is provisioned as the administrator by
   * {@link createFirstAdmin}; everyone else (including a caller that just lost the first-admin claim, or
   * any user of a database whose claim was already consumed) is created with `fallbackRole`. Returns
   * `'email-in-use'` for a unique-index conflict.
   */
  private async insertUser(
    db: DatabaseAdapter,
    account: NewAccount,
    fallbackRole: 'admin' | 'editor' | 'viewer'
  ): Promise<DatabaseRecord | 'email-in-use'> {
    if (!(await this.hasAnyUser(db))) {
      const first = await this.createFirstAdmin(db, account);
      if (first !== 'lost-claim') return first;
    }

    try {
      return await db.create(this.collection, { ...account, role: fallbackRole });
    } catch (err) {
      if (isUniqueConstraintError(err)) return 'email-in-use';
      throw err;
    }
  }

  /**
   * Re-validates the signed token, then re-reads the *current* user row and refreshes role/email/
   * name from it (spec 058 §6) — a demoted or renamed user's privileges/identity take effect on the
   * very next request, instead of waiting out the token's 24h TTL. A row that no longer exists (the
   * user was deleted) invalidates the session. `_sessionVersion` is bumped by a password change
   * (see `updateUser`); a token issued before that bump fails the version comparison below, so a
   * password change invalidates every session issued before it — the narrow, documented mechanism
   * this adapter uses instead of a general session store (there is no way to invalidate only *one* of
   * several outstanding sessions without one). A database failure here is a genuine unexpected error
   * and must propagate (surfacing as `500` through the existing `CompositeAuthAdapter`/HTTP boundary
   * convention), not be swallowed into a misleading "invalid session".
   */
  async validateSession(token: string): Promise<AuthSession | null> {
    const session = await validateSession(this.getSecret(), token);
    if (!session) return null;

    const db = this.getDb();
    const record = await db.findById(this.collection, session.user.id);
    if (!record) return null;

    if (sessionVersionOf(record) !== (session.sessionVersion ?? 0)) return null;

    return {
      user: sanitizeUser(record),
      ...(session.expiresAt && { expiresAt: session.expiresAt })
    };
  }

  /**
   * "Sign out everywhere" (spec 107): bumps the row's `_sessionVersion`, so every token issued before it
   * fails `validateSession` on its next use — the same mechanism a password change uses. Effective on the
   * next request (every request re-reads the row); it does not wait for the 24-hour expiry. Concurrent
   * bumps may both write the same next value, which still invalidates every earlier token.
   */
  async revokeSessions(userId: string): Promise<boolean> {
    const db = this.getDb();
    const existing = await db.findById(this.collection, userId);
    if (!existing) return false;
    await db.update(this.collection, userId, { _sessionVersion: sessionVersionOf(existing) + 1 });
    return true;
  }

  async requireAuth(request: Request): Promise<AuthUser> {
    const token = this.extractToken(request);
    if (!token) throw new ForgeAuthError('Unauthorized', 'unauthorized');
    const session = await this.validateSession(token);
    if (!session) throw new ForgeAuthError('Unauthorized', 'unauthorized');
    return session.user;
  }

  async requireRole(request: Request, role: UserRole): Promise<AuthUser> {
    const user = await this.requireAuth(request);
    if (!hasAnyRole(user, [role])) {
      throw new ForgeAuthError('Forbidden', 'forbidden');
    }
    return user;
  }

  async requireAnyRole(request: Request, roles: UserRole[]): Promise<AuthUser> {
    const user = await this.requireAuth(request);
    if (!hasAnyRole(user, roles)) {
      throw new ForgeAuthError('Forbidden', 'forbidden');
    }
    return user;
  }

  /**
   * Every failure is the same `'invalid-credentials'` (spec 069). A password over the policy maximum is
   * refused before any lookup or hashing — whether the account exists plays no part. Otherwise exactly one
   * PBKDF2 verification runs, against the stored hash or, when no account (or no valid hash) matches, at the
   * configured work factor against a fixed salt, so an unknown email does not skip the password work a wrong password pays. That is
   * not a constant-time guarantee across database adapters; throttling stays the host's job.
   */
  async login(email: string, password: string): Promise<AuthActionResult> {
    if (password.length > this.passwordLimits.max) {
      return { ok: false, reason: 'invalid-credentials' };
    }
    const db = this.getDb();
    const records = await db.findMany({
      collection: this.collection,
      where: { email: normalizeEmail(email) }
    });
    const record = records[0];
    const storedHash =
      typeof record?.passwordHash === 'string' && record.passwordHash.length > 0
        ? record.passwordHash
        : undefined;

    const valid = await verifyPassword(password, storedHash, this.hashParams);
    if (!record || storedHash === undefined || !valid) {
      return { ok: false, reason: 'invalid-credentials' };
    }

    if (needsRehash(storedHash, this.hashParams)) {
      await this.rehash(db, record, storedHash, password);
    }

    return this.startSession(record);
  }

  /**
   * Rehash-on-login (spec 105): replaces a hash below the configured work factor with one at it. A
   * compare-and-set on the old hash, so a password changed meanwhile is never overwritten; it does not
   * touch `_sessionVersion` (no session is revoked). A failed or lost write is not a failed login — the
   * old hash still verifies and the next login tries again.
   */
  private async rehash(
    db: DatabaseAdapter,
    record: DatabaseRecord,
    storedHash: string,
    password: string
  ): Promise<void> {
    try {
      const passwordHash = await hashPassword(password, this.hashParams);
      await db.updateIf(
        this.collection,
        String(record.id),
        { passwordHash },
        { targetMatches: { passwordHash: storedHash } }
      );
    } catch (error) {
      console.warn(
        `[forge] Password rehash on login failed; the stored hash stays valid and is retried next login (spec 105): ${
          error instanceof Error ? error.name : 'Error'
        }`
      );
    }
  }

  /** `true` once the users collection has at least one row — used by the first-admin bootstrap. */
  private async hasAnyUser(db: DatabaseAdapter): Promise<boolean> {
    const existing = await db.findMany({ collection: this.collection, limit: 1 });
    return existing.length > 0;
  }

  /**
   * Trusted, admin-facing user creation: the caller picks the role. The very first user created in a
   * fresh install is always forced to `admin` regardless of the requested role, so a new install can
   * never end up with a non-admin as its only user (provisioned atomically with its bootstrap claim,
   * spec 060).
   *
   * This is also the documented recovery for a database whose bootstrap claim was burned before spec 060
   * (claim present, no admin): a caller that does not win the claim gets the *requested* role, so
   * `createUser({ …, role: 'admin' })` provisions an administrator without touching the claim. It is
   * trusted-server code only — see {@link updateUser} for promoting an existing user.
   */
  async createUser(input: CreateUserInput): Promise<AuthActionResult> {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) return { ok: false, reason: 'invalid-email' };
    if (!isValidName(input.name)) return { ok: false, reason: 'invalid-name' };
    if (!meetsPasswordPolicy(input.password, this.passwordLimits)) {
      return { ok: false, reason: 'weak-password' };
    }

    const db = this.getDb();
    const existing = await db.findMany({ collection: this.collection, where: { email } });
    if (existing.length > 0) return { ok: false, reason: 'email-in-use' };

    const passwordHash = await hashPassword(input.password, this.hashParams);
    const record = await this.insertUser(
      db,
      { email, name: input.name ?? '', passwordHash },
      input.role ?? 'viewer'
    );
    if (record === 'email-in-use') return { ok: false, reason: 'email-in-use' };

    return this.startSession(record);
  }

  /**
   * Provisions the first administrator and never anyone else (spec 113). Refuses with `already-initialized`
   * as soon as the users collection has a row; of concurrent first callers the atomic claim of
   * {@link createFirstAdmin} lets exactly one commit, and every loser persists nothing — unlike
   * `signup`/`createUser`, a loser is NOT demoted to a regular account.
   */
  async bootstrapAdmin(input: PublicSignupInput): Promise<BootstrapAdminResult> {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) return { ok: false, reason: 'invalid-email' };
    if (!isValidName(input.name)) return { ok: false, reason: 'invalid-name' };
    if (!meetsPasswordPolicy(input.password, this.passwordLimits)) {
      return { ok: false, reason: 'weak-password' };
    }

    const db = this.getDb();
    if (await this.hasAnyUser(db)) return { ok: false, reason: 'already-initialized' };

    const passwordHash = await hashPassword(input.password, this.hashParams);
    const first = await this.createFirstAdmin(db, { email, name: input.name ?? '', passwordHash });
    if (first === 'lost-claim') return { ok: false, reason: 'already-initialized' };
    if (first === 'email-in-use') return { ok: false, reason: 'email-in-use' };
    return this.startSession(first);
  }

  /** Whether the installation has any user yet (spec 120). */
  async hasUsers(): Promise<boolean> {
    return this.hasAnyUser(this.getDb());
  }

  /**
   * Public, self-service signup. Unlike {@link createUser}, `input` has no `role` field at all — a
   * client cannot smuggle a role through the server API. The first user ever created gets `admin`
   * (same bootstrap rule as `createUser`); every other signup gets `viewer`.
   */
  async signup(input: PublicSignupInput): Promise<AuthActionResult> {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) return { ok: false, reason: 'invalid-email' };
    if (!isValidName(input.name)) return { ok: false, reason: 'invalid-name' };
    if (!meetsPasswordPolicy(input.password, this.passwordLimits)) {
      return { ok: false, reason: 'weak-password' };
    }

    const db = this.getDb();
    const existing = await db.findMany({ collection: this.collection, where: { email } });
    if (existing.length > 0) return { ok: false, reason: 'email-in-use' };

    // Same path as `createUser`, reachable here through a *public* endpoint — which is what makes the
    // first-admin provisioning security-sensitive. Nobody but the very first user can become admin.
    const passwordHash = await hashPassword(input.password, this.hashParams);
    const record = await this.insertUser(
      db,
      { email, name: input.name ?? '', passwordHash },
      'viewer'
    );
    if (record === 'email-in-use') return { ok: false, reason: 'email-in-use' };

    return this.startSession(record);
  }

  /**
   * The one place a session is minted for a user row: the same token, claims and `_sessionVersion`
   * semantics for password login, signup, creation and (spec 112) a verified login code.
   */
  private async startSession(record: DatabaseRecord): Promise<AuthActionResult> {
    const user = sanitizeUser(record);
    const token = await issueToken(this.getSecret(), user, sessionVersionOf(record));
    return { ok: true, token, user };
  }

  private requireLoginCode(): ResolvedLoginCode {
    if (!this.loginCode) {
      throw new Error(
        'UsersCollectionAuthAdapter: login codes are not enabled (loginCode.enabled).'
      );
    }
    return this.loginCode;
  }

  private getLoginCodeKey(): Promise<CryptoKey> {
    this.loginCodeKey ??= deriveLoginCodeKey(this.getSecret());
    return this.loginCodeKey;
  }

  /**
   * Sends a six-digit sign-in code to an EXISTING user's email (spec 112). Resolves `{ ok: true }` for any
   * input — unknown address, a request inside the resend cooldown, a failed send — so the answer says nothing
   * about whether an account exists. The unknown path does the same lookup and the same HMAC as the known
   * one. The code is stored only as a keyed hash, one row per user (a new request replaces the previous code),
   * and never logged or returned.
   */
  async requestLoginCode(
    email: string,
    options: LoginCodeRequestOptions = {}
  ): Promise<{ ok: true }> {
    const config = this.requireLoginCode();
    const db = this.getDb();
    const normalized = normalizeEmail(email);
    const record = isValidEmail(normalized)
      ? (await db.findMany({ collection: this.collection, where: { email: normalized } }))[0]
      : undefined;
    const key = await this.getLoginCodeKey();
    const code = generateLoginCode();

    if (!record) {
      // Same read and same MAC as the known path, nothing sent, nothing stored.
      await db.findById(LOGIN_CODES_COLLECTION, await loginCodeRowId('unknown'));
      await hashLoginCode(key, 'unknown', code);
      return { ok: true };
    }

    const userId = String(record.id);
    const rowId = await loginCodeRowId(userId);
    const now = Math.floor(Date.now() / 1000);
    const codeHash = await hashLoginCode(key, userId, code);
    const row = await db.findById(LOGIN_CODES_COLLECTION, rowId);
    const fresh = {
      userId,
      codeHash,
      expiresAt: now + config.ttlSeconds,
      attempts: 0,
      requestedAt: now
    };

    if (row) {
      if (now - Number(row.requestedAt) < config.resendCooldownSeconds) return { ok: true };
      const replaced = await db.updateIf(LOGIN_CODES_COLLECTION, rowId, fresh, {
        targetMatches: { codeHash: row.codeHash as string, requestedAt: row.requestedAt as number }
      });
      if (!replaced.applied) return { ok: true }; // a concurrent request won; its code stands
    } else {
      try {
        await db.create(LOGIN_CODES_COLLECTION, { id: rowId, ...fresh });
      } catch (error) {
        if (isUniqueConstraintError(error)) return { ok: true }; // a concurrent first request won
        throw error;
      }
    }

    const message = (config.template ?? defaultLoginCodeEmail)({
      code,
      expiresInMinutes: Math.ceil(config.ttlSeconds / 60),
      ...(config.siteName !== undefined && { siteName: config.siteName })
    });
    const send = this.sendLoginCode(config, { to: normalized, ...message });
    if (options.waitUntil) options.waitUntil(send);
    else await send;
    return { ok: true };
  }

  /** Never rejects: a failed send is logged by error class only (no address, no message, no code). */
  private async sendLoginCode(
    config: ResolvedLoginCode,
    message: Parameters<ResolvedLoginCode['emailSender']['send']>[0]
  ): Promise<void> {
    try {
      await config.emailSender.send(message);
    } catch (error) {
      getLogger().error('Login code email could not be sent', {
        error: error instanceof Error ? error.name : typeof error
      });
    }
  }

  /**
   * Exchanges a login code for the same session {@link login} issues (spec 112). Every failure is the same
   * `invalid-code`. The attempt is counted (compare-and-set) before the comparison, a code that reaches
   * `maxAttempts` is deleted, and a correct code is consumed by a conditional delete, so it works once even
   * under concurrent submissions.
   */
  async verifyLoginCode(email: string, code: string): Promise<AuthActionResult> {
    const config = this.requireLoginCode();
    const db = this.getDb();
    const fail: AuthActionResult = { ok: false, reason: 'invalid-code' };
    const normalized = normalizeEmail(email);
    const record = isValidEmail(normalized)
      ? (await db.findMany({ collection: this.collection, where: { email: normalized } }))[0]
      : undefined;
    const key = await this.getLoginCodeKey();
    const userId = record ? String(record.id) : 'unknown';
    const submitted = await hashLoginCode(
      key,
      userId,
      LOGIN_CODE_SHAPE.test(code) ? code : '------'
    );
    const rowId = await loginCodeRowId(userId);
    const row = await db.findById(LOGIN_CODES_COLLECTION, rowId);
    if (!record || !row || !LOGIN_CODE_SHAPE.test(code)) return fail;

    const now = Math.floor(Date.now() / 1000);
    const attempts = Number(row.attempts);
    if (now >= Number(row.expiresAt) || attempts >= config.maxAttempts) {
      await this.burnLoginCode(db, rowId, row.codeHash as string);
      return fail;
    }
    const counted = await db.updateIf(
      LOGIN_CODES_COLLECTION,
      rowId,
      { attempts: attempts + 1 },
      { targetMatches: { codeHash: row.codeHash as string, attempts } }
    );
    if (!counted.applied) return fail; // a concurrent attempt moved the counter: this one does not count as a guess

    if (!digestsEqual(submitted, row.codeHash as string)) {
      if (attempts + 1 >= config.maxAttempts) {
        await this.burnLoginCode(db, rowId, row.codeHash as string);
      }
      return fail;
    }

    const consumed = await db.deleteIf(LOGIN_CODES_COLLECTION, rowId, {
      targetMatches: { codeHash: row.codeHash as string }
    });
    if (!consumed.applied) return fail;
    return this.startSession(record);
  }

  private async burnLoginCode(db: DatabaseAdapter, rowId: string, codeHash: string): Promise<void> {
    await db.deleteIf(LOGIN_CODES_COLLECTION, rowId, { targetMatches: { codeHash } });
  }

  /** Drops a user's pending code (their password, email or role changed, or they were deleted). */
  private async discardLoginCode(db: DatabaseAdapter, userId: string): Promise<void> {
    if (!this.loginCode) return;
    await db.deleteIf(LOGIN_CODES_COLLECTION, await loginCodeRowId(userId), {});
  }

  async listUsers(): Promise<AuthUser[]> {
    const db = this.getDb();
    const records = await db.findMany({ collection: this.collection });
    return records.map(sanitizeUser);
  }

  /**
   * Updates a user. Rejects (via {@link UserMutationError}) rather than writing when the change would:
   * - set an invalid email or a name over 256 characters (spec 069),
   * - set a password outside the configured policy (shorter than `minLength` or longer than `maxLength`), or
   * - remove the last remaining admin's admin role.
   *
   * The second check, together with {@link deleteUser}'s, is the whole last-admin invariant: a users
   * collection can never end up with zero admins *through this adapter*, however the change is attempted
   * (self-demote, demoted by another admin, self-delete, deleted by another admin) and however many of
   * them run at once. Generic content CRUD on this collection (`runtime.create/update/delete`,
   * `/api/v1/<collection>`) cannot bypass it: `@forge-cms/runtime` refuses those outright because
   * {@link managesCollection} claims the collection (spec 061). Only direct `DatabaseAdapter` access —
   * trusted low-level infrastructure — is below the guarantee.
   *
   * **Concurrency (spec 059):** any update that sets a non-admin role is one `updateIf()` carrying
   * {@link LAST_ADMIN_GUARD}, so the database decides "is another admin still there?" in the same
   * statement that writes — there is no read-then-write window, no post-write re-check and no
   * compensation, and it holds across independent Workers/processes on D1 and libSQL. The guard is
   * attached whenever the caller *intends* a non-admin role, whatever an earlier read showed, so a stale
   * read cannot skip it. An update that cannot remove admin privilege is an ordinary `update()`.
   *
   * Returns `null` when the user does not exist (including one deleted while this call was in flight).
   *
   * Promoting an existing user (`{ role: 'admin' }`) is a plain update that never consults or touches the
   * bootstrap claim — together with {@link createUser}, the trusted-server recovery for a database whose
   * claim was burned before spec 060 (claim present, no admin).
   */
  async updateUser(id: string, input: Partial<CreateUserInput>): Promise<AuthUser | null> {
    const db = this.getDb();
    const existing = await db.findById(this.collection, id);
    if (!existing) return null;

    // All input checks run before any hashing or write (spec 069).
    if (input.email !== undefined && !isValidEmail(normalizeEmail(input.email))) {
      throw new UserMutationError('Invalid email address', 'invalid-email');
    }
    if (!isValidName(input.name)) {
      throw new UserMutationError('Invalid name', 'invalid-name');
    }
    if (input.password !== undefined && !meetsPasswordPolicy(input.password, this.passwordLimits)) {
      throw new UserMutationError('Password does not meet requirements', 'weak-password');
    }

    const updates: DatabaseRecord = {};
    if (input.email !== undefined) updates.email = normalizeEmail(input.email);
    if (input.name !== undefined) updates.name = input.name;
    if (input.role !== undefined) updates.role = input.role;
    if (input.password !== undefined) {
      updates.passwordHash = await hashPassword(input.password, this.hashParams);
      // A password change invalidates every session issued before it (spec 058 §6) — see
      // `validateSession`'s comparison against this same field.
      updates._sessionVersion = sessionVersionOf(existing) + 1;
    }

    const credentialsChanged =
      input.email !== undefined || input.password !== undefined || input.role !== undefined;

    if (input.role === undefined || input.role === 'admin') {
      const updated = sanitizeUser(await db.update(this.collection, id, updates));
      if (credentialsChanged) await this.discardLoginCode(db, id);
      return updated;
    }

    const result = await db.updateIf(this.collection, id, updates, LAST_ADMIN_GUARD);
    if (result.applied) {
      await this.discardLoginCode(db, id);
      return sanitizeUser(result.record);
    }

    // Not applied: either the user vanished meanwhile, or the guard refused. Only this re-read can tell
    // them apart; the refusal itself was decided atomically by the database.
    if (!(await db.findById(this.collection, id))) return null;
    throw lastAdminError();
  }

  /**
   * Deletes a user. Rejects (via {@link UserMutationError}) removing the last remaining admin
   * (`'last-admin'`), and — once a runtime has wired its relation guard (spec 065) — deleting a user that
   * content or a global still references (`'referenced'`; restrict only: references are never cleared or
   * cascaded). Deleting a user who does not exist (or was deleted meanwhile) is a no-op.
   *
   * **Concurrency:** one batch — the relation guard's `assertCount`s, then a `deleteIf()` carrying
   * {@link LAST_ADMIN_GUARD} — so both invariants are decided by the database in the same transaction
   * as the delete (see {@link updateUser}). A read-only preflight before it only produces the precise
   * "N documents reference it" message; it is never what makes the delete safe. With no guard wired
   * (or nothing referencing the collection), this is the spec-059 `deleteIf()` alone.
   */
  async deleteUser(id: string): Promise<void> {
    await this.deleteUserRecord(id);
    await this.discardLoginCode(this.getDb(), id);
  }

  private async deleteUserRecord(id: string): Promise<void> {
    const db = this.getDb();
    if (this.deleteGuards.length > 0 && !(await db.findById(this.collection, id))) return;
    const assertions = this.relationGuardFor(db, id);
    if (assertions.length === 0) {
      const result = await db.deleteIf(this.collection, id, LAST_ADMIN_GUARD);
      if (result.applied) return;
      if (await db.findById(this.collection, id)) throw lastAdminError();
      return;
    }

    let referencing = 0;
    for (const assertion of assertions) {
      if (assertion.type !== 'assertCount') continue;
      const count = await db.count(assertion.collection, assertion.where);
      if (count !== assertion.equals) referencing += Math.abs(count - assertion.equals);
    }
    if (referencing > 0) {
      // Counted per referring field, so one document referencing the user twice counts twice.
      const one = referencing === 1;
      throw new UserMutationError(
        `User cannot be deleted: it is still referenced ${referencing} time${one ? '' : 's'} by content. ` +
          `Change or remove ${one ? 'that reference' : 'those references'} first.`,
        'referenced'
      );
    }

    let results;
    try {
      results = await db.atomicWrite([
        ...assertions,
        { type: 'deleteIf', collection: this.collection, id, condition: LAST_ADMIN_GUARD }
      ]);
    } catch (err) {
      // The `deleteIf` is not `requireApplied`, so only a relation assertion can fail this batch: a
      // reference appeared after the preflight. Nothing was deleted.
      if (isAtomicWriteConditionError(err)) {
        throw new UserMutationError(
          'User cannot be deleted: a document started referencing it while it was being deleted. ' +
            'Nothing was changed. Change or remove that reference first.',
          'referenced'
        );
      }
      throw err;
    }
    const deleted = results[results.length - 1];
    if (deleted?.type !== 'deleteIf') {
      throw new Error(
        'atomicWrite returned an unexpected result for the user delete batch — check the users collection'
      );
    }
    if (deleted.applied) return;
    // Not applied: the user vanished meanwhile (no-op), or the last-admin guard refused.
    if (await db.findById(this.collection, id)) throw lastAdminError();
  }

  /**
   * The wired relation assertions for deleting `id` (spec 065), checked before anything is read or
   * written: only read-only `assertCount`s, addressed to this adapter's own database (otherwise they
   * could not share the delete's transaction), and few enough to fit one atomic batch with the delete.
   * Each violation fails closed — the delete is refused rather than run unguarded.
   */
  private relationGuardFor(db: DatabaseAdapter, id: string): readonly AtomicWriteOperation[] {
    const assertions: AtomicWriteOperation[] = [];
    const seen = new Set<string>();
    for (const guard of this.deleteGuards) {
      const own = guard.assertions(id);
      if (own.length === 0) continue;
      if (own.some((assertion) => assertion.type !== 'assertCount')) {
        throw new Error(
          'A managed delete guard may only contain assertCount operations (spec 065)'
        );
      }
      if (guard.database !== db) {
        throw new Error(
          `Cannot delete user '${id}': '${this.collection}' is referenced by content, but this adapter's ` +
            `userDatabase is a different database than the content database, so the reference check ` +
            `cannot run in the same transaction as the delete (spec 065). Use one database for both.`
        );
      }
      // Runtimes sharing this adapter with the same schema hand over identical assertions.
      for (const assertion of own) {
        const key = JSON.stringify(assertion);
        if (seen.has(key)) continue;
        seen.add(key);
        assertions.push(assertion);
      }
    }
    if (assertions.length === 0) return assertions;
    if (assertions.length + 1 > ATOMIC_WRITE_MAX_OPERATIONS) {
      throw new Error(
        `Cannot delete user '${id}': checking the ${assertions.length} reference fields that point at ` +
          `'${this.collection}' together with the delete needs more than ${ATOMIC_WRITE_MAX_OPERATIONS} ` +
          `database operations, the most ForgeCMS commits atomically. Nothing was changed. Reduce the ` +
          `number of relation/upload fields referencing '${this.collection}'.`
      );
    }
    return assertions;
  }
}

function lastAdminError(): UserMutationError {
  return new UserMutationError('Cannot remove the last remaining admin', 'last-admin');
}
