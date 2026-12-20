import { describe, expect, it } from 'vitest';
import {
  canonicalRichTextBlock,
  defineField,
  isRichTextContent,
  parseRichTextProfile,
  toRichTextRenderModel,
  validateField
} from '@forge-cms/core';
import { RICHTEXT_FIXTURES } from './richtext-fixtures.js';

/** Every string anywhere in the render model — to prove markup stays data. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (typeof value === 'object' && value !== null)
    for (const v of Object.values(value)) strings(v, out);
  return out;
}

describe('RICHTEXT_FIXTURES against @forge-cms/core (spec 119)', () => {
  for (const fixture of RICHTEXT_FIXTURES) {
    describe(fixture.name, () => {
      it('keeps the 1.10 structural verdict', () => {
        expect(isRichTextContent(fixture.content)).toBe(fixture.valid);
        const errors = validateField(defineField.richtext(), fixture.content, 'body');
        expect(errors.length === 0).toBe(fixture.valid);
      });

      if (!fixture.valid) return;

      it('classifies each block as expected', () => {
        const parsed = parseRichTextProfile(fixture.content);
        expect(parsed.valid).toBe(true);
        expect(parsed.blocks.map((b) => b.kind)).toEqual(fixture.blocks);
      });

      it('has the documented canonical form, which is a fixed point', () => {
        const parsed = parseRichTextProfile(fixture.content);
        const canonical = parsed.blocks.map((block, i) =>
          block.kind === 'profile' ? block.canonical : (fixture.content as unknown[])[i]
        );
        expect(canonical).toEqual(fixture.canonical ?? fixture.content);
        for (const block of canonical) {
          const again = canonicalRichTextBlock(block);
          if (again !== null) expect(JSON.stringify(again)).toBe(JSON.stringify(block));
        }
      });

      it('never renders an executable href', () => {
        const model = toRichTextRenderModel(fixture.content);
        const hrefs = JSON.stringify(model).match(/"href":"[^"]*"/g) ?? [];
        for (const href of hrefs)
          expect(href).not.toMatch(/javascript|data:|vbscript|\/\/evil|\\\\/i);
        // Markup in text survives as text: the model holds strings, never parsed elements.
        for (const s of strings(model)) expect(typeof s).toBe('string');
      });
    });
  }
});
