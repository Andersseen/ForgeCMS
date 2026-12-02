import type { Routes } from '@angular/router';

/**
 * Extra (non-file) routes merged into Analog's file router. The admin's API configuration lives in
 * \`app.config.ts\` (\`provideForgeCms\`): \`CmsApiService\` is root-provided, so a route-scoped provider would not reach it.
 */
export const studioRoutes: Routes = [
  {
    path: 'studio',
    loadChildren: () => import('./admin.routes').then((m) => m.ADMIN_ROUTES)
  }
];
