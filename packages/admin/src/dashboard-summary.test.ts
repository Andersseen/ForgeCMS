import { describe, expect, it } from 'vitest';
import type { CmsApiService, CollectionMeta } from '@forge-cms/angular';
import { loadDashboardSummary } from './dashboard-summary.js';
import { mountedAdminDestinations } from './mounted-routes.js';
import { adminNavFor } from './config.js';

const meta = (slug: string, drafts: boolean): CollectionMeta => ({
  slug,
  name: slug,
  description: '',
  drafts,
  fieldDefinitions: []
});

/** A fake client whose totals come only from `meta.totalDocs`, keyed by slug + status. */
function fakeApi(totals: Record<string, number | Error>, calls: string[] = []): CmsApiService {
  return {
    async listDocuments(slug: string, query: { limit?: number; status?: string }) {
      calls.push(`${slug}:${query.status ?? 'all'}:${query.limit}`);
      const value = totals[`${slug}:${query.status ?? 'all'}`];
      if (value === undefined || value instanceof Error) throw value ?? new Error('missing');
      // docs is deliberately empty: a count must come from meta, never from docs.length.
      return { docs: [], meta: { totalDocs: value } };
    }
  } as unknown as CmsApiService;
}

describe('loadDashboardSummary', () => {
  it('counts from pagination metadata with limit 1, never from the page size', async () => {
    const calls: string[] = [];
    const summary = await loadDashboardSummary(
      fakeApi({ 'posts:published': 7, 'posts:draft': 3, 'pages:all': 12 }, calls),
      [meta('posts', true), meta('pages', false)]
    );
    expect(summary.totalDocuments).toBe(22);
    expect(summary.totalPublished).toBe(7);
    expect(summary.totalDrafts).toBe(3);
    expect(summary.hasDrafts).toBe(true);
    expect(summary.partial).toBe(false);
    expect(calls.sort()).toEqual(['pages:all:1', 'posts:draft:1', 'posts:published:1']);
  });

  it('does not invent published/draft figures for a collection without drafts', async () => {
    const summary = await loadDashboardSummary(fakeApi({ 'pages:all': 4 }), [meta('pages', false)]);
    expect(summary.hasDrafts).toBe(false);
    expect(summary.collections[0]).toMatchObject({ total: 4, published: null, drafts: null });
    expect(summary.totalPublished).toBeNull();
  });

  it('reports a failed count as unavailable, not zero, and withholds totals it cannot stand behind', async () => {
    const summary = await loadDashboardSummary(
      fakeApi({ 'posts:published': 7, 'posts:draft': new Error('403'), 'pages:all': 12 }),
      [meta('posts', true), meta('pages', false)]
    );
    expect(summary.partial).toBe(true);
    expect(summary.collections[0]).toMatchObject({ published: 7, drafts: null, total: null });
    expect(summary.collections[1]?.total).toBe(12);
    expect(summary.totalDocuments).toBeNull();
    expect(summary.totalPublished).toBeNull();
  });

  it('an empty collection list is a zero-collection summary, with no requests', async () => {
    const calls: string[] = [];
    const summary = await loadDashboardSummary(fakeApi({}, calls), []);
    expect(summary.collections).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('propagates an abort instead of reporting it as an unavailable count', async () => {
    const abort = new AbortController();
    const api = {
      async listDocuments() {
        abort.abort();
        throw new Error('aborted');
      }
    } as unknown as CmsApiService;
    await expect(loadDashboardSummary(api, [meta('a', false)], abort.signal)).rejects.toThrow();
  });
});

describe('capability-aware navigation', () => {
  it('detects only routes that are actually mounted, through path-less groups', () => {
    expect(mountedAdminDestinations({ children: [{ path: 'collections' }] })).toEqual({
      collections: true,
      users: false,
      dashboard: false,
      analytics: false
    });
    expect(
      mountedAdminDestinations({
        children: [{ path: '', children: [{ path: 'dashboard' }, { path: 'analytics' }] }]
      })
    ).toEqual({ collections: false, users: false, dashboard: true, analytics: true });
    expect(mountedAdminDestinations(null)).toEqual({ dashboard: false, analytics: false });
  });

  it('keeps the unchanged default when nothing optional is mounted', () => {
    expect(adminNavFor('/admin')).toEqual(adminNavFor('/admin', undefined, {}));
    const links = adminNavFor('/admin').flatMap((g) => g.items.map((i) => i.routerLink));
    expect(links).toEqual(['/admin/collections', '/admin/users']);
  });

  it('adds Dashboard and Analytics under the configured basePath, only when mounted', () => {
    const groups = adminNavFor('/studio', undefined, { dashboard: true, analytics: true });
    const links = groups.flatMap((g) => g.items.map((i) => i.routerLink));
    expect(links).toEqual([
      '/studio/dashboard',
      '/studio/collections',
      '/studio/analytics',
      '/studio/users'
    ]);
    // Users stays admin-only: hiding a link is presentation, the server still authorizes.
    expect(groups.flatMap((g) => g.items).find((i) => i.icon === 'users')?.adminOnly).toBe(true);
    // So is Analytics (spec 120): its endpoint answers administrators only.
    expect(groups.flatMap((g) => g.items).find((i) => i.icon === 'analytics')?.adminOnly).toBe(
      true
    );
  });
});
