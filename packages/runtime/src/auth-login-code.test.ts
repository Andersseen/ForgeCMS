/**
 * Spec 112: the login-code HTTP handlers — opt-in (404 when off), identical answers for known and
 * unknown addresses, the same session/cookie as `handleLogin`, throttled before any adapter work.
 */
import { describe, expect, it, vi } from 'vitest';
import type { EmailMessage, EmailSender } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import type { ApiContext } from '@forge-cms/api';
import { ForgeCmsRuntime } from './runtime.js';
import type { AuthAttempt, AuthAttemptThrottle } from './auth-handlers.js';
import {
  handleLogin,
  handleLoginCodeRequest,
  handleLoginCodeVerify,
  handleMe
} from './auth-handlers.js';
import { DatabaseAuthThrottle, rateLimitBindingAuthThrottle } from './auth-throttle.js';

function fakeSender() {
  const messages: EmailMessage[] = [];
  const sender: EmailSender = {
    send: (message) => {
      messages.push(message);
      return Promise.resolve({ id: String(messages.length) });
    }
  };
  const lastCode = () => /\b(\d{6})\b/.exec(messages.at(-1)!.text)![1]!;
  return { sender, messages, lastCode };
}

async function build(enabled = true) {
  const fake = fakeSender();
  const db = new InMemoryDatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter({
    devMode: true,
    ...(enabled && {
      loginCode: { enabled: true, emailSender: fake.sender, resendCooldownSeconds: 0 }
    })
  });
  const runtime = new ForgeCmsRuntime({
    collections: [defineUsersCollection()],
    adapters: { database: db, auth, storage: new InMemoryStorageAdapter() },
    env: { userDatabase: db }
  });
  runtime.init();
  await runtime.syncSchema();
  await auth.createUser({ email: 'editor@example.com', password: 'password123', role: 'admin' });
  return { runtime, db, auth, ...fake };
}

function ctx(
  path: string,
  body: unknown,
  headers: Record<string, string> = {}
): ApiContext<unknown> {
  return {
    request: new Request(`https://forge.test${path}`, {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body)
    }),
    env: {}
  };
}

const request = (body: unknown, headers?: Record<string, string>) =>
  ctx('/api/auth/login-code/request', body, headers);
const verify = (body: unknown, headers?: Record<string, string>) =>
  ctx('/api/auth/login-code/verify', body, headers);

