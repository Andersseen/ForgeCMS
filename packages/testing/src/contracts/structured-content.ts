import { describe, expect, it } from 'vitest';
import { defineBlock, defineCollection, defineField, defineGlobal } from '@forge-cms/core';
import type { CollectionDefinition, GlobalDefinition } from '@forge-cms/core';
import type { WriteGate } from './last-admin.js';
import { createWriteGate } from './last-admin.js';
import { codeOf, requirePair, winnerIndex } from './harness.js';

// Structured content contract (spec 121): typed blocks, localized rich text and group leaves, exact decimals.
// Duck-typed on purpose — like every other contract in this package it must not import `@forge-cms/runtime`.

type Row = Record<string, unknown>;
type User = { id: string; roles?: string[] };
interface Caller {
  locale?: string;
  user?: User;
  overrideAccess?: boolean;
}

/** The subset of `ForgeCmsRuntime`'s Local API under test. */
export interface StructuredContentRuntime {
  create(args: { collection: string; data: Row } & Caller): Promise<Row>;
  update(args: { collection: string; id: string; data: Row } & Caller): Promise<Row>;
  preview(args: { collection: string; id?: string; data: Row } & Caller): Promise<Row>;
  findByID(args: { collection: string; id: string; draft?: boolean } & Caller): Promise<Row>;
  find(args: { collection: string; where?: Row; sort?: string } & Caller): Promise<{ docs: Row[] }>;
  listVersions(args: { collection: string; documentId: string }): Promise<{ id: string }[]>;
  restoreVersion(args: { collection: string; versionId: string }): Promise<Row>;
  updateGlobalDocument(args: { global: string; data: Row } & Caller): Promise<Row>;
}

export interface StructuredContentHarness {
  /** Two runtimes, each over its **own adapter instance** of one store, each database wrapped with `gate.wrap(database)`. */
  contenders: StructuredContentRuntime[];
  /** Raw, ungated reads of what committed. */
  database: { findById(collection: string, id: string): Promise<Row | null> };
  /** The HTTP API of contender 0, mounted at `/api`; every request runs as an administrator. */
  fetch(request: Request): Promise<Response>;
}

/** Every contender's runtime must register (and `syncSchema()`) {@link structuredContentSchema}`(prefix)`. */
export type StructuredContentHarnessFactory = (options: {
  prefix: string;
  gate: WriteGate;
}) => Promise<StructuredContentHarness>;

/**
 * `<p>_articles`: versioned, with drafts, locales `en`/`es`, and a `beforeValidate` hook that trims the
 * Spanish SEO title inside its group; global `<p>_site` has the same localized group.
 */
export function structuredContentSchema(prefix: string): {
  collections: CollectionDefinition[];
  globals: GlobalDefinition[];
} {
  const hero = defineBlock({
    slug: 'hero',
    fields: {
      title: defineField.text({ required: true }),
      price: defineField.decimal({ scale: 2 }),
      cta: defineField.group({ fields: { href: defineField.text({ required: true }) } })
    }
  });
  const gallery = defineBlock({
    slug: 'gallery',
    fields: {
      images: defineField.array({
        required: true,
        fields: { alt: defineField.text({ required: true }) }
      })
    }
  });
  const seo = () =>
    defineField.group({
      fields: {
        title: defineField.text({ localized: true }),
        summary: defineField.textarea({ localized: true }),
        noIndex: defineField.boolean(),
        internal: defineField.text({
          localized: true,
          access: { read: ['admin'], write: ['admin'] }
        }),
        social: defineField.group({ fields: { card: defineField.text({ localized: true }) } })
      }
    });
  return {
    collections: [
      defineCollection({
        slug: `${prefix}_articles`,
        drafts: true,
        versions: true,
        locales: ['en', 'es'],
        access: { read: () => true, create: () => true, update: () => true },
        fields: {
          title: defineField.text({ localized: true }),
          body: defineField.richtext({ localized: true }),
          seo: seo(),
          price: defineField.decimal({ scale: 2, min: '0' }),
          ledger: defineField.decimal({ scale: 10, precision: 38 }),
          layout: defineField.blocks({ blocks: [hero, gallery] })
        },
        hooks: {
          beforeValidate: [
            ({ data }) => {
              const group = data.seo as { title?: { es?: string } | null } | null | undefined;
              const spanish = group?.title?.es;
              return typeof spanish === 'string'
                ? {
                    ...data,
                    seo: { ...group, title: { ...group?.title, es: spanish.trim() } }
                  }
                : data;
            }
          ]
        }
      })
    ],
    globals: [
      defineGlobal({
        slug: `${prefix}_site`,
        locales: ['en', 'es'],
        fields: { seo: seo(), notice: defineField.richtext({ localized: true }) }
      })
    ]
  };
}

