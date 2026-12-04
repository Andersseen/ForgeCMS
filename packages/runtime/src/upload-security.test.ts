import { describe, expect, it, vi } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime } from './runtime.js';
import { handleCreate, UPLOAD_PRESETS, type UploadLimits } from './handlers.js';
import { handleFile } from './files.js';

// Spec 110 §2 — upload boundaries and delivery.

const media = defineCollection({
  slug: 'media',
  upload: true,
  access: { read: () => true, create: () => true },
  fields: { filename: defineField.text(), url: defineField.text(), note: defineField.text() }
});

async function setup() {
  const storage = new InMemoryStorageAdapter();
  const database = new InMemoryDatabaseAdapter();
  const runtime = new ForgeCmsRuntime({
    collections: [media],
    adapters: { database, auth: new InMemoryAuthAdapter(), storage }
  });
  runtime.init();
  await runtime.syncSchema();
  return { runtime, storage, database };
}

type World = Awaited<ReturnType<typeof setup>>;

const upload = (w: World, request: Request, limits?: UploadLimits) =>
  handleCreate(
    { request, params: { collection: 'media' }, env: undefined },
    { runtime: w.runtime, ...(limits && { upload: limits }) }
  );

function multipart(bytes: BlobPart, name: string, type: string): Request {
  const form = new FormData();
  form.set('file', new File([bytes], name, { type }));
  return new Request('http://x/api/v1/media', { method: 'POST', body: form });
}

const nothingStored = async (w: World) => {
  expect(await w.storage.list()).toEqual([]);
  expect(await w.database.count('media')).toBe(0);
};

/** An endless multipart-looking stream that counts how much of it was pulled. */
function endless(headers: Record<string, string> = {}) {
  const state = { pulled: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      state.pulled += 64 * 1024;
      controller.enqueue(new Uint8Array(64 * 1024));
    },
    cancel() {
      state.cancelled = true;
    }
  });
  const request = new Request('http://x/api/v1/media', {
    method: 'POST',
    headers: { 'content-type': 'multipart/form-data; boundary=zzz', ...headers },
    body,
    duplex: 'half'
  } as RequestInit);
  return { request, state };
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF = new TextEncoder().encode('%PDF-1.7\n');

describe('bounded multipart bodies', () => {
  const limits = { maxFileSize: 1024 };

  it.each([
    ['no Content-Length', {}],
    ['an understated Content-Length', { 'content-length': '10' }]
  ])('stops reading an endless body with %s and answers 413', async (_label, headers) => {
    const w = await setup();
    const { request, state } = endless(headers as Record<string, string>);
    const response = await upload(w, request, limits);
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
    expect(state.cancelled).toBe(true);
    // The ceiling (maxFileSize + 1 MiB) plus a couple of chunks of stream read-ahead, not the sender's size.
    expect(state.pulled).toBeLessThan(1024 + 1024 * 1024 + 256 * 1024);
    await nothingStored(w);
  });

  it('refuses a huge declared length before reading', async () => {
    const w = await setup();
    const { request, state } = endless({ 'content-length': '999999999999' });
    expect((await upload(w, request, limits)).status).toBe(413);
    expect(state.pulled).toBeLessThanOrEqual(128 * 1024);
    await nothingStored(w);
  });

  it('counts every field against maxBodyBytes, not only the file', async () => {
    const w = await setup();
    const form = new FormData();
    form.set('file', new File(['x'], 'x.txt', { type: 'text/plain' }));
    form.set('note', 'n'.repeat(5000));
    const request = new Request('http://x/api/v1/media', { method: 'POST', body: form });
    expect((await upload(w, request, { maxBodyBytes: 2000 })).status).toBe(413);
    await nothingStored(w);
  });

  it.each([Number.NaN, -1, 0])('refuses to run with maxBodyBytes %s', async (maxBodyBytes) => {
    const w = await setup();
    const response = await upload(w, multipart('x', 'a.txt', 'text/plain'), { maxBodyBytes });
    expect(response.status).toBe(500);
    await nothingStored(w);
  });

  it('keeps 400 for a file over maxFileSize inside the body ceiling', async () => {
    const w = await setup();
    const response = await upload(w, multipart('x'.repeat(2000), 'a.txt', 'text/plain'), limits);
    expect(response.status).toBe(400);
    await nothingStored(w);
  });

  it.each([[undefined], [{ maxFileSize: 1024 }]])(
    'answers 400, not 500, for a malformed body (limits %j)',
    async (configured) => {
      const w = await setup();
      const request = new Request('http://x/api/v1/media', {
        method: 'POST',
        headers: { 'content-type': 'multipart/form-data; boundary=zzz' },
        body: 'not multipart at all'
      });
      expect((await upload(w, request, configured)).status).toBe(400);
      await nothingStored(w);
    }
  );

  it('answers 400 for an upload aborted mid-body', async () => {
    const w = await setup();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('socket reset'));
      }
    });
    const request = new Request('http://x/api/v1/media', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=zzz' },
      body,
      duplex: 'half'
    } as RequestInit);
    expect((await upload(w, request, limits)).status).toBe(400);
    await nothingStored(w);
  });

  it('keeps the 1.x contract when no limit is configured', async () => {
    const w = await setup();
    const big = new Uint8Array(12 * 1024 * 1024);
    expect((await upload(w, multipart(big, 'big.bin', 'application/octet-stream'))).status).toBe(
      201
    );
  });
});

