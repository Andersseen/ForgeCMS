// @vitest-environment jsdom
/**
 * Spec 119: the ProseMirror engine never leaks its own format and never loses content.
 * - every fixture loads and is written back exactly (profile blocks via their source, preserved byte for byte);
 * - without source reuse, profile content serializes to its documented canonical form;
 * - editing commands produce profile JSON; paste parses into the schema only.
 */
import '@angular/compiler';
import { beforeAll, describe, expect, it } from 'vitest';
import * as h from './reliability.test-helpers.js';
import { DOMParser as PMDOMParser } from 'prosemirror-model';
import type { EditorState } from 'prosemirror-state';
import { NodeSelection, TextSelection } from 'prosemirror-state';
import { RICHTEXT_FIXTURES } from '@forge-cms/testing/contracts';
import { parseRichTextProfile } from '@forge-cms/angular';
import {
  RICHTEXT_HISTORY_DEPTH,
  contentFromDoc,
  createEditorState,
  createRichTextEngine,
  docFromContent,
  richTextCommands as cmd,
  richTextSchema,
  runCommand,
  toolbarState,
  type RichTextEngineLabels
} from './richtext-engine.js';

const t = (text: string, marks: Record<string, true> = {}) => ({ type: 'text', text, ...marks });
const p = (...children: unknown[]) => ({ type: 'paragraph', children });

function state(content: unknown): EditorState {
  const doc = docFromContent(content);
  if (doc === null) throw new Error('invalid');
  return createEditorState(doc);
}

/** Selects text [from, to) inside the n-th top-level textblock (0-based offsets into its text). */
function select(s: EditorState, block: number, from: number, to = from): EditorState {
  let pos = 0;
  for (let i = 0; i < block; i++) pos += s.doc.child(i).nodeSize;
  return s.apply(s.tr.setSelection(TextSelection.create(s.doc, pos + 1 + from, pos + 1 + to)));
}

function must(next: EditorState | null): EditorState {
  if (next === null) throw new Error('command refused');
  return next;
}

const out = (s: EditorState) => contentFromDoc(s.doc);

describe('fixtures (spec 119 acceptance 1)', () => {
  for (const fixture of RICHTEXT_FIXTURES) {
    if (!fixture.valid) {
      it(`${fixture.name}: is not loaded (JSON view instead)`, () => {
        expect(docFromContent(fixture.content)).toBeNull();
      });
      continue;
    }
    it(`${fixture.name}: is written back exactly when untouched`, () => {
      const doc = docFromContent(fixture.content);
      expect(doc).not.toBeNull();
      expect(JSON.stringify(contentFromDoc(doc!))).toBe(JSON.stringify(fixture.content));
    });
    it(`${fixture.name}: serializes to the documented canonical form`, () => {
      const doc = docFromContent(fixture.content)!;
      const canonical = contentFromDoc(doc, { reuseOrigins: false });
      const expected = fixture.canonical ?? fixture.content;
      // An empty document becomes one empty paragraph in the editor, which serializes back to [].
      expect(canonical).toEqual(expected);
      // And that canonical form is itself a fixed point of load → serialize.
      const again = contentFromDoc(docFromContent(canonical)!, { reuseOrigins: false });
      expect(again).toEqual(canonical);
    });
  }

  it('re-emits untouched blocks as their original objects when another block changes', () => {
    const legacy = { type: 'paragraph', text: 'legacy' };
    const custom = { type: 'callout', children: [p(t('x'))] };
    let s = state([legacy, p(t('edit me')), custom]);
    s = select(s, 1, 7);
    s = s.apply(s.tr.insertText('!'));
    const value = out(s);
    expect(value[0]).toBe(legacy);
    expect(value[1]).toEqual(p(t('edit me!')));
    expect(value[2]).toBe(custom);
  });
});

