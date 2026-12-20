import { describe, expect, it } from 'vitest';
import {
  canonicalRichTextBlock,
  checkRichTextHref,
  inspectRichText,
  isRichTextContent,
  parseRichTextProfile,
  richTextPlainText,
  toRichTextRenderModel
} from './richtext.js';
import { defineCollection, defineField } from './index.js';
import { validateField } from './validation.js';

const t = (text: string, marks: Record<string, true> = {}) => ({ type: 'text', text, ...marks });
const p = (...children: unknown[]) => ({ type: 'paragraph', children });

describe('checkRichTextHref', () => {
  it.each([
    ['https://example.com', 'https://example.com'],
    ['  http://example.com/a?b#c  ', 'http://example.com/a?b#c'],
    ['HTTPS://EXAMPLE.COM', 'HTTPS://EXAMPLE.COM'],
    ['mailto:a@example.com', 'mailto:a@example.com'],
    ['tel:+34123456789', 'tel:+34123456789'],
    ['/about', '/about'],
    ['#section', '#section'],
    ['?page=2', '?page=2'],
    ['./relative', './relative'],
    ['../up', '../up'],
    ['about-us', 'about-us']
  ])('accepts %j', (input, href) => {
    expect(checkRichTextHref(input)).toEqual({ ok: true, href });
  });

  it.each([
    ['javascript:alert(1)', 'unsafe_scheme'],
    ['JaVaScRiPt:alert(1)', 'unsafe_scheme'],
    ['  javascript:alert(1)', 'unsafe_scheme'],
    ['java\tscript:alert(1)', 'invalid'],
    ['java\nscript:alert(1)', 'invalid'],
    ['\u0000javascript:alert(1)', 'invalid'],
    ['data:text/html,<script>alert(1)</script>', 'unsafe_scheme'],
    ['vbscript:msgbox(1)', 'unsafe_scheme'],
    ['file:///etc/passwd', 'unsafe_scheme'],
    ['blob:https://example.com/uuid', 'unsafe_scheme'],
    ['ftp://example.com', 'unsafe_scheme'],
    ['//evil.example', 'invalid'],
    ['/\\evil.example', 'invalid'],
    ['', 'empty'],
    ['   ', 'empty'],
    [42, 'invalid'],
    [`https://example.com/${'a'.repeat(3000)}`, 'invalid']
  ])('refuses %j (%s)', (input, reason) => {
    expect(checkRichTextHref(input)).toEqual({ ok: false, reason });
  });

  it('honours a stricter policy and never re-enables executable schemes', () => {
    expect(checkRichTextHref('/about', { allowRelative: false })).toEqual({
      ok: false,
      reason: 'relative_not_allowed'
    });
    expect(checkRichTextHref('mailto:a@b.c', { protocols: ['https:'] }).ok).toBe(false);
    expect(checkRichTextHref('javascript:alert(1)', { protocols: ['javascript:'] })).toEqual({
      ok: false,
      reason: 'unsafe_scheme'
    });
  });
});

describe('isRichTextContent (spec 015 structural rule, iterative since spec 119)', () => {
  it('accepts what 1.10 accepted and rejects what it rejected', () => {
    expect(isRichTextContent([p(t('a'))])).toBe(true);
    expect(isRichTextContent([{ type: 'divider' }])).toBe(true);
    expect(isRichTextContent([{ type: 'x', anything: { goes: [1] } }])).toBe(true);
    expect(isRichTextContent({ type: 'paragraph' })).toBe(false);
    expect(isRichTextContent([{ children: [] }])).toBe(false);
    expect(isRichTextContent([p({ type: 'text', text: 1 })])).toBe(false);
    expect(isRichTextContent([{ type: 'p', children: 'nope' }])).toBe(false);
    expect(isRichTextContent([null])).toBe(false);
    expect(isRichTextContent([[]])).toBe(false);
  });

  it('does not overflow the stack on a 100 000-deep tree', () => {
    let node: Record<string, unknown> = t('leaf');
    for (let i = 0; i < 100_000; i++) node = { type: 'wrap', children: [node] };
    expect(isRichTextContent([node])).toBe(true);
    const field = defineField.richtext();
    expect(() => validateField(field, [node], 'body')).not.toThrow();
    expect(validateField(field, [node], 'body')).toEqual([]);
    // And the render model / inspection stay bounded on it.
    expect(() => toRichTextRenderModel([node])).not.toThrow();
    expect(inspectRichText([node]).truncated).toBe(true);
  });
});