describe('login-code handlers (spec 112)', () => {
  it('answer 404 when the adapter has not enabled the feature, before reading the body', async () => {
    const { runtime, messages } = await build(false);
    const r1 = await handleLoginCodeRequest(request('not json'), { runtime });
    const r2 = await handleLoginCodeVerify(verify('not json'), { runtime });
    expect([r1.status, r2.status]).toEqual([404, 404]);
    expect(messages).toHaveLength(0);
  });

  it('answer 404 for an adapter without the methods', async () => {
    const { runtime } = await build(true);
    const bare = {
      ...runtime,
      adapters: {
        ...runtime.adapters,
        auth: { ...runtime.adapters.auth, loginCodeEnabled: undefined }
      }
    };
    const response = await handleLoginCodeRequest(request({ email: 'a@b.co' }), {
      runtime: bare as unknown as typeof runtime
    });
    expect(response.status).toBe(404);
  });

  it('request: the same 200 body for a known and an unknown address; mail only to the known one', async () => {
    const { runtime, messages } = await build();
    const known = await handleLoginCodeRequest(request({ email: 'Editor@Example.com' }), {
      runtime
    });
    const unknown = await handleLoginCodeRequest(request({ email: 'nobody@example.com' }), {
      runtime
    });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(await known.text()).toBe(await unknown.text());
    expect(messages.map((m) => m.to)).toEqual(['editor@example.com']);
  });

  it('request: 400 for a missing or malformed email, and the response never contains the code', async () => {
    const { runtime, lastCode } = await build();
    for (const body of [{}, { email: 5 }, { email: 'nope' }, '[]', 'x']) {
      const response = await handleLoginCodeRequest(request(body), { runtime });
      expect(response.status).toBe(400);
    }
    const ok = await handleLoginCodeRequest(request({ email: 'editor@example.com' }), { runtime });
    expect(await ok.text()).not.toContain(lastCode());
  });

  it('verify: signs in with the same session and cookie as handleLogin', async () => {
    const { runtime, lastCode, db } = await build();
    await handleLoginCodeRequest(request({ email: 'editor@example.com' }), { runtime });
    const response = await handleLoginCodeVerify(
      verify({ email: 'editor@example.com', code: lastCode() }),
      { runtime, cookie: { secure: false } }
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { token: string; user: { email: string } } };
    expect(body.data.user.email).toBe('editor@example.com');

    const cookie = response.headers.get('set-cookie')!;
    const password = await handleLogin(
      ctx('/api/auth/login', { email: 'editor@example.com', password: 'password123' }),
      { runtime, cookie: { secure: false } }
    );
    const shape = (value: string) => value.replace(/forge_session=[^;]+/, 'forge_session=T');
    expect(shape(cookie)).toBe(shape(password.headers.get('set-cookie')!));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Max-Age=86400');

    const me = await handleMe(
      {
        request: new Request('https://forge.test/api/auth/me', {
          headers: { authorization: `Bearer ${body.data.token}` }
        }),
        env: { userDatabase: db }
      },
      { runtime }
    );
    expect(me.status).toBe(200);
  });

  it('verify: every failure is the same generic 401; a missing field is 400', async () => {
    const { runtime } = await build();
    await handleLoginCodeRequest(request({ email: 'editor@example.com' }), { runtime });
    const wrong = await handleLoginCodeVerify(
      verify({ email: 'editor@example.com', code: '000000' }),
      { runtime }
    );
    const unknown = await handleLoginCodeVerify(
      verify({ email: 'nobody@example.com', code: '000000' }),
      { runtime }
    );
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.text()).toBe(await unknown.text());
    expect(
      (await handleLoginCodeVerify(verify({ email: 'editor@example.com' }), { runtime })).status
    ).toBe(400);
  });

  it('hands the background send to waitUntil', async () => {
    const { runtime, messages } = await build();
    const pending: Promise<unknown>[] = [];
    await handleLoginCodeRequest(request({ email: 'editor@example.com' }), {
      runtime,
      waitUntil: (p) => void pending.push(p)
    });
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect(messages).toHaveLength(1);
  });

  it('throttle: called once per attempt with the canonical identifier, before any adapter work', async () => {
    const { runtime, auth, messages } = await build();
    const seen: AuthAttempt[] = [];
    const deny: AuthAttemptThrottle = (attempt) => {
      seen.push(attempt);
      return { allowed: false, retryAfterSeconds: 7 };
    };
    const requestSpy = vi.spyOn(auth, 'requestLoginCode');
    const verifySpy = vi.spyOn(auth, 'verifyLoginCode');
    const a = await handleLoginCodeRequest(request({ email: ' Editor@Example.com' }), {
      runtime,
      throttle: deny
    });
    const b = await handleLoginCodeVerify(verify({ email: 'editor@example.com', code: '123456' }), {
      runtime,
      throttle: deny
    });
    expect([a.status, b.status]).toEqual([429, 429]);
    expect(a.headers.get('retry-after')).toBe('7');
    expect(seen.map((s) => [s.action, s.identifier])).toEqual([
      ['login-code-request', 'editor@example.com'],
      ['login-code-verify', 'editor@example.com']
    ]);
    expect(requestSpy).not.toHaveBeenCalled();
    expect(verifySpy).not.toHaveBeenCalled();
    expect(messages).toHaveLength(0);
  });

  it('DatabaseAuthThrottle: per-account request budget, per-client verify budget, independent of login', async () => {
    const { runtime, db, messages } = await build();
    const limiter = new DatabaseAuthThrottle({ database: db });
    await limiter.syncSchema();
    const throttle = limiter.forClient('203.0.113.9');

    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      statuses.push(
        (
          await handleLoginCodeRequest(request({ email: 'editor@example.com' }), {
            runtime,
            throttle
          })
        ).status
      );
    }
    expect(statuses).toEqual([200, 200, 200, 429]); // 3 per account per window
    expect(messages).toHaveLength(3);

    const verifyStatuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      verifyStatuses.push(
        (
          await handleLoginCodeVerify(verify({ email: 'editor@example.com', code: '000000' }), {
            runtime,
            throttle
          })
        ).status
      );
    }
    expect(verifyStatuses.slice(0, 10).every((s) => s === 401 || s === 200)).toBe(true);
    expect(verifyStatuses[10]).toBe(429);

    // Login keeps its own, untouched budget.
    const login = await handleLogin(
      ctx('/api/auth/login', { email: 'editor@example.com', password: 'password123' }),
      { runtime, throttle }
    );
    expect(login.status).toBe(200);
  });

  it('the binding adapter limits requests by client and account, verifies by client only', async () => {
    const keys: string[] = [];
    const binding = {
      limit: ({ key }: { key: string }) => (keys.push(key), Promise.resolve({ success: true }))
    };
    const throttle = rateLimitBindingAuthThrottle({
      client: binding,
      account: binding,
      clientKey: () => 'c1'
    });
    const req = new Request('https://forge.test');
    await throttle({ action: 'login-code-request', identifier: 'a@b.co', request: req });
    await throttle({ action: 'login-code-verify', identifier: 'a@b.co', request: req });
    await throttle({ action: 'login', identifier: 'a@b.co', request: req });
    expect(keys).toEqual([
      'login-code-request:client:c1',
      'login-code-request:account:a@b.co',
      'login-code-verify:client:c1',
      'login:client:c1',
      'login:account:a@b.co'
    ]);
  });
});
