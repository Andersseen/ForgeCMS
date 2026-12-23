// Spec 121: typed blocks, translations and exact amounts from installed packages only, on InMemory and an on-disk
// libSQL database that is closed and reopened. Compiled with strict tsc and run as plain Node.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deepStrictEqual, rejects } from 'node:assert/strict';
import { compareDecimals, defineBlock, defineCollection, defineField } from '@forge-cms/core';
import type { CollectionData } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime } from '@forge-cms/runtime';

const hero = defineBlock({ slug: 'hero', fields: { title: defineField.text({ required: true }) } });
const quote = defineBlock({
  slug: 'quote',
  fields: { text: defineField.textarea({ required: true }), author: defineField.text() }
});
const articles = defineCollection({
  slug: 'articles',
  drafts: true,
  versions: true,
  locales: ['en', 'es'],
  fields: {
    headline: defineField.text({ required: true, localized: true }),
    body: defineField.richtext({ localized: true }),
    seo: defineField.group({
      fields: { title: defineField.text({ localized: true }), noIndex: defineField.boolean() }
    }),
    layout: defineField.blocks({ blocks: [hero, quote] }),
    price: defineField.decimal({ scale: 2, min: '0', currency: 'EUR' })
  }
});

/** No casts: each branch sees exactly its block. */
function outline(layout: CollectionData<typeof articles>['layout']): string[] {
  return layout.map((row) => {
    switch (row.blockType) {
      case 'hero':
        return row.title;
      case 'quote':
        // @ts-expect-error - `title` belongs to the hero block
        void row.title;
        return row.text;
      default:
        return 'unknown block';
    }
  });
}

function open(database: DatabaseAdapter) {
  const runtime = new ForgeCmsRuntime({
    collections: [articles],
    adapters: { database, auth: new InMemoryAuthAdapter(), storage: new InMemoryStorageAdapter() }
  });
  runtime.init();
  return runtime;
}

const text = (value: string) => [{ type: 'paragraph', children: [{ type: 'text', text: value }] }];

async function journey(label: string, database: DatabaseAdapter, reopen: () => DatabaseAdapter) {
  const runtime = open(database);
  await runtime.syncSchema();
  const { id } = await runtime.create({
    collection: 'articles',
    locale: 'en',
    data: {
      headline: 'Summer',
      body: text('Open'),
      seo: { title: 'Summer', noIndex: true },
      layout: [
        { blockType: 'hero', title: 'Hi' },
        { blockType: 'quote', text: 'Ship it' }
      ],
      price: '19.9'
    }
  });
  await runtime.update({
    collection: 'articles',
    id,
    locale: 'es',
    data: { headline: 'Verano', body: text('Abierto'), seo: { title: 'Verano' } }
  });

  const later = open(reopen());
  await later.syncSchema();
  const spanish = await later.findByID({ collection: 'articles', id, locale: 'es' });
  deepStrictEqual(
    [spanish.headline, spanish.body, spanish.seo, outline(spanish.layout), spanish.price],
    ['Verano', text('Abierto'), { title: 'Verano', noIndex: true }, ['Hi', 'Ship it'], '19.90'],
    label
  );
  deepStrictEqual((await later.findByID({ collection: 'articles', id })).seo, {
    title: { en: 'Summer', es: 'Verano' },
    noIndex: true
  });
  deepStrictEqual(compareDecimals(spanish.price, '3.00'), 1);
  await rejects(later.find({ collection: 'articles', sort: 'price' }), { status: 400 });
  // @ts-expect-error - a JavaScript number is not an exact amount
  await rejects(later.update({ collection: 'articles', id, data: { price: 19.9 } }), {
    code: 'VALIDATION_ERROR'
  });
}

const memory = new InMemoryDatabaseAdapter();
await journey('InMemory', memory, () => memory);
const directory = mkdtempSync(join(tmpdir(), 'forge-structured-'));
try {
  const file = () => new LibSqlDatabaseAdapter(`file:${join(directory, 'forge.db')}`).init();
  await journey('libSQL', file(), file);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
console.log('structured content journey ok');
