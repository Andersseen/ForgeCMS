/**
 * What an HTTP client gets without asking for anything special (spec 123): a bounded page, no internal
 * storage key, and — from the one-route router — upload limits and the uploaded files themselves.
 */
import { describe, expect, it } from 'vitest';
import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { DEFAULT_LIMIT, UPLOAD_PRESETS } from './index.js';
import { createForgeRouter, type ForgeRouterOptions } from './router.js';
import { ForgeCmsRuntime } from './runtime.js';

const ADMIN = { email: 'admin@example.test', password: 'a-long-passphrase' };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

const notes = defineCollection({
  slug: 'notes',
  versions: true,
  fields: {
    title: defineField.text({ required: true }),
    image: defineField.upload({ collection: 'media' })
  },
  access: { read: () => true }
});
const media = defineCollection({
  slug: 'media',
  upload: true,
  drafts: true,
  fields: {
    filename: defineField.text({ required: true }),
    url: defineField.text(),
    contentType: defineField.text(),
    filesize: defineField.number()
  },
  access: { read: () => true }
});

async function setup(extra: Partial<ForgeRouterOptions> = {}) {
  const database = new InMemoryDatabaseAdapter();
  const runtime = new ForgeCmsRuntime({
    collections: [defineUsersCollection(), notes, media],
    adapters: {
      database,
      auth: new UsersCollectionAuthAdapter({ devMode: true }),
      storage: new InMemoryStorageAdapter()
    },
    env: { userDatabase: database }
  });
  runtime.init();
  await runtime.syncSchema();
  await (runtime.adapters.auth as UsersCollectionAuthAdapter).createUser(ADMIN);

  const route = createForgeRouter({ getRuntime: () => runtime, cookieSecure: false, ...extra });
  const send = (path: string, init: RequestInit = {}) =>
    route({ env: {}, request: new Request(`https://forge.test${path}`, init) });
  const login = await send('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ADMIN)
  });
  const session = {
    cookie: (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '',
    origin: 'https://forge.test'
  };
  const upload = (blob: Blob, name: string) => {
    const form = new FormData();
    form.set('file', blob, name);
    return send('/api/v1/media', { method: 'POST', headers: session, body: form });
  };
  const put = (path: string, data: Record<string, unknown>) =>
    send(path, {
      method: 'PUT',
      headers: { ...session, 'content-type': 'application/json' },
      body: JSON.stringify(data)
    });
  return { runtime, database, send, session, upload, put };
}

interface ListBody {
  data: Record<string, unknown>[];
  meta: { limit?: number; totalDocs: number; totalPages: number; hasNextPage: boolean };
}
const item = async (response: Response) =>
  ((await response.json()) as { data: Record<string, unknown> }).data;

describe('page size over HTTP', () => {
  it(`answers ${DEFAULT_LIMIT} documents when the client names no limit, and says there are more`, async () => {
    const { runtime, send } = await setup();
    for (let i = 0; i < DEFAULT_LIMIT + 5; i++) {
      await runtime.create({ collection: 'notes', data: { title: `n${i}` } });
    }
    const body = (await (await send('/api/v1/notes')).json()) as ListBody;
    expect(body.data).toHaveLength(DEFAULT_LIMIT);
    expect(body.meta).toMatchObject({
      limit: DEFAULT_LIMIT,
      totalDocs: DEFAULT_LIMIT + 5,
      totalPages: 2,
      hasNextPage: true
    });
    const rest = (await (await send(`/api/v1/notes?offset=${DEFAULT_LIMIT}`)).json()) as ListBody;
    expect(rest.data).toHaveLength(5);
    // Server code asked for nothing, so nothing is cut: the bound is for HTTP clients.
    expect((await runtime.find({ collection: 'notes' })).docs).toHaveLength(DEFAULT_LIMIT + 5);
  });

  it('answers only the total for `limit=0`', async () => {
    const { runtime, send } = await setup();
    await runtime.create({ collection: 'notes', data: { title: 'one' } });
    const body = (await (await send('/api/v1/notes?limit=0')).json()) as ListBody;
    expect(body.data).toEqual([]);
    expect(body.meta).toMatchObject({ limit: 0, totalDocs: 1 });
  });

  it('bounds the version history the same way', async () => {
    const { runtime, send, session } = await setup({ routes: { versions: true } });
    const note = await runtime.create({ collection: 'notes', data: { title: 'v0' } });
    for (let i = 1; i <= DEFAULT_LIMIT + 3; i++) {
      await runtime.update({
        collection: 'notes',
        id: note.id as string,
        data: { title: `v${i}` }
      });
    }
    const history = async (query: string) =>
      (
        (await (
          await send(`/api/v1/notes/${String(note.id)}/versions${query}`, { headers: session })
        ).json()) as { data: unknown[] }
      ).data;
    expect(await history('')).toHaveLength(DEFAULT_LIMIT);
    expect(await history('?limit=0')).toEqual([]);
    expect(await history(`?offset=${DEFAULT_LIMIT}`)).not.toEqual([]);
  });
});

