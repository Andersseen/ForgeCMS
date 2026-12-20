// @vitest-environment jsdom
/**
 * Spec 118: a selected relation can be opened — in a new tab, at the admin's real mount path — and a
 * target the lookup did not return is labelled as unavailable rather than guessed at.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { CollectionMeta } from '@forge-cms/angular';
import { ForgeRelationPickerComponent } from './relation-picker.component.js';
import * as h from './reliability.test-helpers.js';

const USERS: CollectionMeta = {
  slug: 'users',
  name: 'Users',
  description: '',
  fieldDefinitions: [{ name: 'name', kind: 'text', label: 'Name', required: true }]
};
const JO = { id: 'user-jo-000000001', name: 'Jo' };
const ANA = { id: 'user-ana-00000002', name: 'Ana' };

let ctx: h.Harness;
beforeAll(() => h.stubLayout());
beforeEach(() => {
  ctx = h.configureHarness();
});
afterEach(() => TestBed.resetTestingModule());

async function open(
  options: {
    url?: string;
    many?: boolean;
    value?: unknown;
    collections?: CollectionMeta[];
    documents?: unknown;
  } = {}
): Promise<ComponentFixture<ForgeRelationPickerComponent>> {
  TestBed.overrideProvider(Router, {
    useValue: { navigate: vi.fn(), url: options.url ?? '/admin/collections/posts/p1' }
  });
  const fixture = TestBed.createComponent(ForgeRelationPickerComponent);
  fixture.componentRef.setInput('collection', 'users');
  fixture.componentRef.setInput('inputId', 'author');
  fixture.componentRef.setInput('label', 'Author');
  fixture.componentRef.setInput('many', options.many ?? false);
  fixture.componentRef.setInput('value', options.value);
  await h.settle();
  await h.answer(ctx.transport, '/collections', { data: options.collections ?? [USERS] });
  if (options.documents !== undefined) {
    await h.answer(ctx.transport, '/users?', options.documents);
  }
  return fixture;
}

const links = (f: ComponentFixture<unknown>) => h.qa<HTMLAnchorElement>(f, '[data-forge-open]');

describe('relation navigation', () => {
  it('opens a single relation in a new tab with an accessible name', async () => {
    const f = await open({
      value: JO.id,
      documents: h.listPage('users', [JO])
    });
    const [link] = links(f);
    expect(link?.getAttribute('href')).toBe(`/admin/collections/users/${JO.id}`);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toContain('noopener');
    expect(link?.getAttribute('aria-label')).toBe('Open Jo (Author) in a new tab');
  });

  it('honours a custom admin mount path, never a hardcoded /admin', async () => {
    const f = await open({
      url: '/studio/cms/collections/posts/new',
      value: [JO.id, ANA.id],
      many: true,
      documents: h.listPage('users', [JO, ANA])
    });
    expect(links(f).map((a) => a.getAttribute('href'))).toEqual([
      `/studio/cms/collections/users/${JO.id}`,
      `/studio/cms/collections/users/${ANA.id}`
    ]);
  });

  it('batches label resolution into one request for several relations', async () => {
    await open({
      value: [JO.id, ANA.id],
      many: true,
      documents: h.listPage('users', [JO, ANA])
    });
    expect(ctx.transport.to('/users?')).toHaveLength(1);
    expect(ctx.transport.to('/collections')).toHaveLength(1);
  });

  it('offers no link when the host does not mount the content routes', async () => {
    const f = await open({
      url: '/somewhere/else',
      value: JO.id,
      documents: h.listPage('users', [JO])
    });
    expect(links(f)).toHaveLength(0);
    expect(h.text(f)).toContain('Jo');
  });

  it('offers no link when the user cannot see the target collection', async () => {
    const f = await open({ value: JO.id, collections: [], documents: h.listPage('users', [JO]) });
    expect(links(f)).toHaveLength(0);
  });

  it('labels a target the server did not return as unavailable, without a link or a guess', async () => {
    const f = await open({
      value: [JO.id, ANA.id],
      many: true,
      documents: h.listPage('users', [JO])
    });
    expect(links(f)).toHaveLength(1);
    expect(h.text(f)).toContain('Unavailable document');
    expect(h.text(f)).not.toContain(ANA.id.slice(0, 8));
  });

  it('does not mark anything unavailable when the lookup itself failed', async () => {
    const f = await open({ value: JO.id });
    ctx.transport.last('/users?').fail();
    await h.settle();
    expect(h.text(f)).not.toContain('Unavailable document');
  });

  it('keeps the Open link and the remove button in keyboard order, both reachable', async () => {
    const f = await open({ value: JO.id, documents: h.listPage('users', [JO]) });
    const chip = h.q(f, 'li') as HTMLElement;
    const tabbable = Array.from(chip.querySelectorAll('a[href], button')).map((e) => e.tagName);
    expect(tabbable).toEqual(['A', 'BUTTON']);
  });
});
