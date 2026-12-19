import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import type { CollectionDefinition } from '@forge-cms/core';

// Editorial query contract (spec 117): the exact `where`/`sort`/pagination the admin's filter builder,
// saved views and bulk actions produce, run through the Local API with access enforced, against a
// 300-document dataset — so filtering is proven server-side, before pagination, past the first 100 rows.
// Duck-typed like every contract here: it must not import `@forge-cms/runtime`.

export interface EditorialUser {
  id: string;
  role: string;
}

interface Page {
  docs: Record<string, unknown>[];
  totalDocs: number;
}

export interface EditorialRuntime {
  create(args: {
    collection: string;
    data: Record<string, unknown>;
  }): Promise<Record<string, unknown>>;
  update(args: {
    collection: string;
    id: string;
    data: Record<string, unknown>;
    expectedUpdatedAt?: string;
    user?: EditorialUser | null;
    overrideAccess?: boolean;
  }): Promise<Record<string, unknown>>;
  find(args: {
    collection: string;
    where?: Record<string, unknown>;
    sort?: unknown;
    order?: 'asc' | 'desc';
    limit?: number;
    offset?: number;
    status?: 'all' | 'draft' | 'published';
    user?: EditorialUser | null;
    overrideAccess?: boolean;
  }): Promise<Page>;
  listVersions(args: {
    collection: string;
    documentId: string;
  }): Promise<{ id: string; versionNumber: number }[]>;
  restoreVersion(args: {
    collection: string;
    versionId: string;
    expectedUpdatedAt?: string;
  }): Promise<Record<string, unknown>>;
}

/** The collection the contract needs registered (and synced) on the runtime under test. */
export function editorialQueryCollection(slug: string): CollectionDefinition {
  return defineCollection({
    slug,
    drafts: true,
    versions: true,
    access: {
      read: ({ user }) => (user?.role === 'admin' ? true : { owner: user?.id ?? '' })
    },
    fields: {
      title: defineField.text({ required: true }),
      price: defineField.number(),
      tier: defineField.select({ options: ['basic', 'pro', 'vip'] }),
      featured: defineField.boolean(),
      publishedOn: defineField.date(),
      owner: defineField.text(),
      secret: defineField.text({ access: { read: ['admin'], write: ['admin'] } })
    }
  });
}

const TOTAL = 300;
const TIERS = ['basic', 'pro', 'vip'] as const;
const ADMIN: EditorialUser = { id: 'u-admin', role: 'admin' };
const EDITOR_A: EditorialUser = { id: 'u-a', role: 'editor' };

interface Seed {
  i: number;
  title: string;
  price: number;
  tier: (typeof TIERS)[number];
  featured: boolean;
  publishedOn: string;
  owner: string;
  status: 'draft' | 'published';
}

function seedRow(i: number): Seed {
  return {
    i,
    title: `Item ${String(i).padStart(3, '0')}`,
    price: i,
    tier: TIERS[i % 3]!,
    featured: i % 5 === 0,
    publishedOn: `2026-${String(1 + (i % 12)).padStart(2, '0')}-15`,
    owner: i % 4 === 0 ? 'u-a' : 'u-b',
    status: i % 2 === 0 ? 'published' : 'draft'
  };
}