describe('canonicalRichTextBlock', () => {
  it('rewrites legacy block text into a child and keeps key order fixed', () => {
    expect(canonicalRichTextBlock({ text: 'x', type: 'paragraph' })).toEqual(p(t('x')));
    const heading = canonicalRichTextBlock({ children: [t('H')], level: 3, type: 'heading' });
    expect(JSON.stringify(heading)).toBe(
      '{"type":"heading","level":3,"children":[{"type":"text","text":"H"}]}'
    );
    const marked = canonicalRichTextBlock(p({ code: true, bold: true, text: 'c', type: 'text' }));
    expect(JSON.stringify(marked)).toBe(
      '{"type":"paragraph","children":[{"type":"text","text":"c","bold":true,"code":true}]}'
    );
  });

  it('merges adjacent equal links and runs', () => {
    const link = (text: string) => ({ type: 'link', href: '/a', children: [t(text)] });
    expect(canonicalRichTextBlock(p(link('a'), link('b')))).toEqual(
      p({ type: 'link', href: '/a', children: [t('ab')] })
    );
  });

  it('refuses shapes it cannot reproduce exactly', () => {
    expect(canonicalRichTextBlock({ type: 'paragraph', text: 'a', children: [] })).toBeNull();
    expect(canonicalRichTextBlock({ type: 'heading', children: [t('no level')] })).toBeNull();
    expect(canonicalRichTextBlock({ type: 'heading', level: 5, children: [] })).toBeNull();
    expect(canonicalRichTextBlock(p({ type: 'link', href: ' /a', children: [t('x')] }))).toBeNull();
    expect(canonicalRichTextBlock(p({ type: 'link', href: '/a', children: [t('')] }))).toBeNull();
    expect(
      canonicalRichTextBlock(p({ type: 'link', href: '/a', newTab: false, children: [t('x')] }))
    ).toBeNull();
    expect(canonicalRichTextBlock({ type: 'list', listType: 'bullet', children: [] })).toBeNull();
    expect(
      canonicalRichTextBlock({ type: 'image', collection: 'media', id: 'x', alt: '' })
    ).toBeNull();
    expect(
      canonicalRichTextBlock({
        type: 'image',
        collection: 'media',
        id: 'x',
        alt: 'a',
        decorative: true
      })
    ).toBeNull();
    expect(
      canonicalRichTextBlock({ type: 'image', collection: 'media', id: 'x', url: 'https://x' })
    ).toBeNull();
  });

  it('preserves lists nested deeper than the editor supports', () => {
    let list: Record<string, unknown> = {
      type: 'list',
      listType: 'bullet',
      children: [{ type: 'listItem', children: [p(t('x'))] }]
    };
    for (let i = 0; i < 8; i++) {
      list = {
        type: 'list',
        listType: 'bullet',
        children: [{ type: 'listItem', children: [p(t('x')), list] }]
      };
    }
    expect(canonicalRichTextBlock(list)).toBeNull();
  });
});

describe('parseRichTextProfile and inspectRichText', () => {
  it('treats absent values as an empty, valid document', () => {
    expect(parseRichTextProfile(undefined)).toEqual({ valid: true, blocks: [] });
    expect(parseRichTextProfile(null)).toEqual({ valid: true, blocks: [] });
    expect(parseRichTextProfile('not a doc')).toEqual({ valid: false, blocks: [] });
  });

  it('counts preserved blocks, unsafe links and undescribed images, and dedups references', () => {
    const inspection = inspectRichText([
      p(t('a')),
      { type: 'callout', children: [{ type: 'link', href: 'javascript:x', children: [t('x')] }] },
      { type: 'image', collection: 'media', id: '1' },
      { type: 'image', collection: 'media', id: '1', alt: 'dup' },
      { type: 'image', collection: 'media', id: '2', decorative: true }
    ]);
    expect(inspection).toMatchObject({
      profile: false,
      valid: true,
      preservedBlocks: 1,
      unsafeLinks: 1,
      imagesWithoutAlt: 1,
      images: [
        { collection: 'media', id: '1' },
        { collection: 'media', id: '2' }
      ]
    });
  });
});

