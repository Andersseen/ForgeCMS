import type { Routes } from '@angular/router';
import {
  ForgeAdminLayoutComponent,
  ForgeUsersWorkspaceComponent,
  forgeAdminAuthRoutes,
  forgeAdminContentRoutes
} from '@forge-cms/admin';
import { forgeAuthGuard } from '@forge-cms/angular';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./pages/home.page').then((m) => m.HomePage)
  },
  {
    path: 'admin',
    children: [
      ...forgeAdminAuthRoutes(),
      {
        path: '',
        component: ForgeAdminLayoutComponent,
        data: { config: { title: 'Clinic', basePath: '/admin' } },
        canActivate: [forgeAuthGuard()],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'collections' },
          ...forgeAdminContentRoutes({ lists: { services: { columns: ['price'] } } }),
          { path: 'users', component: ForgeUsersWorkspaceComponent }
        ]
      }
    ]
  }
];
