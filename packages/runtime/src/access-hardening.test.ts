import { describe, expect, it } from 'vitest';
import { defineBlock, defineCollection, defineField, defineGlobal } from '@forge-cms/core';
import type { CmsUser, CollectionDefinition, GlobalDefinition } from '@forge-cms/core';
import { InMemoryDatabaseAdapter, LibSqlDatabaseAdapter } from '@forge-cms/db';
import type { DatabaseAdapter } from '@forge-cms/db';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { ForgeCmsRuntime } from './runtime.js';
import { createForgeRouter } from './router.js';

// Spec 120 — the audit's P1 reproductions (F01 nested field access, F02 version confidentiality, F03
// create constraints) and their combinations, on both database adapters this package can run.

const admin: CmsUser = { id: 'root', role: 'admin' };
const editor: CmsUser = { id: 'ed', role: 'editor' };
const viewer: CmsUser = { id: 'vic', role: 'viewer' };
const userA: CmsUser = { id: 'a', role: 'editor' };
const userB: CmsUser = { id: 'b', role: 'editor' };
const enforced = (user: CmsUser | null) => ({ user, overrideAccess: false }) as const;

type Row = Record<string, unknown>;
const at = (doc: Row | null | undefined, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>((value, key) => (value as Row | undefined)?.[key], doc ?? undefined);

const adapters: [string, () => DatabaseAdapter][] = [
  ['InMemory', () => new InMemoryDatabaseAdapter()],
  ['libSQL', () => new LibSqlDatabaseAdapter(':memory:').init()]
];

describe.each(adapters)('access hardening on %s', (_name, createDatabase) => {
  async function start(collections: CollectionDefinition[], globals: GlobalDefinition[] = []) {
    const runtime = new ForgeCmsRuntime({
      collections,
      globals,
      adapters: {
        database: createDatabase(),
        auth: new InMemoryAuthAdapter(),
        storage: new InMemoryStorageAdapter()
      }
    });
    runtime.init();
    await runtime.syncSchema();
    return runtime;
  }

  // --- F01 ---------------------------------------------------------------------------------------

  describe('nested field access', () => {
    const adminOnly = { read: ['admin'], write: ['admin'] };
    const readOnly = { write: ['admin'] };
    const pages = defineCollection({
      slug: 'pages',
      versions: true,
      access: { read: () => true, create: () => true, update: () => true, delete: () => true },
      fields: {
        title: defineField.text(),
        seo: defineField.group({
          fields: {
            headline: defineField.text(),
            secret: defineField.text({ access: adminOnly }),
            score: defineField.number({ access: readOnly }),
            deep: defineField.group({
              fields: { note: defineField.text(), key: defineField.text({ access: adminOnly }) }
            })
          }
        }),
        rows: defineField.array({
          fields: { label: defineField.text(), cost: defineField.number({ access: adminOnly }) }
        }),
        layout: defineField.blocks({
          blocks: [
            defineBlock({
              slug: 'hero',
              fields: {
                heading: defineField.text(),
                token: defineField.text({ access: adminOnly })
              }
            }),
            defineBlock({ slug: 'text', fields: { token: defineField.text() } })
          ]
        }),
        locked: defineField.group({
          access: { read: ['admin'] },
          fields: { open: defineField.text({ access: { read: () => true } }) }
        })
      }
    });
    const links = defineCollection({
      slug: 'links',
      access: { read: () => true },
      fields: { page: defineField.relation({ collection: 'pages' }) }
    });
    const content = () => ({
      title: 'T',
      seo: {
        headline: 'H',
        secret: 'S3CRET',
        score: 7,
        deep: { note: 'n', key: 'K3Y' }
      },
      rows: [
        { label: 'one', cost: 101 },
        { label: 'two', cost: 102 },
        { label: 'three', cost: 103 }
      ],
      layout: [
        { blockType: 'hero', heading: 'h', token: 'T0KEN' },
        { blockType: 'text', token: 'public' }
      ],
      locked: { open: 'L0CKED' }
    });
    // The numbers as whole values only: `102` is also a legitimate part of a random id.
    const SECRETS = /S3CRET|K3Y|"cost"|\b10[123]\b|T0KEN|L0CKED/;

    async function seeded() {
      const runtime = await start([pages, links]);
      const page = await runtime.create({ collection: 'pages', data: content() });
      const id = page.id as string;
      const stored = async () => runtime.findByID({ collection: 'pages', id });
      const save = (data: Row, user: CmsUser | null = editor) =>
        runtime.update({ collection: 'pages', id, data, ...enforced(user) });
      return { runtime, id, stored, save };
    }

    it('strips protected values at every depth from every read path', async () => {
      const { runtime, id, save, stored } = await seeded();
      const link = await runtime.create({ collection: 'links', data: { page: id } });
      const versions = await runtime.listVersions({
        collection: 'pages',
        documentId: id,
        ...enforced(editor)
      });
      const outputs: unknown[] = [
        await runtime.findByID({ collection: 'pages', id, ...enforced(null) }),
        await runtime.find({ collection: 'pages', ...enforced(null) }),
        await runtime.findOne({ collection: 'pages', ...enforced(editor) }),
        await runtime.findByID({
          collection: 'links',
          id: link.id as string,
          depth: 1,
          ...enforced(null)
        }),
        versions,
        await runtime.getVersion({
          collection: 'pages',
          versionId: versions[0]!.id,
          ...enforced(editor)
        }),
        await runtime.preview({
          collection: 'pages',
          id,
          data: { title: 'x' },
          ...enforced(editor)
        }),
        await save({ title: 'T2' })
      ];
      for (const output of outputs) expect(JSON.stringify(output)).not.toMatch(SECRETS);

      const visible = outputs[0] as Row;
      expect(at(visible, 'seo')).toEqual({ headline: 'H', score: 7, deep: { note: 'n' } });
      expect(at(visible, 'rows')).toEqual([{ label: 'one' }, { label: 'two' }, { label: 'three' }]);
      // Same field name in another block without a rule stays readable.
      expect(at(visible, 'layout')).toEqual([
        { blockType: 'hero', heading: 'h' },
        { blockType: 'text', token: 'public' }
      ]);
      // A denied parent hides a child whose own rule would allow it.
      expect(visible).not.toHaveProperty('locked');

      // The authorised caller, and a trusted one, still get everything; stored data was not mutated.
      expect(await runtime.findByID({ collection: 'pages', id, ...enforced(admin) })).toMatchObject(
        { ...content(), title: 'T2' }
      );
      expect(await stored()).toMatchObject({ ...content(), title: 'T2' });
    });

    it('refuses to set a protected nested value on create and update', async () => {
      const { runtime, save, stored } = await seeded();
      const attempts: Row[] = [
        { seo: { headline: 'H', secret: 'mine' } },
        { seo: { headline: 'H', deep: { note: 'n', key: 'mine' } } },
        { seo: { headline: 'H', score: 8 } },
        { rows: [{ label: 'one', cost: 1 }] },
        { layout: [{ blockType: 'hero', heading: 'h', token: 'mine' }] }
      ];
      for (const data of attempts) {
        await expect(save(data)).rejects.toMatchObject({ code: 'FORBIDDEN' });
        await expect(
          runtime.create({ collection: 'pages', data, ...enforced(editor) })
        ).rejects.toMatchObject({ code: 'FORBIDDEN' });
        await expect(
          runtime.preview({ collection: 'pages', data, ...enforced(editor) })
        ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      }
      await expect(save({ seo: { secret: 'mine' } })).rejects.toThrow("field 'seo.secret'");
      await expect(save({ rows: [{ label: 'one', cost: 1 }] })).rejects.toThrow("'rows.cost'");
      expect(await stored()).toMatchObject(content());

      expect(at(await save({ seo: { headline: 'H', secret: 'new' } }, admin), 'seo.secret')).toBe(
        'new'
      );
      expect(
        await runtime.create({ collection: 'pages', data: content(), ...enforced(admin) })
      ).toMatchObject(content());
    });

    it('never confirms a guess of a hidden value', async () => {
      const { save } = await seeded();
      for (const secret of ['S3CRET', 'wrong', null]) {
        await expect(save({ seo: { headline: 'H', secret } })).rejects.toMatchObject({
          code: 'FORBIDDEN'
        });
      }
    });

    it('keeps protected values an unprivileged edit omits, and accepts an unchanged echo', async () => {
      const { runtime, id, save, stored } = await seeded();
      // The ordinary admin-form round trip: read, change one visible value, send the whole group back.
      const read = await runtime.findByID({ collection: 'pages', id, ...enforced(editor) });
      await save({ seo: { ...(read.seo as Row), headline: 'edited' } });
      expect((await stored()).seo).toEqual({
        headline: 'edited',
        secret: 'S3CRET',
        score: 7,
        deep: { note: 'n', key: 'K3Y' }
      });
      // Dropping the whole nested group, or the top-level one, would erase what the caller may not write.
      await save({ seo: { headline: 'again' } });
      expect(at(await stored(), 'seo.deep')).toEqual({ key: 'K3Y' });
      await expect(save({ seo: null })).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(at(await save({ seo: null }, admin), 'seo')).toBeNull();
    });

    it('follows rows through edits, reorders, inserts and removals', async () => {
      const { save, stored } = await seeded();
      const rows = async () => (await stored()).rows;
      await save({ rows: [{ label: 'one!' }, { label: 'two' }, { label: 'three' }] });
      expect(await rows()).toEqual([
        { label: 'one!', cost: 101 },
        { label: 'two', cost: 102 },
        { label: 'three', cost: 103 }
      ]);
      await save({ rows: [{ label: 'three' }, { label: 'one!' }, { label: 'two' }] });
      expect(await rows()).toEqual([
        { label: 'three', cost: 103 },
        { label: 'one!', cost: 101 },
        { label: 'two', cost: 102 }
      ]);
      await save({
        rows: [{ label: 'new' }, { label: 'three' }, { label: 'one!' }, { label: 'two' }]
      });
      expect(await rows()).toEqual([
        { label: 'new' },
        { label: 'three', cost: 103 },
        { label: 'one!', cost: 101 },
        { label: 'two', cost: 102 }
      ]);
      await save({ rows: [{ label: 'new' }, { label: 'two' }] });
      expect(await rows()).toEqual([{ label: 'new' }, { label: 'two', cost: 102 }]);
    });

    it('refuses an array edit whose protected values cannot be attributed to a row', async () => {
      const { save, stored } = await seeded();
      // 'one' removed and 'two' rewritten in one save: is the first row "one" edited, or "two"?
      await expect(
        save({ rows: [{ label: 'two, rewritten' }, { label: 'three' }] })
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect((await stored()).rows).toEqual(content().rows);
      // Changing a block's type is a new row: the old block's protected value is not carried into it.
      await save({ layout: [{ blockType: 'text', token: 'x' }, content().layout[1]!] });
      expect((await stored()).layout).toEqual([
        { blockType: 'text', token: 'x' },
        { blockType: 'text', token: 'public' }
      ]);
    });

    it('hands hooks the complete value and lets them write what the caller cannot', async () => {
      const seen: unknown[] = [];
      const hooked = defineCollection({
        ...pages,
        slug: 'hooked',
        hooks: {
          beforeChange: [
            ({ data, operation }) => {
              seen.push(at(data, 'seo.secret'));
              return operation === 'update'
                ? { ...data, seo: { ...(data.seo as Row), score: 99 } }
                : data;
            }
          ]
        }
      });
      const runtime = await start([hooked]);
      const { id } = await runtime.create({ collection: 'hooked', data: content() });
      const result = await runtime.update({
        collection: 'hooked',
        id: id as string,
        data: { seo: { headline: 'x' } },
        ...enforced(editor)
      });
      expect(seen).toEqual(['S3CRET', 'S3CRET']);
      expect(at(result, 'seo')).toEqual({ headline: 'x', score: 99, deep: {} });
    });

    it('refuses filtering or sorting by a composite that hides something from the caller', async () => {
      const { runtime } = await seeded();
      for (const query of [
        { where: { seo: { ne: null } } },
        { sort: 'rows' },
        { where: { locked: { ne: null } } }
      ]) {
        await expect(
          runtime.find({ collection: 'pages', ...query, ...enforced(editor) })
        ).rejects.toMatchObject({ code: 'INVALID_QUERY' });
      }
    });

    it('restores a version only when its protected values are the current ones', async () => {
      const { runtime, id, save, stored } = await seeded();
      const restore = async (number: number, user: CmsUser) => {
        const all = await runtime.listVersions({ collection: 'pages', documentId: id });
        const version = all.find((v) => v.versionNumber === number)!;
        return runtime.restoreVersion({
          collection: 'pages',
          versionId: version.id,
          ...enforced(user)
        });
      };
      await save({ seo: { headline: 'v2' } });
      await restore(1, editor);
      expect((await stored()).seo).toEqual(content().seo);
      await save({ seo: { headline: 'v4', secret: 'rotated' } }, admin);
      await expect(restore(1, editor)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(at(await stored(), 'seo.secret')).toBe('rotated');
      expect(at(await restore(1, admin), 'seo.secret')).toBe('S3CRET');
    });

    it('applies to globals', async () => {
      const site = defineGlobal({
        slug: 'site',
        access: { read: () => true, update: () => true },
        fields: {
          mail: defineField.group({
            fields: { from: defineField.text(), apiKey: defineField.text({ access: adminOnly }) }
          })
        }
      });
      const runtime = await start([], [site]);
      await runtime.updateGlobalDocument({
        global: 'site',
        data: { mail: { from: 'a', apiKey: 'K' } }
      });
      expect(
        (await runtime.getGlobalDocument({ global: 'site', ...enforced(null) }))?.mail
      ).toEqual({ from: 'a' });
      await expect(
        runtime.updateGlobalDocument({
          global: 'site',
          data: { mail: { from: 'b', apiKey: 'X' } },
          ...enforced(editor)
        })
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await runtime.updateGlobalDocument({
        global: 'site',
        data: { mail: { from: 'b' } },
        ...enforced(editor)
      });
      expect((await runtime.getGlobalDocument({ global: 'site' }))?.mail).toEqual({
        from: 'b',
        apiKey: 'K'
      });
    });

    it('evaluates nested predicates with the document and an index-free field path', async () => {
      const paths = new Set<string>();
      const owned = defineCollection({
        slug: 'owned',
        fields: {
          owner: defineField.text(),
          title: defineField.text({ localized: true }),
          rows: defineField.array({
            fields: {
              cost: defineField.number({
                access: {
                  read: ({ user, doc, fieldName }) => {
                    paths.add(fieldName);
                    return doc?.owner === user?.id;
                  }
                }
              })
            }
          })
        },
        locales: ['en', 'es']
      });
      const runtime = await start([owned]);
      const { id } = await runtime.create({
        collection: 'owned',
        data: { owner: 'a', title: { en: 'E', es: 'S' }, rows: [{ cost: 1 }, { cost: 2 }] }
      });
      const read = (user: CmsUser) =>
        runtime.findByID({
          collection: 'owned',
          id: id as string,
          locale: 'es',
          ...enforced(user)
        });
      expect(await read(userA)).toMatchObject({ title: 'S', rows: [{ cost: 1 }, { cost: 2 }] });
      expect(await read(userB)).toMatchObject({ title: 'S', rows: [{}, {}] });
      expect([...paths]).toEqual(['rows.cost']);
    });
  });

  // --- F02 ---------------------------------------------------------------------------------------

  describe('version history confidentiality', () => {
    const fields = { title: defineField.text(), owner: defineField.text() };
    const posts = defineCollection({
      slug: 'posts',
      drafts: true,
      versions: true,
      access: {
        read: () => true,
        update: ({ user }) =>
          user?.role === 'admin' ? true : user?.role === 'editor' ? { owner: user.id } : false
      },
      fields
    });

    async function published(collection: CollectionDefinition = posts) {
      const runtime = await start([collection]);
      const slug = collection.slug;
      const doc = await runtime.create({
        collection: slug,
        data: { title: 'PRIVATE DRAFT', owner: 'ed' }
      });
      const id = doc.id as string;
      await runtime.update({
        collection: slug,
        id,
        data: { title: 'PUBLIC FINAL', _status: 'published' }
      });
      const titles = async (user: CmsUser | null, page: { limit?: number; offset?: number } = {}) =>
        (
          await runtime.listVersions({
            collection: slug,
            documentId: id,
            ...page,
            ...enforced(user)
          })
        ).map((v) => v.data.title);
      const all = await runtime.listVersions({ collection: slug, documentId: id });
      return { runtime, id, titles, all };
    }

    it('gives draft snapshots only to callers who may update the document', async () => {
      const { runtime, titles, all } = await published();
      expect(await titles(null)).toEqual(['PUBLIC FINAL']);
      expect(await titles(viewer)).toEqual(['PUBLIC FINAL']);
      expect(await titles(userA)).toEqual(['PUBLIC FINAL']);
      expect(await titles(editor)).toEqual(['PUBLIC FINAL', 'PRIVATE DRAFT']);
      expect(await titles(admin)).toEqual(['PUBLIC FINAL', 'PRIVATE DRAFT']);

      const [final, draft] = all;
      const get = (versionId: string, user: CmsUser | null) =>
        runtime.getVersion({ collection: 'posts', versionId, ...enforced(user) });
      for (const user of [null, viewer, userA]) {
        await expect(get(draft!.id, user)).rejects.toMatchObject({ code: 'NOT_FOUND' });
        expect((await get(final!.id, user)).data.title).toBe('PUBLIC FINAL');
      }
      expect((await get(draft!.id, editor)).data.title).toBe('PRIVATE DRAFT');
    });

    it('pages over the versions the caller can see', async () => {
      const { runtime, id, titles } = await published();
      for (let i = 0; i < 3; i++) {
        await runtime.update({
          collection: 'posts',
          id,
          data: { title: `D${i}`, _status: 'draft' }
        });
        await runtime.update({
          collection: 'posts',
          id,
          data: { title: `P${i}`, _status: 'published' }
        });
      }
      expect(await titles(null)).toEqual(['P2', 'P1', 'P0', 'PUBLIC FINAL']);
      expect(await titles(null, { limit: 2 })).toEqual(['P2', 'P1']);
      expect(await titles(null, { limit: 2, offset: 1 })).toEqual(['P1', 'P0']);
      expect(await titles(null, { offset: 3 })).toEqual(['PUBLIC FINAL']);
      expect(await titles(editor, { limit: 1, offset: 1 })).toEqual(['D2']);
    });

    it('without an update rule, drafts need one of the write roles', async () => {
      const { titles } = await published(
        defineCollection({ slug: 'plain', drafts: true, versions: true, fields })
      );
      expect(await titles(null)).toEqual(['PUBLIC FINAL']);
      expect(await titles(viewer)).toEqual(['PUBLIC FINAL']);
      expect(await titles(editor)).toEqual(['PUBLIC FINAL', 'PRIVATE DRAFT']);
    });

    it('applies the read constraint to each snapshot, not only to the current document', async () => {
      const mine = ({ user }: { user: CmsUser | null }) => (user ? { owner: user.id } : false);
      const notes = defineCollection({
        slug: 'notes',
        versions: true,
        access: { read: mine, update: mine },
        fields
      });
      const runtime = await start([notes]);
      const { id } = await runtime.create({
        collection: 'notes',
        data: { title: 'while A owned it', owner: 'a' }
      });
      await runtime.update({
        collection: 'notes',
        id: id as string,
        data: { title: 'handed over', owner: 'b' }
      });
      const args = { collection: 'notes', documentId: id as string };
      const [, first] = await runtime.listVersions(args);
      expect(
        (await runtime.listVersions({ ...args, ...enforced(userB) })).map((v) => v.data.title)
      ).toEqual(['handed over']);
      await expect(
        runtime.getVersion({ collection: 'notes', versionId: first!.id, ...enforced(userB) })
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      // Restoring returns the document, so it must not be a way around the same check.
      await expect(
        runtime.restoreVersion({ collection: 'notes', versionId: first!.id, ...enforced(userB) })
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect((await runtime.findByID({ collection: 'notes', id: id as string })).title).toBe(
        'handed over'
      );
    });

    it('hides snapshot content of undeclared fields and keeps restore working for editors', async () => {
      const { runtime, id, all } = await published();
      const manual = await runtime.createVersion({
        collection: 'posts',
        documentId: id,
        data: { title: 'manual', removedSecret: 'x', _status: 'published' }
      });
      expect(
        (
          await runtime.getVersion({
            collection: 'posts',
            versionId: manual.id,
            ...enforced(null)
          })
        ).data
      ).toEqual({ title: 'manual', _status: 'published' });
      const restored = await runtime.restoreVersion({
        collection: 'posts',
        versionId: all[1]!.id,
        ...enforced(editor)
      });
      expect(restored).toMatchObject({ title: 'PRIVATE DRAFT', _status: 'draft' });
      await expect(
        runtime.restoreVersion({
          collection: 'posts',
          versionId: all[1]!.id,
          ...enforced(viewer)
        })
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });
  });

  // --- F03 ---------------------------------------------------------------------------------------

  describe('create access constraints', () => {
    const own = ({ user }: { user: CmsUser | null }) => (user ? { tenant: user.id } : false);
    const base = {
      access: { create: own, read: own },
      fields: { title: defineField.text(), tenant: defineField.text() }
    };
    const create = (
      runtime: ForgeCmsRuntime,
      collection: string,
      data: Row,
      user: CmsUser | null = userA
    ) => runtime.create({ collection, data, ...enforced(user) });

    it.each([false, true])('enforces the constraint on the document (versions: %s)', async (v) => {
      const runtime = await start([defineCollection({ slug: 'items', versions: v, ...base })]);
      const mine = await create(runtime, 'items', { title: 'mine', tenant: 'a' });
      expect(mine).toMatchObject({ title: 'mine', tenant: 'a' });
      for (const data of [
        { title: 'x', tenant: 'b' },
        { title: 'x' },
        { title: 'x', tenant: null }
      ]) {
        await expect(create(runtime, 'items', data)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      }
      await expect(create(runtime, 'items', { tenant: 'a' }, null)).rejects.toMatchObject({
        code: 'FORBIDDEN'
      });
      expect(await runtime.count({ collection: 'items', ...enforced(userB) })).toBe(0);
      expect(await runtime.count({ collection: 'items' })).toBe(1);
      // Trusted code is not constrained.
      await runtime.create({ collection: 'items', data: { title: 'seed', tenant: 'b' } });
      expect(await runtime.count({ collection: 'items', ...enforced(userB) })).toBe(1);
    });

    it('judges the document after defaults and hooks', async () => {
      const assign = defineCollection({
        slug: 'assigned',
        ...base,
        hooks: { beforeChange: [({ data, user }) => ({ ...data, tenant: user?.id })] }
      });
      const hijack = defineCollection({
        slug: 'hijacked',
        ...base,
        hooks: { beforeChange: [({ data }) => ({ ...data, tenant: 'b' })] }
      });
      const defaulted = defineCollection({
        slug: 'defaulted',
        access: base.access,
        fields: { tenant: defineField.text({ defaultValue: 'b' }) }
      });
      const runtime = await start([assign, hijack, defaulted]);
      expect(await create(runtime, 'assigned', { tenant: 'b' })).toMatchObject({ tenant: 'a' });
      await expect(create(runtime, 'hijacked', { tenant: 'a' })).rejects.toMatchObject({
        code: 'FORBIDDEN'
      });
      await expect(create(runtime, 'defaulted', {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(await create(runtime, 'defaulted', {}, userB)).toMatchObject({ tenant: 'b' });
    });

    it('fails closed on a constraint it cannot evaluate', async () => {
      const rules: Record<string, Row> = {
        typo: { tennant: { ne: 'b' } },
        generated_id: { id: { ne: 'x' } },
        timestamp: { or: [{ tenant: 'a' }, { created_at: { gt: '2000' } }] },
        no_value: { tenant: undefined },
        no_tenants: { or: [] },
        malformed: { tenant: { in: 'a' } }
      };
      const runtime = await start(
        Object.entries(rules).map(([slug, rule]) =>
          defineCollection({ slug, access: { create: () => rule }, fields: base.fields })
        )
      );
      for (const slug of Object.keys(rules)) {
        await expect(create(runtime, slug, { tenant: 'a' }), slug).rejects.toMatchObject({
          code: 'FORBIDDEN'
        });
        expect(await runtime.count({ collection: slug })).toBe(0);
      }
    });

    it('evaluates operators, groups and canonical dates like a query would', async () => {
      const rich = defineCollection({
        slug: 'rich',
        access: {
          create: () => ({
            and: [
              { tenant: { in: ['a', 'c'] } },
              { or: [{ due: { gte: new Date('2026-01-01') } }, { due: null }] }
            ]
          })
        },
        fields: { ...base.fields, due: defineField.date() }
      });
      const runtime = await start([rich]);
      await create(runtime, 'rich', { tenant: 'c' });
      await create(runtime, 'rich', { tenant: 'a', due: '2026-03-01' });
      await expect(
        create(runtime, 'rich', { tenant: 'a', due: '2025-03-01' })
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('compares a localized field as stored', async () => {
      const localized = defineCollection({
        slug: 'loc',
        locales: ['en', 'es'],
        ...base,
        fields: { tenant: defineField.text(), title: defineField.text({ localized: true }) }
      });
      const runtime = await start([localized]);
      const args = { collection: 'loc', locale: 'es', ...enforced(userA) };
      expect(await runtime.create({ ...args, data: { title: 'hola', tenant: 'a' } })).toMatchObject(
        { title: 'hola' }
      );
      await expect(
        runtime.create({ ...args, data: { title: 'hola', tenant: 'b' } })
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('isolates tenants on update too once the tenant field is write-once (the documented recipe)', async () => {
      const recipe = (tenant: ReturnType<typeof defineField.text>) =>
        defineCollection({
          slug: 'notes',
          access: {
            read: ({ user }) => (user ? { tenant: user.id } : false),
            create: ({ user }) => (user ? { tenant: user.id } : false),
            update: ({ user }) => (user ? { tenant: user.id } : false)
          },
          fields: { title: defineField.text(), tenant }
        });
      const writeOnce = defineField.text({
        access: { write: ({ operation }) => operation === 'create' }
      });
      const runtime = await start([recipe(writeOnce)]);
      const mine = await runtime.create({
        collection: 'notes',
        data: { title: 'mine', tenant: 'a' },
        ...enforced(userA)
      });
      const id = mine.id as string;
      const save = (data: Row, user: CmsUser) =>
        runtime.update({ collection: 'notes', id, data, ...enforced(user) });
      await expect(save({ tenant: 'b' }, userA)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(save({ title: 'theirs' }, userB)).rejects.toThrow();
      expect(await save({ title: 'edited' }, userA)).toMatchObject({
        title: 'edited',
        tenant: 'a'
      });
    });

    it('covers uploads, leaving no document and no object behind', async () => {
      const media = defineCollection({ slug: 'media', upload: true, ...base });
      const runtime = await start([media]);
      const { operations } = await import('./handlers.js');
      const upload = (tenant: string) =>
        operations.uploadFile(
          runtime,
          { collection: 'media', data: { tenant }, ...enforced(userA) },
          new File(['x'], 'x.txt', { type: 'text/plain' })
        );
      expect(await upload('a')).toMatchObject({ tenant: 'a' });
      const intents = await runtime.adapters.database.count('_forge_storage_intents');
      await expect(upload('b')).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(await runtime.count({ collection: 'media' })).toBe(1);
      expect(await runtime.adapters.database.count('_forge_storage_intents')).toBe(intents);
    });
  });

  // --- HTTP ---------------------------------------------------------------------------------------

  it('enforces all three over HTTP', async () => {
    const own = ({ user }: { user: CmsUser | null }) => (user ? { tenant: user.id } : false);
    const collection = defineCollection({
      slug: 'docs',
      drafts: true,
      versions: true,
      access: { read: () => true, create: own, update: own },
      fields: {
        tenant: defineField.text(),
        meta: defineField.group({
          fields: {
            open: defineField.text(),
            secret: defineField.text({ access: { read: ['admin'], write: ['admin'] } })
          }
        })
      }
    });
    const auth = new InMemoryAuthAdapter();
    for (const user of [userA, userB]) {
      auth.registerSession(user.id, { user: { id: user.id, role: 'editor' } });
    }
    const runtime = new ForgeCmsRuntime({
      collections: [collection],
      adapters: {
        database: createDatabase(),
        auth,
        storage: new InMemoryStorageAdapter()
      }
    });
    runtime.init();
    await runtime.syncSchema();
    const router = createForgeRouter({ getRuntime: () => runtime, routes: { versions: true } });
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
      const response = await router({
        env: {},
        request: new Request(`http://cms.test/api/v1/${path}`, {
          method,
          headers: {
            'content-type': 'application/json',
            ...(token !== undefined && { authorization: `Bearer ${token}` })
          },
          ...(body !== undefined && { body: JSON.stringify(body) })
        })
      });
      return { status: response.status, body: (await response.json()) as { data: never } };
    };

    expect((await call('POST', 'docs', 'a', { tenant: 'b' })).status).toBe(403);
    expect((await call('POST', 'docs', 'a', { meta: { secret: 'x' }, tenant: 'a' })).status).toBe(
      403
    );
    const doc = await runtime.create({
      collection: 'docs',
      data: { tenant: 'a', meta: { open: 'PRIVATE DRAFT', secret: 'S3CRET' } }
    });
    const path = `docs/${String(doc.id)}`;
    const published = await call('PUT', path, 'a', {
      _status: 'published',
      meta: { open: 'PUBLIC FINAL' }
    });
    expect(published.status).toBe(200);
    for (const [url, token] of [
      [path, undefined],
      [`${path}/versions`, undefined],
      [`${path}/versions`, 'b']
    ] as const) {
      const text = JSON.stringify((await call('GET', url, token)).body);
      expect(text).toContain('PUBLIC FINAL');
      expect(text).not.toMatch(/PRIVATE DRAFT|S3CRET/);
    }
    const own_ = JSON.stringify((await call('GET', `${path}/versions`, 'a')).body);
    expect(own_).toContain('PRIVATE DRAFT');
    expect(own_).not.toContain('S3CRET');
    // A property name every object inherits is an unknown field, not a crash.
    for (const key of ['constructor', 'toString', '__proto__']) {
      const raw = `{"tenant":"a","${key}":1}`;
      const response = await router({
        env: {},
        request: new Request('http://cms.test/api/v1/docs', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer a' },
          body: raw
        })
      });
      expect(response.status, key).toBe(400);
    }
  });
});
