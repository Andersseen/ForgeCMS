/** Spec 113: the H3 adapter over a real Node HTTP server (h3 1.15). */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, createRouter, toNodeListener } from 'h3';
import { defineCollection, defineField } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import { ForgeCmsRuntime } from './runtime.js';
import { createForgeHandler } from './h3.js';

const SECRET = 'h3-test-installation-secret-xx';
let server: Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

async function start() {
  const db = new InMemoryDatabaseAdapter();
  const runtime = new ForgeCmsRuntime({
    collections: [
      defineUsersCollection(),
      defineCollection({
        slug: 'notes',
        fields: { title: defineField.text() },
        access: { read: () => true }
      })
    ],
    adapters: { database: db, auth: new UsersCollectionAuthAdapter({ devMode: true }) },
    env: { userDatabase: db }
  });
  runtime.init();
  await runtime.syncSchema();
  const app = createApp();
  const router = createRouter();
  router.use(
    '/api/**',
    createForgeHandler({
      getRuntime: () => runtime,
      cookieSecure: false,
      routes: { bootstrap: { secret: SECRET, startSession: true }, users: true }
    })
  );
  app.use(router);
  server = createServer(toNodeListener(app));
  await new Promise<void>((ok) => server!.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('createForgeHandler over h3 on Node (spec 113)', () => {
  it('serves the full journey with a forwarded Set-Cookie', async () => {
    const base = await start();
    const boot = await fetch(`${base}/api/auth/bootstrap`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forge-setup-secret': SECRET },
      body: JSON.stringify({ email: 'a@example.com', password: 'correct horse battery' })
    });
    expect(boot.status).toBe(201);
    const cookie = boot.headers.get('set-cookie')!.split(';')[0]!;

    const me = await fetch(`${base}/api/auth/me`, { headers: { cookie } });
    expect(me.status).toBe(200);
    const created = await fetch(`${base}/api/v1/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, origin: base },
      body: JSON.stringify({ title: 'Hello' })
    });
    expect(created.status).toBe(201);
    expect(
      ((await (await fetch(`${base}/api/v1/notes`)).json()) as { data: unknown[] }).data
    ).toHaveLength(1);
    expect((await fetch(`${base}/api/auth/users`, { headers: { cookie } })).status).toBe(200);
  });

  it('rejects a cross-site cookie write, 404s unknown routes, 405s wrong methods', async () => {
    const base = await start();
    const boot = await fetch(`${base}/api/auth/bootstrap`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forge-setup-secret': SECRET },
      body: JSON.stringify({ email: 'a@example.com', password: 'correct horse battery' })
    });
    const cookie = boot.headers.get('set-cookie')!.split(';')[0]!;
    const cross = await fetch(`${base}/api/v1/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, origin: 'https://evil.test' },
      body: JSON.stringify({ title: 'x' })
    });
    expect(cross.status).toBe(403);
    expect((await fetch(`${base}/api/unknown/a/b/c`)).status).toBe(404);
    expect((await fetch(`${base}/api/v1/notes`, { method: 'PATCH' })).status).toBe(405);
  });

  it('answers 413 for an oversized body without crashing the server, then keeps serving', async () => {
    const base = await start();
    const big = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.com', password: 'x'.repeat(200_000) })
    });
    expect(big.status).toBe(413);
    expect((await fetch(`${base}/api/v1/notes`)).status).toBe(200);
  });
});