export function runEditorialQueryContractTests(
  setup: (collection: CollectionDefinition) => Promise<EditorialRuntime>,
  options: { slug?: string; timeout?: number } = {}
): void {
  const slug = options.slug ?? 'editorial_items';
  const rows = Array.from({ length: TOTAL }, (_, i) => seedRow(i));
  let runtime: EditorialRuntime;
  const ids = new Map<number, string>();

  const find = (
    where?: Record<string, unknown>,
    extra: Record<string, unknown> = {},
    user: EditorialUser | null = ADMIN
  ): Promise<Page> =>
    runtime.find({
      collection: slug,
      ...(where !== undefined && { where }),
      status: 'all',
      user,
      overrideAccess: false,
      ...extra
    });

  async function allIds(where: Record<string, unknown> | undefined, sort: unknown, limit = 40) {
    const out: string[] = [];
    let total = 0;
    for (let offset = 0; ; offset += limit) {
      const page = await find(where, { sort, limit, offset });
      total = page.totalDocs;
      out.push(...page.docs.map((d) => String(d['id'])));
      if (page.docs.length < limit) break;
    }
    return { out, total };
  }

  describe('editorial query contract (spec 117)', () => {
    it(
      'seeds the dataset',
      async () => {
        runtime = await setup(editorialQueryCollection(slug));
        for (const row of rows) {
          const doc = await runtime.create({
            collection: slug,
            data: {
              title: row.title,
              price: row.price,
              tier: row.tier,
              featured: row.featured,
              publishedOn: row.publishedOn,
              owner: row.owner,
              secret: `s-${row.i}`,
              _status: row.status
            }
          });
          ids.set(row.i, String(doc['id']));
        }
        expect((await find(undefined, { limit: 1 })).totalDocs).toBe(TOTAL);
      },
      options.timeout ?? 120_000
    );

    it('range + select filters ANDed server-side find matches beyond the first 100 and the first page', async () => {
      const where = {
        and: [{ price: { gte: 120 } }, { price: { lt: 290 } }, { tier: { eq: 'pro' } }]
      };
      const expected = rows.filter((r) => r.price >= 120 && r.price < 290 && r.tier === 'pro');
      expect(expected.length).toBeGreaterThan(40);
      const { out, total } = await allIds(where, [{ field: 'price', order: 'asc' }], 25);
      expect(total).toBe(expected.length);
      expect(out).toEqual(expected.map((r) => ids.get(r.i)!)); // complete, ordered, no duplicates
      expect(Math.max(...expected.map((r) => r.i))).toBeGreaterThan(250);
    });

    it('text contains (with the search term ANDed to filters), boolean, date and status', async () => {
      const contains = await find(
        { and: [{ title: { contains: 'Item 02' } }, { featured: { eq: true } }] },
        { limit: 100 }
      );
      const wantContains = rows.filter((r) => r.title.includes('Item 02') && r.featured);
      expect(contains.totalDocs).toBe(wantContains.length);

      const before = await find({ publishedOn: { lt: '2026-04-01T00:00:00.000Z' } }, { limit: 1 });
      expect(before.totalDocs).toBe(rows.filter((r) => r.publishedOn < '2026-04-01').length);

      const equalsDate = await find(
        { publishedOn: { eq: '2026-06-15T00:00:00.000Z' } },
        { limit: 1 }
      );
      expect(equalsDate.totalDocs).toBe(rows.filter((r) => r.publishedOn === '2026-06-15').length);

      const drafts = await runtime.find({
        collection: slug,
        status: 'draft',
        user: ADMIN,
        overrideAccess: false,
        limit: 1
      });
      expect(drafts.totalDocs).toBe(rows.filter((r) => r.status === 'draft').length);
    });

    it('an empty result still reports a correct total', async () => {
      const none = await find({ price: { gt: 100000 } }, { limit: 10 });
      expect(none).toMatchObject({ docs: [], totalDocs: 0 });
    });

    it('sorting is deterministic across pages (ties broken stably): every row once', async () => {
      const { out, total } = await allIds(undefined, [{ field: 'tier', order: 'asc' }], 50);
      expect(total).toBe(TOTAL);
      expect(new Set(out).size).toBe(TOTAL);
      const again = await allIds(undefined, [{ field: 'tier', order: 'asc' }], 50);
      expect(again.out).toEqual(out);
    });

    it('row-level access is enforced under filters and totals', async () => {
      const mine = rows.filter((r) => r.owner === 'u-a');
      const all = await find(undefined, { limit: 1 }, EDITOR_A);
      expect(all.totalDocs).toBe(mine.length);
      // A filter that matches other people's rows cannot reveal them.
      const crossing = await find({ owner: { eq: 'u-b' } }, { limit: 50 }, EDITOR_A);
      expect(crossing.totalDocs).toBe(0);
      const filtered = await find({ price: { gte: 200 } }, { limit: 200 }, EDITOR_A);
      expect(filtered.totalDocs).toBe(mine.filter((r) => r.price >= 200).length);
    });

    it('filtering or sorting by a field the caller cannot read is refused, not an oracle', async () => {
      await expect(find({ secret: { contains: 's-1' } }, {}, EDITOR_A)).rejects.toMatchObject({
        code: 'INVALID_QUERY'
      });
      await expect(find(undefined, { sort: 'secret' }, EDITOR_A)).rejects.toMatchObject({
        code: 'INVALID_QUERY'
      });
      await expect(find({ secret: { eq: 's-4' } }, {}, ADMIN)).resolves.toMatchObject({
        totalDocs: 1
      });
    });

    it('bulk status change: a document edited after the list loaded conflicts; the rest change', async () => {
      const targets = rows.filter((r) => r.status === 'draft').slice(0, 6);
      const listed = await find({ id: { in: targets.map((t) => ids.get(t.i)!) } }, { limit: 10 });
      const revisions = new Map(listed.docs.map((d) => [String(d['id']), String(d['updated_at'])]));

      // Someone else edits one of them after the list was loaded.
      await new Promise((r) => setTimeout(r, 5));
      const stale = targets[2]!;
      await runtime.update({
        collection: slug,
        id: ids.get(stale.i)!,
        data: { title: `${stale.title} (edited)` }
      });

      const results = await Promise.allSettled(
        targets.map((t) =>
          runtime.update({
            collection: slug,
            id: ids.get(t.i)!,
            data: { _status: 'published' },
            expectedUpdatedAt: revisions.get(ids.get(t.i)!)!,
            user: ADMIN,
            overrideAccess: false
          })
        )
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(rejected).toHaveLength(1);
      expect(rejected[0]!.reason).toMatchObject({ name: 'ConcurrentModificationError' });
      const after = await find({ id: { eq: ids.get(stale.i)! } }, {});
      expect(after.docs[0]!['_status']).toBe('draft'); // not overwritten
      expect(after.docs[0]!['title']).toBe(`${stale.title} (edited)`);
    });

    it('restore is conditional on the loaded revision; two racing recoveries: one wins', async () => {
      const id = ids.get(10)!;
      const first = (await runtime.listVersions({ collection: slug, documentId: id })).find(
        (v) => v.versionNumber === 1
      )!;
      await new Promise((r) => setTimeout(r, 5));
      const edited = await runtime.update({ collection: slug, id, data: { title: 'Edited once' } });

      await expect(
        runtime.restoreVersion({
          collection: slug,
          versionId: first.id,
          expectedUpdatedAt: '1999-01-01T00:00:00.000Z'
        })
      ).rejects.toMatchObject({ name: 'ConcurrentModificationError' });
      expect((await find({ id: { eq: id } })).docs[0]!['title']).toBe('Edited once');

      const settled = await Promise.allSettled([
        runtime.restoreVersion({
          collection: slug,
          versionId: first.id,
          expectedUpdatedAt: String(edited['updated_at'])
        }),
        runtime.restoreVersion({
          collection: slug,
          versionId: first.id,
          expectedUpdatedAt: String(edited['updated_at'])
        })
      ]);
      expect(settled.filter((s) => s.status === 'fulfilled')).toHaveLength(1);
      expect((await find({ id: { eq: id } })).docs[0]!['title']).toBe(rows[10]!.title);
      // History stays gapless: initial, edit, one restore.
      const versions = await runtime.listVersions({ collection: slug, documentId: id });
      expect(versions.map((v) => v.versionNumber).sort()).toEqual([1, 2, 3]);
    });
  });
}
