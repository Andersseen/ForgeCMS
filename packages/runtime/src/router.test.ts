/** Spec 113: the framework-neutral router — matching, opt-in privileged routes, auth flow end to end. */
import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import { ForgeCmsRuntime } from './runtime.js';
import { createForgeRouter, type ForgeRouterOptions } from './router.js';

const SECRET = 'router-test-installation-secret';
const notes = defineCollection({
  slug: 'notes',
  fields: { title: defineField.text({ required: true }) },
  access: { read: () => true }
});

async function build() {
  const db = new InMemoryDatabaseAdapter();
  const runtime = new ForgeCmsRuntime({
    collections: [defineUsersCollection(), notes],
    adapters: { database: db, auth: new UsersCollectionAuthAdapter({ devMode: true }) },
    env: { userDatabase: db }
  });
  runtime.init();
  await runtime.syncSchema();
  return runtime;
}

async function router(extra: Partial<ForgeRouterOptions> = {}) {
  const runtime = await build();
  const route = createForgeRouter({ getRuntime: () => runtime, cookieSecure: false, ...extra });
  const call = (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {}
  ) =>
    route({
      env: {},
      request: new Request(`https://forge.test${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...headers
        },
        ...(body !== undefined && method !== 'GET' && { body: JSON.stringify(body) })
      })
    });
  return { call, runtime };
}

describe('createForgeRouter (spec 113)', () => {
  it('answers 404 outside the base path or for unknown routes, 405 with Allow for a wrong method', async () => {
    const { call } = await router();
    expect((await call('GET', '/elsewhere')).status).toBe(404);
    expect((await call('GET', '/api/nope/x/y/z')).status).toBe(404);
    const wrong = await call('PATCH', '/api/v1/notes');
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get('allow')).toBe('GET, POST');
  });

  it('keeps every privileged route group off by default', async () => {
    const { call } = await router();
    for (const [method, path] of [
      ['POST', '/api/auth/bootstrap'],
      ['POST', '/api/auth/signup'],
      ['GET', '/api/auth/users'],
      ['POST', '/api/auth/users'],
      ['POST', '/api/auth/login-code/request'],
      ['GET', '/api/v1/notes/1/versions']
    ] as const) {
      expect((await call(method, path, {})).status).toBe(404);
    }
  });

  it('lists collections and content, and rejects an unauthenticated write', async () => {
    const { call } = await router();
    expect(
      ((await (await call('GET', '/api/v1/collections')).json()) as { data: unknown[] }).data.length
    ).toBeGreaterThan(0);
    expect((await call('GET', '/api/v1/notes')).status).toBe(200);
    expect((await call('POST', '/api/v1/notes', { title: 'x' })).status).toBe(401);
  });

  it('runs the whole journey: bootstrap → login → create → read → users → logout', async () => {
    const { call } = await router({ routes: { bootstrap: { secret: SECRET }, users: true } });
    const bootstrap = await call(
      'POST',
      '/api/auth/bootstrap',
      { email: 'a@example.com', password: 'correct horse battery' },
      { 'x-forge-setup-secret': SECRET }
    );
    expect(bootstrap.status).toBe(201);
    expect(
      (
        await call(
          'POST',
          '/api/auth/bootstrap',
          { email: 'b@example.com', password: 'correct horse battery' },
          { 'x-forge-setup-secret': SECRET }
        )
      ).status
    ).toBe(409);

    const login = await call('POST', '/api/auth/login', {
      email: 'a@example.com',
      password: 'correct horse battery'
    });
    expect(login.status).toBe(200);
    const token = ((await login.json()) as { data: { token: string } }).data.token;
    const auth = { authorization: `Bearer ${token}` };

    const created = await call('POST', '/api/v1/notes', { title: 'Hello' }, auth);
    expect(created.status).toBe(201);
    const id = ((await created.json()) as { data: { id: string } }).data.id;
    expect(
      ((await (await call('GET', `/api/v1/notes/${id}`)).json()) as { data: { title: string } })
        .data.title
    ).toBe('Hello');
    expect((await call('PUT', `/api/v1/notes/${id}`, { title: 'Hi' }, auth)).status).toBe(200);

    expect(
      (
        (await (await call('GET', '/api/auth/users', undefined, auth)).json()) as {
          data: unknown[];
        }
      ).data
    ).toHaveLength(1);
    expect((await call('GET', '/api/auth/users')).status).toBe(401);
    expect((await call('DELETE', `/api/v1/notes/${id}`, undefined, auth)).status).toBe(204);
    expect((await call('POST', '/api/auth/logout', undefined, auth)).status).toBe(204);
  });

  it('decodes an encoded id as one segment and rejects malformed encoding', async () => {
    const { call } = await router();
    expect((await call('GET', '/api/v1/notes/a%2Fb')).status).toBe(404);
    expect((await call('GET', '/api/v1/notes/%E0%A4%A')).status).toBe(400);
  });

  it('honours a custom base path', async () => {
    const { call } = await router({ basePath: '/cms/' });
    expect((await call('GET', '/cms/v1/notes')).status).toBe(200);
    expect((await call('GET', '/api/v1/notes')).status).toBe(404);
  });

  it('exposes login-code routes only when enabled, and then defers to the adapter (404 if codes are off)', async () => {
    const { call } = await router({ routes: { loginCode: true } });
    expect(
      (await call('POST', '/api/auth/login-code/request', { email: 'a@example.com' })).status
    ).toBe(404);
  });
});
