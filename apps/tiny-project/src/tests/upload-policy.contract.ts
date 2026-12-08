import { expect, it } from 'vitest';
import { handleCreate, handleFile, type HandlerOptions } from '@forge-cms/runtime';
import type { StorageAdapter } from '@forge-cms/storage';
import { createRouteOptions, uploadPolicy } from '../server/api/upload-policy';

/**
 * Spec 111: this host's upload policy, exercised through the same `handleCreate` / `handleFile` options
 * its routes pass, on whatever database and object storage the caller builds — on-disk libSQL + S3
 * (Garage), workerd + D1 + R2, and the in-process adapters. Fixtures are inert: a few signature bytes,
 * markup that is only ever stored or refused as text, and filler.
 */
export interface UploadPolicyWorld {
  runtime: HandlerOptions['runtime'];
  storage: StorageAdapter;
  /** Bearer tokens of a staff member (may upload, reads private files) and nobody (`undefined`). */
  staffToken: string;
  env?: unknown;
}

const ORIGIN = 'https://forge.test';
const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => new TextEncoder().encode(text);
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

const PNG = join(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), ascii('inert png body'));
const JPEG = join(bytes(0xff, 0xd8, 0xff, 0xe0), ascii('inert jpeg body'));
const PDF = ascii('%PDF-1.4\n% inert fixture\n');
const HTML = ascii('<!doctype html><title>inert</title><p>not rendered</p>');
const SVG = ascii('<svg xmlns="http://www.w3.org/2000/svg"><text>inert</text></svg>');
const SCRIPT = ascii('/* inert fixture */ void 0;');

