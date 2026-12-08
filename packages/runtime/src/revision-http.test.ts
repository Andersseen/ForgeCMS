import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime } from './runtime.js';
import { EXPECTED_UPDATED_AT_HEADER, handleRead, handleUpdate } from './handlers.js';

// Spec 111 — the `Forge-Expected-Updated-At` precondition on `PUT /:collection/:id`, forwarded to the
// atomic `update({ expectedUpdatedAt })` of spec 110. Every case goes through the HTTP handlers.

const adapters: [string, () => DatabaseAdapter][] = [
  ['InMemory', () => new InMemoryDatabaseAdapter()],
  ['libSQL', () => new LibSqlDatabaseAdapter('file::memory:')]
];

interface Envelope {
  data?: Record<string, unknown>;
  error?: { code: string; message: string; details?: unknown };
}

describe.each(adapters)('HTTP update precondition on %s', (_name, make) => {
  describe.each([
    ['plain', false],
    ['versioned drafts', true]
  ])('%s collection', (_kind, versioned) => {
    async function setup() {
      const database = make();
      database.init();
      const auth = new InMemoryAuthAdapter();
      auth.registerSession('editor', { user: { id: 'e1', email: 'e@forge.test', role: 'editor' } });
      auth.registerSession('viewer', { user: { id: 'v1', email: 'v@forge.test', role: 'viewer' } });
      const hookRuns: string[] = [];
      const runtime = new ForgeCmsRuntime({
        collections: [
          defineCollection({ slug: 'tags', fields: { name: defineField.text() } }),
          defineCollection({
            slug: 'notes',
            ...(versioned && { versions: true, drafts: true }),
            access: {
              read: () => true,
              update: ({ user }) => user?.role === 'editor'
            },
            hooks: {
              afterChange: [
                ({ doc }) => {
                  hookRuns.push(String(doc['title']));
                }
              ]
            },
            fields: {
              title: defineField.text({ required: true }),
              body: defineField.text(),
              tag: defineField.relation({ collection: 'tags' }),
              internal: defineField.text({ access: { write: () => false } })
            }
          })
        ],
        adapters: { database, auth, storage: new InMemoryStorageAdapter() }
      });
      runtime.init();
      await runtime.syncSchema();
      const doc = await runtime.create({
        collection: 'notes',
        data: { title: 'v0', internal: 'kept' }
      });
      hookRuns.length = 0;
      const id = doc.id as string;

      async function put(
        data: Record<string, unknown>,
        options: { revision?: string; token?: string; headers?: [string, string][] } = {}
      ): Promise<{ status: number; body: Envelope }> {
        const headers = new Headers({ 'content-type': 'application/json' });
        if (options.token !== '')
          headers.set('authorization', `Bearer ${options.token ?? 'editor'}`);
        if (options.revision !== undefined) {
          headers.set(EXPECTED_UPDATED_AT_HEADER, options.revision);
        }
        for (const [name, value] of options.headers ?? []) headers.append(name, value);
        const response = await handleUpdate(
          {
            request: new Request(`https://forge.test/api/v1/notes/${id}`, {
              method: 'PUT',
              headers,
              body: JSON.stringify(data)
            }),
            env: {},
            params: { collection: 'notes', id }
          },
          { runtime }
        );
        return { status: response.status, body: (await response.json()) as Envelope };
      }

      async function get(): Promise<Record<string, unknown>> {
        const response = await handleRead(
          {
            request: new Request(`https://forge.test/api/v1/notes/${id}?status=all`, {
              headers: { authorization: 'Bearer editor' }
            }),
            env: {},
            params: { collection: 'notes', id }
          },
          { runtime }
        );
        return ((await response.json()) as Envelope).data ?? {};
      }

      return { runtime, database, id, put, get, hookRuns, revision: String(doc.updated_at) };
    }

    it('reads the revision from GET, refuses the second session with 409, and accepts it after a reload', async () => {
      const w = await setup();
      const opened = String((await w.get())['updated_at']);
      expect(opened).toBe(w.revision);

      const first = await w.put({ title: 'first session' }, { revision: opened });
      expect(first.status).toBe(200);
      expect(String(first.body.data?.['updated_at']) > opened).toBe(true);

      const second = await w.put({ title: 'second session' }, { revision: opened });
      expect(second.status).toBe(409);
      expect(second.body).toEqual({
        error: { code: 'CONCURRENT_MODIFICATION', message: expect.stringContaining('revision') }
      });
      expect((await w.get())['title']).toBe('first session');
      expect(w.hookRuns).toEqual(['first session']);

      const reloaded = String((await w.get())['updated_at']);
      const third = await w.put({ title: 'second session, reloaded' }, { revision: reloaded });
      expect(third.status).toBe(200);
      expect((await w.get())['title']).toBe('second session, reloaded');
    });

    it('lets exactly one of several simultaneous conditional PUTs commit', async () => {
      const w = await setup();
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          w.put({ title: `writer ${i}` }, { revision: w.revision })
        )
      );
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(7);
      for (const lost of results.filter((r) => r.status === 409)) {
        expect(lost.body.error?.code).toBe('CONCURRENT_MODIFICATION');
      }
      const winner = results.find((r) => r.status === 200)?.body.data?.['title'];
      expect((await w.get())['title']).toBe(winner);
      expect(w.hookRuns).toEqual([winner]);
      if (versioned) expect(await w.database.count('_versions_notes')).toBe(2);
    });

    it('keeps a PUT without the header unconditional', async () => {
      const w = await setup();
      expect((await w.put({ title: 'a' }, { revision: w.revision })).status).toBe(200);
      expect((await w.put({ title: 'b' })).status).toBe(200);
      expect((await w.get())['title']).toBe('b');
    });

    it.each([
      ['empty', ''],
      ['whitespace', '   '],
      ['over-long', '2'.repeat(65)],
      ['with a control character replaced by a quote', '"2026-01-01T00:00:00.000Z"'],
      ['a list', '2026-01-01T00:00:00.000Z, 2026-01-02T00:00:00.000Z']
    ])('refuses a %s precondition with 400 and writes nothing', async (_label, value) => {
      const w = await setup();
      const response = await w.put({ title: 'never' }, { revision: value });
      expect(response.status).toBe(400);
      expect(response.body.error?.code).toBe('INVALID_INPUT');
      expect((await w.get())['title']).toBe('v0');
      expect(w.hookRuns).toEqual([]);
    });

    it('refuses a repeated header instead of picking one', async () => {
      const w = await setup();
      const response = await w.put(
        { title: 'never' },
        {
          headers: [
            [EXPECTED_UPDATED_AT_HEADER, w.revision],
            [EXPECTED_UPDATED_AT_HEADER, w.revision]
          ]
        }
      );
      expect(response.status).toBe(400);
      expect((await w.get())['title']).toBe('v0');
    });

    it('answers authorization before the revision: 401/403 whether or not the revision is stale', async () => {
      const w = await setup();
      for (const revision of [w.revision, '1999-01-01T00:00:00.000Z']) {
        expect((await w.put({ title: 'x' }, { revision, token: '' })).status).toBe(401);
        const denied = await w.put({ title: 'x' }, { revision, token: 'viewer' });
        expect(denied.status).toBe(403);
        expect(denied.body.error?.code).not.toBe('CONCURRENT_MODIFICATION');
      }
      expect((await w.get())['title']).toBe('v0');
    });

    it('reports validation as 400 with field details, distinct from the conflict, and writes nothing', async () => {
      const w = await setup();
      const invalid = await w.put({ title: '' }, { revision: w.revision });
      expect(invalid.status).toBe(400);
      expect(invalid.body.error?.code).toBe('VALIDATION_ERROR');
      expect(invalid.body.error?.details).toBeDefined();
      // The failed write did not consume the revision.
      expect((await w.put({ title: 'valid' }, { revision: w.revision })).status).toBe(200);
    });

    it('still applies field permissions and relation integrity to a conditional write', async () => {
      const w = await setup();
      const forbiddenField = await w.put(
        { title: 'x', internal: 'changed' },
        { revision: w.revision }
      );
      expect(forbiddenField.status).toBe(403);

      const missingTarget = await w.put({ title: 'x', tag: 'missing' }, { revision: w.revision });
      expect(missingTarget.status).toBe(400);
      const stored = await w.get();
      expect(stored['title']).toBe('v0');
      expect(stored['internal']).toBe('kept');
    });

    if (versioned) {
      it('keeps the draft state and writes one snapshot per committed conditional update', async () => {
        const w = await setup();
        const before = await w.get();
        expect(before['_status']).toBe('draft');

        const saved = await w.put({ title: 'draft edit' }, { revision: w.revision });
        expect(saved.body.data?.['_status']).toBe('draft');
        expect(await w.database.count('_versions_notes')).toBe(2);

        const stale = await w.put({ _status: 'published' }, { revision: w.revision });
        expect(stale.status).toBe(409);
        expect((await w.get())['_status']).toBe('draft');
        expect(await w.database.count('_versions_notes')).toBe(2);

        const published = await w.put(
          { _status: 'published' },
          { revision: String(saved.body.data?.['updated_at']) }
        );
        expect(published.status).toBe(200);
        expect((await w.get())['_status']).toBe('published');
        expect(await w.database.count('_versions_notes')).toBe(3);
      });
    }
  });
});
