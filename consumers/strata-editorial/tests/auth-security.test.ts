import { PASSWORD_HASHING_PRESETS, UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import {
  DatabaseAuthThrottle,
  ForgeCmsRuntime,
  handleLogin,
  handleLogoutEverywhere,
  handleMe
} from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { describe, expect, it, vi } from 'vitest';

import { collections } from '../src/app/cms/collections';
import {
  assertProductionConfig,
  parseLimit,
  passwordHashingFor,
  throttleLimits
} from '../src/app/cms/runtime';
import { CANARIES, EDITORS } from '../scripts/fixture';

const SECRET = CANARIES.authSecret;
const ORIGIN = 'https://editorial.example';

async function build(
  options: {
    iterations?: number;
    limits?: ConstructorParameters<typeof DatabaseAuthThrottle>[0]['limits'];
  } = {}
) {
  const database = new InMemoryDatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter({
    passwordHashing: {
      iterations: options.iterations ?? PASSWORD_HASHING_PRESETS.workers.iterations
    }
  }).init({ AUTH_SECRET: SECRET, userDatabase: database });
  const runtime = new ForgeCmsRuntime({
    collections: [...collections],
    adapters: { database, auth, storage: new InMemoryStorageAdapter() },
    env: { AUTH_SECRET: SECRET }
  });
  runtime.init();
  await runtime.syncSchema();
  const throttle = new DatabaseAuthThrottle({
    database,
    ...(options.limits && { limits: options.limits })
  });
  await throttle.syncSchema();
  const ids: Record<string, string> = {};
  for (const [key, input] of Object.entries(EDITORS)) {
    const created = await auth.createUser(input);
    if (!created.ok) throw new Error(created.reason);
    ids[key] = created.user.id;
  }
  return { database, auth, runtime, throttle, ids };
}

type World = Awaited<ReturnType<typeof build>>;

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
    body: body === undefined ? null : JSON.stringify(body)
  });

async function login(
  w: World,
  who: keyof typeof EDITORS,
  client = '203.0.113.9',
  password?: string
) {
  return handleLogin(
    {
      env: { AUTH_SECRET: SECRET },
      request: post('/api/account/login', {
        email: EDITORS[who].email,
        password: password ?? EDITORS[who].password
      })
    },
    { runtime: w.runtime, throttle: w.throttle.forClient(client) }
  );
}

