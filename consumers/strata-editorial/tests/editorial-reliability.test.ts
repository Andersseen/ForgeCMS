// Search, pagination and stale-edit protection (ForgeCMS spec 110), on both a memory and a libSQL database,
// using the PUBLISHED packages this application ships with.
import { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { ForgeCmsRuntime } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { describe, expect, it } from 'vitest';

import { collections } from '../src/app/cms/collections';
import { EditorialService } from '../src/app/cms/editorial.service';
import type { Editor } from '../src/app/cms/editorial.service';
import { CANARIES, EDITORS } from '../scripts/fixture';

const adapters: [string, () => DatabaseAdapter][] = [
  ['memory', () => new InMemoryDatabaseAdapter()],
  ['libSQL', () => new LibSqlDatabaseAdapter('file::memory:')]
];

describe.each(adapters)('editorial reliability on %s', (_name, make) => {
  async function setup() {
    const database = make();
    database.init();
    const calls: string[] = [];
    const counted = new Proxy(database, {
      get(target, property) {
        const value: unknown = Reflect.get(target, property, target);
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          if (/^(find|count)/.test(String(property))) calls.push(String(property));
          return (value as (...a: unknown[]) => unknown).apply(target, args);
        };
      }
    });
    const auth = new UsersCollectionAuthAdapter().init({
      AUTH_SECRET: CANARIES.authSecret,
      userDatabase: counted
    });
    const runtime = new ForgeCmsRuntime({
      collections: [...collections],
      adapters: { database: counted, auth, storage: new InMemoryStorageAdapter() },
      env: { AUTH_SECRET: CANARIES.authSecret }
    });
    runtime.init();
    await runtime.syncSchema();
    const editors = {} as Record<keyof typeof EDITORS, Editor>;
    for (const [key, input] of Object.entries(EDITORS)) {
      const created = await auth.createUser(input);
      if (!created.ok) throw new Error(created.reason);
      editors[key as keyof typeof EDITORS] = {
        id: created.user.id,
        role: input.role,
        name: input.name
      };
    }
    const write = (
      slug: string,
      author: Editor,
      status: 'draft' | 'published',
      title: string = slug
    ) =>
      runtime.create({
        collection: 'posts',
        data: { title, slug, author: author.id, _status: status, summary: 'filler' }
      });
    return { service: new EditorialService(runtime as never), runtime, editors, write, calls };
  }

  /** 150 filler posts, plus matches that are OLDER than all of them (past position 100). */
  async function filled() {
    const w = await setup();
    await w.write('needle-published', w.editors.ana, 'published', 'Old NEEDLE story');
    await w.write('needle-draft', w.editors.ana, 'draft', 'Another needle');
    await w.write('needle-private', w.editors.ben, 'draft', 'Ben needle');
    await new Promise((done) => setTimeout(done, 5));
    for (let i = 0; i < 150; i++) {
      await w.write(
        `filler-${i}`,
        i % 2 ? w.editors.ana : w.editors.ben,
        i % 3 ? 'published' : 'draft'
      );
    }
    return w;
  }

  it('searches and filters before paginating, with true totals and no unauthorized rows', async () => {
    const { service, editors } = await filled();
    const found = await service.listWorkspace(editors.ana, { q: 'needle' });
    expect(found.posts.map((p) => p.slug).sort()).toEqual(['needle-draft', 'needle-published']);
    expect(found.total).toBe(2);
    expect((await service.listWorkspace(editors.ada, { q: 'needle' })).total).toBe(3);
    expect((await service.listWorkspace(editors.vic, { q: 'needle' })).total).toBe(1);

    expect((await service.listWorkspace(editors.ada)).total).toBe(153);
    // Fillers: every third is a draft (50), the rest published (100).
    expect((await service.listWorkspace(editors.ada, { status: 'published' })).total).toBe(101);
    expect((await service.listWorkspace(editors.ada, { status: 'draft' })).total).toBe(52);
    expect((await service.listWorkspace(editors.vic, { status: 'draft' })).total).toBe(0);
  }, 30_000);

  it('pages deterministically, preserves the search, and describes an empty page correctly', async () => {
    const { service, editors } = await filled();
    const seen: string[] = [];
    for (let offset = 0; offset < 153; offset += 40) {
      const page = await service.listWorkspace(editors.ada, { limit: 40, offset });
      expect(page).toMatchObject({ total: 153, limit: 40, offset });
      seen.push(...page.posts.map((p) => p.slug));
    }
    expect(new Set(seen).size).toBe(153);
    expect(seen).toHaveLength(153);

    const second = await service.listWorkspace(editors.ada, { q: 'needle', limit: 2, offset: 2 });
    expect(second.posts).toHaveLength(1);
    expect(second.total).toBe(3);
    const past = await service.listWorkspace(editors.ada, { offset: 5000 });
    expect(past).toMatchObject({ posts: [], total: 153, offset: 5000 });
    expect(await service.listWorkspace(editors.ada, { limit: 10_000, offset: -3 })).toMatchObject({
      limit: 100,
      offset: 0
    });
    expect((await service.listWorkspace(editors.ada, { q: '   ' })).total).toBe(153);
    expect((await service.listWorkspace(editors.ada, { q: 'é'.repeat(100) })).total).toBe(0);
  }, 30_000);

  it('costs the same database reads for 5 or 100 rows (no per-row author lookup)', async () => {
    const { service, editors, calls } = await filled();
    const reads = async (limit: number) => {
      calls.length = 0;
      const page = await service.listWorkspace(editors.ada, { limit });
      expect(page.posts.every((p) => p.byline !== 'Staff writer')).toBe(true);
      return calls.length;
    };
    const small = await reads(5);
    expect(await reads(100)).toBe(small);
    expect(small).toBeLessThanOrEqual(4);
  }, 30_000);

  it('a stale session cannot overwrite; a fresh read can save', async () => {
    const { service, editors, write } = await setup();
    const id = String((await write('shared', editors.ana, 'draft')).id);
    const first = (await service.readForEdit(id, editors.ana))!;
    const second = (await service.readForEdit(id, editors.ada))!;
    expect(first.updatedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(second.updatedAt).toBe(first.updatedAt);

    const saved = await service.updatePost(
      id,
      { title: 'First wins', revision: first.updatedAt },
      editors.ana
    );
    expect(saved.kind).toBe('saved');
    expect(
      await service.updatePost(id, { title: 'Second', revision: second.updatedAt }, editors.ada)
    ).toEqual({ kind: 'stale' });
    expect((await service.readById(id, editors.ana))!.title).toBe('First wins');

    const fresh = (await service.readForEdit(id, editors.ada))!;
    expect(
      (await service.updatePost(id, { title: 'Second', revision: fresh.updatedAt }, editors.ada))
        .kind
    ).toBe('saved');
  });

  it('concurrent saves of one revision commit exactly once', async () => {
    const { service, editors, write } = await setup();
    const id = String((await write('race', editors.ana, 'published')).id);
    const { updatedAt } = (await service.readForEdit(id, editors.ana))!;
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        service.updatePost(
          id,
          { title: `writer ${i}`, revision: updatedAt },
          i % 2 ? editors.ana : editors.ada
        )
      )
    );
    expect(results.filter((r) => r.kind === 'saved')).toHaveLength(1);
    expect(results.filter((r) => r.kind === 'stale')).toHaveLength(7);
  });

  it('keeps conflict, permission, missing, validation and duplicate apart', async () => {
    const { service, editors, write } = await setup();
    await write('taken', editors.ana, 'published');
    const id = String((await write('mine', editors.ana, 'published')).id);
    const { updatedAt: revision } = (await service.readForEdit(id, editors.ana))!;
    const save = (input: object, editor: Editor) => service.updatePost(id, input, editor);

    expect((await save({ title: 'x', revision }, editors.ben)).kind).toBe('forbidden');
    // A caller who may not write learns "forbidden", not whether their revision is stale.
    expect(
      (await save({ title: 'x', revision: '2000-01-01T00:00:00.000Z' }, editors.vic)).kind
    ).toBe('forbidden');
    expect((await save({ title: 'x' }, editors.ana)).kind).toBe('invalid');
    expect((await save({ title: 'x', revision: 'yesterday' }, editors.ana)).kind).toBe('invalid');
    expect((await save({ title: ' ', revision }, editors.ana)).kind).toBe('invalid');
    expect(await save({ slug: 'taken', revision }, editors.ana)).toMatchObject({
      kind: 'duplicate',
      errors: { slug: expect.any(String) }
    });
    expect((await service.updatePost('missing', { title: 'x', revision }, editors.ana)).kind).toBe(
      'not-found'
    );
    expect((await service.readById(id, editors.ana))!.updatedAt).toBe(revision);
  });
});
