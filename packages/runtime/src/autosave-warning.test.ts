/** `versions.autosave` is accepted but inert: the runtime says so instead of letting an editor find out (spec 125). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { defineCollection, defineField, type CollectionDefinition } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime } from './runtime.js';

const collection = (slug: string, versions: NonNullable<CollectionDefinition['versions']>) =>
  defineCollection({ slug, versions, fields: { title: defineField.text() } });

function warnings(collections: CollectionDefinition[]): string[] {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  new ForgeCmsRuntime({
    collections,
    adapters: {
      database: new InMemoryDatabaseAdapter(),
      auth: new InMemoryAuthAdapter(),
      storage: new InMemoryStorageAdapter()
    }
  }).init();
  return warn.mock.calls.map(([message]) => String(message));
}

afterEach(() => vi.restoreAllMocks());

describe('versions.autosave', () => {
  it('warns once at startup, naming the collections that ask for it', () => {
    const messages = warnings([
      collection('posts', { autosave: true }),
      collection('pages', { autosave: true }),
      collection('notes', true)
    ]);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("'posts', 'pages'");
    expect(messages[0]).not.toContain('notes');
    expect(messages[0]).toContain('autosave');
  });

  it('is silent otherwise', () => {
    expect(warnings([collection('posts', true), collection('pages', { autosave: false })])).toEqual(
      []
    );
  });
});
