/**
 * Spec 121: discriminated block unions, exact decimals and nested localization in the schema-aware client.
 * Compile-time evidence, checked by `pnpm --filter @forge-cms/angular typecheck` like `typed-client.test.ts`.
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import { defineBlock, defineCollection, defineField, defineGlobal } from '@forge-cms/core';
import type { BlockDefinition, RichTextContent, UnknownBlock } from '@forge-cms/core';
import type { CmsApiService } from './api.service.js';
import type {
  ForgeBlockRow,
  ForgeCreateInput,
  ForgeDocument,
  ForgeLocalizedRichText,
  ForgeLocalizedValue,
  ForgeSchema,
  ForgeUpdateInput
} from './schema.js';

export const media = defineCollection({
  slug: 'media',
  upload: true,
  fields: { alt: defineField.text() }
});

const hero = defineBlock({
  slug: 'hero',
  fields: {
    title: defineField.text({ required: true }),
    subtitle: defineField.text(),
    align: defineField.select({ required: true, options: ['left', 'center'] }),
    image: defineField.upload({ collection: 'media' }),
    cta: defineField.group({ fields: { href: defineField.text({ required: true }) } })
  }
});
const gallery = defineBlock({
  slug: 'gallery',
  fields: {
    images: defineField.array({
      required: true,
      fields: {
        image: defineField.upload({ required: true, collection: 'media' }),
        tags: defineField.relation({ collection: 'articles', many: true })
      }
    })
  }
});

export const articles = defineCollection({
  slug: 'articles',
  locales: ['en', 'es'],
  fields: {
    title: defineField.text({ required: true, localized: true }),
    body: defineField.richtext({ localized: true }),
    price: defineField.decimal({ scale: 2, min: '0', currency: 'EUR' }),
    seo: defineField.group({
      fields: {
        title: defineField.text({ required: true, localized: true }),
        noIndex: defineField.boolean({ required: true }),
        social: defineField.group({ fields: { text: defineField.textarea({ localized: true }) } })
      }
    }),
    audit: defineField.group({
      fields: {
        note: defineField.text({ required: true, access: { read: ['admin'] } }),
        hash: defineField.text({ required: true, access: { read: [], write: [] } })
      }
    }),
    layout: defineField.blocks({ blocks: [hero, gallery] })
  }
});

const runtimeBlocks: BlockDefinition[] = [hero];
export const dynamic = defineCollection({
  slug: 'dynamic',
  fields: { layout: defineField.blocks({ blocks: runtimeBlocks }) }
});

export const footer = defineGlobal({
  slug: 'footer',
  locales: ['en', 'es'],
  fields: { text: defineField.text({ localized: true }) }
});

type Site = ForgeSchema<[typeof media, typeof articles, typeof dynamic], [typeof footer]>;
type Article = ForgeDocument<Site, 'articles'>;
type Row = NonNullable<Article['layout']>[number];
type Hero = Extract<Row, { blockType: 'hero' }>;

/** The reading loop a template author writes; the return type is the assertion. */
function describeRow(row: Row): string {
  switch (row.blockType) {
    case 'hero':
      // @ts-expect-error - `images` belongs to the gallery block
      void row.images;
      return row.title + (row.subtitle ?? '') + (row.cta?.href ?? '');
    case 'gallery':
      return row.images.map((item) => item.image).join();
    default:
      expectTypeOf(row).toEqualTypeOf<UnknownBlock>();
      return String(row['anything']);
  }
}

