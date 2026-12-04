import type { Routes } from '@angular/router';
import {
  ForgeAdminLayoutComponent,
  ForgeUsersWorkspaceComponent,
  forgeAdminAuthRoutes,
  forgeAdminContentRoutes
} from '@forge-cms/admin';
import type { ForgeAdminConfig } from '@forge-cms/admin';
import { forgeAuthGuard } from '@forge-cms/angular';

/**
 * The reusable ForgeCMS admin, composed from its PUBLIC route helpers only (spec 109, path C). Mounted at
 * `/studio`; the content API is `/api/content` and the auth API `/api/account` (see `studio.routes.ts`).
 * Public sign-up is OFF: accounts are provisioned by an administrator.
 */
export const MOUNT = '/studio';

const GUARD_PATHS = { signInPath: `${MOUNT}/login`, forbiddenPath: MOUNT };

const CONFIG: ForgeAdminConfig = {
  title: 'Editorial studio',
  basePath: MOUNT,
  // Only the editorial content is browsable as a collection; accounts live in the admin-only Users workspace.
  collections: [{ slug: 'posts' }],
  nav: [
    {
      items: [
        { label: 'Collections', routerLink: `${MOUNT}/collections`, icon: 'collections' },
        { label: 'Users', routerLink: `${MOUNT}/users`, icon: 'users', adminOnly: true }
      ]
    },
    {
      label: 'Editorial',
      items: [
        // Conventional Angular routes: a normal SPA transition.
        { label: 'Workspace', routerLink: '/workspace', icon: 'dashboard' },
        // A Server Component route: the Router activation is cancelled by Strata's navigation guard and retried
        // as a real document navigation (SC-NAVIGATION). There is no SPA transition into a Server Component.
        { label: 'Featured article', routerLink: '/posts/welcome-to-the-desk', icon: 'api' }
      ]
    }
  ]
};

export const ADMIN_ROUTES: Routes = [
  ...forgeAdminAuthRoutes({ signup: false, basePath: MOUNT }),
  {
    path: '',
    component: ForgeAdminLayoutComponent,
    data: { config: CONFIG },
    canActivate: [forgeAuthGuard(GUARD_PATHS)],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'collections' },
      ...forgeAdminContentRoutes(),
      {
        path: 'users',
        component: ForgeUsersWorkspaceComponent,
        canActivate: [forgeAuthGuard({ ...GUARD_PATHS, roles: ['admin'] })]
      }
    ]
  }
];