export function runUploadPolicyTests(world: () => UploadPolicyWorld | Promise<UploadPolicyWorld>) {
  const keys = async (w: UploadPolicyWorld) =>
    (await w.storage.list('media/')).map((object) => object.key).sort();

  function post(
    w: UploadPolicyWorld,
    init: { body: BodyInit; headers?: Record<string, string>; token?: string | null }
  ): Promise<Response> {
    const token = init.token === undefined ? w.staffToken : init.token;
    return handleCreate(
      {
        request: new Request(`${ORIGIN}/api/content/media`, {
          method: 'POST',
          body: init.body,
          headers: { ...(token !== null && { authorization: `Bearer ${token}` }), ...init.headers },
          // Required by Node for a streamed body; ignored where it is not needed.
          ...({ duplex: 'half' } as object)
        }),
        params: { collection: 'media' },
        env: w.env
      },
      { runtime: w.runtime, ...createRouteOptions }
    );
  }

  function form(file: { name: string; type: string; body: Uint8Array }, visibility = 'public') {
    const data = new FormData();
    data.set('file', new File([file.body as BlobPart], file.name, { type: file.type }));
    data.set('visibility', visibility);
    return data;
  }

  const upload = (
    w: UploadPolicyWorld,
    file: { name: string; type: string; body: Uint8Array },
    visibility?: string
  ) => post(w, { body: form(file, visibility) });

  function serve(w: UploadPolicyWorld, url: string, token?: string): Promise<Response> {
    return handleFile(
      {
        request: new Request(`${ORIGIN}${url}`, {
          headers: token === undefined ? {} : { authorization: `Bearer ${token}` }
        }),
        params: { key: url.replace(/^\/api\/media\//, '') },
        env: w.env
      },
      { runtime: w.runtime }
    );
  }

  const dataOf = async (response: Response) =>
    ((await response.json()) as { data: Record<string, unknown> }).data;
  const codeOf = async (response: Response) =>
    ((await response.json()) as { error?: { code?: string } }).error?.code;

  /** A multipart request whose single file part is `fileBytes` long, as a stream of small chunks. */
  function streamedMultipart(fileBytes: number, abortAfter?: number) {
    const boundary = 'forge-inert-boundary';
    const head = ascii(
      `--${boundary}\r\ncontent-disposition: form-data; name="file"; filename="big.png"\r\n` +
        `content-type: image/png\r\n\r\n`
    );
    const tail = ascii(`\r\n--${boundary}--\r\n`);
    const chunk = new Uint8Array(64 * 1024);
    let sent = 0;
    let phase: 'head' | 'file' | 'tail' | 'done' = 'head';
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (phase === 'head') {
          controller.enqueue(join(head, PNG));
          phase = 'file';
          return;
        }
        if (phase === 'file') {
          if (abortAfter !== undefined && sent >= abortAfter) {
            controller.error(new Error('inert fixture: the client went away'));
            phase = 'done';
            return;
          }
          if (sent >= fileBytes) {
            phase = 'tail';
            return this.pull?.(controller);
          }
          controller.enqueue(chunk);
          sent += chunk.length;
          return;
        }
        if (phase === 'tail') {
          controller.enqueue(tail);
          controller.close();
          phase = 'done';
        }
      }
    });
    return {
      body,
      contentType: `multipart/form-data; boundary=${boundary}`,
      length: head.length + PNG.length + fileBytes + tail.length,
      sent: () => sent
    };
  }

  it('accepts a PNG, a JPEG and a PDF whose bytes match, and serves them inline with nosniff', async () => {
    const w = await world();
    for (const file of [
      { name: 'pixel.png', type: 'image/png', body: PNG },
      { name: 'photo.jpg', type: 'image/jpeg', body: JPEG },
      { name: 'paper.pdf', type: 'application/pdf', body: PDF }
    ]) {
      const response = await upload(w, file);
      expect(response.status, file.name).toBe(201);
      const doc = await dataOf(response);
      const served = await serve(w, String(doc['url']));
      expect(served.status).toBe(200);
      expect(served.headers.get('content-type')).toBe(file.type);
      expect(served.headers.get('x-content-type-options')).toBe('nosniff');
      expect(served.headers.get('content-disposition')).toBeNull();
      expect(new Uint8Array(await served.arrayBuffer())).toEqual(file.body);
    }
  });

  it('refuses a file whose bytes are not what its type claims, and stores nothing', async () => {
    const w = await world();
    const before = await keys(w);
    for (const file of [
      { name: 'page.png', type: 'image/png', body: HTML },
      { name: 'vector.jpg', type: 'image/jpeg', body: SVG },
      { name: 'script.pdf', type: 'application/pdf', body: SCRIPT },
      { name: 'swap.png', type: 'image/png', body: JPEG }
    ]) {
      const response = await upload(w, file);
      expect(response.status, file.name).toBe(400);
    }
    expect(await keys(w)).toEqual(before);
  });

  it('refuses HTML, SVG, scripts and untyped files, and stores nothing', async () => {
    const w = await world();
    const before = await keys(w);
    for (const file of [
      { name: 'page.html', type: 'text/html', body: HTML },
      { name: 'vector.svg', type: 'image/svg+xml', body: SVG },
      { name: 'code.js', type: 'text/javascript', body: SCRIPT },
      { name: 'code.mjs', type: 'application/javascript', body: SCRIPT },
      { name: 'page.xhtml', type: 'application/xhtml+xml', body: HTML },
      { name: 'blob.bin', type: 'application/octet-stream', body: PNG },
      { name: 'untyped', type: '', body: PNG }
    ]) {
      const response = await upload(w, file);
      expect(response.status, file.name).toBe(400);
    }
    expect(await keys(w)).toEqual(before);
  });

  it('refuses a body past the request bound whatever Content-Length says, after a bounded read', async () => {
    const w = await world();
    const before = await keys(w);
    const over = uploadPolicy.maxBodyBytes + 1024 * 1024;

    // Honest Content-Length.
    const honest = streamedMultipart(over);
    const declared = await post(w, {
      body: honest.body,
      headers: { 'content-type': honest.contentType, 'content-length': String(honest.length) }
    });
    expect(declared.status).toBe(413);

    // No Content-Length at all (a chunked body).
    const chunked = streamedMultipart(over);
    const missing = await post(w, {
      body: chunked.body,
      headers: { 'content-type': chunked.contentType }
    });
    expect(missing.status).toBe(413);
    expect(await codeOf(missing)).toBe('PAYLOAD_TOO_LARGE');
    // The read stopped near the bound instead of buffering the whole body.
    expect(chunked.sent()).toBeLessThanOrEqual(uploadPolicy.maxBodyBytes + 512 * 1024);

    // A Content-Length that understates the body.
    const lying = streamedMultipart(over);
    const understated = await post(w, {
      body: lying.body,
      headers: { 'content-type': lying.contentType, 'content-length': '1024' }
    });
    expect(understated.status).toBe(413);

    expect(await keys(w)).toEqual(before);
  });

  it('refuses a file over the file bound that still fits the request bound', async () => {
    const w = await world();
    const before = await keys(w);
    const body = new Uint8Array(uploadPolicy.maxFileSize + 1);
    body.set(PNG);
    const response = await upload(w, { name: 'large.png', type: 'image/png', body });
    expect(response.status).toBe(400);
    expect(await keys(w)).toEqual(before);
  });

  it('an upload the client abandons midway is an error response, and stores nothing', async () => {
    const w = await world();
    const before = await keys(w);
    const aborted = streamedMultipart(4 * 1024 * 1024, 1024 * 1024);
    const response = await post(w, {
      body: aborted.body,
      headers: { 'content-type': aborted.contentType }
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).not.toBe(201);
    expect(await keys(w)).toEqual(before);
  });

  it('refuses an anonymous upload before reading any of its body, and stores nothing', async () => {
    const w = await world();
    const before = await keys(w);
    const response = await post(w, {
      body: form({ name: 'pixel.png', type: 'image/png', body: PNG }),
      token: null
    });
    expect(response.status).toBe(401);

    const large = streamedMultipart(uploadPolicy.maxFileSize);
    const streamed = await post(w, {
      body: large.body,
      headers: { 'content-type': large.contentType },
      token: null
    });
    expect(streamed.status).toBe(401);
    expect(large.sent()).toBe(0);
    expect(await keys(w)).toEqual(before);
  });

  it('serves a private file to staff only, never from a shared cache, and hides it from everyone else', async () => {
    const w = await world();
    const response = await upload(
      w,
      { name: 'staff note.txt', type: 'text/plain', body: ascii('staff only') },
      'private'
    );
    expect(response.status).toBe(201);
    const url = String((await dataOf(response))['url']);
    // The advertised URL is this site's access-checked route, never a bucket.
    expect(url.startsWith('/api/media/')).toBe(true);

    const anonymous = await serve(w, url);
    expect(anonymous.status).toBe(404);
    expect(await anonymous.text()).not.toContain('staff only');

    const staff = await serve(w, url, w.staffToken);
    expect(staff.status).toBe(200);
    expect(await staff.text()).toBe('staff only');
    expect(staff.headers.get('cache-control')).toBe('private, no-store');
    expect(staff.headers.get('x-content-type-options')).toBe('nosniff');
  });
}
