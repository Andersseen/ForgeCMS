import type { Routes } from '@angular/router';

export interface ForgeSettingsRouteOptions {
  /** The slug of the Global the host registered as its settings source. Required: no Global, no page. */
  global: string;
  /** Page heading. Defaults to the localised "Settings". */
  title?: string;
  /** Locales offered for localized fields of that Global. Omit for a Global with none. */
  locales?: readonly string[];
  /** URL path segment under the admin mount. Default `settings`. */
  path?: string;
}

/**
 * The opt-in settings route (spec 116), backed by one host-defined Global. Lazy, and only mounted when
 * the host names a Global:
 *
 * ```ts
 * children: [...forgeAdminSettingsRoutes({ global: 'site-settings' })]
 * ```
 *
 * Server-owned configuration (secrets, trusted origins, CORS, rate limits, bindings) is deliberately not
 * editable here — a Global stores content-level, non-secret values only.
 */
export function forgeAdminSettingsRoutes(options: ForgeSettingsRouteOptions): Routes {
  return [
    {
      path: options.path ?? 'settings',
      data: { forgeSettings: { ...options } },
      loadComponent: () => import('./settings.component.js').then((m) => m.ForgeSettingsComponent),
      canDeactivate: [
        (component: unknown) =>
          (component as { canDeactivate(): boolean | Promise<boolean> }).canDeactivate()
      ]
    }
  ];
}
