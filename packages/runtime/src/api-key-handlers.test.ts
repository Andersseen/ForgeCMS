/** Spec 116: API-key management over HTTP — admin-only, CSRF-safe, bounded, secret shown once. */
import { describe, expect, it } from 'vitest';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import {
  ApiKeyAuthAdapter,
  CompositeAuthAdapter,
  UsersCollectionAuthAdapter,
  defineUsersCollection,
  hasScope
} from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';
import { ForgeCmsRuntime } from './runtime.js';
import { createForgeRouter } from './router.js';

const ORIGIN = 'https://forge.test';
const SCOPES = ['posts:read', 'posts:write'];

async function build(options: { allowDelete?: boolean; enabled?: boolean } = {}) {
  const db = new InMemoryDatabaseAdapter();
  const users = new UsersCollectionAuthAdapter({ devMode: true });
  const keys = new ApiKeyAuthAdapter();
  const posts = defineCollection({
    slug: 'posts',
    fields: { title: defineField.text() },
    access: { read: ({ user }) => hasScope(user, 'posts:read') }
  });
  const runtime = new ForgeCmsRuntime({
    collections: [defineUsersCollection(), posts],
    adapters: { database: db, auth: new CompositeAuthAdapter([users, keys]) },
    env: { userDatabase: db, apiKeyDatabase: db }
  });
  runtime.init();
  await runtime.syncSchema();
  const admin = await users.signup({
    email: 'admin@example.com',
    password: 'correct horse battery'
  });
  const editor = await users.createUser({
    email: 'ed@example.com',
    password: 'correct horse battery',
    role: 'editor'
  });
  if (!admin.ok || !editor.ok) throw new Error('setup failed');
  const adminLogin = await users.login('admin@example.com', 'correct horse battery');
  const editorLogin = await users.login('ed@example.com', 'correct horse battery');
  if (!adminLogin.ok || !editorLogin.ok) throw new Error('login failed');

  const router = createForgeRouter({
    getRuntime: () => runtime,
    ...(options.enabled !== false && {
      routes: {
        apiKeys: {
          keys,
          admin: users,
          scopes: SCOPES,
          ...(options.allowDelete === true && { allowDelete: true })
        }
      }
    })
  });
  const call = (
    method: string,
    path: string,
    token: string | null,
    body?: unknown,
    headers: Record<string, string> = {}
  ) =>
    router({
      env: { userDatabase: db, apiKeyDatabase: db },
      request: new Request(`${ORIGIN}/api${path}`, {
        method,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...headers
        },
        ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) })
      })
    });
  return { call, keys, runtime, adminToken: adminLogin.token, editorToken: editorLogin.token };
}

