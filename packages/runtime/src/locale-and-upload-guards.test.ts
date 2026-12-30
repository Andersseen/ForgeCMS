import { beforeEach, describe, expect, it } from 'vitest';
import { defineCollection, defineField, defineGlobal } from '@forge-cms/core';
import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime } from './runtime.js';
import { createForgeRouter } from './router.js';
import { describeCollections } from './describe.js';

/** Spec 128: an undeclared locale is refused, an upload needs its file, a managed collection says so. */

const open = { read: () => true, create: () => true, update: () => true };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

const pages = defineCollection({
  access: open,
  slug: 'pages',
  locales: ['es', 'en'],
  fields: { title: defineField.text({ required: true, localized: true }) }
});
const plain = defineCollection({
  slug: 'plain',
  access: open,
  fields: { title: defineField.text() }
});
const media = defineCollection({
  slug: 'media',
  access: open,
  upload: true,
  locales: ['es', 'en'],
  fields: {
    filename: defineField.text({ required: true }),
    url: defineField.text(),
    contentType: defineField.text(),
    filesize: defineField.number(),
    alt: defineField.text({ localized: true }),
    priority: defineField.number(),
    featured: defineField.boolean(),
    tags: defineField.array({ fields: { name: defineField.text() } }),
    note: defineField.text()
  }
});
const site = defineGlobal({
  slug: 'site',
  access: { read: () => true },
  locales: ['es', 'en'],
  fields: { tagline: defineField.text({ localized: true }) }
});

let runtime: ForgeCmsRuntime;
let http: (request: Request) => Promise<Response>;
const json = (method: string, path: string, body: unknown) =>
  http(
    new Request(`http://localhost/api/v1/${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })
  );
const get = (path: string) => http(new Request(`http://localhost/api/v1/${path}`));

beforeEach(async () => {
  const database = new InMemoryDatabaseAdapter();
  runtime = new ForgeCmsRuntime({
    collections: [pages, plain, media, defineUsersCollection()],
    globals: [site],
    adapters: {
      database,
      auth: new UsersCollectionAuthAdapter({ devMode: true }).init({ userDatabase: database }),
      storage: new InMemoryStorageAdapter()
    },
    env: {}
  });
  runtime.init();
  await runtime.syncSchema();
  const route = createForgeRouter({ getRuntime: () => runtime, cookieSecure: false });
  http = (request) => route({ env: {}, request });
});

describe('a locale the schema does not declare', () => {
  const refused = { status: 400, message: expect.stringMatching(/'fr'.*'es', 'en'/) };

  it('is refused by every Local API operation and stores nothing', async () => {
    const doc = await runtime.create({
      collection: 'pages',
      data: { title: 'Hola' },
      locale: 'es'
    });
    const id = String(doc['id']);
    await expect(
      runtime.create({ collection: 'pages', data: { title: 'Bonjour' }, locale: 'fr' })
    ).rejects.toMatchObject(refused);
    await expect(
      runtime.update({ collection: 'pages', id, data: { title: 'Bonjour' }, locale: 'fr' })
    ).rejects.toMatchObject(refused);
    await expect(runtime.find({ collection: 'pages', locale: 'fr' })).rejects.toMatchObject(
      refused
    );
    await expect(runtime.findOne({ collection: 'pages', locale: 'fr' })).rejects.toMatchObject(
      refused
    );
    await expect(runtime.findByID({ collection: 'pages', id, locale: 'fr' })).rejects.toMatchObject(
      refused
    );
    await expect(
      runtime.preview({
        collection: 'pages',
        id,
        data: { title: 'Bonjour' },
        locale: 'fr'
      } as never)
    ).rejects.toMatchObject(refused);
    await expect(runtime.getGlobalDocument({ global: 'site', locale: 'fr' })).rejects.toMatchObject(
      refused
    );
    await expect(
      runtime.updateGlobalDocument({ global: 'site', data: { tagline: 'x' }, locale: 'fr' })
    ).rejects.toMatchObject(refused);
    expect(await runtime.findByID({ collection: 'pages', id })).toMatchObject({
      title: { es: 'Hola' }
    });
    expect((await runtime.find({ collection: 'pages' })).totalDocs).toBe(1);
  });

  it('is a 400 naming the declared ones over HTTP, reading and writing', async () => {
    const doc = await runtime.create({
      collection: 'pages',
      data: { title: 'Hola' },
      locale: 'es'
    });
    for (const response of [
      await get('pages?locale=fr'),
      await get(`pages/${String(doc['id'])}?locale=fr`),
      await get('pages?locale='),
      await json('POST', 'pages?locale=fr', { title: 'Bonjour' }),
      await json('PUT', `pages/${String(doc['id'])}?locale=fr`, { title: 'Bonjour' }),
      await get('globals/site?locale=fr')
    ]) {
      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: { message: string } }).error.message).toContain(
        "'es', 'en'"
      );
    }
  });

  it('means nothing for a schema without locales, as before', async () => {
    const doc = await runtime.create({ collection: 'plain', data: { title: 'x' }, locale: 'fr' });
    expect(doc['title']).toBe('x');
    expect((await get('plain?locale=fr')).status).toBe(200);
  });

  it('keeps what an earlier version already stored under another locale', async () => {
    const doc = await runtime.adapters.database.create('pages', {
      title: { es: 'Hola', fr: 'Bonjour' }
    });
    const id = String(doc['id']);
    await runtime.update({ collection: 'pages', id, data: { title: 'Hello' }, locale: 'en' });
    expect(await runtime.findByID({ collection: 'pages', id })).toMatchObject({
      title: { es: 'Hola', en: 'Hello', fr: 'Bonjour' }
    });
  });
});

