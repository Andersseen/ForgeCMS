import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineBlock, defineCollection, defineField } from '@forge-cms/core';
import type { CmsUser } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter, DatabaseWhere } from '@forge-cms/db';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime } from './runtime.js';
import { recordUploadIntent } from './storage-intents.js';
import { createUpload } from './operations.js';
import {
  AccessDeniedError,
  InvalidQueryError,
  NotFoundError,
  UnknownFieldError,
  ValidationFailedError
} from './errors.js';

const admin: CmsUser = { id: 'u-admin', role: 'admin' };
const author: CmsUser = { id: 'u-author', role: 'editor' };
const otherAuthor: CmsUser = { id: 'u-other', role: 'editor' };

function buildRuntime(collections: Parameters<typeof defineCollection>[0][]) {
  const runtime = new ForgeCmsRuntime({
    collections,
    adapters: {
      database: new InMemoryDatabaseAdapter(),
      auth: new InMemoryAuthAdapter(),
      storage: new InMemoryStorageAdapter()
    }
  });
  runtime.init();
  return runtime;
}

/** Same as {@link buildRuntime}, but on a caller-supplied database adapter — used to prove a fix
 * behaves identically on a real SQL adapter, not just InMemory (spec 050 hardening). */
async function buildRuntimeOn(
  database: DatabaseAdapter,
  collections: Parameters<typeof defineCollection>[0][]
) {
  const runtime = new ForgeCmsRuntime({
    collections,
    adapters: {
      database,
      auth: new InMemoryAuthAdapter(),
      storage: new InMemoryStorageAdapter()
    }
  });
  runtime.init();
  await runtime.syncSchema();
  return runtime;
}

const posts = defineCollection({
  slug: 'posts',
  fields: {
    title: defineField.text({ required: true }),
    views: defineField.number()
  }
});

describe('Local API — find', () => {
  let runtime: ForgeCmsRuntime;

  beforeEach(async () => {
    runtime = buildRuntime([posts]);
    for (const [i, title] of ['A', 'B', 'C', 'D', 'E'].entries()) {
      await runtime.create({ collection: 'posts', data: { title, views: i * 10 } });
    }
  });

  it('returns docs plus pagination metadata', async () => {
    const result = await runtime.find({ collection: 'posts', limit: 2, offset: 0 });

    expect(result.docs).toHaveLength(2);
    expect(result.totalDocs).toBe(5);
    expect(result.totalPages).toBe(3);
    expect(result.page).toBe(1);
    expect(result.hasNextPage).toBe(true);
    expect(result.hasPrevPage).toBe(false);
  });

  it('reports the total ignoring limit/offset — the bug pagination metadata exists to fix', async () => {
    const result = await runtime.find({ collection: 'posts', limit: 2, offset: 2 });

    expect(result.docs).toHaveLength(2);
    expect(result.totalDocs).toBe(5);
    expect(result.page).toBe(2);
    expect(result.hasPrevPage).toBe(true);
    expect(result.hasNextPage).toBe(true);
  });

  it('marks the last page as having no next page', async () => {
    const result = await runtime.find({ collection: 'posts', limit: 2, offset: 4 });
    expect(result.hasNextPage).toBe(false);
    expect(result.page).toBe(3);
  });

  it('counts only matching documents when filtered', async () => {
    const result = await runtime.find({
      collection: 'posts',
      where: { views: { gte: 30 } },
      limit: 1
    });
    expect(result.totalDocs).toBe(2);
    expect(result.docs).toHaveLength(1);
  });

  it('reports a single page when unpaginated', async () => {
    const result = await runtime.find({ collection: 'posts' });
    expect(result.totalPages).toBe(1);
    expect(result.page).toBe(1);
    expect(result.hasNextPage).toBe(false);
  });

  it('throws NotFoundError for an unknown collection', async () => {
    await expect(runtime.find({ collection: 'nope' })).rejects.toThrow(NotFoundError);
  });
});