describe('blocks (spec 121)', () => {
  it('discriminates literal blocks and leaves an unknown row for the default branch', () => {
    expectTypeOf<Hero>().toEqualTypeOf<{
      blockType: 'hero';
      title: string;
      subtitle?: string | null;
      align: 'left' | 'center';
      image?: string | null;
      cta?: { href: string } | null;
    }>();
    expectTypeOf<Extract<Row, { blockType: 'gallery' }>['images'][number]['tags']>().toEqualTypeOf<
      string[] | null | undefined
    >();
    // Nested relations and uploads stay ids at depth 1.
    type Populated = NonNullable<ForgeDocument<Site, 'articles', 1>['layout']>[number];
    expectTypeOf<Extract<Populated, { blockType: 'hero' }>['image']>().toEqualTypeOf<
      string | null | undefined
    >();
    expect(describeRow({ blockType: 'hero', title: 'Hi', align: 'left' })).toBe('Hi');
  });

  it('checks written blocks', () => {
    type Layout = NonNullable<ForgeCreateInput<Site, 'articles'>['layout']>;
    const valid: Layout = [
      { blockType: 'hero', title: 'Hi', align: 'center', subtitle: null },
      { blockType: 'gallery', images: [{ image: 'm1' }] }
    ];
    // @ts-expect-error - an unknown block slug
    const unknownSlug: Layout = [{ blockType: 'heroo', title: 'Hi', align: 'left' }];
    // @ts-expect-error - the required `title` is missing
    const missing: Layout = [{ blockType: 'hero', align: 'left' }];
    // @ts-expect-error - not one of the select's options
    const option: Layout = [{ blockType: 'hero', title: 'Hi', align: 'right' }];
    // @ts-expect-error - a field of another block
    const foreign: Layout = [{ blockType: 'hero', title: 'Hi', align: 'left', images: [] }];
    // Read, edit, write back: a stored row of a removed block does not stop it from compiling.
    expectTypeOf<NonNullable<Article['layout']>>().toMatchTypeOf<Layout>();
    expect([valid, unknownSlug, missing, option, foreign]).toHaveLength(5);
  });

  it('stays broad when block slugs are not literal', () => {
    expectTypeOf<ForgeDocument<Site, 'dynamic'>['layout']>().toEqualTypeOf<
      ForgeBlockRow[] | null | undefined
    >();
  });
});

describe('localization and decimals (spec 121)', () => {
  it('types localized rich text and group leaves by locale mode', () => {
    type Spanish = ForgeDocument<Site, 'articles', 0, 'es'>;
    expectTypeOf<Article['body']>().toEqualTypeOf<ForgeLocalizedRichText | null | undefined>();
    expectTypeOf<Spanish['body']>().toEqualTypeOf<RichTextContent | null | undefined>();
    expectTypeOf<NonNullable<Article['seo']>['title']>().toEqualTypeOf<ForgeLocalizedValue>();
    expectTypeOf<NonNullable<Spanish['seo']>['title']>().toEqualTypeOf<string>();
    expectTypeOf<NonNullable<NonNullable<Spanish['seo']>['social']>['text']>().toEqualTypeOf<
      string | null | undefined
    >();
  });

  it('lets a locale update name one leaf of a group, and nothing less than a full group otherwise', () => {
    const spanish: ForgeUpdateInput<Site, 'articles', 'es'> = { seo: { title: 'Hola' } };
    // @ts-expect-error - without `locale` the group is replaced, so `noIndex` is required
    const replaced: ForgeUpdateInput<Site, 'articles'> = { seo: { title: { es: 'Hola' } } };
    const created: ForgeCreateInput<Site, 'articles', 'es'> = {
      title: 'Hola',
      // @ts-expect-error - a create has nothing to merge into
      seo: { title: 'Hola' }
    };
    expect([spanish, replaced, created]).toHaveLength(3);
  });

  it('types a decimal as a string', () => {
    expectTypeOf<Article['price']>().toEqualTypeOf<string | null | undefined>();
    // @ts-expect-error - a JavaScript number is not an exact amount
    const wrong: ForgeUpdateInput<Site, 'articles'> = { price: 19.9 };
    expect(wrong).toBeDefined();
  });

  it('applies nested field access to the projection', () => {
    type Audit = NonNullable<Article['audit']>;
    expectTypeOf<Audit>().toEqualTypeOf<{ note?: string }>();
    const input: ForgeUpdateInput<Site, 'articles'> = { audit: { note: 'x' } };
    expect(input).toBeDefined();
  });
});

/** Never invoked. */
async function clientUsage(cms: CmsApiService<Site>): Promise<void> {
  const english = await cms.getGlobal('footer', { locale: 'en' });
  expectTypeOf(english?.text).toEqualTypeOf<string | null | undefined>();
  const maps = await cms.getGlobal('footer', { signal: new AbortController().signal });
  expectTypeOf(maps?.text).toEqualTypeOf<ForgeLocalizedValue | null | undefined>();
  await cms.updateGlobal('footer', { text: 'Hola' }, { locale: 'es' });
  // @ts-expect-error - without `locale` a localized field takes a map
  await cms.updateGlobal('footer', { text: 'Hola' });
  const preview = await cms.previewDocument(
    'articles',
    { title: 'Hola', seo: { title: 'Hola' } },
    { id: 'a1', locale: 'es' }
  );
  expectTypeOf(preview.title).toEqualTypeOf<string | undefined>();
}
void clientUsage;
