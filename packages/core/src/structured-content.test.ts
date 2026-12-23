/** Spec 121: typed blocks, exact decimals, localized rich text and definition-time refusals. */
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  canonicalDecimal,
  compareDecimals,
  defineBlock,
  defineCollection,
  defineField,
  isBlock,
  validateCollection,
  type BlockRow,
  type CollectionData,
  type UnknownBlock
} from './index';

const hero = defineBlock({
  slug: 'hero',
  fields: { title: defineField.text({ required: true }), subtitle: defineField.text() }
});
const quote = defineBlock({
  slug: 'quote',
  fields: { body: defineField.textarea({ required: true }) }
});
const page = defineCollection({
  slug: 'pages',
  locales: ['en', 'es'],
  fields: {
    layout: defineField.blocks({ blocks: [hero, quote] }),
    body: defineField.richtext({ localized: true }),
    price: defineField.decimal({ scale: 2, precision: 6, min: '0', max: '9999.99' })
  }
});
const codes = (data: Record<string, unknown>) =>
  validateCollection(page, data).errors.map((error) => error.code);

describe('typed blocks', () => {
  it('narrows by blockType and leaves an unknown row for the default branch', () => {
    const read = (row: CollectionData<typeof page>['layout'][number]): string => {
      switch (row.blockType) {
        case 'hero':
          // @ts-expect-error - `body` belongs to the quote block
          void row.body;
          return row.title;
        case 'quote':
          return row.body;
        default:
          expectTypeOf(row).toEqualTypeOf<UnknownBlock>();
          return 'unknown';
      }
    };
    expectTypeOf<BlockRow<typeof hero>>().toEqualTypeOf<{
      blockType: 'hero';
      title: string;
      subtitle?: string | null;
    }>();
    expect(read({ blockType: 'hero', title: 'Hi' })).toBe('Hi');
  });

  it('isBlock validates a row of unknown origin', () => {
    expect(isBlock(hero, { blockType: 'hero', title: 'Hi' })).toBe(true);
    expect(isBlock(hero, { blockType: 'hero' })).toBe(false);
    expect(isBlock(hero, { blockType: 'quote', title: 'Hi' })).toBe(false);
    expect(isBlock(hero, null)).toBe(false);
  });
});

describe('decimals', () => {
  it('canonicalizes without rounding', () => {
    expect(canonicalDecimal('19.9', 2)).toBe('19.90');
    expect(canonicalDecimal('-0.0', 2)).toBe('0.00');
    expect(canonicalDecimal('5', 0)).toBe('5');
    expect(canonicalDecimal('0.123', 2)).toBeNull();
    const long = `${'9'.repeat(36)}.99`;
    expect(canonicalDecimal(long, 2)).toBe(long);
  });

  it('orders numerically, not as text', () => {
    expect(compareDecimals('9.5', '10')).toBe(-1);
    expect(compareDecimals('-10', '-9.5')).toBe(-1);
    expect(compareDecimals('1.0', '1')).toBe(0);
  });

  it.each([19.9, '1e3', '1,5', '01', '.5', '5.', ' 5', '+5', '', 'NaN', '9'.repeat(5000)])(
    'refuses %s',
    (price) => {
      expect(codes({ price })).toEqual(['type_decimal']);
    }
  );

  it('enforces scale, precision and bounds', () => {
    expect(codes({ price: '9999.99' })).toEqual([]);
    expect(codes({ price: '1.234' })).toEqual(['decimal_scale']);
    expect(codes({ price: '12345' })).toEqual(['decimal_precision']);
    expect(codes({ price: '-0.01' })).toEqual(['min']);
  });
});

describe('localized rich text', () => {
  it('validates every locale', () => {
    const doc = [{ type: 'paragraph', children: [{ type: 'text', text: 'Hi' }] }];
    expect(codes({ body: { en: doc, es: doc } })).toEqual([]);
    expect(codes({ body: doc })).toEqual(['type_richtext']);
    expect(codes({ body: { en: doc, es: 'Hola' } })).toEqual(['type_richtext']);
  });
});

describe('definition-time refusals', () => {
  const define = (field: ReturnType<typeof defineField.decimal>) => () =>
    defineCollection({ slug: 'c', fields: { seo: defineField.group({ fields: { p: field } }) } });

  it('refuses contradictory decimal options, naming the path', () => {
    expect(define(defineField.decimal({ scale: -1 }) as never)).toThrow(/seo\.p: "scale"/);
    expect(define(defineField.decimal({ scale: 2, min: '2', max: '1' }) as never)).toThrow(/"min"/);
    expect(define(defineField.decimal({ scale: 2, currency: 'eur' }) as never)).toThrow(/ISO 4217/);
    expect(define(defineField.decimal({ scale: 2, defaultValue: '1.234' }) as never)).toThrow(
      /invalid default/
    );
  });

  it('refuses duplicate block slugs and a field named blockType', () => {
    const blocks =
      (...list: Parameters<typeof defineBlock>[0][]) =>
      () =>
        defineCollection({ slug: 'c', fields: { b: defineField.blocks({ blocks: list }) } });
    expect(blocks(hero, hero)).toThrow(/two blocks use the slug "hero"/);
    expect(blocks({ slug: 'x', fields: { blockType: defineField.text() } })).toThrow(
      /discriminator/
    );
  });
});
