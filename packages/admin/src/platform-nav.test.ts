import { describe, expect, it } from 'vitest';
import { ADMIN_MESSAGES } from './admin-i18n.js';
import type { Route } from '@angular/router';
import { adminNavFor } from './config.js';
import { mountedAdminDestinations } from './mounted-routes.js';
import { forgeAdminPlatformNav } from './platform-nav.js';

const links = (groups: ReturnType<typeof forgeAdminPlatformNav>) =>
  groups.flatMap((g) => g.items.map((i) => i.routerLink));

describe('forgeAdminPlatformNav (spec 116)', () => {
  it('is exactly the default navigation when nothing optional is mounted', () => {
    expect(links(forgeAdminPlatformNav())).toEqual(['/admin/collections', '/admin/users']);
  });

  it('adds only the destinations the host says it mounted', () => {
    expect(links(forgeAdminPlatformNav({ media: true }))).toContain('/admin/media');
    expect(links(forgeAdminPlatformNav({ media: true }))).not.toContain('/admin/api-keys');
    expect(links(forgeAdminPlatformNav({ apiKeys: true, settings: true }))).toEqual([
      '/admin/collections',
      '/admin/users',
      '/admin/api-keys',
      '/admin/settings'
    ]);
  });

  it('honours a custom mount and custom paths; API keys are admin-only', () => {
    const groups = forgeAdminPlatformNav({
      basePath: '/studio',
      media: { path: 'files' },
      apiKeys: true
    });
    expect(links(groups)).toContain('/studio/files');
    const keys = groups.flatMap((g) => g.items).find((i) => i.routerLink === '/studio/api-keys');
    expect(keys?.adminOnly).toBe(true);
  });

  it('localises labels from the admin messages', () => {
    const groups = forgeAdminPlatformNav({
      media: true,
      apiKeys: true,
      settings: true,
      messages: ADMIN_MESSAGES.es
    });
    const labels = groups.flatMap((g) => g.items.map((i) => i.label));
    expect(labels).toEqual(expect.arrayContaining(['Medios', 'Claves de API', 'Ajustes']));
  });
});

describe('automatic navigation (specs 115 + 116)', () => {
  it('shows media, API keys and settings only when their default routes are mounted', () => {
    const none = mountedAdminDestinations({ children: [{ path: 'collections' }] });
    expect(links(adminNavFor('/admin', undefined, none))).toEqual(['/admin/collections']);
    const all = mountedAdminDestinations({
      children: [
        { path: 'collections/:collection' },
        { path: 'users' },
        { path: 'media' },
        { path: 'api-keys' },
        { path: '', children: [{ path: 'settings' }] }
      ]
    });
    expect(links(adminNavFor('/admin', undefined, all))).toEqual([
      '/admin/collections',
      '/admin/users',
      '/admin/media',
      '/admin/api-keys',
      '/admin/settings'
    ]);
  });

  it('never links Collections or Users when their route is not mounted (spec 125)', () => {
    const nav = (children: Route[]) =>
      adminNavFor('/admin', undefined, mountedAdminDestinations({ children }));
    expect(links(nav([{ path: 'users' }]))).toEqual(['/admin/users']);
    expect(nav([{ path: 'media' }]).map((group) => group.items.length)).toEqual([1]);
    expect(nav([])).toEqual([]);
  });

  it('keeps both links when the route config cannot tell (spec 125)', () => {
    const both = ['/admin/collections', '/admin/users'];
    for (const route of [
      null,
      {},
      { children: [{ path: '', loadChildren: () => [] }] },
      { children: [{ path: '**' }] },
      { children: [{ path: ':page' }] }
    ]) {
      expect(links(adminNavFor('/admin', undefined, mountedAdminDestinations(route)))).toEqual(
        both
      );
    }
  });

  it('platform nav and automatic nav agree for default paths', () => {
    expect(forgeAdminPlatformNav({ media: true, apiKeys: true, settings: true })).toEqual(
      adminNavFor('/admin', undefined, { media: true, apiKeys: true, settings: true })
    );
  });
});