describe('editing commands produce profile JSON', () => {
  it('marks: bold, italic, underline, code, combined, and toggled off', () => {
    let s = select(state([p(t('hello world'))]), 0, 0, 5);
    s = must(runCommand(s, cmd.toggleMark('bold')));
    s = must(runCommand(s, cmd.toggleMark('code')));
    s = select(s, 0, 6, 11);
    s = must(runCommand(s, cmd.toggleMark('italic')));
    s = must(runCommand(s, cmd.toggleMark('underline')));
    expect(out(s)).toEqual([
      p(
        t('hello', { bold: true, code: true }),
        t(' '),
        t('world', { italic: true, underline: true })
      )
    ]);
    s = select(s, 0, 0, 5);
    s = must(runCommand(s, cmd.toggleMark('bold')));
    expect(out(s)[0]).toEqual(
      p(t('hello', { code: true }), t(' '), t('world', { italic: true, underline: true }))
    );
    expect(toolbarState(s).marks.code.active).toBe(true);
    expect(toolbarState(s).marks.bold.active).toBe(false);
  });

  it('block types: H2–H4, quote, paragraph', () => {
    let s = state([p(t('Title'))]);
    for (const [choice, expected] of [
      ['h3', { type: 'heading', level: 3, children: [t('Title')] }],
      ['h4', { type: 'heading', level: 4, children: [t('Title')] }],
      ['quote', { type: 'quote', children: [t('Title')] }],
      ['h2', { type: 'heading', level: 2, children: [t('Title')] }],
      ['paragraph', p(t('Title'))]
    ] as const) {
      s = must(runCommand(s, cmd.setBlock(choice)));
      expect(out(s)).toEqual([expected]);
      expect(toolbarState(s).block).toBe(choice);
    }
  });

  it('lists: wrap, indent into a nested list of the same kind, switch kind, outdent, lift out', () => {
    let s = state([p(t('one')), p(t('two'))]);
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc, 1, s.doc.content.size - 1)));
    s = must(runCommand(s, cmd.toggleList('number')));
    const item = (text: string, ...nested: unknown[]) => ({
      type: 'listItem',
      children: [p(t(text)), ...nested]
    });
    expect(out(s)).toEqual([
      { type: 'list', listType: 'number', children: [item('one'), item('two')] }
    ]);

    // Cursor in "two" (doc: list > item > paragraph): indent.
    const twoPos = s.doc.content.size - 4;
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc, twoPos)));
    expect(toolbarState(s).canIndent).toBe(true);
    s = must(runCommand(s, cmd.indent()));
    expect(out(s)).toEqual([
      {
        type: 'list',
        listType: 'number',
        children: [item('one', { type: 'list', listType: 'number', children: [item('two')] })]
      }
    ]);
    s = must(runCommand(s, cmd.toggleList('bullet')));
    expect(
      (out(s)[0] as { children: { children: { listType: string }[] }[] }).children[0]?.children[1]
        ?.listType
    ).toBe('bullet');
    s = must(runCommand(s, cmd.outdent()));
    expect((out(s)[0] as { children: unknown[] }).children).toHaveLength(2);
    expect(toolbarState(s).list).toBe('number');
    s = must(runCommand(s, cmd.toggleList('number')));
    expect(out(s)).toEqual([
      { type: 'list', listType: 'number', children: [item('one')] },
      p(t('two'))
    ]);
  });

  it('turns a heading into a list item in one undoable step', () => {
    let s = select(state([{ type: 'heading', level: 2, children: [t('H')] }]), 0, 0);
    s = must(runCommand(s, cmd.toggleList('bullet')));
    expect(out(s)).toEqual([
      { type: 'list', listType: 'bullet', children: [{ type: 'listItem', children: [p(t('H'))] }] }
    ]);
  });

  it('Shift+Enter is a "\\n" inside the text; clear formatting keeps links and text', () => {
    let s = select(
      state([{ type: 'heading', level: 2, children: [t('ab', { bold: true })] }]),
      0,
      1
    );
    s = must(runCommand(s, cmd.hardBreak()));
    expect(out(s)).toEqual([{ type: 'heading', level: 2, children: [t('a\nb', { bold: true })] }]);
    s = select(s, 0, 0, 3);
    s = must(runCommand(s, cmd.clearFormatting()));
    expect(out(s)).toEqual([p(t('a\nb'))]);
  });

  it('moves blocks, including preserved ones, without changing them', () => {
    const custom = { type: 'callout', tone: 'x' };
    let s = state([p(t('a')), custom]);
    s = s.apply(s.tr.setSelection(NodeSelection.create(s.doc, s.doc.child(0).nodeSize)));
    expect(toolbarState(s).selected).toEqual({ kind: 'preserved', type: 'callout' });
    s = must(runCommand(s, cmd.moveBlock(-1)));
    expect(out(s)[0]).toBe(custom);
    expect(toolbarState(s).canMoveUp).toBe(false);
  });

  it('keeps undo history bounded', () => {
    expect(RICHTEXT_HISTORY_DEPTH).toBe(100);
  });
});

