/** Spec 113: secure first-administrator provisioning. Negative cases first; no real secret is used. */
import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import type { ApiContext } from '@forge-cms/api';
import { ForgeCmsRuntime } from './runtime.js';
import { createForgeRouter } from './router.js';
import { BOOTSTRAP_SECRET_HEADER, handleBootstrapAdmin, handleMe } from './auth-handlers.js';

const SECRET = 'test-installation-secret-0123456789';

async function build() {
  const db = new InMemoryDatabaseAdapter();
  const runtime = new ForgeCmsRuntime({
    collections: [
      defineUsersCollection(),
      defineCollection({ slug: 'notes', fields: { title: defineField.text() } })
    ],
    adapters: { database: db, auth: new UsersCollectionAuthAdapter({ devMode: true }) },
    env: { userDatabase: db }
  });
  runtime.init();
  await runtime.syncSchema();
  return runtime;
}

function req(body: unknown, headers: Record<string, string> = {}, raw?: string): Request {
  return new Request('https://forge.test/api/v1/auth/bootstrap', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: raw ?? JSON.stringify(body)
  });
}
const usersOf = (runtime: ForgeCmsRuntime) =>
  (runtime.adapters.auth as UsersCollectionAuthAdapter).listUsers();
const ctx = (request: Request): ApiContext<unknown> => ({ request, env: {} });
const good = { email: 'Admin@Example.com', password: 'correct horse battery' };
const authed = { [BOOTSTRAP_SECRET_HEADER]: SECRET };