const TEST_TIMEOUT_MS = 30_000;
let prefixCounter = 0;

const paragraph = (text: string) => [
  { type: 'paragraph', children: [{ type: 'text', text, bold: true }] }
];

/** 38 significant digits: a binary float keeps about 16 of them. */
const LONG_DECIMAL = '1234567890123456789012345678.1234567891';

/** Proves spec 121 on one backend, end to end: stored representation, reads, merges, history, races and REST. */
export function runStructuredContentContractTests(setup: StructuredContentHarnessFactory) {
  const start = async () => {
    const prefix = `sc${++prefixCounter}_${Date.now().toString(36)}`;
    const gate = createWriteGate({ timeoutMs: 10_000 });
    const harness = await setup({ prefix, gate });
    const [a, b] = requirePair(harness.contenders);
    const collection = `${prefix}_articles`;
    const stored = async (id: unknown) =>
      (await harness.database.findById(collection, id as string)) as Row;
    return { prefix, gate, a, b, collection, stored, fetch: harness.fetch.bind(harness) };
  };
  const contract = (name: string, run: (t: Awaited<ReturnType<typeof start>>) => Promise<void>) =>
    it(name, async () => run(await start()), TEST_TIMEOUT_MS);

  describe('structured content (spec 121)', () => {
    contract(
      'writes one locale of rich text and of nested group text, keeping everything else',
      async ({ a, collection, stored }) => {
        const created = await a.create({
          collection,
          locale: 'en',
          data: {
            title: 'Hello',
            body: paragraph('Hello'),
            seo: { title: 'Hello SEO', noIndex: true, social: { card: 'Card' } }
          }
        });
        const id = created.id as string;
        await a.update({
          collection,
          id,
          locale: 'es',
          data: {
            body: paragraph('Hola'),
            seo: { title: '  Hola SEO ', social: { card: 'Tarjeta' } }
          }
        });

        expect(await stored(id)).toMatchObject({
          title: { en: 'Hello' },
          body: { en: paragraph('Hello'), es: paragraph('Hola') },
          seo: {
            title: { en: 'Hello SEO', es: 'Hola SEO' },
            noIndex: true,
            social: { card: { en: 'Card', es: 'Tarjeta' } }
          }
        });
        // Resolved per locale, falling back to the first one; without a locale, the whole maps.
        expect(await a.findByID({ collection, id, locale: 'es' })).toMatchObject({
          title: 'Hello',
          body: paragraph('Hola'),
          seo: { title: 'Hola SEO', noIndex: true, social: { card: 'Tarjeta' } }
        });
        expect((await a.findByID({ collection, id })).body).toEqual({
          en: paragraph('Hello'),
          es: paragraph('Hola')
        });

        // `null` removes one translation; without a locale the group is replaced, as every composite is.
        await a.update({
          collection,
          id,
          locale: 'es',
          data: { body: null, seo: { title: null } }
        });
        expect(await stored(id)).toMatchObject({
          body: { en: paragraph('Hello') },
          seo: { title: { en: 'Hello SEO' }, noIndex: true }
        });
        await a.update({ collection, id, data: { seo: { title: { en: 'Only' } } } });
        expect((await stored(id)).seo).toEqual({ title: { en: 'Only' } });
      }
    );

    contract(
      'refuses an invalid locale value and writes nothing',
      async ({ a, collection, stored }) => {
        const { id } = await a.create({
          collection,
          data: { body: { en: paragraph('Hello') }, seo: { title: { en: 'Hello' } } }
        });
        const before = await stored(id);
        for (const data of [
          { body: 'Hola' },
          { seo: { title: 7 } },
          { seo: { social: { card: [] } } }
        ]) {
          await expect(
            a.update({ collection, id: id as string, locale: 'es', data })
          ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
        }
        expect(await stored(id)).toEqual(before);
      }
    );

    contract(
      'keeps protected nested translations the caller cannot read',
      async ({ a, collection, stored }) => {
        const { id } = await a.create({
          collection,
          data: { seo: { title: { en: 'Hello' }, internal: { en: 'secret', es: 'secreto' } } }
        });
        const editor = { user: { id: 'e1', roles: ['editor'] }, overrideAccess: false };
        const read = await a.findByID({ collection, id: id as string, locale: 'es', ...editor });
        expect(read.seo).not.toHaveProperty('internal');
        await a.update({
          collection,
          id: id as string,
          locale: 'es',
          data: { seo: { title: 'Hola' } },
          ...editor
        });
        expect((await stored(id)).seo).toMatchObject({
          title: { en: 'Hello', es: 'Hola' },
          internal: { en: 'secret', es: 'secreto' }
        });
        await expect(
          a.update({
            collection,
            id: id as string,
            locale: 'es',
            data: { seo: { internal: 'nuevo' } },
            ...editor
          })
        ).rejects.toBeInstanceOf(Error);
        expect((await stored(id)).seo).toMatchObject({ internal: { en: 'secret', es: 'secreto' } });
      }
    );

    contract(
      'previews one locale of unsaved changes without writing',
      async ({ a, collection, stored }) => {
        const { id } = await a.create({
          collection,
          locale: 'en',
          data: { body: paragraph('Hello'), seo: { title: 'Hello', noIndex: true } }
        });
        const before = await stored(id);
        const data = { body: paragraph('Hola'), seo: { title: 'Hola' }, price: '5' };
        expect(await a.preview({ collection, id: id as string, locale: 'es', data })).toMatchObject(
          {
            body: paragraph('Hola'),
            seo: { title: 'Hola', noIndex: true },
            price: '5.00'
          }
        );
        expect(await a.preview({ collection, locale: 'es', data })).toMatchObject({
          body: paragraph('Hola'),
          seo: { title: 'Hola' }
        });
        expect(await stored(id)).toEqual(before);
      }
    );

    contract(
      'restores every translation, block and amount of a version',
      async ({ a, collection, stored }) => {
        const { id } = await a.create({
          collection,
          data: {
            body: { en: paragraph('One'), es: paragraph('Uno') },
            seo: { title: { en: 'One', es: 'Uno' } },
            price: '1.10',
            layout: [{ blockType: 'hero', title: 'One', price: '2.5' }]
          }
        });
        const [first] = await a.listVersions({ collection, documentId: id as string });
        const original = await stored(id);
        await a.update({
          collection,
          id: id as string,
          locale: 'es',
          data: { body: paragraph('Dos'), seo: { title: 'Dos' }, price: '9', layout: [] }
        });
        await a.restoreVersion({ collection, versionId: first!.id });
        const restored = await stored(id);
        for (const field of ['body', 'seo', 'price', 'layout']) {
          expect(restored[field]).toEqual(original[field]);
        }
      }
    );

    contract('commits one of two simultaneous locale edits of a group', async (t) => {
      const { a, b, gate, collection, stored } = t;
      const { id } = await a.create({ collection, data: { seo: { title: { en: 'Hello' } } } });
      const write = (runtime: StructuredContentRuntime, locale: string, title: string) =>
        runtime.update({ collection, id: id as string, locale, data: { seo: { title } } });
      gate.arm(2);
      const outcomes = await Promise.allSettled([write(a, 'en', 'Hi'), write(b, 'es', 'Hola')]);
      gate.disarm();
      expect(outcomes.map(codeOf).sort()).toEqual(['CONCURRENT_MODIFICATION', 'ok']);
      const won = winnerIndex(outcomes);
      expect(((await stored(id)).seo as Row).title).toEqual(
        [{ en: 'Hi' }, { en: 'Hello', es: 'Hola' }][won]
      );
      await [() => write(b, 'es', 'Hola'), () => write(a, 'en', 'Hi')][won]!();
      expect(((await stored(id)).seo as Row).title).toEqual({ en: 'Hi', es: 'Hola' });
    });

    contract('localizes a group and rich text in a global', async ({ a, prefix }) => {
      const global = `${prefix}_site`;
      await a.updateGlobalDocument({
        global,
        locale: 'en',
        data: { seo: { title: 'Site', noIndex: true }, notice: paragraph('Open') }
      });
      await a.updateGlobalDocument({
        global,
        locale: 'es',
        data: { seo: { title: 'Sitio' }, notice: paragraph('Abierto') }
      });
      const document = await a.updateGlobalDocument({ global, data: {} });
      expect(document).toMatchObject({
        seo: { title: { en: 'Site', es: 'Sitio' }, noIndex: true },
        notice: { en: paragraph('Open'), es: paragraph('Abierto') }
      });
    });

    contract(
      'stores blocks as given and refuses invalid rows',
      async ({ a, collection, stored }) => {
        const layout = [
          { blockType: 'hero', title: 'Hi', price: '10', cta: { href: '/go' } },
          { blockType: 'gallery', images: [{ alt: 'One' }, { alt: 'Two' }] }
        ];
        const { id } = await a.create({ collection, data: { layout } });
        expect((await stored(id)).layout).toEqual([{ ...layout[0], price: '10.00' }, layout[1]]);
        for (const row of [{ blockType: 'nope' }, { blockType: 'hero' }, { title: 'No type' }]) {
          await expect(a.create({ collection, data: { layout: [row] } })).rejects.toMatchObject({
            code: 'VALIDATION_ERROR'
          });
        }
      }
    );

    contract(
      'keeps decimals exact and compares them only as equal',
      async ({ a, collection, stored }) => {
        const long = await a.create({ collection, data: { price: '19.9', ledger: LONG_DECIMAL } });
        const zero = await a.create({
          collection,
          data: { price: '-0.0', ledger: '-0.0000000001' }
        });
        const none = await a.create({ collection, data: {} });
        expect(await stored(long.id)).toMatchObject({ price: '19.90', ledger: LONG_DECIMAL });
        expect(await stored(zero.id)).toMatchObject({ price: '0.00', ledger: '-0.0000000001' });

        const ids = async (where: Row) =>
          (await a.find({ collection, where })).docs.map((doc) => doc.id).sort();
        expect(await ids({ price: '19.90' })).toEqual([long.id]);
        expect(await ids({ price: { in: ['19.90', '0.00'] } })).toEqual([long.id, zero.id].sort());
        expect(await ids({ price: null })).toEqual([none.id]);
        for (const where of [
          { price: { gt: '5.00' } },
          { price: { lte: '5.00' } },
          { price: { contains: '9' } },
          { price: '19.9' },
          { price: 19.9 }
        ]) {
          await expect(a.find({ collection, where })).rejects.toMatchObject({ status: 400 });
        }
        await expect(a.find({ collection, sort: 'price' })).rejects.toMatchObject({ status: 400 });
        for (const price of [19.9, '1e2', '1,5', '1.234', '-1']) {
          await expect(a.create({ collection, data: { price } })).rejects.toMatchObject({
            code: 'VALIDATION_ERROR'
          });
        }
      }
    );

    contract('round-trips the same content through REST', async ({ collection, fetch }) => {
      const call = async (method: string, path: string, body?: unknown) => {
        const response = await fetch(
          new Request(`https://forge.test/api/v1/${collection}${path}`, {
            method,
            headers: { 'content-type': 'application/json', authorization: 'Bearer admin' },
            ...(body !== undefined && { body: JSON.stringify(body) })
          })
        );
        const { data } = (await response.json()) as { data: Row };
        return { status: response.status, data };
      };
      const created = await call('POST', '?locale=en', {
        body: paragraph('Hello'),
        seo: { title: 'Hello', noIndex: true },
        ledger: LONG_DECIMAL,
        layout: [{ blockType: 'hero', title: 'Hi', price: '1.5' }]
      });
      expect(created.status).toBe(201);
      const path = `/${created.data.id as string}`;
      expect((await call('PUT', `${path}?locale=es`, { seo: { title: 'Hola' } })).status).toBe(200);
      expect((await call('GET', `${path}?locale=es`)).data).toMatchObject({
        body: paragraph('Hello'),
        seo: { title: 'Hola', noIndex: true },
        ledger: LONG_DECIMAL,
        layout: [{ blockType: 'hero', title: 'Hi', price: '1.50' }]
      });
      expect((await call('GET', path)).data.seo).toMatchObject({
        title: { en: 'Hello', es: 'Hola' }
      });
      expect((await call('PUT', path, { price: 19.9 })).status).toBe(400);
      expect((await call('GET', '?sort=price')).status).toBe(400);
    });
  });
}
