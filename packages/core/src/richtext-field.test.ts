import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from './index.js';
import { validateField } from './validation.js';

const t = (text: string) => ({ type: 'text', text });

describe('rich-text field validation (spec 119)', () => {
  it('does not overflow the stack on a 100 000-deep tree', () => {
    let node: Record<string, unknown> = t('leaf');
    for (let i = 0; i < 100_000; i++) node = { type: 'wrap', children: [node] };
    const field = defineField.richtext();
    expect(() => validateField(field, [node], 'body')).not.toThrow();
    expect(validateField(field, [node], 'body')).toEqual([]);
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
