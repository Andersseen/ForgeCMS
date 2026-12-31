import type { Routes } from '@angular/router';
import {
  type ForgeAdminConfig,
  ForgeAdminLayoutComponent,
  ForgeUsersWorkspaceComponent,
  forgeAdminAnalyticsRoutes,
  forgeAdminAuthRoutes,
  forgeAdminContentRoutes
} from '@forge-cms/admin';
import { forgeAuthGuard } from '@forge-cms/angular';

/**
 * Dashboard, media, API and settings are this app's own pages, so the nav lists them explicitly —
 * the package's default nav only offers destinations the package itself mounts (spec 087).
 */
const ADMIN_LOCALE = import.meta.env['VITE_FORGE_ADMIN_LOCALE'] as string | undefined;

const ADMIN_CONFIG: ForgeAdminConfig = {
  // Spec 114: the demo opts into the wide editor (long structured arrays); `VITE_FORGE_ADMIN_LOCALE=es`
  // starts the same admin in Spanish for the localisation journey.
  editor: { width: 'wide' },
  ...(ADMIN_LOCALE !== undefined && { locale: ADMIN_LOCALE }),
  nav: [
    {
      label: 'Content',
      items: [
        { label: 'Dashboard', routerLink: '/admin', icon: 'dashboard', exact: true },
        { label: 'Collections', routerLink: '/admin/collections', icon: 'collections' },
        { label: 'Media Library', routerLink: '/admin/media', icon: 'media' },
        {
          label: 'Analytics',
          routerLink: '/admin/analytics',
          icon: 'analytics',
          adminOnly: true
        }
      ]
    },
    {
      label: 'Users & Access',
      items: [
        { label: 'Users', routerLink: '/admin/users', icon: 'users', adminOnly: true },
        { label: 'API', routerLink: '/admin/api', icon: 'api' }
      ]
    },
    {
      label: 'System',
      items: [{ label: 'Settings', routerLink: '/admin/settings', icon: 'settings' }]
    }
  ]
};

/**
 * `admin/login` (public signup is opt-in server-side only — see `signup.post.ts` — so it isn't
 * mounted client-side here, per spec 054 §7) plus a guarded subtree for everything else. The layout
 * (header + sidebar) only wraps the guarded content, matching `forgeAuthGuard()`'s own doc comment: an
 * anonymous visitor never sees the shell flash before being redirected to sign in.
 */
export const ADMIN_ROUTES: Routes = [
  // Spec 112: "Sign in with a code" is on only for the e2e build (`VITE_FORGE_LOGIN_CODE=1`).
  ...forgeAdminAuthRoutes({
    signup: false,
    ...(ADMIN_LOCALE !== undefined && { locale: ADMIN_LOCALE }),
    loginCode: import.meta.env['VITE_FORGE_LOGIN_CODE'] === '1'
  }),
  {
    path: '',
    component: ForgeAdminLayoutComponent,
    data: { config: ADMIN_CONFIG },
    canActivate: [forgeAuthGuard()],
    children: [
      {
        path: '',
        pathMatch: 'full',
        // The reusable dashboard (spec 115): real, access-aware counts instead of the former
        // app-local page's synthetic metrics.
        loadComponent: () => import('@forge-cms/admin').then((m) => m.ForgeAdminDashboardComponent)
      },
      ...forgeAdminContentRoutes(),
      ...forgeAdminAnalyticsRoutes(),
      {
        path: 'media',
        loadComponent: () => import('./pages/admin/media/media.page').then((m) => m.MediaPage)
      },
      {
        path: 'users',
        component: ForgeUsersWorkspaceComponent,
        canActivate: [forgeAuthGuard({ roles: ['admin'] })]
      },
      {
        path: 'api',
        loadComponent: () => import('./pages/admin/api/api.page').then((m) => m.ApiPage)
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./pages/admin/settings/settings.page').then((m) => m.SettingsPage)
      }
    ]
  }
];