describe('creating in an upload collection', () => {
  it('needs the file over HTTP, and still accepts trusted code without one', async () => {
    const response = await json('POST', 'media', { filename: 'ghost.png' });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { message: string } }).error.message).toMatch(
      /file/
    );
    expect(await runtime.count({ collection: 'media' })).toBe(0);

    await runtime.create({
      collection: 'media',
      data: { filename: 'seed.png', url: 'https://cdn.example.com/seed.png' }
    });
    expect(await runtime.count({ collection: 'media' })).toBe(1);
  });

  it('reads typed text parts, so a form can send every declared field with the file', async () => {
    const form = new FormData();
    form.set('file', new File([PNG], 'photo.png', { type: 'image/png' }));
    form.set('alt', JSON.stringify({ es: 'Una foto' }));
    form.set('priority', '3');
    form.set('featured', 'true');
    form.set('tags', JSON.stringify([{ name: 'a' }]));
    form.set('note', '{"es":"not a translation"}');
    const response = await http(
      new Request('http://localhost/api/v1/media', { method: 'POST', body: form })
    );
    expect(response.status).toBe(201);
    expect(((await response.json()) as { data: unknown }).data).toMatchObject({
      filename: 'photo.png',
      alt: { es: 'Una foto' },
      priority: 3,
      featured: true,
      tags: [{ name: 'a' }],
      note: '{"es":"not a translation"}'
    });
  });

  it('still refuses a part that is not a value of its field', async () => {
    const form = new FormData();
    form.set('file', new File([PNG], 'photo.png', { type: 'image/png' }));
    form.set('priority', 'high');
    const response = await http(
      new Request('http://localhost/api/v1/media', { method: 'POST', body: form })
    );
    expect(response.status).toBe(400);
  });
});

describe('a collection the auth adapter manages', () => {
  it('is described as such, over HTTP and for a host route that passes the runtime', async () => {
    const described = describeCollections(runtime.getCollections(), runtime);
    expect(described.filter((c) => c.authManaged).map((c) => c.slug)).toEqual(['users']);
    const body = (await (await get('collections')).json()) as {
      data: { slug: string; authManaged?: boolean }[];
    };
    expect(body.data.filter((c) => c.authManaged).map((c) => c.slug)).toEqual(['users']);
    // Without the runtime nobody can tell: the description claims nothing.
    expect(describeCollections(runtime.getCollections()).some((c) => 'authManaged' in c)).toBe(
      false
    );
  });
});
