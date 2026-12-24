import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiKeyAuthAdapter,
  CompositeAuthAdapter,
  InMemoryAuthAdapter,
  UsersCollectionAuthAdapter,
  defineUsersCollection
} from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';
import type { CollectionDefinition } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter, isSchemaDriftError } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { ForgeCmsRuntime } from './runtime.js';

// Spec 127: `init()` registers every table definition, so a process whose schema already exists serves
// requests without `syncSchema()`. The D1 statement counts are in `packages/cloudflare/test/workers`.
describe('ForgeCmsRuntime.init() registers collections', () => {
  const directories: string[] = [];
  afterEach(() => {
    for (const directory of directories.splice(0))
      rmSync(directory, { recursive: true, force: true });
  });

  const posts = defineCollection({
    slug: 'posts',
    versions: true,
    fields: { title: defineField.text(), code: defineField.text({ unique: true }) }
  });

  function onDisk(): string {
    const directory = mkdtempSync(join(tmpdir(), 'forge-register-'));
    directories.push(directory);
    return `file:${join(directory, 'cms.db')}`;
  }

  function start(url: string, collections: CollectionDefinition[] = [posts]) {
    const database = new LibSqlDatabaseAdapter(url);
    const runtime = new ForgeCmsRuntime({
      collections: [...collections, defineUsersCollection()],
      adapters: {
        database,
        auth: new CompositeAuthAdapter([
          new ApiKeyAuthAdapter(),
          new UsersCollectionAuthAdapter({ devMode: true })
        ])
      },
      env: { userDatabase: database, apiKeyDatabase: database }
    });
    return runtime.init();
  }

  it('serves an existing libSQL database without a sync, sign-in included', async () => {
    const url = onDisk();
    const first = start(url);
    await first.syncSchema();
    const auth = new UsersCollectionAuthAdapter({ devMode: true }).init({
      userDatabase: first.adapters.database
    });
    await auth.bootstrapAdmin({ email: 'a@example.com', password: 'a-long-passphrase' });
    const { id } = await first.create({ collection: 'posts', data: { title: 'one', code: 'a' } });

    const second = start(url);
    expect(await second.findByID({ collection: 'posts', id: String(id) })).toMatchObject({
      title: 'one'
    });
    await second.update({ collection: 'posts', id: String(id), data: { title: 'two' } });
    expect(await second.listVersions({ collection: 'posts', documentId: String(id) })).toHaveLength(
      2
    );
    const restarted = new UsersCollectionAuthAdapter({ devMode: true }).init({
      userDatabase: second.adapters.database
    });
    expect(await restarted.login('a@example.com', 'a-long-passphrase')).toMatchObject({ ok: true });
  });

  it('never syncs, and works with adapters that lack registerCollections', () => {
    const database: DatabaseAdapter = new InMemoryDatabaseAdapter();
    const sync = vi.spyOn(database, 'syncSchema');
    Object.defineProperty(database, 'registerCollections', { value: undefined });
    const runtime = new ForgeCmsRuntime({
      collections: [posts],
      adapters: { database, auth: new InMemoryAuthAdapter() }
    });
    expect(() => runtime.init()).not.toThrow();
    expect(sync).not.toHaveBeenCalled();
  });

  it('does not make an auth adapter without a database fail at init()', () => {
    const runtime = new ForgeCmsRuntime({
      collections: [posts],
      adapters: { database: new InMemoryDatabaseAdapter(), auth: new ApiKeyAuthAdapter() }
    });
    expect(() => runtime.init()).not.toThrow();
  });

  it('enforces unique fields on InMemory from init(), as a SQL table would', async () => {
    const runtime = new ForgeCmsRuntime({
      collections: [posts],
      adapters: { database: new InMemoryDatabaseAdapter(), auth: new InMemoryAuthAdapter() }
    }).init();
    await runtime.create({ collection: 'posts', data: { title: 'one', code: 'a' } });
    await expect(
      runtime.create({ collection: 'posts', data: { title: 'two', code: 'a' } })
    ).rejects.toMatchObject({ code: 'UNIQUE_CONSTRAINT' });
  });

  it('keeps syncSchema() as the only drift check: init() does not look, the sync still refuses', async () => {
    const url = onDisk();
    await start(url).syncSchema();
    const changed = defineCollection({
      slug: 'posts',
      versions: true,
      fields: { title: defineField.number(), code: defineField.text({ unique: true }) }
    });
    const next = start(url, [changed]);
    const refusal = await next.syncSchema().catch((error: unknown) => error);
    expect(isSchemaDriftError(refusal)).toBe(true);
  });
});