describe('content must match the declared type when types are restricted', () => {
  const limits = UPLOAD_PRESETS.conservative;

  it.each([
    ['markup called an image', '<script>1</script>', 'a.png', 'image/png'],
    ['an empty image', '', 'a.jpg', 'image/jpeg'],
    ['text called a PDF', 'hello', 'a.pdf', 'application/pdf'],
    ['an active type', '<svg/>', 'a.svg', 'image/svg+xml'],
    ['a missing type', 'MZ', 'a.exe', '']
  ])('refuses %s', async (_label, content, name, type) => {
    const w = await setup();
    expect((await upload(w, multipart(content, name, type), limits)).status).toBe(400);
    await nothingStored(w);
  });

  it.each([
    ['a PNG', PNG, 'a.png', 'image/png'],
    ['a PDF with a misleading extension', PDF, 'a.png', 'application/pdf']
  ])('accepts %s', async (_label, content, name, type) => {
    const w = await setup();
    expect((await upload(w, multipart(content, name, type), limits)).status).toBe(201);
  });

  it('keeps separators in a file name out of the storage key', async () => {
    const w = await setup();
    await upload(w, multipart('x', '../../etc\\passwd', 'text/plain'));
    const [object] = await w.storage.list();
    expect(object?.key.split('/')).toHaveLength(2);
    expect(object?.key).not.toContain('\\');
  });
});

describe('delivery through handleFile', () => {
  async function serve(type: string, inlineContentTypes?: string[]) {
    const w = await setup();
    const created = await upload(w, multipart('<script>1</script>', 'f', type));
    expect(created.status).toBe(201);
    const [object] = await w.storage.list();
    return handleFile(
      {
        request: new Request('http://x/api/media/k'),
        params: { key: encodeURIComponent(object!.key) },
        env: undefined
      },
      { runtime: w.runtime, ...(inlineContentTypes && { inlineContentTypes }) }
    );
  }

  it.each(['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/xml', 'text/javascript'])(
    'serves %s as a sandboxed download',
    async (type) => {
      const response = await serve(type);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-disposition')).toBe('attachment');
      expect(response.headers.get('content-security-policy')).toContain('sandbox');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    }
  );

  it.each(['image/png', 'application/pdf', 'video/mp4', 'text/plain'])(
    'keeps %s inline, never sniffed',
    async (type) => {
      const response = await serve(type);
      expect(response.headers.get('content-disposition')).toBeNull();
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    }
  );

  it('lets a host opt a type back into inline delivery', async () => {
    const response = await serve('text/html', ['text/html']);
    expect(response.headers.get('content-disposition')).toBeNull();
    vi.restoreAllMocks();
  });
});
