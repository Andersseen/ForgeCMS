// @vitest-environment jsdom
/**
 * Spec 119 (supersedes the spec 086 block-editor checks): the rich-text editor is a named textbox with a
 * named, single-tab-stop toolbar; formatting, links, lists and images work from the keyboard and the
 * toolbar; nothing is emitted on load; values it cannot open stay an explicit, lossless JSON view.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { TextSelection } from 'prosemirror-state';
import { ForgeRichTextEditorComponent } from './richtext-editor.component.js';
import type { RichTextEngine } from './richtext-engine.js';
import { ForgeAdminI18n } from './admin-i18n.js';
import * as h from './reliability.test-helpers.js';

const t = (text: string, marks: Record<string, true> = {}) => ({ type: 'text', text, ...marks });
const p = (...children: unknown[]) => ({ type: 'paragraph', children });

let harness: h.Harness;
beforeAll(() => {
  h.stubLayout();
  h.stubRangeLayout();
});
beforeEach(() => {
  harness = h.configureHarness();
});
afterEach(() => TestBed.resetTestingModule());

async function openEditor(
  value: unknown,
  inputs: Record<string, unknown> = {}
): Promise<{ fixture: ComponentFixture<ForgeRichTextEditorComponent>; emitted: unknown[] }> {
  const fixture = TestBed.createComponent(ForgeRichTextEditorComponent);
  const emitted: unknown[] = [];
  fixture.componentRef.setInput('label', 'Body');
  fixture.componentRef.setInput('idPrefix', 'body');
  fixture.componentRef.setInput('value', value);
  for (const [key, v] of Object.entries(inputs)) fixture.componentRef.setInput(key, v);
  fixture.componentInstance.valueChange.subscribe((next) => {
    emitted.push(next);
    fixture.componentRef.setInput('value', next);
  });
  await h.settle();
  // The engine chunk is a dynamic import: give it a few turns to arrive.
  for (let i = 0; i < 20 && !el(fixture).querySelector('[role="textbox"]'); i++) await h.settle();
  return { fixture, emitted };
}

const el = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
const engineOf = (fixture: ComponentFixture<ForgeRichTextEditorComponent>) =>
  (fixture.componentInstance as unknown as { engine: RichTextEngine }).engine;
const tool = (fixture: ComponentFixture<unknown>, key: string) =>
  el(fixture).querySelector<HTMLButtonElement>(`[data-tool="${key}"]`)!;

function placeCursor(
  fixture: ComponentFixture<ForgeRichTextEditorComponent>,
  from: number,
  to = from
) {
  const view = engineOf(fixture).view;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
}

function key(target: Element, keyName: string, init: KeyboardEventInit = {}) {
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true, ...init })
  );
}

describe('rich mode', () => {
  it('references no missing element before the lazy engine has mounted', async () => {
    const fixture = TestBed.createComponent(ForgeRichTextEditorComponent);
    fixture.componentRef.setInput('label', 'Body');
    fixture.componentRef.setInput('idPrefix', 'body');
    fixture.componentRef.setInput('value', [p(t('Hello'))]);
    fixture.detectChanges();
    const root = el(fixture);
    for (const node of Array.from(
      root.querySelectorAll('[aria-controls],[aria-describedby],[aria-labelledby]')
    )) {
      for (const attr of ['aria-controls', 'aria-describedby', 'aria-labelledby']) {
        for (const id of (node.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean)) {
          expect(root.querySelector(`#${id}`), `${attr}=${id}`).not.toBeNull();
        }
      }
    }
    await h.settle();
  });

  it('is a labelled textbox with a labelled toolbar that has exactly one tab stop', async () => {
    const { fixture, emitted } = await openEditor([p(t('Hello'))]);
    const box = el(fixture).querySelector('[role="textbox"]')!;
    expect(box.getAttribute('aria-label')).toBe('Body');
    expect(box.getAttribute('aria-multiline')).toBe('true');
    expect(box.getAttribute('aria-describedby')).toBe('body-hint');
    expect(el(fixture).querySelector('#body-hint')?.textContent).toContain('Ctrl+B');
    const toolbar = el(fixture).querySelector('[role="toolbar"]')!;
    expect(toolbar.getAttribute('aria-label')).toBe('Body formatting');
    expect(toolbar.getAttribute('aria-controls')).toBe('body-content');
    const buttons = Array.from(toolbar.querySelectorAll('button'));
    expect(buttons.every((b) => (b.getAttribute('aria-label') ?? '').length > 0)).toBe(true);
    expect(buttons.filter((b) => b.getAttribute('tabindex') === '0')).toHaveLength(1);
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Bold',
      'Italic',
      'Underline',
      'Inline code',
      'Link',
      'Bulleted list',
      'Numbered list',
      'Outdent list item',
      'Indent list item',
      'Clear formatting',
      'Move block up',
      'Move block down',
      'Remove selected block',
      'Undo',
      'Redo'
    ]);
    // No image action without a media collection; nothing emitted on load.
    expect(tool(fixture, 'image')).toBeNull();
    expect(emitted).toEqual([]);
    expect(el(fixture).querySelector('label[for="body-block"]')?.textContent?.trim()).toBe(
      'Text style'
    );
  });

  it('moves between toolbar buttons with arrow keys, Home and End', async () => {
    const { fixture } = await openEditor([p(t('Hello'))]);
    placeCursor(fixture, 1, 6);
    await h.settle();
    const bold = tool(fixture, 'bold');
    bold.focus();
    key(bold, 'ArrowRight');
    expect(h.active()).toBe(tool(fixture, 'italic'));
    const enabled = Array.from(
      el(fixture).querySelectorAll<HTMLButtonElement>('[role="toolbar"] button:not([disabled])')
    );
    // Disabled tools (nothing to undo yet, a single block cannot move) are skipped.
    expect(enabled.map((b) => b.dataset['tool'])).not.toContain('undo');
    key(h.active()!, 'End');
    expect(h.active()).toBe(enabled.at(-1));
    key(h.active()!, 'Home');
    expect(h.active()).toBe(bold);
    key(bold, 'ArrowLeft');
    expect(h.active()).toBe(enabled.at(-1));
  });

  it('formats from the keyboard and reflects state with aria-pressed', async () => {
    const { fixture, emitted } = await openEditor([p(t('Hello world'))]);
    placeCursor(fixture, 1, 6);
    const box = el(fixture).querySelector('[role="textbox"]')!;
    key(box, 'b', { ctrlKey: true });
    key(box, 'i', { ctrlKey: true });
    await h.settle();
    expect(emitted.at(-1)).toEqual([p(t('Hello', { bold: true, italic: true }), t(' world'))]);
    expect(tool(fixture, 'bold').getAttribute('aria-pressed')).toBe('true');
    expect(tool(fixture, 'underline').getAttribute('aria-pressed')).toBe('false');
    key(box, 'z', { ctrlKey: true });
    await h.settle();
    expect(emitted.at(-1)).toEqual([p(t('Hello', { bold: true }), t(' world'))]);
    expect(tool(fixture, 'redo').disabled).toBe(false);
  });

  it('changes block style and makes lists from the toolbar', async () => {
    const { fixture, emitted } = await openEditor([p(t('Title')), p(t('Item'))]);
    placeCursor(fixture, 1);
    await h.settle();
    await h.choose(el(fixture).querySelector<HTMLSelectElement>('#body-block')!, 'h3');
    expect(emitted.at(-1)).toEqual([
      { type: 'heading', level: 3, children: [t('Title')] },
      p(t('Item'))
    ]);
    placeCursor(fixture, 9);
    await h.settle();
    tool(fixture, 'bullet').click();
    await h.settle();
    expect(emitted.at(-1)).toEqual([
      { type: 'heading', level: 3, children: [t('Title')] },
      {
        type: 'list',
        listType: 'bullet',
        children: [{ type: 'listItem', children: [p(t('Item'))] }]
      }
    ]);
    expect(tool(fixture, 'bullet').getAttribute('aria-pressed')).toBe('true');
    expect(tool(fixture, 'indent').disabled).toBe(true); // first item cannot be indented
  });

  it('edits links from the keyboard, refuses unsafe ones with an announced error', async () => {
    const { fixture, emitted } = await openEditor([p(t('docs'))]);
    placeCursor(fixture, 1, 5);
    key(el(fixture).querySelector('[role="textbox"]')!, 'k', { ctrlKey: true });
    await h.settle();
    const panel = el(fixture).querySelector('[data-forge-link-panel]')!;
    expect(panel.getAttribute('role')).toBe('group');
    const url = el(fixture).querySelector<HTMLInputElement>('#body-link-url')!;
    expect(h.active()).toBe(url);
    url.value = 'javascript:alert(1)';
    url.dispatchEvent(new Event('input'));
    key(url, 'Enter');
    await h.settle();
    const alert = panel.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('not allowed');
    expect(url.getAttribute('aria-invalid')).toBe('true');
    expect(emitted).toEqual([]);
    url.value = 'https://docs.example';
    url.dispatchEvent(new Event('input'));
    key(url, 'Enter');
    await h.settle();
    expect(emitted.at(-1)).toEqual([
      p({ type: 'link', href: 'https://docs.example', children: [t('docs')] })
    ]);
    expect(el(fixture).querySelector('[data-forge-link-panel]')).toBeNull();
  });

  it('Escape closes a panel without reaching the surrounding dialog', async () => {
    const { fixture } = await openEditor([p(t('docs'))]);
    placeCursor(fixture, 1, 5);
    await h.settle();
    tool(fixture, 'link').click();
    await h.settle();
    let escaped = false;
    el(fixture).ownerDocument.addEventListener('keydown', () => (escaped = true), { once: true });
    key(el(fixture).querySelector('#body-link-url')!, 'Escape');
    await h.settle();
    expect(el(fixture).querySelector('[data-forge-link-panel]')).toBeNull();
    expect(escaped).toBe(false);
  });

  it('keeps preserved blocks and legacy blocks byte-identical while another block is edited', async () => {
    const legacy = { type: 'paragraph', text: 'legacy' };
    const custom = { type: 'callout', tone: 'warn', children: [p(t('Careful'))] };
    const { fixture, emitted } = await openEditor([legacy, custom, p(t('edit'))]);
    expect(el(fixture).querySelector('[data-forge-preserved]')?.textContent).toContain(
      'Preserved content: callout'
    );
    const view = engineOf(fixture).view;
    view.dispatch(view.state.tr.insertText('!', view.state.doc.content.size - 1));
    await h.settle();
    const value = emitted.at(-1) as unknown[];
    expect(value[0]).toBe(legacy);
    expect(value[1]).toBe(custom);
    expect(value[2]).toEqual(p(t('edit!')));
  });

  it('replaces its document when the form value changes from outside (discard, restore)', async () => {
    const { fixture, emitted } = await openEditor([p(t('one'))]);
    fixture.componentRef.setInput('value', [p(t('restored'))]);
    await h.settle();
    expect(el(fixture).querySelector('[role="textbox"]')?.textContent).toBe('restored');
    expect(emitted).toEqual([]);
  });

  it('can switch to JSON and back', async () => {
    const { fixture } = await openEditor([p(t('one'))]);
    el(fixture)
      .querySelector<HTMLButtonElement>('[data-forge-edit-json] , [data-forge-edit-json] button')!
      .click();
    await h.settle();
    expect(el(fixture).querySelector('textarea')?.value).toContain('"paragraph"');
    el(fixture).querySelector<HTMLButtonElement>('[data-forge-use-editor]')!.click();
    for (let i = 0; i < 20 && !el(fixture).querySelector('[role="textbox"]'); i++) await h.settle();
    expect(el(fixture).querySelector('[role="textbox"]')?.textContent).toBe('one');
  });
});

describe('images (media-enabled field)', () => {
  it('inserts an uploaded image as a reference with a person-written description', async () => {
    const { fixture, emitted } = await openEditor([p(t('a'))], { media: { collection: 'media' } });
    placeCursor(fixture, 2);
    await h.settle();
    expect(tool(fixture, 'image').getAttribute('aria-label')).toBe('Insert image');
    tool(fixture, 'image').click();
    await h.settle();
    const panel = el(fixture).querySelector('[data-forge-image-panel]')!;
    expect(h.active()?.id).toBe('body-image-upload');
    expect(panel.querySelector<HTMLButtonElement>('[data-forge-image-apply]')?.disabled).toBe(true);

    const file = new File(['png'], 'room.png', { type: 'image/png' });
    const upload = el(fixture).querySelector<HTMLInputElement>('#body-image-upload')!;
    Object.defineProperty(upload, 'files', { value: [file] });
    upload.dispatchEvent(new Event('change'));
    await h.settle();
    const call = harness.transport.last('/media', 'POST');
    // No fabricated alt or other fields: only the file.
    const sent: string[] = [];
    (call.request.body as FormData).forEach((_value, name) => sent.push(name));
    expect(sent).toEqual(['file']);
    call.resolve({
      data: { id: 'img-1', filename: 'room.png', url: '/files/room.png', contentType: 'image/png' }
    });
    await h.settle();
    expect(panel.querySelector('[data-forge-chosen]')?.textContent).toContain('room.png');

    const alt = el(fixture).querySelector<HTMLTextAreaElement>('#body-image-alt')!;
    alt.value = 'A bright waiting room';
    alt.dispatchEvent(new Event('input'));
    panel.querySelector<HTMLButtonElement>('[data-forge-image-apply]')!.click();
    await h.settle();
    expect(emitted.at(-1)).toEqual([
      p(t('a')),
      { type: 'image', collection: 'media', id: 'img-1', alt: 'A bright waiting room' }
    ]);
    expect(el(fixture).querySelector('[data-forge-image] img')?.getAttribute('alt')).toBe(
      'A bright waiting room'
    );
  });

  it('chooses an existing image, marks it decorative, and can require a description', async () => {
    const { fixture, emitted } = await openEditor([p(t(''))], {
      media: { collection: 'media' },
      requireAlt: true
    });
    placeCursor(fixture, 1);
    await h.settle();
    tool(fixture, 'image').click();
    await h.settle();
    el(fixture).querySelector<HTMLButtonElement>('[data-forge-library-toggle]')!.click();
    await h.settle();
    harness.transport.last('/media').resolve(
      h.listPage('media', [
        { id: 'img-2', filename: 'logo.svg', url: '/files/logo.svg', contentType: 'image/svg+xml' },
        {
          id: 'doc-1',
          filename: 'terms.pdf',
          url: '/files/terms.pdf',
          contentType: 'application/pdf'
        }
      ])
    );
    await h.settle();
    const items = Array.from(
      el(fixture).querySelectorAll<HTMLButtonElement>('[data-forge-image-panel] [aria-pressed]')
    );
    expect(items.map((b) => b.getAttribute('aria-label'))).toEqual(['Select logo.svg']);
    items[0]!.click();
    await h.settle();
    const apply = el(fixture).querySelector<HTMLButtonElement>('[data-forge-image-apply]')!;
    apply.click();
    await h.settle();
    expect(
      el(fixture).querySelector('[data-forge-image-panel] [role="alert"]')?.textContent
    ).toContain('decorative');
    expect(emitted).toEqual([]);
    el(fixture).querySelector<HTMLInputElement>('[data-forge-decorative]')!.click();
    await h.settle();
    apply.click();
    await h.settle();
    expect(emitted.at(-1)).toEqual([
      { type: 'image', collection: 'media', id: 'img-2', decorative: true }
    ]);
  });

  it('looks up stored references in one batched request and shows unavailable ones honestly', async () => {
    const { fixture } = await openEditor(
      [
        { type: 'image', collection: 'media', id: 'a', alt: 'A' },
        { type: 'image', collection: 'media', id: 'b', alt: 'B' },
        { type: 'image', collection: 'media', id: 'gone', alt: 'Lost' }
      ],
      { media: { collection: 'media' } }
    );
    const lookups = harness.transport.to('/media');
    expect(lookups).toHaveLength(1);
    expect(decodeURIComponent(lookups[0]!.url)).toContain('a,b,gone');
    lookups[0]!.resolve(
      h.listPage('media', [
        { id: 'a', filename: 'a.png', url: '/files/a.png', contentType: 'image/png' },
        { id: 'b', filename: 'b.png', url: '/files/b.png', contentType: 'image/png' }
      ])
    );
    await h.settle();
    const figures = Array.from(el(fixture).querySelectorAll('[data-forge-image]'));
    expect(figures.map((f) => f.getAttribute('data-status'))).toEqual([
      'ready',
      'ready',
      'unavailable'
    ]);
    expect(figures[2]?.textContent).toContain('Image unavailable');
  });

  it('a lookup the user may not make leaves the editor usable', async () => {
    const { fixture } = await openEditor([{ type: 'image', collection: 'media', id: 'x' }], {
      media: { collection: 'media' }
    });
    harness.transport.last('/media').resolve({ error: { code: 'FORBIDDEN', message: 'no' } }, 403);
    await h.settle();
    expect(el(fixture).querySelector('[data-forge-image]')?.getAttribute('data-status')).toBe(
      'unavailable'
    );
    expect(el(fixture).querySelector('[role="textbox"]')).not.toBeNull();
  });
});

describe('JSON fallback and localisation', () => {
  it('opens a value that is not a rich-text document as JSON and keeps it verbatim', async () => {
    const { fixture, emitted } = await openEditor({ type: 'paragraph', children: [] });
    expect(el(fixture).querySelector('[role="textbox"]')).toBeNull();
    expect(el(fixture).querySelector('label[for="body-json"]')?.textContent).toContain(
      'shown as JSON'
    );
    expect(el(fixture).querySelector<HTMLButtonElement>('[data-forge-use-editor]')?.disabled).toBe(
      true
    );
    expect(emitted).toEqual([]);
  });

  it('speaks Spanish', async () => {
    TestBed.inject(ForgeAdminI18n).configure({ locale: 'es' });
    const { fixture } = await openEditor([p(t('Hola'))], { media: { collection: 'media' } });
    expect(el(fixture).querySelector('[role="toolbar"]')?.getAttribute('aria-label')).toBe(
      'Formato de Body'
    );
    expect(tool(fixture, 'bold').getAttribute('aria-label')).toBe('Negrita');
    expect(tool(fixture, 'image').getAttribute('aria-label')).toBe('Insertar imagen');
  });
});
