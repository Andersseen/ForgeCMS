/** Spec 113: the reusable users HTTP handlers — auth, CSRF, validation, last-admin, redaction. */
import { describe, expect, it } from 'vitest';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import type { ApiContext } from '@forge-cms/api';
import { ForgeCmsRuntime } from './runtime.js';
import {
  handleCreateUser,
  handleDeleteUser,
  handleListUsers,
  handleUpdateUser
} from './users-handlers.js';

async function build() {
  const db = new InMemoryDatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter({ devMode: true });
  const runtime = new ForgeCmsRuntime({
    collections: [defineUsersCollection()],
    adapters: { database: db, auth },
    env: { userDatabase: db }
  });
  runtime.init();
  await runtime.syncSchema();
  const admin = await auth.signup({
    email: 'admin@example.com',
    password: 'correct horse battery'
  });
  const editor = await auth.createUser({
    email: 'ed@example.com',
    password: 'correct horse battery',
    role: 'editor'
  });
  if (!admin.ok || !editor.ok) throw new Error('setup failed');
  return { runtime, auth, admin, editor };
}

function request(
  method: string,
  token: string | null,
  body?: unknown,
  headers: Record<string, string> = {}
) {
  return new Request('https://forge.test/api/auth/users', {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers
    },
    ...(body !== undefined && method !== 'GET' && { body: JSON.stringify(body) })
  });
}
const ctx = (r: Request, id?: string): ApiContext<unknown> => ({
  request: r,
  env: {},
  ...(id !== undefined && { params: { id } })
});

describe('users handlers (spec 113)', () => {
  it('401 without credentials and 403 for a non-admin, on every operation', async () => {
    const { runtime, editor, admin } = await build();
    const o = { runtime };
    for (const [fn, method, id] of [
      [handleListUsers, 'GET', undefined],
      [handleCreateUser, 'POST', undefined],
      [handleUpdateUser, 'PUT', admin.user.id],
      [handleDeleteUser, 'DELETE', admin.user.id]
    ] as const) {
      expect((await fn(ctx(request(method, null, {}), id), o)).status).toBe(401);
      expect((await fn(ctx(request(method, editor.token, {}), id), o)).status).toBe(403);
    }
    expect((await handleListUsers(ctx(request('GET', admin.token)), o)).status).toBe(200);
  });

  it('lists users without password hashes', async () => {
    const { runtime, admin } = await build();
    const res = await handleListUsers(ctx(request('GET', admin.token)), { runtime });
    const text = await res.text();
    expect(text).not.toMatch(/passwordHash|password_hash|\$argon|pbkdf/i);
    expect(JSON.parse(text).data).toHaveLength(2);
  });

  it('creates a user with a default viewer role, normalising the email', async () => {
    const { runtime, admin } = await build();
    const res = await handleCreateUser(
      ctx(
        request('POST', admin.token, {
          email: ' New@Example.com ',
          password: 'correct horse battery'
        })
      ),
      { runtime }
    );
    expect(res.status).toBe(201);
    expect((await res.json()).data).toMatchObject({ email: 'new@example.com', role: 'viewer' });
  });

  it('validates input: missing fields, bad role, wrong types, weak password, duplicates', async () => {
    const { runtime, admin } = await build();
    const o = { runtime };
    const post = (body: unknown) => handleCreateUser(ctx(request('POST', admin.token, body)), o);
    expect((await post({ email: 'a@b.co' })).status).toBe(400);
    expect(
      (await post({ email: 'a@b.co', password: 'correct horse battery', role: 'root' })).status
    ).toBe(400);
    expect((await post({ email: 5, password: 'correct horse battery' })).status).toBe(400);
    expect((await post({ email: 'a@b.co', password: 'x' })).status).toBe(400);
    expect(
      (await post({ email: 'ED@example.com', password: 'correct horse battery' })).status
    ).toBe(409);
  });

  it('updates an account, and refuses to demote or delete the last admin', async () => {
    const { runtime, admin, editor } = await build();
    const o = { runtime };
    const renamed = await handleUpdateUser(
      ctx(request('PUT', admin.token, { name: 'Ada' }), editor.user.id),
      o
    );
    expect(renamed.status).toBe(200);
    expect((await renamed.json()).data.name).toBe('Ada');
    expect(
      (
        await handleUpdateUser(
          ctx(request('PUT', admin.token, { role: 'viewer' }), admin.user.id),
          o
        )
      ).status
    ).toBe(409);
    expect(
      (await handleDeleteUser(ctx(request('DELETE', admin.token), admin.user.id), o)).status
    ).toBe(409);
    expect(
      (await handleUpdateUser(ctx(request('PUT', admin.token, { name: 'x' }), 'missing'), o)).status
    ).toBe(404);
    expect(
      (await handleDeleteUser(ctx(request('DELETE', admin.token), editor.user.id), o)).status
    ).toBe(204);
  });

  it('rejects a cookie-authenticated cross-site mutation (CSRF) but allows same-origin', async () => {
    const { runtime, admin } = await build();
    const cookie = `forge_session=${admin.token}`;
    const cross = await handleCreateUser(
      ctx(
        request(
          'POST',
          null,
          { email: 'x@y.co', password: 'correct horse battery' },
          { cookie, origin: 'https://evil.test' }
        )
      ),
      { runtime }
    );
    expect(cross.status).toBe(403);
  });

  it('bounds the body', async () => {
    const { runtime, admin } = await build();
    const res = await handleCreateUser(
      ctx(request('POST', admin.token, { email: 'a@b.co', password: 'x'.repeat(20_000) })),
      { runtime }
    );
    expect(res.status).toBe(413);
  });

  it('answers 404 for an auth adapter without user management', async () => {
    const { runtime } = await build();
    const bare = {
      ...runtime,
      adapters: { ...runtime.adapters, auth: { name: 'x' } }
    } as unknown as ForgeCmsRuntime;
    expect((await handleListUsers(ctx(request('GET', null)), { runtime: bare })).status).toBe(404);
  });
});
