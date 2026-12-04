import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';
import {
  ConcurrentModificationError,
  ForgeCmsRuntime,
  handleCreate,
  handleFile,
  UPLOAD_PRESETS
} from '@forge-cms/runtime';
import { D1DatabaseAdapter } from '../../src/d1.adapter.js';
import { R2StorageAdapter } from '../../src/r2.adapter.js';

// Spec 110 on the real Workers runtime: the revision precondition over D1, and upload bounds/delivery
// over R2 with workerd's own streams and multipart parser.

const notes = defineCollection({
  slug: 's110_notes',
  versions: true,
  fields: { title: defineField.text() }
});
const media = defineCollection({
  slug: 's110_media',
  upload: true,
  access: { read: () => true, create: () => true },
  fields: { filename: defineField.text() }
});

async function setup() {
  const runtime = new ForgeCmsRuntime({
    collections: [notes, media],
    adapters: {
      database: new D1DatabaseAdapter(),
      auth: new InMemoryAuthAdapter(),
      storage: new R2StorageAdapter()
    },
    env
  });
  runtime.init();
  await runtime.syncSchema();
  return runtime;
}

describe('spec 110 on workerd', () => {
  it('lets exactly one concurrent writer of a revision commit to D1', async () => {
    const runtime = await setup();
    const doc = await runtime.create({ collection: 's110_notes', data: { title: 'v0' } });
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) =>
        runtime.update({
          collection: 's110_notes',
          id: doc.id as string,
          data: { title: `writer ${i}` },
          expectedUpdatedAt: String(doc.updated_at)
        })
      )
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const lost of results.filter((r) => r.status === 'rejected')) {
      expect(lost.reason).toBeInstanceOf(ConcurrentModificationError);
    }
  });

  it('bounds the body, checks content and serves active content as a download', async () => {
    const runtime = await setup();
    const upload = (bytes: string, type: string, limits: object) => {
      const form = new FormData();
      form.set('file', new File([bytes], 'f', { type }));
      return handleCreate(
        {
          request: new Request('http://x/m', { method: 'POST', body: form }),
          params: { collection: 's110_media' },
          env
        },
        { runtime, upload: limits }
      );
    };
    expect((await upload('x'.repeat(5000), 'text/plain', { maxBodyBytes: 1000 })).status).toBe(413);
    expect((await upload('<html>', 'image/png', UPLOAD_PRESETS.conservative)).status).toBe(400);
    expect((await env.BUCKET.list({ prefix: 's110_media/' })).objects).toHaveLength(0);

    expect((await upload('<html>', 'text/html', { maxFileSize: 100 })).status).toBe(201);
    const key = (await env.BUCKET.list({ prefix: 's110_media/' })).objects[0]!.key;
    const served = await handleFile(
      {
        request: new Request('http://x/f'),
        params: { key: encodeURIComponent(key) },
        env
      },
      { runtime }
    );
    expect(served.headers.get('content-disposition')).toBe('attachment');
    expect(served.headers.get('x-content-type-options')).toBe('nosniff');
    await served.arrayBuffer();
  });
});