describe('Local API — write operations', () => {
  let runtime: ForgeCmsRuntime;

  beforeEach(() => {
    runtime = buildRuntime([posts]);
  });

  it('creates, reads, updates and deletes without any HTTP involved', async () => {
    const created = await runtime.create({ collection: 'posts', data: { title: 'Hello' } });
    expect(created.id).toBeTruthy();

    const read = await runtime.findByID({ collection: 'posts', id: created.id as string });
    expect(read.title).toBe('Hello');

    const updated = await runtime.update({
      collection: 'posts',
      id: created.id as string,
      data: { title: 'Goodbye' }
    });
    expect(updated.title).toBe('Goodbye');

    const deleted = await runtime.delete({ collection: 'posts', id: created.id as string });
    expect(deleted.id).toBe(created.id);

    await expect(
      runtime.findByID({ collection: 'posts', id: created.id as string })
    ).rejects.toThrow(NotFoundError);
  });

  it('throws ValidationFailedError carrying field-level details', async () => {
    await expect(runtime.create({ collection: 'posts', data: {} })).rejects.toThrow(
      ValidationFailedError
    );

    try {
      await runtime.create({ collection: 'posts', data: {} });
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationFailedError);
      expect((err as ValidationFailedError).details[0]?.field).toBe('title');
      expect((err as ValidationFailedError).status).toBe(400);
    }
  });

  it('does not require fields already stored on a partial update', async () => {
    const created = await runtime.create({ collection: 'posts', data: { title: 'Hello' } });
    const updated = await runtime.update({
      collection: 'posts',
      id: created.id as string,
      data: { views: 5 }
    });
    expect(updated.title).toBe('Hello');
    expect(updated.views).toBe(5);
  });

  it('404s a delete of a document that does not exist', async () => {
    await expect(runtime.delete({ collection: 'posts', id: 'ghost' })).rejects.toThrow(
      NotFoundError
    );
  });

  it('counts documents matching a filter', async () => {
    await runtime.create({ collection: 'posts', data: { title: 'A', views: 1 } });
    await runtime.create({ collection: 'posts', data: { title: 'B', views: 9 } });

    expect(await runtime.count({ collection: 'posts' })).toBe(2);
    expect(await runtime.count({ collection: 'posts', where: { views: { gt: 5 } } })).toBe(1);
  });

  it('ANDs multiple operators on one field', async () => {
    await runtime.create({ collection: 'posts', data: { title: 'A', views: 1 } });
    await runtime.create({ collection: 'posts', data: { title: 'B', views: 9 } });
    await runtime.create({ collection: 'posts', data: { title: 'C', views: 20 } });

    const result = await runtime.find({
      collection: 'posts',
      where: { views: { gte: 5, lte: 10 } }
    });

    expect(result.docs.map((doc) => doc.title)).toEqual(['B']);
    expect(
      await runtime.count({ collection: 'posts', where: { views: { gte: 5, lte: 10 } } })
    ).toBe(1);
  });
});

describe('Local API — overrideAccess', () => {
  const locked = defineCollection({
    slug: 'locked',
    fields: { title: defineField.text() },
    access: { read: () => false, create: () => false }
  });

  it('skips access control by default, because a direct call is trusted server code', async () => {
    const runtime = buildRuntime([locked]);
    await expect(
      runtime.create({ collection: 'locked', data: { title: 'x' } })
    ).resolves.toBeTruthy();
    await expect(runtime.find({ collection: 'locked' })).resolves.toBeTruthy();
  });

  it('enforces access control when overrideAccess is false', async () => {
    const runtime = buildRuntime([locked]);
    await expect(
      runtime.create({ collection: 'locked', data: { title: 'x' }, overrideAccess: false })
    ).rejects.toThrow(AccessDeniedError);
  });
});

