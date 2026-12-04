import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime } from './runtime.js';
import { AccessDeniedError, ConcurrentModificationError, InvalidInputError } from './errors.js';

// Spec 110 §4 — `update({ expectedUpdatedAt })`.

const adapters: [string, () => DatabaseAdapter][] = [
  ['InMemory', () => new InMemoryDatabaseAdapter()],
  ['libSQL', () => new LibSqlDatabaseAdapter('file::memory:')]
];

describe.each(adapters)('expectedUpdatedAt on %s', (_name, make) => {
  describe.each([
    ['plain', false],
    ['versioned drafts', true]
  ])('%s collection', (_kind, versioned) => {
    async function setup() {
      const database = make();
      database.init();
      const runtime = new ForgeCmsRuntime({
        collections: [
          defineCollection({
            slug: 'notes',
            ...(versioned && { versions: true, drafts: true }),
            access: { update: ({ user }) => user?.role === 'editor' },
            fields: { title: defineField.text(), body: defineField.text() }
          })
        ],
        adapters: {
          database,
          auth: new InMemoryAuthAdapter(),
          storage: new InMemoryStorageAdapter()
        }
      });
      runtime.init();
      await runtime.syncSchema();
      const doc = await runtime.create({ collection: 'notes', data: { title: 'v0' } });
      const edit = (title: string, expectedUpdatedAt?: string) =>
        runtime.update({
          collection: 'notes',
          id: doc.id as string,
          data: { title },
          ...(expectedUpdatedAt !== undefined && { expectedUpdatedAt })
        });
      const read = () => runtime.findByID({ collection: 'notes', id: doc.id as string });
      return {
        runtime,
        database,
        id: doc.id as string,
        revision: String(doc.updated_at),
        edit,
        read
      };
    }

    it('rejects the second of two sessions and accepts a fresh read', async () => {
      const w = await setup();
      const saved = await w.edit('first session', w.revision);
      expect(String(saved.updated_at) > w.revision).toBe(true);

      await expect(w.edit('second session', w.revision)).rejects.toBeInstanceOf(
        ConcurrentModificationError
      );
      expect((await w.read()).title).toBe('first session');

      const fresh = await w.read();
      await w.edit('second session, reloaded', String(fresh.updated_at));
      expect((await w.read()).title).toBe('second session, reloaded');
    });

    it('lets exactly one of many concurrent writes with the same revision commit', async () => {
      const w = await setup();
      const results = await Promise.allSettled(
        Array.from({ length: 8 }, (_, i) => w.edit(`writer ${i}`, w.revision))
      );
      const won = results.filter((r) => r.status === 'fulfilled');
      expect(won).toHaveLength(1);
      for (const lost of results.filter((r) => r.status === 'rejected')) {
        expect(lost.reason).toBeInstanceOf(ConcurrentModificationError);
      }
      if (versioned) {
        expect(await w.database.count('_versions_notes')).toBe(2);
      }
    });

    it('leaves an unconditioned update unconditional', async () => {
      const w = await setup();
      await w.edit('a', w.revision);
      await w.edit('b');
      expect((await w.read()).title).toBe('b');
    });

    it('decides access before revealing anything about the revision, and validates the option', async () => {
      const w = await setup();
      await expect(
        w.runtime.update({
          collection: 'notes',
          id: w.id,
          data: { title: 'x' },
          expectedUpdatedAt: 'stale',
          overrideAccess: false,
          user: null
        })
      ).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(w.edit('x', '')).rejects.toBeInstanceOf(InvalidInputError);
    });
  });
});
