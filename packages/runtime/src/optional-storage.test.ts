import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime } from './runtime.js';

const notes = defineCollection({
  slug: 'notes',
  fields: { title: defineField.text({ required: true }) }
});
const media = defineCollection({
  slug: 'media',
  upload: true,
  fields: { alt: defineField.text() }
});

describe('optional storage (spec 113)', () => {
  it('runs a text-only configuration without a storage adapter', async () => {
    const runtime = new ForgeCmsRuntime({
      collections: [notes],
      adapters: { database: new InMemoryDatabaseAdapter(), auth: new InMemoryAuthAdapter() }
    }).init();
    await runtime.syncSchema();
    const doc = await runtime.create({ collection: 'notes', data: { title: 'Hi' } });
    expect(doc.title).toBe('Hi');
    expect(runtime.adapters.storage.name).toBe('none');
    await expect(
      runtime.adapters.storage.put({ key: 'k', body: new ArrayBuffer(1) })
    ).rejects.toThrow(/No StorageAdapter is configured/);
  });

  it('refuses upload collections without storage at construction', () => {
    expect(
      () =>
        new ForgeCmsRuntime({
          collections: [media],
          adapters: { database: new InMemoryDatabaseAdapter(), auth: new InMemoryAuthAdapter() }
        })
    ).toThrow(/uploads \('media'\) require `adapters.storage`/);
  });

  it('keeps a supplied storage adapter and initialises it', () => {
    const storage = new InMemoryStorageAdapter();
    const runtime = new ForgeCmsRuntime({
      collections: [media],
      adapters: {
        database: new InMemoryDatabaseAdapter(),
        auth: new InMemoryAuthAdapter(),
        storage
      }
    }).init();
    expect(runtime.adapters.storage).toBe(storage);
  });
});