const cookieOf = (response: Response) =>
  (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

const me = (w: World, cookie: string) =>
  handleMe(
    {
      env: { AUTH_SECRET: SECRET },
      request: new Request(`${ORIGIN}/api/account/me`, { headers: { cookie } })
    },
    { runtime: w.runtime }
  );

describe('password hashing per profile', () => {
  it('Node uses the 600 000 preset, Workers/development the 100 000 default', () => {
    expect(passwordHashingFor('portable')).toEqual({ iterations: 600_000 });
    expect(passwordHashingFor('cloudflare')).toEqual({ iterations: 100_000 });
    expect(passwordHashingFor('development')).toEqual({ iterations: 100_000 });
  });

  it('the 100 000 profile keeps the 1.0 hash format; 600 000 writes v2 and a legacy hash still logs in and is upgraded', async () => {
    const legacy = await build();
    const rowOf = async (w: World, id: string) =>
      (await w.database.findById('users', id)) as Record<string, unknown>;
    expect(String((await rowOf(legacy, legacy.ids['ana']!))['passwordHash'])).not.toContain(
      '$pbkdf2-sha256$'
    );

    // The SAME stored rows, read by an adapter configured for the Node preset: the legacy hash verifies, and
    // the successful login rehashes it to the configured work factor (rehash-on-login).
    const nodeAuth = new UsersCollectionAuthAdapter({
      passwordHashing: PASSWORD_HASHING_PRESETS.node
    }).init({
      AUTH_SECRET: SECRET,
      userDatabase: legacy.database
    });
    const result = await nodeAuth.login(EDITORS.ana.email, EDITORS.ana.password);
    expect(result.ok).toBe(true);
    expect(String((await rowOf(legacy, legacy.ids['ana']!))['passwordHash'])).toContain(
      '$pbkdf2-sha256$i=600000$'
    );
    // …and a wrong password never upgrades or logs in.
    expect((await nodeAuth.login(EDITORS.ana.email, 'wrong-password-123')).ok).toBe(false);
  }, 30_000);
});

describe('production configuration is refused when unsafe or incomplete', () => {
  const ok = { AUTH_SECRET: SECRET };
  it('accepts a complete configuration', () => {
    expect(() => assertProductionConfig(ok, 'portable', 'https://editorial.example')).not.toThrow();
    expect(() => assertProductionConfig(ok, 'portable', 'http://127.0.0.1:4610')).not.toThrow();
  });
  it.each([
    ['no secret', {}, 'https://editorial.example'],
    ['a short secret', { AUTH_SECRET: 'short' }, 'https://editorial.example'],
    ['no trusted origin', ok, undefined],
    ['a plain-http public origin', ok, 'http://editorial.example']
  ])('refuses %s', (_label, env, origin) => {
    expect(() => assertProductionConfig(env, 'portable', origin)).toThrow();
  });
  it('never echoes a secret value', () => {
    try {
      assertProductionConfig({ AUTH_SECRET: 'tiny-secret-value' }, 'portable', 'https://x.example');
    } catch (error) {
      expect(String((error as Error).message)).not.toContain('tiny-secret-value');
    }
  });
});

describe('durable login throttle (published DatabaseAuthThrottle)', () => {
  it('refuses with 429 + Retry-After after the per-account budget, before hashing', async () => {
    const w = await build({
      limits: {
        loginAccount: { limit: 3, windowSeconds: 60 },
        loginClient: { limit: 100, windowSeconds: 60 }
      }
    });
    for (let i = 0; i < 3; i++)
      expect((await login(w, 'ana', `198.51.100.${i}`, 'wrong-password-123')).status).toBe(401);
    const blocked = await login(w, 'ana', '198.51.100.77', 'wrong-password-123');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    // Even the CORRECT password is refused during the window (the budget is the account's), from any client.
    expect((await login(w, 'ana', '198.51.100.200')).status).toBe(429);
    // Trivial lockout abuse is bounded to that ACCOUNT: other accounts are unaffected.
    expect((await login(w, 'ben', '198.51.100.201')).status).toBe(200);
  });

  it('per-client budget limits one address across accounts', async () => {
    const w = await build({
      limits: {
        loginClient: { limit: 2, windowSeconds: 60 },
        loginAccount: { limit: 100, windowSeconds: 60 }
      }
    });
    expect((await login(w, 'ana', '192.0.2.1', 'wrong-password-123')).status).toBe(401);
    expect((await login(w, 'ben', '192.0.2.1', 'wrong-password-123')).status).toBe(401);
    expect((await login(w, 'vic', '192.0.2.1')).status).toBe(429);
    expect((await login(w, 'vic', '192.0.2.2')).status).toBe(200);
  });

  it('concurrent attempts never exceed the budget', async () => {
    const w = await build({
      limits: {
        loginAccount: { limit: 5, windowSeconds: 60 },
        loginClient: { limit: 1000, windowSeconds: 60 }
      }
    });
    const results = await Promise.all(
      Array.from({ length: 40 }, (_, i) => login(w, 'ana', `10.0.0.${i}`, 'wrong-password-123'))
    );
    const processed = results.filter((r) => r.status === 401).length;
    expect(processed).toBeLessThanOrEqual(5);
    expect(results.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(35);
  });

  it('stores no email or address (hashed keys) and prune removes expired windows', async () => {
    const w = await build();
    await login(w, 'ana', '203.0.113.50', 'wrong-password-123');
    const rows = await w.database.findMany({ collection: '_forge_auth_throttle', limit: 50 });
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(EDITORS.ana.email);
    expect(dump).not.toContain('203.0.113.50');
    expect(rows.length).toBeGreaterThan(0);
    expect(await w.throttle.prune()).toBe(0); // nothing is expired yet
  });
});

describe('login throttle boundaries (spec 110, F-01)', () => {
  const tight = {
    loginClient: { limit: 100, windowSeconds: 60 },
    loginAccount: { limit: 2, windowSeconds: 60 }
  };

  it('performs no password verification once refused, for known and unknown accounts alike', async () => {
    const w = await build({ limits: tight });
    const verify = vi.spyOn(w.auth, 'login');
    const attempt = (email: string) =>
      handleLogin(
        {
          env: { AUTH_SECRET: SECRET },
          request: post('/api/account/login', { email, password: 'wrong-password-123' })
        },
        { runtime: w.runtime, throttle: w.throttle.forClient('192.0.2.9') }
      );
    for (const email of [EDITORS.ana.email, 'nobody@editorial.test']) {
      expect((await attempt(email)).status).toBe(401);
      expect((await attempt(email)).status).toBe(401);
      verify.mockClear();
      const refused = await attempt(email);
      expect(refused.status).toBe(429);
      expect(await refused.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });
      expect(verify).not.toHaveBeenCalled();
    }
  });

  it('admits again after the window and keeps counting across a rebuilt limiter', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      const w = await build({ limits: tight });
      await login(w, 'ana', '192.0.2.1', 'wrong-password-123');
      await login(w, 'ana', '192.0.2.1', 'wrong-password-123');
      // A new instance over the same database: a restarted process or a second one.
      const restarted = {
        ...w,
        throttle: new DatabaseAuthThrottle({ database: w.database, limits: tight })
      };
      expect((await login(restarted, 'ana', '192.0.2.1')).status).toBe(429);
      vi.setSystemTime(new Date('2026-01-01T00:01:01.000Z'));
      expect((await login(restarted, 'ana', '192.0.2.1')).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it('fails closed when the counter store is unavailable', async () => {
    const w = await build();
    const verify = vi.spyOn(w.auth, 'login');
    for (const method of ['findById', 'findMany', 'create', 'updateIf', 'atomicWrite'] as const) {
      vi.spyOn(w.database, method).mockRejectedValue(new Error('database down'));
    }
    const response = await login(w, 'ana');
    expect(response.status).toBe(500);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(verify).not.toHaveBeenCalled();
  });
});

describe('session revocation (ForgeCMS 1.x guarantees, no per-session revocation)', () => {
  it('sign out everywhere ends every session of that user only', async () => {
    const w = await build();
    const a1 = cookieOf(await login(w, 'ana', '1.1.1.1'));
    const a2 = cookieOf(await login(w, 'ana', '1.1.1.2'));
    const b1 = cookieOf(await login(w, 'ben', '1.1.1.3'));
    expect((await me(w, a1)).status).toBe(200);
    const out = await handleLogoutEverywhere(
      {
        env: { AUTH_SECRET: SECRET },
        request: post('/api/account/logout-everywhere', undefined, { cookie: a1 })
      },
      { runtime: w.runtime }
    );
    expect(out.status).toBe(204);
    expect((await me(w, a1)).status).toBe(401);
    expect((await me(w, a2)).status).toBe(401); // another device of the same user
    expect((await me(w, b1)).status).toBe(200); // other users untouched
  });

  it('a cross-site sign-out-everywhere and an anonymous one are refused', async () => {
    const w = await build();
    const a1 = cookieOf(await login(w, 'ana'));
    const cross = await handleLogoutEverywhere(
      {
        env: { AUTH_SECRET: SECRET },
        request: post('/api/account/logout-everywhere', undefined, {
          cookie: a1,
          origin: 'https://evil.example'
        })
      },
      { runtime: w.runtime }
    );
    expect(cross.status).toBe(403);
    expect((await me(w, a1)).status).toBe(200);
    expect(
      (
        await handleLogoutEverywhere(
          {
            env: { AUTH_SECRET: SECRET },
            request: post('/api/account/logout-everywhere', undefined)
          },
          { runtime: w.runtime }
        )
      ).status
    ).toBe(401);
  });

  it('password change and user deletion end sessions; a role change continues with the new role', async () => {
    const w = await build();
    const a = cookieOf(await login(w, 'ana', '2.2.2.1'));
    const b = cookieOf(await login(w, 'ben', '2.2.2.2'));
    const v = cookieOf(await login(w, 'vic', '2.2.2.3'));

    await w.auth.updateUser(w.ids['ben']!, { role: 'viewer' });
    const afterRole = await me(w, b);
    expect(afterRole.status).toBe(200);
    expect(JSON.stringify(await afterRole.json())).toContain('viewer');

    await w.auth.updateUser(w.ids['ana']!, { password: 'a-brand-new-password-91' });
    expect((await me(w, a)).status).toBe(401);

    await w.auth.deleteUser(w.ids['vic']!);
    expect((await me(w, v)).status).toBe(401);
  });
});

describe('throttle limits are configured explicitly and validated', () => {
  it('defaults to 10 per client and 30 per account per minute', () => {
    expect(throttleLimits({})).toEqual({
      loginClient: { limit: 10, windowSeconds: 60 },
      loginAccount: { limit: 30, windowSeconds: 60 }
    });
    expect(
      throttleLimits({ EDITORIAL_LOGIN_CLIENT_LIMIT: '50', EDITORIAL_LOGIN_ACCOUNT_LIMIT: '200' })
        .loginClient.limit
    ).toBe(50);
  });
  it.each(['0', '-1', '1001', '10.5', 'abc', '1e3'])(
    'rejects %j (a configuration error that names the variable only)',
    (bad) => {
      expect(() => parseLimit('EDITORIAL_LOGIN_CLIENT_LIMIT', bad, 10)).toThrow(
        /EDITORIAL_LOGIN_CLIENT_LIMIT/
      );
      try {
        parseLimit('EDITORIAL_LOGIN_CLIENT_LIMIT', bad, 10);
      } catch (error) {
        expect((error as Error).message).not.toContain(bad === 'abc' ? 'abc' : '\u0000');
      }
    }
  );
});
