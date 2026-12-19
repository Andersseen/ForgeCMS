// @vitest-environment jsdom
/**
 * Spec 117: the rendered collection workspace — URL-addressable list state, server-side filters,
 * saved views, column choice and bounded, honest bulk publish/unpublish.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { convertToParamMap } from '@angular/router';
import type { CollectionMeta } from '@forge-cms/angular';
import { ForgeCollectionWorkspaceComponent } from './collection-workspace.component.js';
import * as h from './reliability.test-helpers.js';

let ctx: h.Harness;
beforeEach(() => {
  ctx = h.configureHarness();
  localStorage.clear();
});
afterEach(() => TestBed.resetTestingModule());

const ITEMS: CollectionMeta = {
  slug: 'posts',
  name: 'Posts',
  description: '',
  drafts: true,
  useAsTitle: 'title',
  fieldDefinitions: [
    { name: 'title', kind: 'text', label: 'Title', required: true },
    { name: 'price', kind: 'number', label: 'Price', required: false },
    { name: 'tier', kind: 'select', label: 'Tier', required: false, options: ['basic', 'pro'] },
    { name: 'body', kind: 'richtext', label: 'Body', required: false }
  ]
};

const DOCS = [
  { id: 'd1', title: 'One', _status: 'draft', updated_at: 't1' },
  { id: 'd2', title: 'Two', _status: 'draft', updated_at: 't2' },
  { id: 'd3', title: 'Three', _status: 'published', updated_at: 't3' }
];

async function open(
  query: Record<string, string | string[]> = {}
): Promise<ComponentFixture<ForgeCollectionWorkspaceComponent>> {
  await h.signIn(ctx.transport, { id: 'editor-1', role: 'editor' });
  ctx.routeParams.next(convertToParamMap({ collection: 'posts' }));
  ctx.queryParams.next(convertToParamMap(query));
  const fixture = TestBed.createComponent(ForgeCollectionWorkspaceComponent);
  await h.settle();
  await h.answer(ctx.transport, '/collections', { data: [ITEMS] });
  return fixture;
}

const listUrl = (): URL => new URL(ctx.transport.last('/posts?').url, 'http://x');
const whereOf = (): unknown => JSON.parse(listUrl().searchParams.get('where') ?? 'null');

async function answerList(): Promise<void> {
  await h.answer(ctx.transport, '/posts?', h.listPage('posts', DOCS));
}

function button(fixture: ComponentFixture<unknown>, label: string | RegExp): HTMLButtonElement {
  const found = h
    .qa<HTMLButtonElement>(fixture, 'button')
    .find((el) =>
      typeof label === 'string'
        ? (el.textContent ?? '').trim() === label
        : label.test((el.textContent ?? '').trim())
    );
  if (found === undefined) throw new Error(`no button ${String(label)}`);
  return found;
}

async function click(el: HTMLElement): Promise<void> {
  el.click();
  await h.settle();
}

describe('URL-addressable list state', () => {
  it('a deep link restores search, filters, status and sort — all applied server-side', async () => {
    await open({
      q: 'one',
      status: 'draft',
      sort: '-price',
      f: ['price:gte:10', 'tier:eq:pro']
    });
    const url = listUrl();
    expect(url.searchParams.get('status')).toBe('draft');
    expect(url.searchParams.get('sort')).toBe('price');
    expect(url.searchParams.get('order')).toBe('desc');
    expect(whereOf()).toEqual({
      and: [{ title: { contains: 'one' } }, { price: { gte: 10 } }, { tier: { eq: 'pro' } }]
    });
  });

  it('hostile or unknown URL values never reach the query', async () => {
    await open({
      status: 'bogus',
      sort: '-passwordHash',
      f: ['passwordHash:eq:x', 'price:gt:abc', 'price:ne:1', 'body:contains:x']
    });
    const url = listUrl();
    expect(url.searchParams.get('where')).toBeNull();
    expect(url.searchParams.get('sort')).toBeNull();
    expect(url.searchParams.get('status')).toBe('all');
  });

  it('waits for the collection schema: no list request before it can be built correctly', async () => {
    await h.signIn(ctx.transport, { id: 'editor-1', role: 'editor' });
    ctx.routeParams.next(convertToParamMap({ collection: 'posts' }));
    TestBed.createComponent(ForgeCollectionWorkspaceComponent);
    await h.settle();
    expect(ctx.transport.to('/posts?')).toHaveLength(0);
  });

  it('adding a filter navigates (URL is the source of truth) and resets to page 1', async () => {
    const fixture = await open({ page: '3' });
    await answerList();
    await click(button(fixture, 'Filters'));
    const selects = h.qa<HTMLSelectElement>(fixture, '#forge-filters-panel select');
    selects[0]!.value = 'price';
    selects[0]!.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
    const input = h.q<HTMLInputElement>(fixture, '#forge-filters-panel input')!;
    await h.typeInto(input, '25');
    await click(button(fixture, 'Add filter'));

    const call = ctx.navigate.mock.calls.at(-1)!;
    expect((call[1] as { queryParams: Record<string, unknown> }).queryParams).toMatchObject({
      f: ['price:eq:25'],
      page: null
    });
    expect(whereOf()).toEqual({ and: [{ price: { eq: 25 } }] });
    expect(h.text(fixture)).toContain('Price is 25');
  });

  it('a state change carries search text that is typed but not yet pushed to the URL', async () => {
    const fixture = await open();
    await answerList();
    const c = fixture.componentInstance as unknown as {
      onSearchInput(term: string): void;
      onStatusChange(next: 'draft'): void;
    };
    c.onSearchInput('Reliable'); // the debounce has not fired yet
    c.onStatusChange('draft');
    const call = ctx.navigate.mock.calls.at(-1)!;
    expect((call[1] as { queryParams: Record<string, unknown> }).queryParams).toMatchObject({
      q: 'Reliable',
      status: 'draft'
    });
  });

  it('rejects an invalid filter value with an announced error and sends nothing', async () => {
    const fixture = await open();
    await answerList();
    const before = ctx.transport.to('/posts?').length;
    await click(button(fixture, 'Filters'));
    const selects = h.qa<HTMLSelectElement>(fixture, '#forge-filters-panel select');
    selects[0]!.value = 'price';
    selects[0]!.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
    await click(button(fixture, 'Add filter'));
    expect(h.q(fixture, '#forge-filter-error')?.getAttribute('role')).toBe('alert');
    expect(ctx.transport.to('/posts?')).toHaveLength(before);
  });

  it('only offers filters the schema and backend support (no rich text, no ne)', async () => {
    const fixture = await open();
    await answerList();
    await click(button(fixture, 'Filters'));
    const fieldOptions = h
      .qa<HTMLOptionElement>(fixture, '#forge-filters-panel label:first-of-type option')
      .map((o) => (o.textContent ?? '').trim());
    expect(fieldOptions).toEqual(['Title', 'Price', 'Tier']);
    expect(h.text(fixture)).not.toMatch(/not equal/i);
  });

  it('a filter that matches nothing says so instead of showing an empty collection', async () => {
    const fixture = await open({ f: 'price:gt:1000' });
    await h.answer(ctx.transport, '/posts?', h.listPage('posts', []));
    expect(h.text(fixture)).toContain('No documents match these filters.');
  });
});

describe('saved views (browser-local)', () => {
  it('saves, applies, renames and deletes a view; stores only list configuration', async () => {
    const fixture = await open({ status: 'draft', f: 'price:gt:5' });
    await answerList();
    await click(button(fixture, 'Views'));
    expect(h.text(fixture)).toContain('saved in this browser only');
    const name = h.qa<HTMLInputElement>(fixture, '#forge-views-panel form input')[0]!;
    await h.typeInto(name, 'Drafts over 5');
    h.q<HTMLFormElement>(fixture, '#forge-views-panel form')!.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );
    await h.settle();

    const key = Object.keys(localStorage).find((k) => k.includes(':editor-1:posts'))!;
    const stored = JSON.parse(localStorage.getItem(key)!);
    expect(stored.v).toBe(1);
    expect(stored.views[0]).toMatchObject({
      name: 'Drafts over 5',
      status: 'draft',
      filters: [{ field: 'price', op: 'gt', value: '5' }]
    });
    expect(JSON.stringify(stored)).not.toContain('Two'); // no document content

    // Restore defaults then apply the saved view: the URL is rebuilt from it.
    await click(button(fixture, 'Restore default view'));
    expect(
      (ctx.navigate.mock.calls.at(-1)![1] as { queryParams: Record<string, unknown> }).queryParams
    ).toMatchObject({ status: null, f: null });
    await click(button(fixture, /^Views$/));
    const apply = h
      .qa<HTMLButtonElement>(fixture, '#forge-views-panel button')
      .find((b) => b.getAttribute('aria-label') === 'Apply view Drafts over 5')!;
    await click(apply);
    expect(
      (ctx.navigate.mock.calls.at(-1)![1] as { queryParams: Record<string, unknown> }).queryParams
    ).toMatchObject({ status: 'draft', f: ['price:gt:5'] });
  });

  it('survives corrupted storage', async () => {
    localStorage.setItem('forge-cms:views:v1:editor-1:posts', '{not json');
    const fixture = await open();
    await answerList();
    await click(button(fixture, 'Views'));
    expect(h.text(fixture)).toContain('No saved views yet.');
  });

  it('is namespaced per user', async () => {
    localStorage.setItem(
      'forge-cms:views:v1:someone-else:posts',
      JSON.stringify({
        v: 1,
        columns: null,
        views: [{ id: 'x', name: 'Not mine', search: '', status: 'all', sort: null, filters: [] }]
      })
    );
    const fixture = await open();
    await answerList();
    await click(button(fixture, 'Views'));
    expect(h.text(fixture)).not.toContain('Not mine');
  });
});

describe('columns', () => {
  it('keeps the default table, then the editor can choose columns locally', async () => {
    const fixture = await open();
    await answerList();
    const headers = (): string[] =>
      h.qa(fixture, 'thead th, [role="columnheader"]').map((e) => (e.textContent ?? '').trim());
    expect(headers().join('|')).toContain('Price');
    await click(button(fixture, 'Columns'));
    const boxes = h.qa<HTMLInputElement>(fixture, '#forge-columns-panel input[type="checkbox"]');
    expect(boxes).toHaveLength(3); // Price, Tier, Body — the title is the row header
    boxes[1]!.checked = false; // Tier
    boxes[1]!.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
    expect(headers().join('|')).not.toContain('Tier');
    const key = Object.keys(localStorage).find((k) => k.includes(':editor-1:posts'))!;
    expect(JSON.parse(localStorage.getItem(key)!).columns).toEqual(['price', 'body']);
  });
});

describe('bulk publish / unpublish', () => {
  const rowBoxes = (fixture: ComponentFixture<unknown>): HTMLInputElement[] =>
    h
      .qa<HTMLInputElement>(fixture, 'input[type="checkbox"]')
      .filter((el) => /^Select (One|Two|Three)$/.test(el.getAttribute('aria-label') ?? ''));
  async function check(el: HTMLInputElement): Promise<void> {
    el.checked = true;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await h.settle();
  }
  const puts = () => ctx.transport.calls.filter((c) => c.request.method === 'PUT');

  it('acts only on selected rows, confirms first, and reports partial failure honestly', async () => {
    const fixture = await open();
    await answerList();
    const boxes = rowBoxes(fixture);
    await check(boxes[0]!);
    await check(boxes[1]!);
    expect(h.text(fixture)).toContain('2 documents selected');

    await click(button(fixture, 'Publish selected'));
    expect(puts()).toHaveLength(0); // nothing before confirmation
    expect(h.text(fixture)).toContain('Each document is changed on its own');
    const confirm = h
      .qa<HTMLButtonElement>(fixture, '[role="dialog"] button')
      .find((b) => /Publish selected/.test(b.textContent ?? ''))!;
    await click(confirm);

    expect(
      puts()
        .map((c) => c.url)
        .sort()
    ).toEqual([expect.stringContaining('/posts/d1'), expect.stringContaining('/posts/d2')]);
    expect(
      puts().every((c) => c.request.headers?.['forge-expected-updated-at'] !== undefined)
    ).toBe(true);
    puts()
      .find((c) => c.url.includes('/d1'))!
      .resolve({ data: { id: 'd1', _status: 'published' } });
    puts()
      .find((c) => c.url.includes('/d2'))!
      .resolve({ error: { code: 'CONCURRENT_MODIFICATION', message: 'changed' } }, 409);
    await h.settle();

    expect(h.text(fixture)).toContain(
      '1 changed, 1 left unchanged because they were edited after the list loaded.'
    );
    expect(h.text(fixture)).toContain('Two');
    // The list was refreshed and only the unfinished document stays selected.
    expect(h.text(fixture)).toContain('1 document selected');
    // d3 (never selected) was never touched.
    expect(puts().some((c) => c.url.includes('/d3'))).toBe(false);
  });

  it('skips documents already in the target status and never sends an empty run', async () => {
    const fixture = await open();
    await answerList();
    await check(rowBoxes(fixture)[2]!); // already published
    await click(button(fixture, 'Publish selected'));
    expect(h.text(fixture)).toContain('Nothing to change');
    expect(h.q(fixture, '[role="dialog"]')).toBeNull();
    expect(puts()).toHaveLength(0);
  });

  it('a filter change clears the selection instead of carrying it across', async () => {
    const fixture = await open();
    await answerList();
    await check(rowBoxes(fixture)[0]!);
    expect(h.text(fixture)).toContain('1 document selected');
    ctx.queryParams.next(convertToParamMap({ f: 'price:gt:1' }));
    await h.settle();
    expect(h.text(fixture)).not.toContain('document selected');
  });

  it('select-all covers only the visible page and can be cleared', async () => {
    const fixture = await open();
    await answerList();
    const all = h
      .qa<HTMLInputElement>(fixture, 'input[type="checkbox"]')
      .find((el) => el.getAttribute('aria-label') === 'Select all rows on this page')!;
    await check(all);
    expect(h.text(fixture)).toContain('3 documents selected');
    await click(button(fixture, 'Clear selection'));
    expect(h.text(fixture)).not.toContain('documents selected');
  });

  it('a read-only viewer gets no selection controls', async () => {
    await h.signIn(ctx.transport, { id: 'viewer-1', role: 'viewer' });
    ctx.routeParams.next(convertToParamMap({ collection: 'posts' }));
    const fixture = TestBed.createComponent(ForgeCollectionWorkspaceComponent);
    await h.settle();
    await h.answer(ctx.transport, '/collections', { data: [ITEMS] });
    await answerList();
    expect(rowBoxes(fixture)).toHaveLength(0);
  });
});

describe('popover keyboard behaviour', () => {
  it('Escape closes Filters, Views and Columns from the trigger and keeps focus there', async () => {
    const fixture = await open();
    await answerList();
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    for (const [label, panel] of [
      ['Filters', '#forge-filters-panel'],
      ['Views', '#forge-views-panel'],
      ['Columns', '#forge-columns-panel']
    ] as const) {
      const trigger = button(fixture, new RegExp(`^${label}`));
      await click(trigger);
      expect(h.q(fixture, panel)).not.toBeNull();
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await h.settle();
      expect(h.q(fixture, panel)).toBeNull();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(trigger);
    }
  });
});