describe('uploads through the router', () => {
  const png = () => new Blob([PNG], { type: 'image/png' });

  it('serves an uploaded file at the URL the upload answered', async () => {
    const { send, upload, put } = await setup();
    const doc = await item(await upload(png(), 'a b 100%25.png'));
    await put(`/api/v1/media/${String(doc.id)}`, { _status: 'published' });
    expect(doc.url).toMatch(/^\/api\/media\//);
    const file = await send(doc.url as string);
    expect(file.status).toBe(200);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(PNG);
    expect(file.headers.get('x-content-type-options')).toBe('nosniff');
    expect((await send('/api/media')).status).toBe(404);
    expect((await send('/api/media/media/unknown.png')).status).toBe(404);
    expect((await send(doc.url as string, { method: 'DELETE' })).status).toBe(405);
  });

  it("keeps the document's read access: a draft's file is only for signed-in editors", async () => {
    const { send, session, upload } = await setup();
    const url = (await item(await upload(png(), 'draft.png'))).url as string;
    expect((await send(url)).status).toBe(404);
    expect((await send(url, { headers: session })).status).toBe(200);
  });

  it('can leave file delivery to the host', async () => {
    const { send, session, upload } = await setup({ files: false });
    const doc = await item(await upload(png(), 'a.png'));
    expect((await send(doc.url as string, { headers: session })).status).toBe(404);
  });

  it('applies the `upload` limits to creates', async () => {
    const { upload } = await setup({ upload: UPLOAD_PRESETS.conservative });
    const html = new Blob(['<!doctype html><p>x</p>'], { type: 'text/html' });
    expect((await upload(html, 'page.html')).status).toBe(400);
    expect((await upload(png(), 'ok.png')).status).toBe(201);
  });
});

describe('the internal storage key', () => {
  it('is in no response: create, read, list, update, populated relation or Local API with access enforced', async () => {
    const { runtime, database, send, upload, put } = await setup();
    const created = await upload(new Blob([PNG], { type: 'image/png' }), 'a.png');
    const text = await created.clone().text();
    const id = (await item(created)).id as string;
    const note = await runtime.create({ collection: 'notes', data: { title: 'n', image: id } });
    const updated = await put(`/api/v1/media/${id}`, {
      filename: 'b.png',
      _status: 'published'
    });
    expect(updated.status).toBe(200);
    const bodies = [
      text,
      await updated.text(),
      await (await send(`/api/v1/media/${id}`)).text(),
      await (await send('/api/v1/media')).text(),
      await (await send(`/api/v1/notes/${String(note.id)}?depth=1`)).text(),
      JSON.stringify(await runtime.find({ collection: 'media', overrideAccess: false }))
    ];
    expect(bodies[4]).toContain('b.png');
    for (const body of bodies) expect(body).not.toContain('_storageKey');
    // Still stored, and still visible to trusted server code.
    expect((await database.findById('media', id))?._storageKey).toMatch(/^media\//);
    expect(await runtime.findByID({ collection: 'media', id })).toHaveProperty('_storageKey');
  });
});
