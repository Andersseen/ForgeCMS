import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmailMessage, EmailSender } from '@forge-cms/core';
import { createSilentLogger, getLogger, setLogger } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { defineUsersCollection } from './user-fields.js';
import type { LoginCodeOptions } from './login-code.js';
import { UsersCollectionAuthAdapter } from './users-collection.adapter.js';

/** Captures every message; `codes` are read from the text body the way a person would read the email. */
function fakeSender() {
  const messages: EmailMessage[] = [];
  const sender: EmailSender = {
    send: (message) => {
      messages.push(message);
      return Promise.resolve({ id: `m${messages.length}` });
    }
  };
  const lastCode = (): string => {
    const match = /\b(\d{6})\b/.exec(messages.at(-1)?.text ?? '');
    if (!match) throw new Error('no code in the last message');
    return match[1]!;
  };
  return { sender, messages, lastCode };
}

const backends: [string, () => DatabaseAdapter][] = [
  ['InMemoryDatabaseAdapter', () => new InMemoryDatabaseAdapter()],
  ['LibSqlDatabaseAdapter', () => new LibSqlDatabaseAdapter('file::memory:').init()]
];

afterEach(() => {
  vi.useRealTimers();
});

describe.each(backends)('login codes on %s (spec 112)', (_name, createDb) => {
  async function setup(loginCode: Partial<LoginCodeOptions> = {}) {
    const db = createDb();
    await db.syncSchema([defineUsersCollection()]);
    const fake = fakeSender();
    const adapter = new UsersCollectionAuthAdapter({
      devMode: true,
      loginCode: { enabled: true, emailSender: fake.sender, resendCooldownSeconds: 0, ...loginCode }
    }).init({ userDatabase: db });
    await adapter.syncSchema();
    const created = await adapter.createUser({
      email: 'editor@example.com',
      password: 'password123',
      role: 'admin'
    });
    if (!created.ok) throw new Error('setup failed');
    return { db, adapter, ...fake, userId: created.user.id };
  }

  it('signs in with the emailed code and issues the same session as a password login', async () => {
    const { adapter, lastCode } = await setup();
    await adapter.requestLoginCode('Editor@Example.com ');
    const result = await adapter.verifyLoginCode('editor@example.com', lastCode());
    const password = await adapter.login('editor@example.com', 'password123');
    if (!result.ok || !password.ok) throw new Error('expected both to succeed');
    expect(result.user).toEqual(password.user);
    const session = await adapter.validateSession(result.token);
    expect(session?.user.email).toBe('editor@example.com');
    // Same claims: only the issue time may differ.
    const claims = (token: string) =>
      JSON.parse(atob(token.split('.')[0]!.replace(/-/g, '+').replace(/_/g, '/')));
    const a = claims(result.token);
    const b = claims(password.token);
    expect({ ...a, exp: 0 }).toEqual({ ...b, exp: 0 });
  });

  it('a code works once', async () => {
    const { adapter, lastCode } = await setup();
    await adapter.requestLoginCode('editor@example.com');
    const code = lastCode();
    expect((await adapter.verifyLoginCode('editor@example.com', code)).ok).toBe(true);
    expect(await adapter.verifyLoginCode('editor@example.com', code)).toEqual({
      ok: false,
      reason: 'invalid-code'
    });
  });

  it('only one of two concurrent submissions of the right code gets a session', async () => {
    const { adapter, lastCode } = await setup();
    await adapter.requestLoginCode('editor@example.com');
    const code = lastCode();
    const results = await Promise.all([
      adapter.verifyLoginCode('editor@example.com', code),
      adapter.verifyLoginCode('editor@example.com', code)
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it('expires after ttlSeconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { adapter, lastCode } = await setup({ ttlSeconds: 60 });
    await adapter.requestLoginCode('editor@example.com');
    const code = lastCode();
    vi.setSystemTime(Date.now() + 61_000);
    expect((await adapter.verifyLoginCode('editor@example.com', code)).ok).toBe(false);
  });

  it('burns the code after maxAttempts wrong guesses, even for the right code', async () => {
    const { adapter, lastCode } = await setup({ maxAttempts: 3 });
    await adapter.requestLoginCode('editor@example.com');
    const code = lastCode();
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 3; i += 1) {
      expect((await adapter.verifyLoginCode('editor@example.com', wrong)).ok).toBe(false);
    }
    expect((await adapter.verifyLoginCode('editor@example.com', code)).ok).toBe(false);
  });

  it('the last allowed attempt can still succeed', async () => {
    const { adapter, lastCode } = await setup({ maxAttempts: 3 });
    await adapter.requestLoginCode('editor@example.com');
    const code = lastCode();
    const wrong = code === '000000' ? '111111' : '000000';
    await adapter.verifyLoginCode('editor@example.com', wrong);
    await adapter.verifyLoginCode('editor@example.com', wrong);
    expect((await adapter.verifyLoginCode('editor@example.com', code)).ok).toBe(true);
  });

  it('a new request invalidates the previous pending code', async () => {
    const { adapter, lastCode, messages } = await setup();
    await adapter.requestLoginCode('editor@example.com');
    const first = lastCode();
    await adapter.requestLoginCode('editor@example.com');
    const second = lastCode();
    expect(messages).toHaveLength(2);
    if (first !== second) {
      expect((await adapter.verifyLoginCode('editor@example.com', first)).ok).toBe(false);
    }
    expect((await adapter.verifyLoginCode('editor@example.com', second)).ok).toBe(true);
  });

  it('keeps the first code valid and sends nothing inside the resend cooldown', async () => {
    const { adapter, lastCode, messages } = await setup({ resendCooldownSeconds: 60 });
    await adapter.requestLoginCode('editor@example.com');
    const code = lastCode();
    expect(await adapter.requestLoginCode('editor@example.com')).toEqual({ ok: true });
    expect(messages).toHaveLength(1);
    expect((await adapter.verifyLoginCode('editor@example.com', code)).ok).toBe(true);
  });

  it('an unknown email gets the same answer, sends nothing and creates nothing', async () => {
    const { adapter, messages, db } = await setup();
    const known = await adapter.requestLoginCode('editor@example.com');
    const unknown = await adapter.requestLoginCode('nobody@example.com');
    const malformed = await adapter.requestLoginCode('not-an-email');
    expect(unknown).toEqual(known);
    expect(malformed).toEqual(known);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.to).toBe('editor@example.com');
    expect(await db.count('_forge_login_codes')).toBe(1);
    expect((await adapter.verifyLoginCode('nobody@example.com', '123456')).ok).toBe(false);
  });

  it('refuses codes of the wrong shape without consuming an attempt', async () => {
    const { adapter, lastCode } = await setup({ maxAttempts: 1 });
    await adapter.requestLoginCode('editor@example.com');
    const code = lastCode();
    for (const bad of ['12345', '1234567', 'abcdef', '12 456', '']) {
      expect((await adapter.verifyLoginCode('editor@example.com', bad)).ok).toBe(false);
    }
    expect((await adapter.verifyLoginCode('editor@example.com', code)).ok).toBe(true);
  });

  it('a failed send is still { ok: true } and is logged without the address or code', async () => {
    const calls: unknown[][] = [];
    const previous = getLogger();
    setLogger({ ...createSilentLogger(), error: (...args: unknown[]) => void calls.push(args) });
    try {
      const failing: EmailSender = {
        send: () => Promise.reject(new TypeError('boom to editor@example.com 123456'))
      };
      const { adapter } = await setup({ emailSender: failing });
      expect(await adapter.requestLoginCode('editor@example.com')).toEqual({ ok: true });
    } finally {
      setLogger(previous);
    }
    const logged = JSON.stringify(calls);
    expect(calls.length).toBeGreaterThan(0);
    expect(logged).toContain('TypeError');
    expect(logged).not.toContain('editor@example.com');
    expect(logged).not.toMatch(/\d{6}/);
  });

  it('hands the send to waitUntil when given one', async () => {
    const { adapter, messages } = await setup();
    const pending: Promise<unknown>[] = [];
    await adapter.requestLoginCode('editor@example.com', {
      waitUntil: (p) => void pending.push(p)
    });
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect(messages).toHaveLength(1);
  });

  it('never stores the code, only a keyed hash bound to the user', async () => {
    const { adapter, lastCode, db } = await setup();
    await adapter.requestLoginCode('editor@example.com');
    const code = lastCode();
    const rows = await db.findMany({ collection: '_forge_login_codes' });
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(code);
    expect(String(rows[0]!.codeHash)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('re-reads the role per request: a demotion applies to a code-born session', async () => {
    const { adapter, lastCode, userId } = await setup();
    await adapter.createUser({
      email: 'second@example.com',
      password: 'password123',
      role: 'admin'
    });
    await adapter.requestLoginCode('editor@example.com');
    const result = await adapter.verifyLoginCode('editor@example.com', lastCode());
    if (!result.ok) throw new Error('expected success');
    await adapter.updateUser(userId, { role: 'viewer' });
    const session = await adapter.validateSession(result.token);
    expect(session?.user.role).toBe('viewer');
  });

  it('revokeSessions and a password change end a code-born session', async () => {
    const { adapter, lastCode, userId } = await setup();
    await adapter.requestLoginCode('editor@example.com');
    const first = await adapter.verifyLoginCode('editor@example.com', lastCode());
    if (!first.ok) throw new Error('expected success');
    await adapter.revokeSessions(userId);
    expect(await adapter.validateSession(first.token)).toBeNull();

    await adapter.requestLoginCode('editor@example.com');
    const second = await adapter.verifyLoginCode('editor@example.com', lastCode());
    if (!second.ok) throw new Error('expected success');
    await adapter.updateUser(userId, { password: 'another-password' });
    expect(await adapter.validateSession(second.token)).toBeNull();
  });

  it('drops a pending code when the password, role or email changes, or the user is deleted', async () => {
    const { adapter, lastCode, userId, db } = await setup();
    await adapter.createUser({
      email: 'second@example.com',
      password: 'password123',
      role: 'admin'
    });

    for (const change of [
      { password: 'new-password-1' },
      { role: 'editor' as const },
      { email: 'new@example.com' }
    ]) {
      await adapter.requestLoginCode('editor@example.com');
      const stale = lastCode();
      await adapter.updateUser(userId, change);
      const email = change.email ?? 'editor@example.com';
      expect((await adapter.verifyLoginCode(email, stale)).ok).toBe(false);
      await adapter.updateUser(userId, { email: 'editor@example.com' });
    }

    await adapter.requestLoginCode('editor@example.com');
    await adapter.deleteUser(userId);
    expect(await db.count('_forge_login_codes')).toBe(0);
  });

  it('a code is bound to its user: another user cannot redeem it', async () => {
    const { adapter, lastCode } = await setup();
    await adapter.createUser({
      email: 'other@example.com',
      password: 'password123',
      role: 'viewer'
    });
    await adapter.requestLoginCode('editor@example.com');
    expect((await adapter.verifyLoginCode('other@example.com', lastCode())).ok).toBe(false);
  });

  it('plans and syncs _forge_login_codes only when enabled', async () => {
    const db = createDb();
    await db.syncSchema([defineUsersCollection()]);
    const off = new UsersCollectionAuthAdapter({ devMode: true }).init({ userDatabase: db });
    const plan = await off.planSchema();
    expect(JSON.stringify(plan)).not.toContain('_forge_login_codes');
    const { adapter } = await setup();
    expect(JSON.stringify(await adapter.planSchema())).toBeDefined();
  });
});

describe('login codes are opt-in and validated (spec 112)', () => {
  it('is disabled by default: the flag is false and the methods refuse', async () => {
    const db = new InMemoryDatabaseAdapter();
    const adapter = new UsersCollectionAuthAdapter({ devMode: true }).init({ userDatabase: db });
    expect(adapter.loginCodeEnabled).toBe(false);
    await expect(adapter.requestLoginCode('a@b.co')).rejects.toThrow(/not enabled/);
    await expect(adapter.verifyLoginCode('a@b.co', '123456')).rejects.toThrow(/not enabled/);
    await adapter.syncSchema();
    expect(await db.findMany({ collection: '_forge_login_codes' }).catch(() => [])).toEqual([]);
  });

  it('enabled: false is the same as absent', () => {
    const adapter = new UsersCollectionAuthAdapter({
      devMode: true,
      loginCode: { enabled: false }
    });
    expect(adapter.loginCodeEnabled).toBe(false);
  });

  it('rejects an enabled config without a sender or with out-of-range numbers', () => {
    const { sender } = fakeSender();
    const make = (loginCode: LoginCodeOptions) =>
      new UsersCollectionAuthAdapter({ devMode: true, loginCode });
    expect(() => make({ enabled: true })).toThrow(/emailSender/);
    expect(() => make({ enabled: true, emailSender: sender, ttlSeconds: 5 })).toThrow(/ttlSeconds/);
    expect(() => make({ enabled: true, emailSender: sender, maxAttempts: 0 })).toThrow(
      /maxAttempts/
    );
    expect(() => make({ enabled: true, emailSender: sender, resendCooldownSeconds: 601 })).toThrow(
      /resendCooldownSeconds/
    );
  });
});
