// @vitest-environment jsdom
/**
 * Spec 118: the editor's Preview shows the *unsaved* values through the existing preview endpoint —
 * write-free, latest-request-wins, abortable, and never a way around what the server filters out.
 */
import { Component, input } from '@angular/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { convertToParamMap } from '@angular/router';
import type { CollectionMeta } from '@forge-cms/angular';
import { ForgeDocumentEditorComponent } from './document-editor.component.js';
import { FORGE_ADMIN_PREVIEW } from './document-preview.js';
import { previewRows } from './document-preview-rows.js';
import * as h from './reliability.test-helpers.js';

const ARTICLES: CollectionMeta = {
  slug: 'articles',
  name: 'Articles',
  description: '',
  fieldDefinitions: [
    { name: 'title', kind: 'text', label: 'Title', required: false },
    { name: 'body', kind: 'richtext', label: 'Body', required: false },
    { name: 'internalNotes', kind: 'text', label: 'Internal notes', required: false },
    {
      name: 'seo',
      kind: 'group',
      label: 'SEO',
      required: false,
      fields: [{ name: 'metaTitle', kind: 'text', label: 'Meta title', required: false }]
    }
  ]
};

@Component({
  selector: 'test-article-preview',
  standalone: true,
  template: `<article data-test-renderer>{{ document()['title'] }}</article>`
})
class ArticlePreview {
  document = input.required<Record<string, unknown>>();
  collection = input<CollectionMeta>();
}

let ctx: h.Harness;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  ctx = h.configureHarness();
  ctx.parentParams.next(convertToParamMap({ collection: 'articles' }));
});
afterEach(() => TestBed.resetTestingModule());

async function open(
  options: {
    id?: string;
    doc?: Record<string, unknown>;
    preview?: unknown;
    role?: string;
  } = {}
): Promise<ComponentFixture<ForgeDocumentEditorComponent>> {
  if (options.preview !== undefined) {
    TestBed.configureTestingModule({
      providers: [{ provide: FORGE_ADMIN_PREVIEW, useValue: options.preview }]
    });
  }
  await h.signIn(ctx.transport, { id: 'u1', role: options.role ?? 'editor' });
  if (options.id !== undefined) ctx.routeParams.next(convertToParamMap({ id: options.id }));
  const fixture = TestBed.createComponent(ForgeDocumentEditorComponent);
  await h.settle();
  await h.answer(ctx.transport, '/collections', { data: [ARTICLES] });
  if (options.id !== undefined) {
    await h.answer(ctx.transport, `/articles/${options.id}`, { data: options.doc });
  }
  return fixture;
}

const button = (f: ComponentFixture<unknown>, attr: string) =>
  h.q<HTMLButtonElement>(f, `[${attr}] button, button[${attr}]`);
const click = async (el: HTMLElement | null) => {
  el?.click();
  await h.settle();
};
const field = (f: ComponentFixture<unknown>, id: string) =>
  h.q<HTMLInputElement>(f, `input[id="${id}"]`) as HTMLInputElement;
const previews = () => ctx.transport.calls.filter((c) => c.url.includes('/preview'));