describe('handleBootstrapAdmin (spec 113)', () => {
  it('throws a configuration error when neither a secret nor the explicit relaxation is set', async () => {
    const runtime = await build();
    await expect(handleBootstrapAdmin(ctx(req(good)), { runtime })).rejects.toThrow(/secret/);
  });

  it('rejects a configured secret that is too short', async () => {
    const runtime = await build();
    await expect(
      handleBootstrapAdmin(ctx(req(good, { [BOOTSTRAP_SECRET_HEADER]: 'short' })), {
        runtime,
        secret: 'short'
      })
    ).rejects.toThrow(/at least 16/);
  });

  it('answers 401 for a missing or wrong secret and creates nothing', async () => {
    const runtime = await build();
    for (const headers of [{}, { [BOOTSTRAP_SECRET_HEADER]: 'wrong-wrong-wrong-wrong' }]) {
      const res = await handleBootstrapAdmin(ctx(req(good, headers)), { runtime, secret: SECRET });
      expect(res.status).toBe(401);
      expect(JSON.stringify(await res.json())).not.toContain(SECRET);
    }
    expect(await usersOf(runtime)).toHaveLength(0);
  });

  it('resolves the secret from the request env (a Cloudflare binding), per request', async () => {
    const runtime = await build();
    const bound: ApiContext<{ SETUP_TOKEN?: string }> = {
      request: req(good, { [BOOTSTRAP_SECRET_HEADER]: SECRET }),
      env: { SETUP_TOKEN: SECRET }
    };
    const res = await handleBootstrapAdmin(bound, {
      runtime: runtime as never,
      secret: (env) => env.SETUP_TOKEN
    });
    expect(res.status).toBe(201);
    // A binding that is missing is a configuration error, never an open endpoint.
    await expect(
      handleBootstrapAdmin(
        { request: req(good, { [BOOTSTRAP_SECRET_HEADER]: SECRET }), env: {} },
        { runtime: runtime as never, secret: (env: { SETUP_TOKEN?: string }) => env.SETUP_TOKEN }
      )
    ).rejects.toThrow(/secret/);
  });

  it('provisions an administrator with the secret, without a cookie or token by default', async () => {
    const runtime = await build();
    const res = await handleBootstrapAdmin(ctx(req({ ...good, role: 'viewer' }, authed)), {
      runtime,
      secret: SECRET
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('set-cookie')).toBeNull();
    const body = (await res.json()) as { data: { user: Record<string, unknown>; token?: string } };
    expect(body.data.token).toBeUndefined();
    expect(body.data.user).toMatchObject({ email: 'admin@example.com', role: 'admin' });
    expect(JSON.stringify(body)).not.toMatch(/passwordHash/);
  });

  it('signs the administrator in only when startSession is set', async () => {
    const runtime = await build();
    const res = await handleBootstrapAdmin(ctx(req(good, authed)), {
      runtime,
      secret: SECRET,
      startSession: true
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
    const me = await handleMe(
      ctx(new Request('https://forge.test/api/v1/auth/me', { headers: { cookie } })),
      { runtime }
    );
    expect(me.status).toBe(200);
  });

  it('answers 409 after initialization, and a wrong secret still gets 401 (no state leak)', async () => {
    const runtime = await build();
    await handleBootstrapAdmin(ctx(req(good, authed)), { runtime, secret: SECRET });
    const again = await handleBootstrapAdmin(
      ctx(req({ ...good, email: 'b@example.com' }, authed)),
      { runtime, secret: SECRET }
    );
    expect(again.status).toBe(409);
    const probe = await handleBootstrapAdmin(ctx(req(good)), { runtime, secret: SECRET });
    expect(probe.status).toBe(401);
    expect(await usersOf(runtime)).toHaveLength(1);
  });

  it('answers 409 and creates no account when a user already exists via public signup', async () => {
    const runtime = await build();
    await runtime.adapters.auth.signup?.({
      email: 'first@example.com',
      password: 'correct horse battery'
    });
    const res = await handleBootstrapAdmin(ctx(req(good, authed)), { runtime, secret: SECRET });
    expect(res.status).toBe(409);
    expect(await usersOf(runtime)).toHaveLength(1);
  });

  it('keeps public signup from bypassing the installation secret (spec 120)', async () => {
    const runtime = await build();
    const router = createForgeRouter({
      getRuntime: () => runtime,
      routes: { signup: true, bootstrap: { secret: SECRET } }
    });
    const post = (path: string, email: string, headers: Record<string, string> = {}) =>
      router({
        env: { userDatabase: runtime.adapters.database as InMemoryDatabaseAdapter },
        request: new Request(`https://forge.test/api/auth/${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body: JSON.stringify({ email, password: good.password })
        })
      });

    const early = await Promise.all(
      Array.from({ length: 5 }, (_, i) => post('signup', `intruder${i}@example.com`))
    );
    expect(early.map((res) => res.status)).toEqual([404, 404, 404, 404, 404]);
    expect(await usersOf(runtime)).toEqual([]);

    expect((await post('bootstrap', good.email)).status).toBe(401);
    expect((await post('bootstrap', good.email, authed)).status).toBe(201);
    const late = await post('signup', 'reader@example.com');
    expect(late.status).toBe(201);
    expect(((await late.json()) as { data: { user: unknown } }).data.user).toMatchObject({
      role: 'viewer'
    });
  });

  it('lets exactly one of many competing first requests win, and persists nothing for the rest', async () => {
    const runtime = await build();
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        handleBootstrapAdmin(
          ctx(req({ email: `admin${i}@example.com`, password: 'correct horse battery' }, authed)),
          {
            runtime,
            secret: SECRET
          }
        )
      )
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(7);
    const users = await usersOf(runtime);
    expect(users).toHaveLength(1);
    expect(users[0]?.role).toBe('admin');
  });

  it('validates the password policy and bounds the body', async () => {
    const runtime = await build();
    const weak = await handleBootstrapAdmin(ctx(req({ ...good, password: 'short' }, authed)), {
      runtime,
      secret: SECRET
    });
    expect(weak.status).toBe(400);
    const huge = await handleBootstrapAdmin(ctx(req(null, authed, 'x'.repeat(20_000))), {
      runtime,
      secret: SECRET
    });
    expect(huge.status).toBe(413);
    expect(await usersOf(runtime)).toHaveLength(0);
  });

  it('honours the host throttle before checking the secret', async () => {
    const runtime = await build();
    const res = await handleBootstrapAdmin(ctx(req(good)), {
      runtime,
      secret: SECRET,
      throttle: () => ({ allowed: false, retryAfterSeconds: 30 })
    });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('30');
  });

  it('works without a secret only with the explicit insecure relaxation', async () => {
    const runtime = await build();
    const res = await handleBootstrapAdmin(ctx(req(good)), {
      runtime,
      insecureAllowWithoutSecret: true
    });
    expect(res.status).toBe(201);
  });

  it('resolves the secret lazily from a function (Cloudflare bindings)', async () => {
    const runtime = await build();
    const res = await handleBootstrapAdmin(ctx(req(good, authed)), {
      runtime,
      secret: () => SECRET
    });
    expect(res.status).toBe(201);
  });
});