describe('paste parsing (schema-only, spec 119 §4E)', () => {
  const parse = (html: string) => {
    const container = document.createElement('div');
    container.innerHTML = html; // a detached element in the test, never attached to the document
    return contentFromDoc(PMDOMParser.fromSchema(richTextSchema).parse(container), {
      reuseOrigins: false
    });
  };

  it('keeps supported formatting and drops everything else', () => {
    expect(
      parse(
        '<h1>Big</h1><p><b style="font-weight:normal">Docs</b> <strong>b</strong> <i>i</i> <u>u</u> <code>c</code>' +
          '<a href="https://x.example" target="_blank" onclick="alert(1)">x</a><span style="color:red">red</span></p>' +
          '<ul><li>one<ol><li>two</li></ol></li></ul><blockquote>q</blockquote><h6>small</h6>'
      )
    ).toEqual([
      { type: 'heading', level: 2, children: [t('Big')] },
      p(
        t('Docs '),
        t('b', { bold: true }),
        t(' '),
        t('i', { italic: true }),
        t(' '),
        t('u', { underline: true }),
        t(' '),
        t('c', { code: true }),
        { type: 'link', href: 'https://x.example', children: [t('x')] },
        t('red')
      ),
      {
        type: 'list',
        listType: 'bullet',
        children: [
          {
            type: 'listItem',
            children: [
              p(t('one')),
              {
                type: 'list',
                listType: 'number',
                children: [{ type: 'listItem', children: [p(t('two'))] }]
              }
            ]
          }
        ]
      },
      { type: 'quote', children: [t('q')] },
      { type: 'heading', level: 4, children: [t('small')] }
    ]);
  });

  it('never turns unsafe links, images, scripts or iframes into content', () => {
    const value = parse(
      '<p><a href="javascript:alert(1)">js</a> <a href=" JaVaScRiPt:alert(1)">js2</a> <a href="data:text/html,x">d</a></p>' +
        '<img src="x" onerror="alert(1)"><script>alert(1)</script><iframe src="https://evil.example"></iframe><p>after</p>'
    );
    expect(value).toEqual([p(t('js js2 d')), p(t('after'))]);
    expect(JSON.stringify(value)).not.toMatch(/javascript|data:|onerror|script|iframe|img/i);
  });
});

