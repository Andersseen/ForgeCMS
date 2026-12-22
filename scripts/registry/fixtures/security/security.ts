// Spec 120: the audit's access, bootstrap and query scenarios over HTTP, from installed packages only. Every
// scenario asserts what is allowed as well as what is refused. Compiled with tsc and run as plain Node.
import { defineCollection, defineField } from '@forge-cms/core';
import type { CmsUser } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime, createForgeRouter } from '@forge-cms/runtime';

const SETUP = 'packed-consumer-setup-secret-0123456789';
const PASSWORD = 'correct horse battery';

const own = ({ user }: { user: CmsUser | null }) => (user ? { tenant: user.id } : false);
const docs = defineCollection({
  slug: 'docs',
  drafts: true,
  versions: true,
  locales: ['en', 'es'],
  access: { read: () => true, create: own, update: own },
  hooks: {
    beforeChange: [
      ({ data }) => (data['category'] === 'hijack' ? { ...data, tenant: 'someone-else' } : data)
    ]
  },
  fields: {
    tenant: defineField.text(),
    category: defineField.text(),
    title: defineField.text({ localized: true }),
    meta: defineField.group({
      fields: {
        open: defineField.text(),
        secret: defineField.text({ access: { read: ['admin'], write: ['admin'] } })
      }
    })
  }
});
const links = defineCollection({
  slug: 'links',
  access: { read: () => true },
  fields: { doc: defineField.relation({ collection: 'docs' }) }
});

async function journey(name: string, database: DatabaseAdapter): Promise<void> {
  const expect = (condition: boolean, what: string): void => {
    if (!condition) throw new Error(`${name}: ${what}`);
  };
  const auth = new UsersCollectionAuthAdapter({ devMode: true });
  const runtime = new ForgeCmsRuntime({
    collections: [defineUsersCollection(), docs, links],
    adapters: { database, auth, storage: new InMemoryStorageAdapter() },
    env: { userDatabase: database }
  });
  runtime.init();
  await runtime.syncSchema();
  const router = createForgeRouter({
    getRuntime: () => runtime,
    routes: { versions: true, signup: true, bootstrap: { secret: SETUP } }
  });
  const call = async (
    method: string,
    path: string,
    options: { token?: string; body?: unknown; headers?: Record<string, string> } = {}
  ) => {
    const response = await router({
      env: { userDatabase: database },
      request: new Request(`https://forge.test/api/${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(options.token !== undefined && { authorization: `Bearer ${options.token}` }),
          ...options.headers
        },
        ...(options.body !== undefined && { body: JSON.stringify(options.body) })
      })
    });
    return { status: response.status, text: await response.text() };
  };

  // First administrator: the installation secret, or nobody. Eight simultaneous holders, one winner.
  const account = (email: string) => ({ email, password: PASSWORD });
  expect(
    (await call('POST', 'auth/signup', { body: account('i@x.test') })).status === 404,
    'signup before bootstrap'
  );
  expect(
    (await call('POST', 'auth/bootstrap', { body: account('i@x.test') })).status === 401,
    'bootstrap without secret'
  );
  const attempts = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      call('POST', 'auth/bootstrap', {
        body: account(`admin${i}@x.test`),
        headers: { 'x-forge-setup-secret': SETUP }
      })
    )
  );
  const statuses = attempts
    .map((a) => a.status)
    .sort()
    .join();
  expect(statuses === '201,409,409,409,409,409,409,409', `bootstrap race: ${statuses}`);
  expect((await auth.listUsers()).length === 1, 'a losing bootstrap left a user behind');

  const session = async (email: string) => {
    const created = await auth.createUser({ ...account(email), role: 'editor' });
    if (!created.ok) throw new Error(created.reason);
    const login = await auth.login(email, PASSWORD);
    if (!login.ok) throw new Error(login.reason);
    return { id: created.user.id, token: login.token };
  };
  const a = await session('a@x.test');
  const b = await session('b@x.test');

  // Create constraint: the caller's data, then what a hook made of it.
  const create = (body: unknown) => call('POST', 'v1/docs', { token: a.token, body });
  expect((await create({ tenant: b.id })).status === 403, 'cross-tenant create');
  expect(
    (await create({ tenant: a.id, category: 'hijack' })).status === 403,
    'hook moved the tenant'
  );
  expect(
    (await create({ tenant: a.id, meta: { secret: 'x' } })).status === 403,
    'nested write on create'
  );
  expect((await runtime.count({ collection: 'docs' })) === 0, 'a refused create stored a document');
  expect((await create({ tenant: a.id, category: 'news' })).status === 201, 'own create');

  // Nested fields, drafts, versions, localization and relations together.
  const doc = await runtime.create({
    collection: 'docs',
    locale: 'en',
    data: {
      tenant: a.id,
      title: 'Fifty',
      meta: { open: 'PRIVATE DRAFT', secret: 'S3CRET' }
    }
  });
  const id = String(doc.id);
  await runtime.update({ collection: 'docs', id, locale: 'es', data: { title: '50% menos' } });
  const link = await runtime.create({ collection: 'links', data: { doc: id } });
  const publish = { _status: 'published', meta: { open: 'PUBLIC FINAL' } };
  expect(
    (await call('PUT', `v1/docs/${id}`, { token: b.token, body: publish })).status !== 200,
    'cross-tenant update'
  );
  expect(
    (await call('PUT', `v1/docs/${id}`, { token: a.token, body: publish })).status === 200,
    'own update'
  );
  const stored = JSON.stringify(await runtime.findByID({ collection: 'docs', id }));
  expect(stored.includes('S3CRET'), 'a partial save lost the protected value');
  for (const [path, token] of [
    [`v1/docs/${id}`, undefined],
    [`v1/docs/${id}/versions`, undefined],
    [`v1/docs/${id}/versions`, b.token],
    [`v1/links/${String(link.id)}?depth=1`, undefined]
  ] as const) {
    const { text } = await call('GET', path, token === undefined ? {} : { token });
    expect(text.includes('PUBLIC FINAL'), `${path} lost public content`);
    expect(!/PRIVATE DRAFT|S3CRET/.test(text), `${path} leaked`);
  }
  const history = (await call('GET', `v1/docs/${id}/versions`, { token: a.token })).text;
  expect(history.includes('PRIVATE DRAFT') && !history.includes('S3CRET'), 'the owner’s history');

  // Queries: the same answers on every adapter, typed errors for mistakes.
  const query = async (where: string) => {
    const { status, text } = await call(
      'GET',
      `v1/docs?status=all&where=${encodeURIComponent(where)}`,
      { token: a.token }
    );
    return status === 200 ? (JSON.parse(text) as { data: unknown[] }).data.length : status;
  };
  for (const bad of [
    '{"tenant":{"in":"a"}}',
    '{"tenant":{"regex":"a"}}',
    '{"constructor":"a"}',
    '{"toString":{"eq":"a"}}'
  ]) {
    expect((await query(bad)) === 400, `${bad} was not a 400`);
  }
  for (const [where, rows] of [
    ['{"category":null}', 1],
    ['{"category":{"ne":"news"}}', 1],
    ['{"category":{"ne":null}}', 1],
    ['{"category":{"in":["news",null]}}', 2],
    ['{"title":{"contains":"50%"}}', 1],
    ['{"title":{"contains":"5_"}}', 0]
  ] as const) {
    const found = await query(where);
    expect(found === rows, `${where} matched ${found}, expected ${rows}`);
  }
}

await journey('InMemory', new InMemoryDatabaseAdapter());
await journey('libSQL', new LibSqlDatabaseAdapter(':memory:').init());
console.log('security journey ok');
