// @vitest-environment jsdom
/** Spec 116: the reusable Media Library against a hand-settled transport. */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { ForgeMediaLibraryComponent, formatFileSize } from './media-library.component.js';
import * as h from './reliability.test-helpers.js';

let ctx: h.Harness;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  ctx = h.configureHarness();
});
afterEach(() => TestBed.resetTestingModule());

const MEDIA = {
  slug: 'media',
  name: 'Media',
  description: '',
  upload: true,
  fieldDefinitions: [
    { name: 'filename', kind: 'text', label: 'Filename', required: false },
    { name: 'contentType', kind: 'text', label: 'Type', required: false }
  ]
};
const DOC = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  filename: `${id}.png`,
  url: `/api/files/media/${id}.png`,
  contentType: 'image/png',
  filesize: 2048,
  created_at: '2026-01-02T03:04:05.000Z',
  ...extra
});

async function open(
  options: { collections?: string[]; role?: string } = {}
): Promise<ReturnType<typeof TestBed.createComponent<ForgeMediaLibraryComponent>>> {
  TestBed.overrideProvider(ActivatedRoute, {
    useValue: {
      snapshot: {
        data: { forgeMedia: options.collections ? { collections: options.collections } : {} }
      }
    }
  });
  await h.signIn(ctx.transport, { id: 'u1', role: options.role ?? 'admin' });
  const fixture = TestBed.createComponent(ForgeMediaLibraryComponent);
  await h.settle();
  return fixture;
}