describe('createRichTextEngine (jsdom view)', () => {
  beforeAll(() => {
    h.stubLayout();
    h.stubRangeLayout();
  });
  const labels: RichTextEngineLabels = {
    image: 'Image',
    imageDescription: (alt) => `Description: ${alt}`,
    imageDecorative: 'Decorative',
    imageNoDescription: 'No description',
    imageUnavailable: 'Image unavailable',
    imageLoading: 'Loading image',
    preserved: (type) => `Preserved content: ${type}`,
    preservedHint: 'Kept exactly as stored.'
  };

  function mount(content: unknown, editable = true) {
    const host = document.createElement('div');
    document.body.append(host);
    const changes: unknown[][] = [];
    const engine = createRichTextEngine({
      mount: host,
      content,
      editable,
      labels: () => labels,
      attributes: () => ({ 'aria-labelledby': 'label-id' }),
      onChange: (value) => changes.push(value),
      onState: () => undefined,
      onRequestLink: () => undefined,
      onRequestToolbar: () => undefined,
      resolveImage: (_collection, id) =>
        id === 'gone'
          ? { status: 'unavailable', url: null, label: id }
          : { status: 'ready', url: `/files/${id}.png`, label: `${id}.png` }
    });
    return { host, engine, changes };
  }

  it('is an accessible textbox, emits nothing on load, and emits profile JSON on edit', () => {
    const { host, engine, changes } = mount([p(t('Hi'))]);
    const box = host.querySelector('[contenteditable]')!;
    expect(box.getAttribute('role')).toBe('textbox');
    expect(box.getAttribute('aria-multiline')).toBe('true');
    expect(box.getAttribute('aria-labelledby')).toBe('label-id');
    expect(changes).toEqual([]);
    engine.view.dispatch(engine.view.state.tr.insertText('!', 3));
    expect(changes).toEqual([[p(t('Hi!'))]]);
    engine.destroy();
  });

  it('validates links and writes them as link nodes', () => {
    const { engine, changes } = mount([p(t('docs'))]);
    const v = engine.view;
    v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, 1, 5)));
    expect(engine.setLink('javascript:alert(1)', false)).toEqual({
      ok: false,
      reason: 'unsafe_scheme'
    });
    expect(changes).toEqual([]);
    expect(engine.setLink(' https://docs.example ', true)).toEqual({ ok: true });
    expect(changes.at(-1)).toEqual([
      p({ type: 'link', href: 'https://docs.example', newTab: true, children: [t('docs')] })
    ]);
    v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, 2)));
    expect(engine.getLink()).toEqual({ href: 'https://docs.example', newTab: true, text: 'docs' });
    engine.setLink('/docs', false);
    expect(changes.at(-1)).toEqual([p({ type: 'link', href: '/docs', children: [t('docs')] })]);
    engine.removeLink();
    expect(changes.at(-1)).toEqual([p(t('docs'))]);
    engine.destroy();
  });

  it('inserts a link with its own text at a collapsed cursor', () => {
    const { engine, changes } = mount([p(t('See '))]);
    const v = engine.view;
    v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, 5)));
    engine.setLink('https://x.example', false, 'the site');
    expect(changes.at(-1)).toEqual([
      p(t('See '), { type: 'link', href: 'https://x.example', children: [t('the site')] })
    ]);
    engine.destroy();
  });

  it('inserts, describes, marks decorative and removes image references; shows unavailable ones', () => {
    const { host, engine, changes } = mount([
      p(t('a')),
      { type: 'image', collection: 'media', id: 'gone', alt: 'Lost' }
    ]);
    expect(
      host.querySelector('[data-forge-image][data-status="unavailable"]')?.textContent
    ).toContain('Image unavailable');
    const v = engine.view;
    v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, 2)));
    engine.insertImage({ collection: 'media', id: 'img-9', alt: null, decorative: false });
    expect(changes.at(-1)?.[1]).toEqual({ type: 'image', collection: 'media', id: 'img-9' });
    expect(host.querySelector('[data-id="img-9"] img')?.getAttribute('src')).toBe(
      '/files/img-9.png'
    );
    expect(
      host.querySelector('[data-id="img-9"] figcaption')?.hasAttribute('data-missing-alt')
    ).toBe(true);
    engine.updateSelectedImage({ alt: 'A described image', decorative: false });
    expect(changes.at(-1)?.[1]).toEqual({
      type: 'image',
      collection: 'media',
      id: 'img-9',
      alt: 'A described image'
    });
    engine.updateSelectedImage({ alt: 'ignored', decorative: true });
    expect(changes.at(-1)?.[1]).toEqual({
      type: 'image',
      collection: 'media',
      id: 'img-9',
      decorative: true
    });
    engine.updateSelectedImage({ id: 'img-10', alt: null, decorative: true });
    expect(changes.at(-1)?.[1]).toEqual({
      type: 'image',
      collection: 'media',
      id: 'img-10',
      decorative: true
    });
    expect(engine.imageReferences()).toEqual([
      { collection: 'media', id: 'img-10' },
      { collection: 'media', id: 'gone' }
    ]);
    engine.removeSelectedBlock();
    expect(changes.at(-1)).toEqual([
      p(t('a')),
      { type: 'image', collection: 'media', id: 'gone', alt: 'Lost' }
    ]);
    engine.destroy();
  });

  it('shows preserved content as a labelled, non-editable block', () => {
    const { host, engine } = mount([{ type: 'callout', children: [p(t('Careful'))] }]);
    const block = host.querySelector('[data-forge-preserved]')!;
    expect(block.getAttribute('contenteditable')).toBe('false');
    expect(block.textContent).toContain('Preserved content: callout');
    expect(block.textContent).toContain('Careful');
    engine.destroy();
  });

  it('read-only: not editable, commands do nothing', () => {
    const { host, engine, changes } = mount([p(t('x'))], false);
    expect(host.querySelector('[contenteditable]')?.getAttribute('contenteditable')).toBe('false');
    expect(host.querySelector('[role="textbox"]')?.getAttribute('aria-readonly')).toBe('true');
    engine.toggleMark('bold');
    engine.setBlock('h2');
    expect(changes).toEqual([]);
    engine.destroy();
  });

  it('replaces content from outside (reset, restore) without emitting', () => {
    const { engine, changes } = mount([p(t('old'))]);
    expect(engine.setContent([p(t('new'))])).toBe(true);
    expect(engine.setContent('not a document')).toBe(false);
    expect(changes).toEqual([]);
    expect(contentFromDoc(engine.view.state.doc)).toEqual([p(t('new'))]);
    engine.destroy();
  });

  it('serializes a long document fast enough to run on every keystroke', () => {
    const long = Array.from({ length: 2000 }, (_, i) =>
      p(t(`Paragraph ${i} `), t('bold', { bold: true }))
    );
    const doc = docFromContent(long)!;
    const started = performance.now();
    for (let i = 0; i < 10; i++) contentFromDoc(doc);
    const perCall = (performance.now() - started) / 10;
    // Recorded in the PR; a generous ceiling so a slow CI machine does not flake.
    expect(perCall).toBeLessThan(100);
    expect(parseRichTextProfile(long).blocks.every((b) => b.kind === 'profile')).toBe(true);
  });
});
