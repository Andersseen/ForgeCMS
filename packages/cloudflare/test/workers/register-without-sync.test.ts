import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ApiKeyAuthAdapter,
  CompositeAuthAdapter,
  UsersCollectionAuthAdapter,
  defineUsersCollection
} from '@forge-cms/auth';
import { defineCollection, defineField, defineGlobal } from '@forge-cms/core';
import { DatabaseAuthThrottle, ForgeCmsRuntime } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { D1DatabaseAdapter } from '../../src/d1.adapter.js';

// Spec 127: a Worker starts often, and its schema was created by a deployment. After `init()` the runtime
// must serve requests without inspecting the database first.
describe('requests without syncSchema() — real local D1 binding', () => {
  const posts = defineCollection({
    slug: 'register_posts',
    versions: true,
    fields: { title: defineField.text({ required: true }) }
  });
  const files = defineCollection({
    slug: 'register_files',
    upload: true,
    fields: { alt: defineField.text() }
  });
  const settings = defineGlobal({
    slug: 'register_settings',
    fields: { siteName: defineField.text() }
  });

  /** The binding, recording every statement it is asked to prepare. */
  function counting(): { binding: D1Database; statements: string[] } {
    const statements: string[] = [];
    const binding = new Proxy(env.DB, {
      get(target, key) {
        if (key === 'prepare') {
          return (sql: string) => {
            statements.push(sql);
            return target.prepare(sql);
          };
        }
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
      }
    });
    return { binding, statements };
  }

  /** What a new isolate builds: nothing survives from an earlier one except the database. */
  function start() {
    const { binding, statements } = counting();
    const database = new D1DatabaseAdapter().init({ DB: binding });
    const users = new UsersCollectionAuthAdapter({
      loginCode: { enabled: true, emailSender: { send: () => Promise.resolve({ id: 'test' }) } }
    });
    const keys = new ApiKeyAuthAdapter();
    const limiter = new DatabaseAuthThrottle({ database, clientKey: () => 'client' });
    const runtime = new ForgeCmsRuntime({
      collections: [posts, files, defineUsersCollection()],
      globals: [settings],
      adapters: {
        database,
        auth: new CompositeAuthAdapter([keys, users]),
        storage: new InMemoryStorageAdapter()
      },
      env: {
        DB: binding,
        AUTH_SECRET: 'register-without-sync-secret-0123456789',
        userDatabase: database,
        apiKeyDatabase: database
      }
    });
    runtime.init();
    return { runtime, users, keys, limiter, statements };
  }

  let postId = '';
  let key = '';

  beforeAll(async () => {
    const deployment = start();
    await deployment.runtime.syncSchema();
    await deployment.limiter.syncSchema();
    const post = await deployment.runtime.create({
      collection: 'register_posts',
      data: { title: 'Hello' }
    });
    postId = String(post.id);
    await deployment.runtime.updateGlobalDocument({
      global: 'register_settings',
      data: { siteName: 'Forge' }
    });
    key = (await deployment.keys.createApiKey({ name: 'ci', scopes: [] })).secret;
  });

  it('init() runs no statement and a read runs only its own', async () => {
    const { runtime, statements } = start();
    expect(statements).toEqual([]);

    expect(await runtime.findByID({ collection: 'register_posts', id: postId })).toMatchObject({
      title: 'Hello'
    });
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('"register_posts"');

    statements.length = 0;
    await runtime.find({ collection: 'register_posts' });
    expect(statements.filter((sql) => !sql.includes('"register_posts"'))).toEqual([]);
  });

  it('writes, versions, globals and storage intents work', async () => {
    const { runtime, statements } = start();
    await runtime.update({
      collection: 'register_posts',
      id: postId,
      data: { title: 'Hello again' }
    });
    expect(
      (await runtime.listVersions({ collection: 'register_posts', documentId: postId })).length
    ).toBeGreaterThan(1);
    expect(await runtime.getGlobalDocument({ global: 'register_settings' })).toMatchObject({
      siteName: 'Forge'
    });
    await runtime.reconcileStorage();
    expect(statements.filter((sql) => /pragma_|sqlite_master|CREATE /i.test(sql))).toEqual([]);
  });

  it('the auth adapters and the throttle reach their own tables', async () => {
    const { runtime, users, limiter, statements } = start();
    const session = await runtime.adapters.auth.requireAuth(
      new Request('http://cms.test', { headers: { authorization: `Bearer ${key}` } })
    );
    expect(session.role).toBe('machine');
    await users.requestLoginCode('nobody@example.com');
    await limiter.prune();
    expect(statements.filter((sql) => /pragma_|sqlite_master|CREATE /i.test(sql))).toEqual([]);
  });
});
