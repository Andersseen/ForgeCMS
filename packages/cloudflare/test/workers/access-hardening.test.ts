import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { InMemoryAuthAdapter } from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';
import type { CmsUser } from '@forge-cms/core';
import { ForgeCmsRuntime, createForgeRouter } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { D1DatabaseAdapter } from '../../src/d1.adapter.js';

// Spec 120 on workerd's local D1: the same audit reproductions `@forge-cms/runtime` runs on InMemory and
// libSQL. Local D1 is an emulator of the hosted service, not the hosted service.
describe('access hardening — real local D1 binding', () => {
  const own = ({ user }: { user: CmsUser | null }) => (user ? { tenant: user.id } : false);
  const docs = defineCollection({
    slug: 'hardening_docs',
    locales: ['en', 'es'],
    drafts: true,
    versions: true,
    access: { read: () => true, create: own, update: own },
    hooks: {
      beforeChange: [
        ({ data }) =>
          (JSON.stringify(data['title']) ?? '').includes('moved') ? { ...data, tenant: 'b' } : data
      ]
    },
    fields: {
      tenant: defineField.text(),
      title: defineField.text({ localized: true }),
      meta: defineField.group({
        fields: {
          open: defineField.text(),
          secret: defineField.text({ access: { read: ['admin'], write: ['admin'] } })
        }
      })
    }
  });

  it('enforces nested fields, version visibility, create constraints and query validation', async () => {
    const database = new D1DatabaseAdapter();
    database.init(env);
    const auth = new InMemoryAuthAdapter();
    for (const id of ['a', 'b']) auth.registerSession(id, { user: { id, role: 'editor' } });
    const runtime = new ForgeCmsRuntime({
      collections: [docs],
      adapters: { database, auth, storage: new InMemoryStorageAdapter() },
      env
    });
    runtime.init();
    await runtime.syncSchema();
    const router = createForgeRouter({ getRuntime: () => runtime, routes: { versions: true } });
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
      const response = await router({
        env,
        request: new Request(`http://cms.test/api/v1/${path}`, {
          method,
          headers: {
            'content-type': 'application/json',
            ...(token !== undefined && { authorization: `Bearer ${token}` })
          },
          ...(body !== undefined && { body: JSON.stringify(body) })
        })
      });
      return { status: response.status, text: await response.text() };
    };

    // F03: the caller's data, then the hook's result, are both held to the constraint.
    expect((await call('POST', 'hardening_docs', 'a', { tenant: 'b' })).status).toBe(403);
    expect(
      (await call('POST', 'hardening_docs', 'a', { tenant: 'a', title: { en: 'moved' } })).status
    ).toBe(403);
    expect(await runtime.count({ collection: 'hardening_docs' })).toBe(0);
    expect(
      (await call('POST', 'hardening_docs', 'a', { tenant: 'a', title: { en: 'mine' } })).status
    ).toBe(201);

    const doc = await runtime.create({
      collection: 'hardening_docs',
      locale: 'es',
      data: {
        tenant: 'a',
        title: '100% done',
        meta: { open: 'PRIVATE DRAFT', secret: 'S3CRET' }
      }
    });
    const path = `hardening_docs/${String(doc.id)}`;

    // F01: refused on write, kept on a partial edit, never returned.
    expect((await call('PUT', path, 'a', { meta: { secret: 'x' } })).status).toBe(403);
    const edit = { _status: 'published', meta: { open: 'PUBLIC FINAL' } };
    expect((await call('PUT', path, 'a', edit)).status).toBe(200);
    expect(await runtime.findByID({ collection: 'hardening_docs', id: doc.id as string })).toEqual(
      expect.objectContaining({ meta: { open: 'PUBLIC FINAL', secret: 'S3CRET' } })
    );

    // F02
    for (const [url, token] of [
      [path, undefined],
      [`${path}/versions`, undefined],
      [`${path}/versions`, 'b']
    ] as const) {
      const { text } = await call('GET', url, token);
      expect(text).toContain('PUBLIC FINAL');
      expect(text).not.toMatch(/PRIVATE DRAFT|S3CRET/);
    }
    const history = (await call('GET', `${path}/versions`, 'a')).text;
    expect(history).toContain('PRIVATE DRAFT');
    expect(history).not.toContain('S3CRET');

    // F05–F08
    const query = (where: string) =>
      call('GET', `hardening_docs?where=${encodeURIComponent(where)}`, 'a');
    for (const where of [
      '{"tenant":{"in":"a"}}',
      '{"tenant":{"regex":"a"}}',
      '{"constructor":"a"}',
      '{"__proto__":{"eq":"a"}}'
    ]) {
      expect((await query(where)).status, where).toBe(400);
    }
    const matched = await query('{"title":{"contains":"0% D"}}');
    expect(matched.status).toBe(200);
    expect(matched.text).toContain(String(doc.id));
    expect((await query('{"title":{"contains":"0_"}}')).text).not.toContain(String(doc.id));
  });
});