describe('Media Library', () => {
  it('formats real byte counts only', () => {
    expect(formatFileSize(10)).toBe('10 B');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('with no upload collection: an honest unavailable state and no file request', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/v1/collections', { data: [h.POSTS] });
    expect(h.text(fixture)).toContain('Media library unavailable');
    expect(h.qa(fixture, 'input[type="file"]')).toHaveLength(0);
    expect(ctx.transport.calls.filter((c) => /\/v1\/(posts|media)/.test(c.url))).toHaveLength(0);
  });

  it('ignores an upload collection the host did not allow', async () => {
    const fixture = await open({ collections: ['assets'] });
    await h.answer(ctx.transport, '/api/v1/collections', { data: [MEDIA] });
    expect(h.text(fixture)).toContain('Media library unavailable');
  });

  it('lists real metadata with accessible names, from a server-paginated request', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/v1/collections', { data: [h.POSTS, MEDIA] });
    const list = ctx.transport.last('/api/v1/media');
    expect(list.url).toContain('limit=24');
    expect(list.url).toContain('offset=0');
    list.resolve(
      h.listPage('media', [DOC('a'), DOC('b', { contentType: undefined, filesize: undefined })], {
        totalDocs: 40,
        totalPages: 2,
        hasNextPage: true
      })
    );
    await h.settle();

    const items = h.qa(fixture, '[data-forge-media-item]');
    expect(items).toHaveLength(2);
    expect(items[0]?.getAttribute('aria-label')).toBe('Details for a.png');
    expect(h.text(fixture)).toContain('image/png · 2.0 KB');
    expect(h.q(fixture, '[data-forge-media-status]')?.textContent).toContain('40 files');
    // Images are lazy and decorative inside a named button.
    const img = h.q<HTMLImageElement>(fixture, 'img');
    expect(img?.getAttribute('loading')).toBe('lazy');
    expect(img?.getAttribute('alt')).toBe('');
    // A document without size/type shows nothing invented.
    expect(items[1]?.textContent).not.toContain('KB');
  });

  it('searches on the server, and a slow older response never overwrites a newer one', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/v1/collections', { data: [MEDIA] });
    ctx.transport.last('/api/v1/media').resolve(h.listPage('media', [DOC('first')]));
    await h.settle();

    const type = h.q<HTMLInputElement>(fixture, 'input[type="search"]') as HTMLInputElement;
    await h.typeInto(type, 'cat');
    await new Promise((r) => setTimeout(r, 350));
    await h.settle();
    const slow = ctx.transport.last('/api/v1/media');
    expect(decodeURIComponent(slow.url)).toContain('filename[contains]=cat');

    await h.typeInto(type, 'dog');
    await new Promise((r) => setTimeout(r, 350));
    await h.settle();
    const fast = ctx.transport.last('/api/v1/media');
    expect(fast).not.toBe(slow);
    fast.resolve(h.listPage('media', [DOC('dog')]));
    await h.settle();
    slow.resolve(h.listPage('media', [DOC('cat')]));
    await h.settle();
    expect(h.text(fixture)).toContain('dog.png');
    expect(h.text(fixture)).not.toContain('cat.png');
  });

  it('shows an error with retry for a failed list', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/v1/collections', { data: [MEDIA] });
    ctx.transport.last('/api/v1/media').fail();
    await h.settle();
    expect(h.text(fixture)).toContain("Couldn't load the files.");
    const retry = h
      .qa<HTMLButtonElement>(fixture, 'button')
      .find((b) => /Retry/.test(b.textContent ?? ''));
    expect(retry).toBeDefined();
    retry?.click();
    await h.settle();
    expect(ctx.transport.to('/api/v1/media')).toHaveLength(2);
  });

  it('uploads through the multipart endpoint, refreshes, and reports a refusal with an alert', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/v1/collections', { data: [MEDIA] });
    ctx.transport.last('/api/v1/media').resolve(h.listPage('media', []));
    await h.settle();

    const input = h.q<HTMLInputElement>(fixture, '[data-forge-media-upload]') as HTMLInputElement;
    const file = new File(['x'], 'bad.exe', { type: 'application/x-msdownload' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
    const post = ctx.transport.last('/api/v1/media', 'POST');
    expect(post.request.body).toBeInstanceOf(FormData);
    post.resolve({ error: { code: 'INVALID_INPUT', message: 'File type not allowed' } }, 400);
    await h.settle();
    expect(h.q(fixture, '[role="alert"]')?.textContent).toContain("Couldn't upload bad.exe");

    // A retry that succeeds refreshes page 1.
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
    ctx.transport.last('/api/v1/media', 'POST').resolve({ data: DOC('new') }, 201);
    await h.settle();
    ctx.transport.last('/api/v1/media').resolve(h.listPage('media', [DOC('new')]));
    await h.settle();
    expect(h.text(fixture)).toContain('new.png');
    expect(h.q(fixture, '[data-forge-media-status]')?.textContent).toContain('bad.exe uploaded.');
  });

  it('deletes through the owning document; a refusal keeps the dialog and the file', async () => {
    const fixture = await open();
    await h.answer(ctx.transport, '/api/v1/collections', { data: [MEDIA] });
    ctx.transport.last('/api/v1/media').resolve(h.listPage('media', [DOC('a')]));
    await h.settle();
    h.q<HTMLButtonElement>(fixture, '[data-forge-media-item]')?.click();
    await h.settle();
    expect(h.q(fixture, '[role="dialog"]')).not.toBeNull();
    const del = h
      .qa<HTMLButtonElement>(fixture, 'button')
      .find((b) => /Delete file/.test(b.textContent ?? ''));
    del?.click();
    await h.settle();
    const confirm = h
      .qa<HTMLButtonElement>(fixture, 'button')
      .filter((b) => /Delete/.test(b.textContent ?? ''))
      .at(-1);
    confirm?.click();
    await h.settle();
    const call = ctx.transport.last('/api/v1/media/a', 'DELETE');
    call.resolve({ error: { code: 'CONFLICT', message: 'Still referenced by 2 posts' } }, 409);
    await h.settle();
    expect(h.text(fixture)).toContain('Still referenced by 2 posts');
    expect(h.text(fixture)).toContain('Delete this file?');
  });

  it('a viewer gets no upload or delete control', async () => {
    const fixture = await open({ role: 'viewer' });
    await h.answer(ctx.transport, '/api/v1/collections', { data: [MEDIA] });
    ctx.transport.last('/api/v1/media').resolve(h.listPage('media', [DOC('a')]));
    await h.settle();
    expect(h.q(fixture, '[data-forge-media-upload]')).toBeNull();
    h.q<HTMLButtonElement>(fixture, '[data-forge-media-item]')?.click();
    await h.settle();
    expect(h.text(fixture)).not.toContain('Delete file');
  });
});
