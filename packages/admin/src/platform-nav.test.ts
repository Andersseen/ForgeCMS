import { describe, expect, it } from 'vitest';
import { ADMIN_MESSAGES } from './admin-i18n.js';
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
    expect(links(adminNavFor('/admin', undefined, none))).toEqual([
      '/admin/collections',
      '/admin/users'
    ]);
    const all = mountedAdminDestinations({
      children: [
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

  it('platform nav and automatic nav agree for default paths', () => {
    expect(forgeAdminPlatformNav({ media: true, apiKeys: true, settings: true })).toEqual(
      adminNavFor('/admin', undefined, { media: true, apiKeys: true, settings: true })
    );
  });
});