describe('editor preview', () => {
  it('is absent unless the host enabled it', async () => {
    const f = await open({ id: 'a', doc: { id: 'a', title: 'A' } });
    expect(button(f, 'data-forge-preview-open')).toBeNull();
  });

  it('is absent for a read-only user', async () => {
    const f = await open({ id: 'a', doc: { id: 'a', title: 'A' }, preview: {}, role: 'viewer' });
    expect(button(f, 'data-forge-preview-open')).toBeNull();
  });

  it('previews a NEW document with its unsaved values and writes nothing', async () => {
    const f = await open({ preview: {} });
    await h.typeInto(field(f, 'title'), 'Draft title');
    await click(button(f, 'data-forge-preview-open'));

    const [call] = previews();
    expect(call?.request.method).toBe('POST');
    expect(call?.url).toMatch(/\/articles\/preview\?depth=1$/);
    expect(JSON.parse(String(call?.request.body))).toMatchObject({
      title: 'Draft title'
    });

    call?.resolve({ data: { title: 'Draft title' } });
    await h.settle();
    expect(h.text(f)).toContain('Draft title');
    expect(
      ctx.transport.calls.filter(
        (c) =>
          c.request.method !== 'GET' && !c.url.includes('/preview') && c.url.includes('/articles')
      )
    ).toHaveLength(0);
  });

  it('previews an EXISTING document through its own preview endpoint', async () => {
    const f = await open({ id: 'a', doc: { id: 'a', title: 'A', updated_at: 't1' }, preview: {} });
    await h.typeInto(field(f, 'title'), 'A edited');
    await click(button(f, 'data-forge-preview-open'));
    expect(previews()[0]?.url).toMatch(/\/articles\/a\/preview\?depth=1$/);
  });

  it('shows only what the server returned: a field it removed never appears', async () => {
    const f = await open({ preview: {} });
    await h.typeInto(field(f, 'internalNotes'), 'secret plan');
    await click(button(f, 'data-forge-preview-open'));
    previews()[0]?.resolve({ data: { title: 'Public', seo: { metaTitle: 'SEO T' } } });
    await h.settle();
    // Judge the preview dialog alone: the editor behind it legitimately still shows its own fields.
    const dialog = h.q(f, '[role="dialog"][aria-labelledby="forge-preview-title"]') as HTMLElement;
    const text = (dialog.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('Public');
    expect(text).toContain('SEO T');
    expect(text).not.toContain('Internal notes');
    expect(text).not.toContain('secret plan');
  });

  it('renders stored markup as text, never as HTML', async () => {
    const f = await open({ preview: {} });
    await click(button(f, 'data-forge-preview-open'));
    previews()[0]?.resolve({
      data: {
        title: '<img src=x onerror=alert(1)><script>boom()</script>',
        body: [{ type: 'p', children: [{ text: '<b>bold</b>' }] }]
      }
    });
    await h.settle();
    const root = f.nativeElement as HTMLElement;
    expect(root.querySelector('img[src="x"]')).toBeNull();
    expect(root.querySelector('script')).toBeNull();
    expect(h.text(f)).toContain('<b>bold</b>');
  });

  it('renders a rich-text document with the safe renderer (spec 119)', async () => {
    const f = await open({ preview: {} });
    await click(button(f, 'data-forge-preview-open'));
    previews()[0]?.resolve({
      data: {
        title: 'T',
        body: [
          { type: 'heading', level: 3, children: [{ type: 'text', text: 'Unsaved heading' }] },
          {
            type: 'paragraph',
            children: [
              { type: 'text', text: '<script>x()</script>', bold: true },
              {
                type: 'link',
                href: 'javascript:alert(1)',
                children: [{ type: 'text', text: 'bad' }]
              },
              { type: 'link', href: 'https://ok.example', children: [{ type: 'text', text: 'ok' }] }
            ]
          },
          { type: 'image', collection: 'media', id: 'i1', alt: 'A room' },
          { type: 'callout', children: [{ type: 'text', text: 'custom' }] }
        ]
      }
    });
    await h.settle();
    const root = f.nativeElement as HTMLElement;
    const rendered = root.querySelector('[data-forge-preview-structured] forge-rich-text')!;
    expect(rendered.querySelector('h3')?.textContent?.trim()).toBe('Unsaved heading');
    expect(rendered.querySelector('strong')?.textContent?.trim()).toBe('<script>x()</script>');
    expect(rendered.querySelector('script')).toBeNull();
    expect(Array.from(rendered.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual([
      'https://ok.example'
    ]);
    // The preview loads no media: an honest placeholder carrying the description.
    expect(rendered.querySelector('img')).toBeNull();
    expect(rendered.querySelector('[data-forge-image-unavailable]')?.textContent).toContain(
      'A room'
    );
    expect(rendered.querySelector('[data-forge-unknown]')?.textContent?.trim()).toBe('custom');
  });

  it('latest request wins: refresh aborts the first, and a late old answer is ignored', async () => {
    const f = await open({ preview: {} });
    await h.typeInto(field(f, 'title'), 'one');
    await click(button(f, 'data-forge-preview-open'));
    const first = previews()[0];

    await click(button(f, 'data-forge-preview-refresh'));
    const second = previews()[1];
    expect(previews()).toHaveLength(2);
    expect(first?.request.signal?.aborted).toBe(true);
    expect(second?.request.signal?.aborted).toBe(false);

    second?.resolve({ data: { title: 'NEW' } });
    await h.settle();
    first?.resolve({ data: { title: 'OLD' } });
    await h.settle();
    expect(h.text(f)).toContain('NEW');
    expect(h.text(f)).not.toContain('OLD');
  });

  it('a failed preview keeps the typed values, says so, and can be retried', async () => {
    const f = await open({ preview: {} });
    await h.typeInto(field(f, 'title'), 'keep me');
    await click(button(f, 'data-forge-preview-open'));
    previews()[0]?.resolve({ error: 'boom' }, 500);
    await h.settle();

    expect(h.q(f, '[data-forge-preview-error]')?.getAttribute('role')).toBe('alert');
    await click(button(f, 'data-forge-preview-close'));
    expect(field(f, 'title').value).toBe('keep me');
    expect(h.q(f, '[role="dialog"][aria-labelledby="forge-preview-title"]')).toBeNull();
  });

  it('opening and closing preview does not change what the unsaved-changes guard sees', async () => {
    const f = await open({ id: 'a', doc: { id: 'a', title: 'A', updated_at: 't1' }, preview: {} });
    await click(button(f, 'data-forge-preview-open'));
    previews()[0]?.resolve({ data: { title: 'A' } });
    await h.settle();
    await click(button(f, 'data-forge-preview-close'));
    // Nothing was edited, so the guard stays quiet; after an edit it speaks.
    expect(f.componentInstance.canDeactivate()).toBe(true);
    await h.typeInto(field(f, 'title'), 'A2');
    expect(f.componentInstance.canDeactivate()).toBeInstanceOf(Promise);
  });

  it('closing aborts a request still in flight', async () => {
    const f = await open({ preview: {} });
    await click(button(f, 'data-forge-preview-open'));
    const pending = previews()[0];
    await click(button(f, 'data-forge-preview-close'));
    expect(pending?.request.signal?.aborted).toBe(true);
  });

  it('destroying the editor aborts a request still in flight', async () => {
    const f = await open({ preview: {} });
    await click(button(f, 'data-forge-preview-open'));
    const pending = previews()[0];
    f.destroy();
    expect(pending?.request.signal?.aborted).toBe(true);
  });

  it('uses a host renderer registered for the collection', async () => {
    const f = await open({ preview: { renderers: { articles: ArticlePreview } } });
    await click(button(f, 'data-forge-preview-open'));
    previews()[0]?.resolve({ data: { title: 'Rendered by host' } });
    await h.settle();
    expect(h.q(f, '[data-test-renderer]')?.textContent).toBe('Rendered by host');
  });

  it('is a labelled, modal dialog and Escape returns to editing', async () => {
    const f = await open({ preview: {} });
    await click(button(f, 'data-forge-preview-open'));
    const dialog = h.q(f, '[role="dialog"][aria-labelledby="forge-preview-title"]') as HTMLElement;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    h.press(dialog, 'Escape');
    await h.settle();
    expect(h.q(f, '[role="dialog"][aria-labelledby="forge-preview-title"]')).toBeNull();
  });
});

describe('previewRows', () => {
  const labels = { yes: 'Yes', no: 'No', block: (i: number, l: string) => `${l} ${i}` };

  it('walks the schema, keeps nested structure and skips fields the response lacks', () => {
    const rows = previewRows(
      ARTICLES.fieldDefinitions,
      { title: 'T', seo: { metaTitle: 'M' } },
      labels
    );
    expect(rows.map((r) => [r.depth, r.label, r.text])).toEqual([
      [0, 'Title', 'T'],
      [0, 'SEO', ''],
      [1, 'Meta title', 'M']
    ]);
  });

  it('is bounded', () => {
    const rows = previewRows(
      [
        {
          name: 'xs',
          kind: 'array',
          label: 'Xs',
          required: false,
          fields: [{ name: 'a', kind: 'text', label: 'A', required: false }]
        }
      ],
      { xs: Array.from({ length: 2000 }, () => ({ a: 'x' })) },
      labels
    );
    expect(rows.length).toBeLessThanOrEqual(500);
  });

  it('hands valid rich text to the renderer and keeps plain text for anything else', () => {
    const body = [{ type: 'paragraph', children: [{ type: 'text', text: 'Hi' }] }];
    const fields = [{ name: 'body', kind: 'richtext', label: 'Body', required: false }];
    expect(previewRows(fields, { body }, labels)[0]).toMatchObject({ text: '', richtext: body });
    const invalid = previewRows(fields, { body: [{ children: [{ text: 'raw' }] }] }, labels)[0];
    expect(invalid?.richtext).toBeUndefined();
    expect(invalid?.text).toBe('raw');
  });
});
