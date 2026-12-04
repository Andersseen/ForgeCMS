import { describe, expect, it } from 'vitest';

import { collections } from '../src/app/cms/collections';
import { world } from './world';

const setup = () => world(collections);

describe('editorial lifecycle through ForgeCMS access rules', () => {
  it('editor: create draft → edit → preview → publish → public read → unpublish', async () => {
    const { service, editors } = await setup();
    const ana = editors.ana;
    const created = await service.createDraft({ title: 'My story', text: 'One.\n\nTwo.' }, ana);
    expect(created.kind).toBe('saved');
    if (created.kind !== 'saved') return;
    expect(created.post.status).toBe('draft');
    expect(created.post.paragraphs).toEqual(['One.', 'Two.']);
    expect(created.post.slug).toBe('my-story');

    // Draft: owner reads it, anonymous and another editor do not.
    expect(await service.readBySlug('my-story', ana)).not.toBeNull();
    expect(await service.readBySlug('my-story', null)).toBeNull();
    expect(await service.readBySlug('my-story', editors.ben)).toBeNull();

    const edited = await service.updatePost(
      created.post.id,
      { title: 'My story v2', summary: 'S', revision: created.post.updatedAt },
      ana
    );
    expect(edited.kind).toBe('saved');
    if (edited.kind === 'saved') {
      expect(edited.post.title).toBe('My story v2');
      expect(edited.post.status).toBe('draft');
    }

    expect((await service.changeStatus(created.post.id, 'published', ana)).kind).toBe('changed');
    expect((await service.readBySlug('my-story', null))?.title).toBe('My story v2');

    // Updating a PUBLISHED post keeps it published and visible.
    const current = await service.readById(created.post.id, ana);
    const live = await service.updatePost(
      created.post.id,
      { summary: 'Live edit', revision: current!.updatedAt },
      ana
    );
    expect(live.kind).toBe('saved');
    expect((await service.readBySlug('my-story', null))?.summary).toBe('Live edit');

    expect((await service.changeStatus(created.post.id, 'draft', ana)).kind).toBe('changed');
    expect(await service.readBySlug('my-story', null)).toBeNull();
  });

  it('author and status cannot be forged through the input', async () => {
    const { service, editors } = await setup();
    const created = await service.createDraft(
      { title: 'Forge', author: editors.ben.id, _status: 'published' } as never,
      editors.ana
    );
    expect(created.kind).toBe('saved');
    if (created.kind !== 'saved') return;
    expect(created.post.status).toBe('draft');
    expect(created.post.byline).toBe('Ana Ortega');
    expect(await service.readBySlug('forge', null)).toBeNull();
  });

  it('viewers and anonymous cannot create, edit or delete', async () => {
    const { service, editors, ids } = await setup();
    const id = ids['welcome-to-the-desk'] ?? '';
    expect((await service.createDraft({ title: 'x' }, null)).kind).toBe('unauthenticated');
    expect((await service.createDraft({ title: 'x' }, editors.vic)).kind).toBe('forbidden');
    expect((await service.updatePost(id, { title: 'hacked' }, null)).kind).toBe('unauthenticated');
    expect((await service.updatePost(id, { title: 'hacked' }, editors.vic)).kind).toBe('forbidden');
    expect((await service.deletePost(id, null)).kind).toBe('unauthenticated');
    expect((await service.deletePost(id, editors.vic)).kind).toBe('forbidden');
    expect((await service.readBySlug('welcome-to-the-desk', null))?.title).toBe(
      'Welcome to the desk'
    );
  });

  it('an editor cannot edit or delete another editor’s post, and cannot learn a private draft exists', async () => {
    const { service, editors, ids } = await setup();
    const anaDraft = ids['ana-draft-investigation'] ?? '';
    const anaPublished = ids['welcome-to-the-desk'] ?? '';
    expect((await service.updatePost(anaDraft, { title: 'x' }, editors.ben)).kind).toBe(
      'not-found'
    );
    expect((await service.deletePost(anaDraft, editors.ben)).kind).toBe('not-found');
    // Visible but not theirs: the update rule refuses (not-found/forbidden, never a write).
    expect(['not-found', 'forbidden']).toContain(
      (await service.updatePost(anaPublished, { title: 'x' }, editors.ben)).kind
    );
    expect((await service.deletePost(anaPublished, editors.ben)).kind).toBe('forbidden');
    expect(await service.readForEdit(anaPublished, editors.ben)).toBeNull();
    expect((await service.readBySlug('welcome-to-the-desk', null))?.title).toBe(
      'Welcome to the desk'
    );
  });

  it('only admins delete (ForgeCMS delete rule); the post then disappears for everyone', async () => {
    const { service, editors, ids } = await setup();
    const id = ids['ben-draft-column'] ?? '';
    expect((await service.deletePost(id, editors.ben)).kind).toBe('forbidden');
    expect((await service.deletePost(id, editors.ada)).kind).toBe('deleted');
    expect(await service.readById(id, editors.ada)).toBeNull();
    expect((await service.deletePost(id, editors.ada)).kind).toBe('not-found');
  });

  it('the workspace lists only what the caller may read, with search and status filters', async () => {
    const { service, editors } = await setup();
    const slugs = async (e: typeof editors.ana | null, q = {}) =>
      (await service.listWorkspace(e, q)).posts.map((p) => p.slug).sort();
    expect(await slugs(null)).toEqual([]);
    const ana = await slugs(editors.ana);
    expect(ana).toContain('ana-draft-investigation');
    expect(ana).not.toContain('ben-draft-column');
    const ada = await slugs(editors.ada);
    expect(ada).toContain('ben-draft-column');
    expect(await slugs(editors.ana, { status: 'published' })).not.toContain(
      'ana-draft-investigation'
    );
    expect(await slugs(editors.ana, { q: 'unfinished' })).toEqual(['ana-draft-investigation']);
    const viewer = await slugs(editors.vic);
    expect(viewer.some((s) => s.includes('draft'))).toBe(false);
  });

  it('validates input: required title, bounded lengths, slug shape; nothing is written on failure', async () => {
    const { service, editors } = await setup();
    const before = (await service.listWorkspace(editors.ada)).total;
    const empty = await service.createDraft({ title: '  ' }, editors.ana);
    expect(empty).toMatchObject({ kind: 'invalid', errors: { title: expect.any(String) } });
    expect(await service.createDraft({ title: 'x'.repeat(201) }, editors.ana)).toMatchObject({
      kind: 'invalid'
    });
    expect(
      await service.createDraft({ title: 'ok', slug: 'Bad Slug!' }, editors.ana)
    ).toMatchObject({ kind: 'invalid' });
    expect(await service.createDraft({ title: 5 as never }, editors.ana)).toMatchObject({
      kind: 'invalid'
    });
    expect((await service.listWorkspace(editors.ada)).total).toBe(before);
  });

  it('a duplicate slug is reported as a safe field error, not an exception', async () => {
    const { service, editors } = await setup();
    const result = await service.createDraft(
      { title: 'Dup', slug: 'welcome-to-the-desk' },
      editors.ana
    );
    expect(result.kind).toBe('duplicate');
  });
});