describe('toRichTextRenderModel', () => {
  it('renders profile and historical shapes into typed data', () => {
    const model = toRichTextRenderModel([
      { type: 'paragraph', text: 'legacy' },
      { type: 'heading', level: 1, children: [t('H1')] },
      { type: 'heading', level: 9, children: [t('?')] },
      p(t('b', { bold: true, color: 'red' } as unknown as Record<string, true>)),
      {
        type: 'list',
        listType: 'number',
        children: [{ type: 'listItem', children: [p(t('one'))] }]
      },
      { type: 'image', collection: 'media', id: 'i', alt: '  ' },
      { type: 'callout', children: [p(t('kept text'))] }
    ]);
    expect(model).toEqual([
      { kind: 'paragraph', children: [{ kind: 'text', text: 'legacy', marks: [] }] },
      { kind: 'heading', level: 1, children: [{ kind: 'text', text: 'H1', marks: [] }] },
      { kind: 'heading', level: 2, children: [{ kind: 'text', text: '?', marks: [] }] },
      { kind: 'paragraph', children: [{ kind: 'text', text: 'b', marks: ['bold'] }] },
      {
        kind: 'list',
        ordered: true,
        items: [{ children: [{ kind: 'text', text: 'one', marks: [] }], lists: [] }]
      },
      { kind: 'image', collection: 'media', id: 'i', alt: null, decorative: false },
      {
        kind: 'unknown',
        type: 'callout',
        node: { type: 'callout', children: [p(t('kept text'))] },
        text: 'kept text'
      }
    ]);
  });

  it('drops unsafe hrefs but keeps the link text', () => {
    const [block] = toRichTextRenderModel([
      p({ type: 'link', href: 'javascript:alert(1)', newTab: true, children: [t('click')] })
    ]);
    expect(block).toEqual({
      kind: 'paragraph',
      children: [
        {
          kind: 'link',
          href: null,
          newTab: true,
          children: [{ kind: 'text', text: 'click', marks: [] }]
        }
      ]
    });
  });

  it('applies a host href policy', () => {
    const [block] = toRichTextRenderModel([p({ type: 'link', href: '/a', children: [t('a')] })], {
      hrefPolicy: { allowRelative: false }
    });
    expect(block?.kind === 'paragraph' && block.children[0]).toMatchObject({ href: null });
  });

  it('flattens nested inline elements inside links to text', () => {
    const [block] = toRichTextRenderModel([
      p({
        type: 'link',
        href: '/a',
        children: [{ type: 'link', href: 'javascript:x', children: [t('inner')] }]
      })
    ]);
    expect(block).toEqual({
      kind: 'paragraph',
      children: [
        {
          kind: 'link',
          href: '/a',
          newTab: false,
          children: [{ kind: 'text', text: 'inner', marks: [] }]
        }
      ]
    });
  });

  it('bounds node count', () => {
    const doc = Array.from({ length: 100 }, (_, i) => p(t(String(i))));
    expect(toRichTextRenderModel(doc, { maxNodes: 10 }).length).toBeLessThanOrEqual(10);
    expect(toRichTextRenderModel('nope')).toEqual([]);
  });
});

describe('richTextPlainText', () => {
  it('joins blocks with newlines and inline text without separators', () => {
    expect(richTextPlainText([p(t('a'), t('b', { bold: true })), p(t('c'))])).toBe('ab\nc');
    expect(richTextPlainText(undefined)).toBe('');
  });
});

describe('RichTextFieldOptions.media', () => {
  it('is an additive, typed option that does not change validation', () => {
    const posts = defineCollection({
      slug: 'posts',
      fields: { body: defineField.richtext({ media: { collection: 'media' } }) }
    });
    expect(posts.fields.body.options.media).toEqual({ collection: 'media' });
    expect(validateField(posts.fields.body, [{ type: 'anything' }], 'body')).toEqual([]);
  });
});
