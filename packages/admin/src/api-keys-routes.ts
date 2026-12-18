import type { Routes } from '@angular/router';

export interface ForgeApiKeyRouteOptions {
  /** URL path segment under the admin mount. Default `api-keys`. */
  path?: string;
}

/**
 * The opt-in API-key administration route (spec 116). Lazy. Mount it only when the server enables
 * `routes.apiKeys` — without it the page says the feature is unavailable rather than offering dead
 * actions. Only signed-in administrators can use it; the server enforces that on every call.
 *
 * ```ts
 * children: [...forgeAdminContentRoutes(), ...forgeAdminApiKeyRoutes()]
 * ```
 */
export function forgeAdminApiKeyRoutes(options: ForgeApiKeyRouteOptions = {}): Routes {
  return [
    {
      path: options.path ?? 'api-keys',
      loadComponent: () => import('./api-keys.component.js').then((m) => m.ForgeApiKeysComponent)
    }
  ];
}
