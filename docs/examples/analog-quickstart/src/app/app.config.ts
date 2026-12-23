import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { withComponentInputBinding } from '@angular/router';
import { provideFileRouter, withExtraRoutes } from '@analogjs/router';
import { provideVoltTheme } from '@voltui/components';
import { provideForgeCms } from '@forge-cms/angular';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideFileRouter(
      // The admin reads its route data through component inputs: this feature is required.
      withComponentInputBinding(),
      withExtraRoutes([
        {
          path: 'admin',
          loadChildren: () => import('./admin.routes').then((m) => m.ADMIN_ROUTES)
        }
      ])
    ),
    provideVoltTheme({ color: 'volt', style: 'soft' }),
    // The only place that names the APIs. These are the defaults, written out for clarity.
    provideForgeCms({ baseUrl: '/api/v1', authBaseUrl: '/api/auth', credentials: 'include' })
  ]
};
