import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';
import {
  EXPECTED_UPDATED_AT_HEADER,
  ForgeCmsRuntime,
  handleRead,
  handleUpdate
} from '@forge-cms/runtime';
import { D1DatabaseAdapter } from '../../src/d1.adapter.js';
import { R2StorageAdapter } from '../../src/r2.adapter.js';

// Spec 111 on the real Workers runtime: the `Forge-Expected-Updated-At` precondition through the HTTP
// handlers, with workerd's own `Request`/`Headers`, committing (or refusing) on D1.

const access = {
  read: () => true,
  update: ({ user }: { user: { role?: string } | null }) => user?.role === 'editor'
};
const fields = { title: defineField.text({ required: true }), body: defineField.text() };
const plain = defineCollection({ slug: 's111_pages', access, fields });
const versioned = defineCollection({
  slug: 's111_articles',
  versions: true,
  drafts: true,
  access,
  fields
});

interface Envelope {
  data?: Record<string, unknown>;
  error?: { code: string; message: string };
}

async function setup(collection: 's111_pages' | 's111_articles') {
  const auth = new InMemoryAuthAdapter();
  auth.registerSession('editor', { user: { id: 'e1', email: 'e@forge.test', role: 'editor' } });
  auth.registerSession('viewer', { user: { id: 'v1', email: 'v@forge.test', role: 'viewer' } });
  const runtime = new ForgeCmsRuntime({
    collections: [plain, versioned],
    adapters: { database: new D1DatabaseAdapter(), auth, storage: new R2StorageAdapter() },
    env
  });
  runtime.init();
  await runtime.syncSchema();
  const doc = await runtime.create({ collection, data: { title: 'v0', body: 'original' } });
  const id = String(doc.id);
  const url = `https://forge.test/api/v1/${collection}/${id}`;
  const params = { collection, id };

  const put = async (data: object, revision?: string, token = 'editor') => {
    const headers = new Headers({
      'content-type': 'application/json',
      authorization: `Bearer ${token}`
    });
    if (revision !== undefined) headers.set(EXPECTED_UPDATED_AT_HEADER, revision);
    const response = await handleUpdate(
      {
        request: new Request(url, { method: 'PUT', headers, body: JSON.stringify(data) }),
        env,
        params
      },
      { runtime }
    );
    return { status: response.status, body: await response.json<Envelope>() };
  };
  const get = async () => {
    const response = await handleRead(
      {
        request: new Request(`${url}?status=all`, { headers: { authorization: 'Bearer editor' } }),
        env,
        params
      },
      { runtime }
    );
    return (await response.json<Envelope>()).data ?? {};
  };
  return { runtime, id, put, get };
}

describe.each([
  ['unversioned', 's111_pages'],
  ['versioned drafts', 's111_articles']
] as const)('spec 111 on workerd + D1: %s', (_kind, collection) => {
  it('refuses the second session with 409 and accepts it after a reload', async () => {
    const w = await setup(collection);
    const opened = String((await w.get())['updated_at']);

    expect((await w.put({ title: 'first' }, opened)).status).toBe(200);
    const second = await w.put({ title: 'second', body: 'second body' }, opened);
    expect(second.status).toBe(409);
    expect(second.body.error?.code).toBe('CONCURRENT_MODIFICATION');
    expect(await w.get()).toMatchObject({ title: 'first', body: 'original' });

    const reloaded = String((await w.get())['updated_at']);
    expect((await w.put({ body: 'second body' }, reloaded)).status).toBe(200);
    expect(await w.get()).toMatchObject({ title: 'first', body: 'second body' });
    if (collection === 's111_articles') {
      expect(await w.runtime.listVersions({ collection, documentId: w.id })).toHaveLength(3);
    }
  });

  it('lets exactly one of several simultaneous conditional PUTs commit', async () => {
    const w = await setup(collection);
    const opened = String((await w.get())['updated_at']);
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => w.put({ title: `writer ${i}` }, opened))
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(5);
    const winner = results.find((r) => r.status === 200)?.body.data?.['title'];
    expect((await w.get())['title']).toBe(winner);
  });

  it('keeps authorization, validation and the unconditional update as they were', async () => {
    const w = await setup(collection);
    const opened = String((await w.get())['updated_at']);

    expect((await w.put({ title: 'x' }, '1999-01-01T00:00:00.000Z', 'viewer')).status).toBe(403);
    const invalid = await w.put({ title: '' }, opened);
    expect(invalid.status).toBe(400);
    expect(invalid.body.error?.code).toBe('VALIDATION_ERROR');
    const malformed = await w.put({ title: 'x' }, 'a, b');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error?.code).toBe('INVALID_INPUT');
    expect((await w.get())['title']).toBe('v0');

    expect((await w.put({ title: 'conditional' }, opened)).status).toBe(200);
    expect((await w.put({ title: 'unconditional' })).status).toBe(200);
    expect((await w.get())['title']).toBe('unconditional');
  });
});
