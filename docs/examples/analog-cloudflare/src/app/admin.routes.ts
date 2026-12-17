import type { Routes } from '@angular/router';
import {
  forgeAdminAuthRoutes,
  forgeAdminContentRoutes,
  ForgeAdminLayoutComponent
} from '@forge-cms/admin';
import { forgeAuthGuard } from '@forge-cms/angular';

// The Spanish, wide-editor admin. `locale` and `messages` override any built-in text; collection and
// field labels are yours and are never translated for you.
const config = { locale: 'es', editor: { width: 'wide' } } as const;

export const ADMIN_ROUTES: Routes = [
  ...forgeAdminAuthRoutes({ locale: 'es' }),
  {
    path: '',
    component: ForgeAdminLayoutComponent,
    data: { config },
    canActivate: [forgeAuthGuard()],
    children: [...forgeAdminContentRoutes()]
  }
];