describe('Access control as functions (spec 020)', () => {
  const ownedPosts = defineCollection({
    slug: 'owned',
    fields: {
      title: defineField.text({ required: true }),
      ownerId: defineField.text()
    },
    access: {
      // The row-level rule that role arrays cannot express: everyone reads, but you only
      // update/delete what you own — unless you are an admin.
      read: () => true,
      update: ({ user }) => (user?.role === 'admin' ? true : { ownerId: user?.id }),
      delete: ({ user }) => (user?.role === 'admin' ? true : { ownerId: user?.id })
    }
  });

  let runtime: ForgeCmsRuntime;
  let mine: string;
  let theirs: string;

  beforeEach(async () => {
    runtime = buildRuntime([ownedPosts]);
    mine = (
      await runtime.create({ collection: 'owned', data: { title: 'Mine', ownerId: author.id } })
    ).id as string;
    theirs = (
      await runtime.create({
        collection: 'owned',
        data: { title: 'Theirs', ownerId: otherAuthor.id }
      })
    ).id as string;
  });

  it('lets an author update their own document', async () => {
    const updated = await runtime.update({
      collection: 'owned',
      id: mine,
      data: { title: 'Mine, edited' },
      user: author,
      overrideAccess: false
    });
    expect(updated.title).toBe('Mine, edited');
  });

  it("denies an author updating someone else's document", async () => {
    await expect(
      runtime.update({
        collection: 'owned',
        id: theirs,
        data: { title: 'hijacked' },
        user: author,
        overrideAccess: false
      })
    ).rejects.toThrow(AccessDeniedError);
  });

  it("denies an author deleting someone else's document", async () => {
    await expect(
      runtime.delete({ collection: 'owned', id: theirs, user: author, overrideAccess: false })
    ).rejects.toThrow(AccessDeniedError);
  });

  it('lets an admin through the same rule', async () => {
    await expect(
      runtime.update({
        collection: 'owned',
        id: theirs,
        data: { title: 'moderated' },
        user: admin,
        overrideAccess: false
      })
    ).resolves.toBeTruthy();
  });

  it('AND-merges a read constraint into the query instead of denying outright', async () => {
    const scoped = defineCollection({
      slug: 'scoped',
      fields: { title: defineField.text(), ownerId: defineField.text() },
      access: { read: ({ user }) => ({ ownerId: user?.id }) }
    });
    const scopedRuntime = buildRuntime([scoped]);
    await scopedRuntime.create({ collection: 'scoped', data: { title: 'A', ownerId: author.id } });
    await scopedRuntime.create({
      collection: 'scoped',
      data: { title: 'B', ownerId: otherAuthor.id }
    });

    const result = await scopedRuntime.find({
      collection: 'scoped',
      user: author,
      overrideAccess: false
    });

    expect(result.docs).toHaveLength(1);
    expect(result.docs[0]?.title).toBe('A');
    // The total has to respect the constraint too, or the paginator lies about how much exists.
    expect(result.totalDocs).toBe(1);
  });

  it('404s rather than 403s a single read the user may not reach, so ids do not leak', async () => {
    const scoped = defineCollection({
      slug: 'scoped2',
      fields: { title: defineField.text(), ownerId: defineField.text() },
      access: { read: ({ user }) => ({ ownerId: user?.id }) }
    });
    const scopedRuntime = buildRuntime([scoped]);
    const hidden = (
      await scopedRuntime.create({
        collection: 'scoped2',
        data: { title: 'Secret', ownerId: otherAuthor.id }
      })
    ).id as string;

    await expect(
      scopedRuntime.findByID({
        collection: 'scoped2',
        id: hidden,
        user: author,
        overrideAccess: false
      })
    ).rejects.toThrow(NotFoundError);
  });

  it("a nested `or` in the caller's where cannot escape the access constraint (spec 050 §9)", async () => {
    const tenantScoped = defineCollection({
      slug: 'tenant_scoped',
      fields: {
        title: defineField.text(),
        tenantId: defineField.text(),
        status: defineField.text()
      },
      access: {
        read: ({ user }) => ({ tenantId: (user as unknown as { tenantId?: string })?.tenantId })
      }
    });
    const scopedRuntime = buildRuntime([tenantScoped]);
    await scopedRuntime.create({
      collection: 'tenant_scoped',
      data: { title: 'Mine', tenantId: 'acme', status: 'draft' }
    });
    await scopedRuntime.create({
      collection: 'tenant_scoped',
      data: { title: "Someone else's", tenantId: 'other-co', status: 'published' }
    });

    const tenantUser = { id: 'u-tenant', role: 'viewer', tenantId: 'acme' } as unknown as CmsUser;

    // A consumer `or` that would, taken alone, match the other tenant's document too — it must not
    // escape the AND-composed tenantId constraint (mergeWhere nests it as
    // `{ and: [accessConstraint, requestedWhere] }`, never a top-level `or`).
    const result = await scopedRuntime.find({
      collection: 'tenant_scoped',
      user: tenantUser,
      overrideAccess: false,
      where: { or: [{ status: 'published' }, { status: 'draft' }] }
    });

    expect(result.docs).toHaveLength(1);
    expect(result.docs[0]?.title).toBe('Mine');
    expect(result.totalDocs).toBe(1);
  });

  it('an access rule that legitimately resolves to `{ or: [] }` denies all — identically on InMemory and real SQL (spec 050 hardening)', async () => {
    // A natural multi-tenant rule: read whatever tenant the user belongs to. For a user in zero
    // tenants, `user.tenants.map(...)` is `[]`, so the rule resolves to `{ or: [] }` — "no branch can
    // ever be true", i.e. deny-all. This constraint is never validated (validateWhere only checks the
    // caller's own `where`), so the adapters themselves must interpret an empty `or` the same way
    // `matchesWhere` does — not silently drop it as "no constraint at all", which would return every
    // row instead of none.
    const membersScoped = defineCollection({
      slug: 'members_scoped',
      fields: { title: defineField.text(), tenantId: defineField.text() },
      access: {
        read: ({ user }) => ({
          or: ((user as unknown as { tenants?: string[] })?.tenants ?? []).map((t) => ({
            tenantId: t
          }))
        })
      }
    });

    const tenantlessUser = { id: 'u-none', role: 'viewer', tenants: [] } as unknown as CmsUser;

    for (const database of [
      new InMemoryDatabaseAdapter(),
      new LibSqlDatabaseAdapter('file::memory:')
    ]) {
      const scopedRuntime = await buildRuntimeOn(database, [membersScoped]);
      await scopedRuntime.create({
        collection: 'members_scoped',
        data: { title: 'Secret', tenantId: 'acme' }
      });

      const result = await scopedRuntime.find({
        collection: 'members_scoped',
        user: tenantlessUser,
        overrideAccess: false
      });
      expect(result.docs).toEqual([]);
      expect(result.totalDocs).toBe(0);

      const counted = await scopedRuntime.count({
        collection: 'members_scoped',
        user: tenantlessUser,
        overrideAccess: false
      });
      expect(counted).toBe(0);
    }
  });

  it('still supports role arrays unchanged', async () => {
    const adminOnly = defineCollection({
      slug: 'admin_only',
      fields: { title: defineField.text() },
      access: { create: ['admin'] }
    });
    const r = buildRuntime([adminOnly]);

    await expect(
      r.create({
        collection: 'admin_only',
        data: { title: 'x' },
        user: admin,
        overrideAccess: false
      })
    ).resolves.toBeTruthy();
    await expect(
      r.create({
        collection: 'admin_only',
        data: { title: 'x' },
        user: author,
        overrideAccess: false
      })
    ).rejects.toThrow(AccessDeniedError);
  });
});

