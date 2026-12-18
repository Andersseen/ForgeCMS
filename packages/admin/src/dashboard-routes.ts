import type { Routes } from '@angular/router';

/**
 * The reusable dashboard route (spec 115), mounted at `{admin}/dashboard`. Additive and opt-in:
 * a host spreads it into its admin children and the default navigation then shows a Dashboard link
 * because the route is actually mounted — no flag to keep in sync.
 *
 * ```ts
 * children: [...forgeAdminDashboardRoutes(), ...forgeAdminContentRoutes()]
 * ```
 *
 * `loadComponent`, so a host that builds its admin children eagerly does not pull the dashboard
 * into its entry chunk (the same reason as `forgeAdminAnalyticsRoutes()`).
 */
export function forgeAdminDashboardRoutes(): Routes {
  return [
    {
      path: 'dashboard',
      loadComponent: () =>
        import('./dashboard.component.js').then((m) => m.ForgeAdminDashboardComponent)
    }
  ];
}
