import type { Routes } from '@angular/router';

export interface ForgeMediaRouteOptions {
  /**
   * Restrict the library to these upload-enabled collection slugs. Omitted, every collection the
   * server reports with `upload: true` is offered. A slug that is not upload-enabled is ignored.
   */
  collections?: readonly string[];
  /** URL path segment under the admin mount. Default `media`. */
  path?: string;
}

/**
 * The opt-in Media Library route (spec 116). It is lazy — a site that never spreads this helper ships
 * none of its code — and independent of the dashboard and content routes:
 *
 * ```ts
 * children: [...forgeAdminContentRoutes(), ...forgeAdminMediaRoutes({ collections: ['media'] })]
 * ```
 *
 * Mounting it only adds a route. Add the matching sidebar entry with `forgeAdminPlatformNav()`; with no
 * upload collection the page explains that instead of pretending to work.
 */
export function forgeAdminMediaRoutes(options: ForgeMediaRouteOptions = {}): Routes {
  return [
    {
      path: options.path ?? 'media',
      data: { forgeMedia: { ...options } },
      loadComponent: () =>
        import('./media-library.component.js').then((m) => m.ForgeMediaLibraryComponent)
    }
  ];
}