describe('Query completeness (spec 050)', () => {
  const articles = defineCollection({
    slug: 'articles',
    fields: {
      title: defineField.text({ required: true }),
      category: defineField.text(),
      status: defineField.text(),
      featured: defineField.boolean(),
      views: defineField.number(),
      metadata: defineField.json(),
      tags: defineField.relation({ collection: 'tags', many: true })
    }
  });
  // Relation targets must be registered and must exist (spec 064).
  const tags = defineCollection({ slug: 'tags', fields: { label: defineField.text() } });

  let runtime: ForgeCmsRuntime;

  beforeEach(async () => {
    runtime = buildRuntime([articles, tags]);
    for (const id of ['a', 'b']) {
      await runtime.create({ collection: 'tags', data: { id, label: id } });
    }
    await runtime.create({
      collection: 'articles',
      data: {
        title: 'Published News',
        category: 'news',
        status: 'published',
        featured: false,
        views: 50,
        tags: ['a', 'b']
      }
    });
    await runtime.create({
      collection: 'articles',
      data: {
        title: 'Published Featured',
        category: 'opinion',
        status: 'published',
        featured: true,
        views: 10,
        tags: ['b']
      }
    });
    await runtime.create({
      collection: 'articles',
      data: {
        title: 'Draft News',
        category: 'news',
        status: 'draft',
        featured: false,
        views: 200,
        tags: []
      }
    });
  });

  describe('findOne', () => {
    it('returns the first matching document', async () => {
      const doc = await runtime.findOne({ collection: 'articles', where: { category: 'opinion' } });
      expect(doc?.title).toBe('Published Featured');
    });

    it('returns null rather than throwing when nothing matches', async () => {
      const doc = await runtime.findOne({ collection: 'articles', where: { category: 'nope' } });
      expect(doc).toBeNull();
    });

    it('runs the same access pipeline as find', async () => {
      const scoped = defineCollection({
        slug: 'scoped_findone',
        fields: { title: defineField.text(), ownerId: defineField.text() },
        access: { read: ({ user }) => ({ ownerId: user?.id }) }
      });
      const scopedRuntime = buildRuntime([scoped]);
      await scopedRuntime.create({
        collection: 'scoped_findone',
        data: { title: 'Mine', ownerId: author.id }
      });
      await scopedRuntime.create({
        collection: 'scoped_findone',
        data: { title: 'Theirs', ownerId: otherAuthor.id }
      });

      const doc = await scopedRuntime.findOne({
        collection: 'scoped_findone',
        user: author,
        overrideAccess: false
      });
      expect(doc?.title).toBe('Mine');
    });
  });

  it('finds with a nested `and`/`or` where', async () => {
    const result = await runtime.find({
      collection: 'articles',
      where: {
        and: [{ status: 'published' }, { or: [{ category: 'news' }, { featured: true }] }]
      }
    });
    expect(result.docs.map((d) => d.title).sort()).toEqual([
      'Published Featured',
      'Published News'
    ]);
  });

  it('count() matches find() for the same nested where', async () => {
    const where = {
      and: [{ status: 'published' }, { or: [{ category: 'news' }, { featured: true }] }]
    };
    const found = await runtime.find({ collection: 'articles', where });
    const counted = await runtime.count({ collection: 'articles', where });
    expect(counted).toBe(found.totalDocs);
    expect(counted).toBe(2);
  });

  it('sorts by multiple fields', async () => {
    const result = await runtime.find({
      collection: 'articles',
      sort: [
        { field: 'featured', order: 'desc' },
        { field: 'views', order: 'asc' }
      ]
    });
    expect(result.docs.map((d) => d.title)).toEqual([
      'Published Featured',
      'Published News',
      'Draft News'
    ]);
  });

  it('filters relation-array membership with containsValue', async () => {
    const result = await runtime.find({
      collection: 'articles',
      where: { tags: { containsValue: 'a' } }
    });
    expect(result.docs.map((d) => d.title)).toEqual(['Published News']);
  });

  it('rejects containsValue on a non-relation field as a stable ForgeError, not an adapter leak', async () => {
    await expect(
      runtime.find({ collection: 'articles', where: { title: { containsValue: 'x' } } })
    ).rejects.toThrow(InvalidQueryError);
  });

  it('rejects an unknown filter field as UnknownFieldError, not a leaked adapter Error', async () => {
    await expect(
      runtime.find({ collection: 'articles', where: { doesNotExist: 1 } })
    ).rejects.toThrow(UnknownFieldError);
  });

  it('rejects an unknown sort field', async () => {
    await expect(runtime.find({ collection: 'articles', sort: 'doesNotExist' })).rejects.toThrow(
      UnknownFieldError
    );
  });

  it('rejects an empty `and`/`or` group', async () => {
    await expect(runtime.find({ collection: 'articles', where: { and: [] } })).rejects.toThrow(
      InvalidQueryError
    );
    await expect(runtime.find({ collection: 'articles', where: { or: [] } })).rejects.toThrow(
      InvalidQueryError
    );
  });

  it('is sortable by `_status` on a drafts-enabled collection', async () => {
    const draftable = defineCollection({
      slug: 'draftable',
      fields: { title: defineField.text() },
      drafts: true
    });
    const r = buildRuntime([draftable]);
    await r.create({ collection: 'draftable', data: { title: 'A', _status: 'published' } });
    await r.create({ collection: 'draftable', data: { title: 'B', _status: 'draft' } });

    await expect(
      r.find({ collection: 'draftable', sort: '_status', status: 'all' })
    ).resolves.toBeTruthy();
  });

  it('rejects an operator typo mixed with a valid operator, instead of silently matching nothing', async () => {
    // WhereCondition's type is `unknown | WhereValue`, so this is not a compile-time error — the
    // point of this test is the runtime rejection.
    await expect(
      runtime.find({
        collection: 'articles',
        where: { title: { eq: 'Published News', contians: 'x' } }
      })
    ).rejects.toThrow(InvalidQueryError);
  });

  it('still allows a bare object as an equality value (e.g. matching a JSON-shaped field verbatim)', async () => {
    // No key in the condition looks like a where-operator, so it is a literal value comparison, not
    // a malformed operator object — must not be rejected as "unknown operator".
    await expect(
      runtime.find({ collection: 'articles', where: { metadata: { notAnOperator: 'x' } } })
    ).resolves.toBeTruthy();
    // On a field that can never hold an object it can only be a mistyped operator (spec 120).
    await expect(
      runtime.find({ collection: 'articles', where: { category: { notAnOperator: 'x' } } })
    ).rejects.toThrow(InvalidQueryError);
  });

  it.each<[string, unknown]>([
    ['`in` without a list', { category: { in: 'news' } }],
    ['`in` with a value of the wrong type', { category: { in: ['news', 3] } }],
    ['an unknown operator', { category: { regex: '.*' } }],
    ['an unknown operator next to a known one', { category: { eq: 'news', regex: '.*' } }],
    ['no operator at all', { category: {} }],
    ['an inherited operator name', { category: { constructor: 'x' } }],
    ['`constructor` as a field', { constructor: 'x' }],
    ['`toString` as a field', { toString: 'x' }],
    ['`__proto__` as a field', JSON.parse('{"__proto__":"x"}')],
    ['`hasOwnProperty` nested in a group', { or: [{ hasOwnProperty: { eq: 'x' } }] }],
    ['a value of the wrong type', { views: 'many' }],
    ['a non-finite number', { views: { gt: Number.NaN } }],
    ['`contains` on a number', { views: { contains: '1' } }],
    ['`contains` with a number', { title: { contains: 1 } }],
    ['`containsValue` on text', { title: { containsValue: 'a' } }],
    ['ordering against null', { views: { gt: null } }]
  ])('refuses %s with a typed 400 (spec 120)', async (_name, where) => {
    await expect(
      runtime.find({ collection: 'articles', where: where as DatabaseWhere })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('refuses inherited names in a sort (spec 120)', async () => {
    for (const sort of ['constructor', '__proto__', 'toString']) {
      await expect(runtime.find({ collection: 'articles', sort })).rejects.toMatchObject({
        status: 400
      });
    }
  });

  it('ANDs a flat key with a sibling `or` group instead of silently dropping the flat key', async () => {
    // Before the spec 050 hardening fix, an object carrying both a flat key and `or` treated the
    // whole node as "just a group" and silently ignored the flat key.
    const result = await runtime.find({
      collection: 'articles',
      where: { status: 'draft', or: [{ category: 'news' }, { featured: true }] }
    });
    expect(result.docs.map((d) => d.title)).toEqual(['Draft News']);
  });

  it('rejects a malformed sort entry instead of crashing into a 500', async () => {
    await expect(
      // @ts-expect-error - deliberately malformed for the test
      runtime.find({ collection: 'articles', sort: [null] })
    ).rejects.toThrow(InvalidQueryError);
  });
});

describe('Hook pipeline (spec 021)', () => {
  it('runs the write pipeline in order', async () => {
    const order: string[] = [];
    const tracked = defineCollection({
      slug: 'tracked',
      fields: { title: defineField.text({ required: true }) },
      hooks: {
        beforeOperation: [() => void order.push('beforeOperation')],
        beforeValidate: [(ctx) => (order.push('beforeValidate'), ctx.data)],
        beforeChange: [(ctx) => (order.push('beforeChange'), ctx.data)],
        afterChange: [() => void order.push('afterChange')],
        afterRead: [(ctx) => (order.push('afterRead'), ctx.doc)],
        afterOperation: [() => void order.push('afterOperation')]
      }
    });

    const runtime = buildRuntime([tracked]);
    await runtime.create({ collection: 'tracked', data: { title: 'A' } });

    expect(order).toEqual([
      'beforeOperation',
      'beforeValidate',
      'beforeChange',
      'afterChange',
      'afterRead',
      'afterOperation'
    ]);
  });

  it('lets beforeValidate supply a value that then satisfies validation', async () => {
    const slugged = defineCollection({
      slug: 'slugged',
      fields: {
        title: defineField.text({ required: true }),
        slug: defineField.slug({ required: true })
      },
      hooks: {
        beforeValidate: [
          (ctx) => ({
            ...ctx.data,
            slug: ctx.data.slug ?? String(ctx.data.title).toLowerCase().replace(/\s+/g, '-')
          })
        ]
      }
    });

    const runtime = buildRuntime([slugged]);
    const doc = await runtime.create({ collection: 'slugged', data: { title: 'Hello World' } });
    expect(doc.slug).toBe('hello-world');
  });

  it('lets beforeRead narrow the query', async () => {
    const filtered = defineCollection({
      slug: 'filtered',
      fields: { title: defineField.text(), archived: defineField.boolean() },
      hooks: { beforeRead: [(ctx) => ({ ...ctx.query, archived: false })] }
    });

    const runtime = buildRuntime([filtered]);
    await runtime.create({ collection: 'filtered', data: { title: 'live', archived: false } });
    await runtime.create({ collection: 'filtered', data: { title: 'gone', archived: true } });

    const result = await runtime.find({ collection: 'filtered' });
    expect(result.docs.map((d) => d.title)).toEqual(['live']);
  });

  it('runs beforeRead for count so totals match find', async () => {
    const filtered = defineCollection({
      slug: 'filtered_count',
      fields: { title: defineField.text(), archived: defineField.boolean() },
      hooks: { beforeRead: [(ctx) => ({ ...ctx.query, archived: false })] }
    });

    const runtime = buildRuntime([filtered]);
    await runtime.create({
      collection: 'filtered_count',
      data: { title: 'live', archived: false }
    });
    await runtime.create({
      collection: 'filtered_count',
      data: { title: 'gone', archived: true }
    });

    expect(await runtime.count({ collection: 'filtered_count' })).toBe(1);
  });

  it('lets afterRead transform each document', async () => {
    const computed = defineCollection({
      slug: 'computed',
      fields: { first: defineField.text(), last: defineField.text() },
      hooks: {
        afterRead: [(ctx) => ({ ...ctx.doc, fullName: `${ctx.doc.first} ${ctx.doc.last}` })]
      }
    });

    const runtime = buildRuntime([computed]);
    await runtime.create({ collection: 'computed', data: { first: 'Ada', last: 'Lovelace' } });

    const result = await runtime.find({ collection: 'computed' });
    expect(result.docs[0]?.fullName).toBe('Ada Lovelace');
  });

  it('aborts a delete when beforeDelete throws', async () => {
    const guarded = defineCollection({
      slug: 'guarded',
      fields: { title: defineField.text(), locked: defineField.boolean() },
      hooks: {
        beforeDelete: [
          (ctx) => {
            if (ctx.doc.locked === true) throw new Error('document is locked');
          }
        ]
      }
    });

    const runtime = buildRuntime([guarded]);
    const doc = await runtime.create({
      collection: 'guarded',
      data: { title: 'x', locked: true }
    });

    await expect(runtime.delete({ collection: 'guarded', id: doc.id as string })).rejects.toThrow(
      'document is locked'
    );

    // The guard actually prevented the write, it did not just report an error after the fact.
    await expect(
      runtime.findByID({ collection: 'guarded', id: doc.id as string })
    ).resolves.toBeTruthy();
  });

  it('runs afterDelete with the document that was removed', async () => {
    const seen: unknown[] = [];
    const audited = defineCollection({
      slug: 'audited',
      fields: { title: defineField.text() },
      hooks: { afterDelete: [(ctx) => void seen.push(ctx.doc.title)] }
    });

    const runtime = buildRuntime([audited]);
    const doc = await runtime.create({ collection: 'audited', data: { title: 'bye' } });
    await runtime.delete({ collection: 'audited', id: doc.id as string });

    expect(seen).toEqual(['bye']);
  });

  it('does not let a failing afterChange hook fail an already-committed write', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const flaky = defineCollection({
      slug: 'flaky',
      fields: { title: defineField.text() },
      hooks: {
        afterChange: [
          () => {
            throw new Error('webhook down');
          }
        ]
      }
    });

    const runtime = buildRuntime([flaky]);
    await expect(
      runtime.create({ collection: 'flaky', data: { title: 'x' } })
    ).resolves.toBeTruthy();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('runs field-level hooks', async () => {
    const withFieldHooks = defineCollection({
      slug: 'field_hooks',
      fields: {
        title: defineField.text({
          hooks: { beforeChange: [({ value }) => String(value).trim()] }
        }),
        shout: defineField.text({
          hooks: { afterRead: [({ data }) => `${String(data.title).toUpperCase()}!`] }
        })
      }
    });

    const runtime = buildRuntime([withFieldHooks]);
    const created = await runtime.create({
      collection: 'field_hooks',
      data: { title: '  spaced  ' }
    });

    expect(created.title).toBe('spaced');
    expect(created.shout).toBe('SPACED!');
  });

  it('runs field-level hooks inside composite fields', async () => {
    const withNestedHooks = defineCollection({
      slug: 'nested_hooks',
      fields: {
        hero: defineField.group({
          fields: {
            eyebrow: defineField.text({
              hooks: { beforeChange: [({ value }) => String(value).trim()] }
            })
          }
        }),
        items: defineField.array({
          fields: {
            label: defineField.text({
              hooks: { beforeChange: [({ value }) => String(value).toUpperCase()] }
            })
          }
        }),
        layout: defineField.blocks({
          blocks: [
            defineBlock({
              slug: 'copy',
              fields: {
                heading: defineField.text({
                  hooks: { afterRead: [({ value }) => `${String(value)}!`] }
                })
              }
            })
          ]
        })
      }
    });

    const runtime = buildRuntime([withNestedHooks]);
    const created = await runtime.create({
      collection: 'nested_hooks',
      data: {
        hero: { eyebrow: '  hello  ' },
        items: [{ label: 'first' }],
        layout: [{ blockType: 'copy', heading: 'Welcome' }]
      }
    });

    expect(created.hero).toEqual({ eyebrow: 'hello' });
    expect(created.items).toEqual([{ label: 'FIRST' }]);
    expect(created.layout).toEqual([{ blockType: 'copy', heading: 'Welcome!' }]);
  });
});

describe('Drafts through the Local API', () => {
  const drafted = defineCollection({
    slug: 'drafted',
    fields: { title: defineField.text({ required: true }) },
    drafts: true
  });

  it('defaults new documents to draft', async () => {
    const runtime = buildRuntime([drafted]);
    const doc = await runtime.create({ collection: 'drafted', data: { title: 'WIP' } });
    expect(doc._status).toBe('draft');
  });

  it('hides drafts from anonymous listings but shows them to trusted server code', async () => {
    const runtime = buildRuntime([drafted]);
    await runtime.create({ collection: 'drafted', data: { title: 'WIP' } });
    await runtime.create({
      collection: 'drafted',
      data: { title: 'Live', _status: 'published' }
    });

    const anonymous = await runtime.find({ collection: 'drafted', overrideAccess: false });
    expect(anonymous.docs.map((d) => d.title)).toEqual(['Live']);
    expect(anonymous.totalDocs).toBe(1);

    // A direct Local API call is trusted and sees everything.
    const trusted = await runtime.find({ collection: 'drafted' });
    expect(trusted.docs).toHaveLength(2);
  });
});

// spec 051: storage-object cleanup on delete used to live only in `handlers.ts` (the HTTP layer),
// so a Local API caller (server code, a hook, a seed script) deleting an upload-enabled document
// orphaned its underlying storage object. Moved into `deleteDocument` itself so every caller gets it.
describe('Local API delete cleans up upload storage objects (spec 051)', () => {
  const media = defineCollection({
    slug: 'media',
    fields: {
      filename: defineField.text({ required: true }),
      url: defineField.text({ required: true }),
      contentType: defineField.text()
    },
    upload: true
  });

  function buildMediaRuntime() {
    const storage = new InMemoryStorageAdapter();
    const runtime = new ForgeCmsRuntime({
      collections: [media],
      adapters: {
        database: new InMemoryDatabaseAdapter(),
        auth: new InMemoryAuthAdapter(),
        storage
      }
    });
    runtime.init();
    return { runtime, storage };
  }

  it('deletes the storage object when an upload-enabled document is deleted through the Local API', async () => {
    const { runtime, storage } = buildMediaRuntime();
    await storage.put({ key: 'media/hello.txt', body: new TextEncoder().encode('hello') });

    // `_storageKey` is Forge-owned (spec 063): only the upload pipeline's package-private
    // `createUpload` records it — the same path `handleCreate`'s multipart branch takes.
    const doc = await createUpload(
      runtime,
      {
        collection: 'media',
        data: {
          filename: 'hello.txt',
          url: '/api/media/media/hello.txt',
          contentType: 'text/plain'
        }
      },
      {
        storageKey: 'media/hello.txt',
        intentId: await recordUploadIntent(runtime.adapters.database, 'media', 'media/hello.txt')
      }
    );

    expect(await storage.get('media/hello.txt')).not.toBeNull();
    await runtime.delete({ collection: 'media', id: doc.id as string });
    expect(await storage.get('media/hello.txt')).toBeNull();
  });

  // Spec 063 §6 removed spec 051's URL-derived fallback: `url` is caller-writable content, so a
  // document pointing its `url` at another object's URL used to delete that object on delete.
  it('never derives a deletion target from `url` when a record has no _storageKey', async () => {
    const { runtime, storage } = buildMediaRuntime();
    await storage.put({ key: 'media/other.txt', body: new TextEncoder().encode('not mine') });

    const doc = await runtime.create({
      collection: 'media',
      data: {
        filename: 'legacy.txt',
        url: '/api/media/media/other.txt',
        contentType: 'text/plain'
      }
    });

    await runtime.delete({ collection: 'media', id: doc.id as string });
    await expect(runtime.findByID({ collection: 'media', id: doc.id as string })).rejects.toThrow(
      NotFoundError
    );
    expect(await storage.get('media/other.txt')).not.toBeNull();
  });

  it('does not touch storage when deleting a document from a non-upload collection', async () => {
    const runtime = buildRuntime([posts]);
    const created = await runtime.create({ collection: 'posts', data: { title: 'Hello' } });
    await expect(
      runtime.delete({ collection: 'posts', id: created.id as string })
    ).resolves.toBeTruthy();
  });

  it('never deletes the storage object when access rules reject the delete', async () => {
    const guardedMedia = defineCollection({
      slug: 'guarded_media',
      fields: {
        filename: defineField.text({ required: true }),
        url: defineField.text({ required: true })
      },
      upload: true,
      access: { delete: () => false }
    });
    const storage = new InMemoryStorageAdapter();
    const runtime = new ForgeCmsRuntime({
      collections: [guardedMedia],
      adapters: {
        database: new InMemoryDatabaseAdapter(),
        auth: new InMemoryAuthAdapter(),
        storage
      }
    });
    runtime.init();
    await storage.put({ key: 'guarded/keep.txt', body: new TextEncoder().encode('keep') });

    const doc = await createUpload(
      runtime,
      { collection: 'guarded_media', data: { filename: 'keep.txt', url: '/api/media/keep.txt' } },
      {
        storageKey: 'guarded/keep.txt',
        intentId: await recordUploadIntent(
          runtime.adapters.database,
          'guarded_media',
          'guarded/keep.txt'
        )
      }
    );

    await expect(
      runtime.delete({ collection: 'guarded_media', id: doc.id as string, overrideAccess: false })
    ).rejects.toThrow(AccessDeniedError);
    // The document is still there (delete was rejected before it reached the database), and so is
    // its storage object — a denied delete must never orphan-delete the underlying file.
    expect(await storage.get('guarded/keep.txt')).not.toBeNull();
  });
});
