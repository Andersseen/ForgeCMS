import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import type { CollectionDefinition } from '@forge-cms/core';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { ForgeCmsRuntime, handleCreate, handleRead } from '@forge-cms/runtime';
import { RICHTEXT_FIXTURES } from '@forge-cms/testing/contracts';
import { D1DatabaseAdapter } from '../../src/d1.adapter.js';
import { R2StorageAdapter } from '../../src/r2.adapter.js';

// Spec 119 on local workerd + Miniflare D1/R2: every structurally valid rich-text fixture, plus a reference
// to an image uploaded to R2, survives create, Local API, REST, preview, update, versions and restore
// byte for byte. Local evidence, not production Cloudflare.

const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  ),
  (c) => c.charCodeAt(0)
);

const media = defineCollection({
  slug: 'rt_media',
  upload: true,
  fields: {
    filename: defineField.text({ required: true }),
    url: defineField.text({ required: true }),
    contentType: defineField.text(),
    filesize: defineField.number()
  },
  access: { read: () => true, create: () => true, update: () => true, delete: () => true }
});
const articles = defineCollection({
  slug: 'rt_articles',
  versions: true,
  fields: {
    title: defineField.text({ required: true }),
    body: defineField.richtext({ media: { collection: 'rt_media' } })
  },
  access: { read: () => true, create: () => true, update: () => true, delete: () => true }
});

async function build() {
  const auth = new InMemoryAuthAdapter();
  auth.registerSession('editor-token', {
    user: { id: 'editor-1', email: 'editor@example.com', role: 'editor' }
  });
  const runtime = new ForgeCmsRuntime({
    collections: [media, articles] as CollectionDefinition[],
    adapters: { database: new D1DatabaseAdapter(), auth, storage: new R2StorageAdapter() },
    env
  });
  runtime.init();
  await runtime.syncSchema();
  return runtime;
}

const headers = { authorization: 'Bearer editor-token' };

async function uploadImage(runtime: ForgeCmsRuntime): Promise<string> {
  const form = new FormData();
  form.set('file', new File([PNG], 'pixel.png', { type: 'image/png' }));
  const response = await handleCreate(
    {
      request: new Request('https://forge.test/api/v1/rt_media', {
        method: 'POST',
        body: form,
        headers
      }),
      env,
      params: { collection: 'rt_media' }
    },
    { runtime }
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { data: { id: string } }).data.id;
}

async function readRest(runtime: ForgeCmsRuntime, id: string): Promise<Record<string, unknown>> {
  const response = await handleRead(
    {
      request: new Request(`https://forge.test/api/v1/rt_articles/${id}`, { headers }),
      env,
      params: { collection: 'rt_articles', id }
    },
    { runtime }
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

describe('rich text on real local D1 + R2 (spec 119)', () => {
  it('keeps every valid fixture and an R2 image reference byte-identical through the whole pipeline', async () => {
    const runtime = await build();
    const imageId = await uploadImage(runtime);
    const stored = await runtime.findByID({ collection: 'rt_media', id: imageId });
    expect(stored?.contentType).toBe('image/png');

    for (const fixture of RICHTEXT_FIXTURES.filter((f) => f.valid)) {
      const body = [
        ...(fixture.content as unknown[]),
        { type: 'image', collection: 'rt_media', id: imageId, alt: 'A single pixel' }
      ];
      const exact = JSON.stringify(body);
      const created = await runtime.create({
        collection: 'rt_articles',
        data: { title: fixture.name, body }
      });
      const id = String(created.id);

      expect(
        JSON.stringify((await runtime.findByID({ collection: 'rt_articles', id }))?.body),
        fixture.name
      ).toBe(exact);
      expect(JSON.stringify((await readRest(runtime, id)).body), fixture.name).toBe(exact);

      const edited = [...body, { type: 'paragraph', children: [{ type: 'text', text: 'v2' }] }];
      const preview = await runtime.preview({
        collection: 'rt_articles',
        id,
        data: { body: edited }
      });
      expect(JSON.stringify(preview.body)).toBe(JSON.stringify(edited));
      expect(
        JSON.stringify((await runtime.findByID({ collection: 'rt_articles', id }))?.body)
      ).toBe(exact);

      await runtime.update({ collection: 'rt_articles', id, data: { title: 'v2', body: edited } });
      const versions = await runtime.listVersions({ collection: 'rt_articles', documentId: id });
      const first = versions.find((v) => (v.data as { title?: string }).title === fixture.name);
      expect(JSON.stringify((first?.data as { body?: unknown }).body), fixture.name).toBe(exact);
      await runtime.restoreVersion({ collection: 'rt_articles', versionId: String(first?.id) });
      expect(JSON.stringify((await readRest(runtime, id)).body), fixture.name).toBe(exact);
    }
  });

  it('refuses malformed rich text on D1', async () => {
    const runtime = await build();
    for (const fixture of RICHTEXT_FIXTURES.filter((f) => !f.valid)) {
      await expect(
        runtime.create({ collection: 'rt_articles', data: { title: 'x', body: fixture.content } })
      ).rejects.toMatchObject({
        details: expect.arrayContaining([expect.objectContaining({ code: 'type_richtext' })])
      });
    }
  });
});