describe('API-key management handlers (spec 116)', () => {
  it('is off unless explicitly configured', async () => {
    const { call, adminToken } = await build({ enabled: false });
    expect((await call('GET', '/auth/api-keys', adminToken)).status).toBe(404);
  });

  it('401 anonymous, 403 editor, on every operation', async () => {
    const { call, editorToken, keys } = await build({ allowDelete: true });
    const { apiKey } = await keys.createApiKey({ name: 'seed' });
    const ops: Array<[string, string, unknown?]> = [
      ['GET', '/auth/api-keys'],
      ['POST', '/auth/api-keys', { name: 'x' }],
      ['GET', `/auth/api-keys/${apiKey.id}`],
      ['POST', `/auth/api-keys/${apiKey.id}/revoke`, {}],
      ['DELETE', `/auth/api-keys/${apiKey.id}`]
    ];
    for (const [method, path, body] of ops) {
      expect((await call(method, path, null, body)).status).toBe(401);
      expect((await call(method, path, editorToken, body)).status).toBe(403);
    }
    expect((await keys.listApiKeys()).find((k) => k.id === apiKey.id)?.revokedAt).toBeUndefined();
  });

  it('refuses a machine key as management credential', async () => {
    const { call, keys } = await build();
    const { secret } = await keys.createApiKey({ name: 'ci', scopes: ['posts:read'] });
    expect((await call('GET', '/auth/api-keys', secret)).status).toBe(401);
    expect((await call('POST', '/auth/api-keys', secret, { name: 'child' })).status).toBe(401);
  });

  it('rejects a cross-origin cookie-authenticated write', async () => {
    const { call, adminToken } = await build();
    const response = await call(
      'POST',
      '/auth/api-keys',
      null,
      { name: 'x' },
      {
        cookie: `forge_session=${adminToken}`,
        origin: 'https://evil.test'
      }
    );
    expect(response.status).toBe(403);
  });

  it('creates a key, shows the secret once, and never in list/get', async () => {
    const { call, adminToken } = await build();
    const created = await call('POST', '/auth/api-keys', adminToken, {
      name: 'CI',
      scopes: ['posts:read'],
      expiresAt: new Date(Date.now() + 86_400_000).toISOString()
    });
    expect(created.status).toBe(201);
    expect(created.headers.get('cache-control')).toBe('no-store');
    const { data } = (await created.json()) as {
      data: { apiKey: Record<string, unknown>; secret: string };
    };
    expect(data.secret).toMatch(/^forge_/);
    expect(JSON.stringify(data.apiKey)).not.toContain(data.secret);
    expect(data.apiKey).not.toHaveProperty('secretHash');

    for (const path of ['/auth/api-keys', `/auth/api-keys/${String(data.apiKey['id'])}`]) {
      const text = await (await call('GET', path, adminToken)).text();
      expect(text).not.toContain(data.secret);
      expect(text).not.toMatch(/secretHash|secret"/);
    }
    const list = (await (await call('GET', '/auth/api-keys', adminToken)).json()) as {
      data: unknown[];
      meta: { scopes: string[]; canDelete: boolean };
    };
    expect(list.data).toHaveLength(1);
    expect(list.meta).toEqual({ scopes: SCOPES, canDelete: false });
  });

  it('validates input: scopes outside the host list, unknown fields, bad dates, big bodies', async () => {
    const { call, adminToken } = await build();
    const bad: unknown[] = [
      { name: '' },
      { name: 'x'.repeat(101) },
      { name: 'x', scopes: ['admin:everything'] },
      { name: 'x', scopes: 'posts:read' },
      { name: 'x', metadata: { role: 'admin' } },
      { name: 'x', expiresAt: 'tomorrow' },
      { name: 'x', expiresAt: '2000-01-01T00:00:00Z' },
      { name: 12 }
    ];
    for (const body of bad) {
      expect((await call('POST', '/auth/api-keys', adminToken, body)).status).toBe(400);
    }
    expect(
      (await call('POST', '/auth/api-keys', adminToken, { name: 'x', pad: 'y'.repeat(20_000) }))
        .status
    ).toBe(413);
  });

  it('revocation is idempotent and immediately invalidates machine auth', async () => {
    const { call, adminToken, runtime } = await build();
    const created = (await (
      await call('POST', '/auth/api-keys', adminToken, { name: 'CI', scopes: ['posts:read'] })
    ).json()) as { data: { apiKey: { id: string }; secret: string } };
    const { id } = created.data.apiKey;
    const secret = created.data.secret;

    const useKey = () => call('GET', '/v1/posts', secret).then((r) => r.status);
    expect(await useKey()).toBe(200);

    const first = await call('POST', `/auth/api-keys/${id}/revoke`, adminToken, {});
    expect(first.status).toBe(200);
    const revokedAt = ((await first.json()) as { data: { revokedAt: string } }).data.revokedAt;
    const again = await call('POST', `/auth/api-keys/${id}/revoke`, adminToken, {});
    expect(((await again.json()) as { data: { revokedAt: string } }).data.revokedAt).toBe(
      revokedAt
    );
    expect(await useKey()).toBe(401);
    expect(runtime).toBeDefined();
  });

  it('404 for an unknown key; delete only routes when allowed', async () => {
    const off = await build();
    expect((await off.call('POST', '/auth/api-keys/nope/revoke', off.adminToken, {})).status).toBe(
      404
    );
    expect((await off.call('GET', '/auth/api-keys/nope', off.adminToken)).status).toBe(404);
    expect((await off.call('DELETE', '/auth/api-keys/nope', off.adminToken)).status).toBe(405);

    const on = await build({ allowDelete: true });
    const created = (await (
      await on.call('POST', '/auth/api-keys', on.adminToken, { name: 'x' })
    ).json()) as { data: { apiKey: { id: string } } };
    expect(
      (await on.call('DELETE', `/auth/api-keys/${created.data.apiKey.id}`, on.adminToken)).status
    ).toBe(204);
    expect(await on.keys.listApiKeys()).toHaveLength(0);
  });

  it('publishes global descriptions for the settings screen', async () => {
    const { call, adminToken } = await build();
    const response = await call('GET', '/v1/globals', adminToken);
    expect(response.status).toBe(200);
    expect(((await response.json()) as { data: unknown[] }).data).toEqual([]);
  });
});
