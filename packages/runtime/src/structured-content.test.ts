/** Spec 121 on InMemory and libSQL, plus the edges that need no second adapter. The D1 run is in `@forge-cms/cloudflare`. */
import { afterAll, describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import {
  runStructuredContentContractTests,
  structuredContentSchema
} from '@forge-cms/testing/contracts';
import { describeCollection } from './describe.js';
import { createForgeRouter } from './router.js';
import { ForgeCmsRuntime } from './runtime.js';

const tempDir = await (async () => {
  const fs = (await import(/* @vite-ignore */ 'node:fs' as string)) as {
    mkdtempSync(prefix: string): string;
    rmSync(path: string, options: { recursive: boolean; force: boolean }): void;
  };
  const os = (await import(/* @vite-ignore */ 'node:os' as string)) as { tmpdir(): string };
  return {
    make: () => fs.mkdtempSync(`${os.tmpdir()}/forge-structured-content-`),
    remove: (path: string) => fs.rmSync(path, { recursive: true, force: true })
  };
})();

/** A runtime whose bearer token `admin` is an administrator, over one adapter instance. */
async function runtimeOver(database: DatabaseAdapter, prefix: string) {
  const auth = new InMemoryAuthAdapter();
  auth.registerSession('admin', { user: { id: 'admin', roles: ['admin'] } });
  const runtime = new ForgeCmsRuntime({
    ...structuredContentSchema(prefix),
    adapters: { database, auth, storage: new InMemoryStorageAdapter() }
  });
  runtime.init();
  await runtime.syncSchema();
  return runtime;
}

function fetchThrough(runtime: ForgeCmsRuntime) {
  const route = createForgeRouter({ getRuntime: () => runtime, cookieSecure: false });
  return (request: Request) => route({ env: {}, request });
}

describe('InMemoryDatabaseAdapter', () => {
  runStructuredContentContractTests(async ({ prefix, gate }) => {
    const shared = new InMemoryDatabaseAdapter();
    const a = await runtimeOver(gate.wrap(shared), prefix);
    const b = await runtimeOver(gate.wrap(shared), prefix);
    return { contenders: [a, b], database: shared, fetch: fetchThrough(a) };
  });
});

describe('LibSqlDatabaseAdapter — independent clients on one database file', () => {
  const directory = tempDir.make();
  afterAll(() => tempDir.remove(directory));

  runStructuredContentContractTests(async ({ prefix, gate }) => {
    const open = () => new LibSqlDatabaseAdapter(`file:${directory}/${prefix}.db`).init();
    const a = await runtimeOver(gate.wrap(open()), prefix);
    const b = await runtimeOver(gate.wrap(open()), prefix);
    const raw = await runtimeOver(open(), prefix);
    return { contenders: [a, b], database: raw.adapters.database, fetch: fetchThrough(a) };
  });
});

describe('a field that became localized over existing content', () => {
  const pages = (localized: boolean) =>
    defineCollection({
      slug: 'pages',
      locales: ['en', 'es'],
      fields: {
        body: defineField.richtext({ localized }),
        seo: defineField.group({ fields: { title: defineField.text({ localized }) } })
      }
    });
  const over = async (database: InMemoryDatabaseAdapter, localized: boolean) => {
    const runtime = new ForgeCmsRuntime({
      collections: [pages(localized)],
      adapters: { database, auth: new InMemoryAuthAdapter(), storage: new InMemoryStorageAdapter() }
    });
    runtime.init();
    await runtime.syncSchema();
    return runtime;
  };

  it('is never overwritten by a translation, and takes a map written without `locale`', async () => {
    const database = new InMemoryDatabaseAdapter();
    const before = await over(database, false);
    const { id } = await before.create({
      collection: 'pages',
      data: { body: [{ type: 'paragraph', children: [] }], seo: { title: 'Old' } }
    });
    const after = await over(database, true);
    for (const data of [{ body: [] }, { seo: { title: 'Nuevo' } }]) {
      await expect(
        after.update({ collection: 'pages', id: id as string, locale: 'es', data } as never)
      ).rejects.toThrow(/saved before it was localized/);
    }
    expect(await database.findById('pages', id as string)).toMatchObject({ seo: { title: 'Old' } });

    const data = { body: { en: [] }, seo: { title: { en: 'Old' } } };
    await after.update({ collection: 'pages', id: id as string, data } as never);
    await after.update({
      collection: 'pages',
      id: id as string,
      locale: 'es',
      data: { seo: { title: 'Nuevo' } }
    });
    expect(await database.findById('pages', id as string)).toMatchObject({
      seo: { title: { en: 'Old', es: 'Nuevo' } }
    });
  });

  it('refuses `__proto__` as a locale', async () => {
    const runtime = await over(new InMemoryDatabaseAdapter(), true);
    await expect(
      runtime.create({ collection: 'pages', locale: '__proto__', data: { seo: { title: 'x' } } })
    ).rejects.toThrow(/Invalid locale/);
  });
});

it('describes a decimal with what an input needs', () => {
  const prices = defineCollection({
    slug: 'prices',
    fields: { amount: defineField.decimal({ scale: 2, min: '0', currency: 'EUR' }) }
  });
  expect(describeCollection(prices).fieldDefinitions[0]).toMatchObject({
    kind: 'decimal',
    decimal: { scale: 2, min: '0', currency: 'EUR' }
  });
});
