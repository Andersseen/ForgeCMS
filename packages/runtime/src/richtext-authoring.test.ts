/**
 * Spec 119: rich-text authoring through the real pipeline. Every structurally valid fixture (profile,
 * legacy, preserved custom nodes, unsafe links, inert markup) is created, read through the Local API and
 * REST, updated, previewed, versioned and restored on InMemory and libSQL, and must come back
 * byte-identical — the runtime never rewrites rich text. D1/workerd runs the same fixtures in
 * `@forge-cms/cloudflare` (`richtext-d1.workerd.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import type { CollectionDefinition } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { RICHTEXT_FIXTURES } from '@forge-cms/testing/contracts';
import { ForgeCmsRuntime } from './runtime.js';
import { handleRead } from './handlers.js';
import { describeCollection } from './describe.js';

const media = defineCollection({
  slug: 'media',
  upload: true,
  fields: { filename: defineField.text(), alt: defineField.text() }
});
const articles = defineCollection({
  slug: 'articles',
  versions: true,
  fields: {
    title: defineField.text({ required: true }),
    body: defineField.richtext({ media: { collection: 'media' } }),
    sections: defineField.array({ fields: { content: defineField.richtext() } })
  }
});

function build(database: DatabaseAdapter) {
  const runtime = new ForgeCmsRuntime({
    collections: [media, articles] as CollectionDefinition[],
    adapters: { database, auth: new InMemoryAuthAdapter(), storage: new InMemoryStorageAdapter() }
  });
  runtime.init();
  return runtime;
}

async function readOverHttp(runtime: ForgeCmsRuntime, id: string) {
  const response = await handleRead(
    {
      request: new Request(`http://forge.test/api/v1/articles/${id}`),
      params: { collection: 'articles', id },
      env: undefined
    },
    { runtime }
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

const valid = RICHTEXT_FIXTURES.filter((f) => f.valid);
const adapters: [string, () => DatabaseAdapter][] = [
  ['InMemory', () => new InMemoryDatabaseAdapter()],
  ['libSQL', () => new LibSqlDatabaseAdapter(':memory:')]
];

describe('rich-text field description and configuration (spec 119)', () => {
  it('describes the media source of a richtext field and nothing for a plain one', () => {
    const description = describeCollection(articles);
    const body = description.fieldDefinitions.find((f) => f.name === 'body');
    const sections = description.fieldDefinitions.find((f) => f.name === 'sections');
    expect(body).toMatchObject({ kind: 'richtext', media: { collection: 'media' } });
    expect(sections?.fields?.[0]).not.toHaveProperty('media');
  });

  it('refuses a media collection that is missing or not upload-enabled', () => {
    const notes = defineCollection({ slug: 'notes', fields: { x: defineField.text() } });
    const make = (collection: string) =>
      new ForgeCmsRuntime({
        collections: [
          notes,
          media,
          defineCollection({
            slug: 'posts',
            fields: {
              group: defineField.group({
                fields: { body: defineField.richtext({ media: { collection } }) }
              })
            }
          })
        ] as CollectionDefinition[],
        adapters: {
          database: new InMemoryDatabaseAdapter(),
          auth: new InMemoryAuthAdapter(),
          storage: new InMemoryStorageAdapter()
        }
      });
    expect(() => make('nope')).toThrow(
      /field 'group.body' media collection 'nope' is not registered/
    );
    expect(() => make('notes')).toThrow(/'notes' is not upload-enabled/);
    expect(() => make('media')).not.toThrow();
  });
});

describe.each(adapters)('rich-text round trip on %s (spec 119)', (_name, makeAdapter) => {
  it.each(valid.map((f) => [f.name, f] as const))(
    '%s survives create, Local API, REST, update, preview, versions and restore unchanged',
    async (_fixture, fixture) => {
      const runtime = build(makeAdapter());
      await runtime.syncSchema();
      const content = fixture.content;
      const exact = JSON.stringify(content);

      const created = await runtime.create({
        collection: 'articles',
        data: { title: 'v1', body: content, sections: [{ content }] }
      });
      const id = String(created.id);

      const local = await runtime.findByID({ collection: 'articles', id });
      expect(JSON.stringify(local?.body)).toBe(exact);
      expect(JSON.stringify((local?.sections as { content: unknown }[])[0]?.content)).toBe(exact);

      const rest = await readOverHttp(runtime, id);
      expect(JSON.stringify(rest.body)).toBe(exact);

      const edited = [
        ...(content as unknown[]),
        { type: 'paragraph', children: [{ type: 'text', text: 'v2' }] }
      ];
      const preview = await runtime.preview({ collection: 'articles', id, data: { body: edited } });
      expect(JSON.stringify(preview.body)).toBe(JSON.stringify(edited));
      // Preview stores nothing.
      expect(JSON.stringify((await runtime.findByID({ collection: 'articles', id }))?.body)).toBe(
        exact
      );

      await runtime.update({ collection: 'articles', id, data: { title: 'v2', body: edited } });
      expect(JSON.stringify((await runtime.findByID({ collection: 'articles', id }))?.body)).toBe(
        JSON.stringify(edited)
      );

      const versions = await runtime.listVersions({ collection: 'articles', documentId: id });
      const first = versions.find((v) => (v.data as { title?: string }).title === 'v1');
      expect(first).toBeDefined();
      expect(JSON.stringify((first?.data as { body?: unknown }).body)).toBe(exact);

      await runtime.restoreVersion({ collection: 'articles', versionId: String(first?.id) });
      const restored = await runtime.findByID({ collection: 'articles', id });
      expect(restored?.title).toBe('v1');
      expect(JSON.stringify(restored?.body)).toBe(exact);
      expect(JSON.stringify((await readOverHttp(runtime, id)).body)).toBe(exact);
    }
  );

  it('rejects malformed rich text with type_richtext and stores nothing', async () => {
    const runtime = build(makeAdapter());
    await runtime.syncSchema();
    for (const fixture of RICHTEXT_FIXTURES.filter((f) => !f.valid)) {
      await expect(
        runtime.create({ collection: 'articles', data: { title: 'x', body: fixture.content } })
      ).rejects.toMatchObject({
        details: expect.arrayContaining([expect.objectContaining({ code: 'type_richtext' })])
      });
    }
    expect(await runtime.count({ collection: 'articles' })).toBe(0);
  });
});
