import type { Route } from '@angular/router';

/** Optional admin destinations the default navigation can show — only when their route is mounted. */
export interface MountedAdminDestinations {
  dashboard: boolean;
  analytics: boolean;
  /** Spec 116: present (`true`) only when the default-path route is mounted. */
  media?: boolean;
  apiKeys?: boolean;
  settings?: boolean;
}

/**
 * Which optional destinations a host actually mounted, read from the router config of the route
 * that hosts the layout (spec 115). Real route information, not a flag and not a guess from which
 * packages are installed: a link is offered only when its route exists, so a default admin never
 * advertises a dead page.
 *
 * Looks at the layout route's `children`, descending through path-less grouping routes. A route
 * behind an unloaded `loadChildren` is not visible here; such a host lists its own links in
 * `ForgeAdminConfig.nav`, which always wins.
 */
export function mountedAdminDestinations(
  route: Pick<Route, 'children'> | null | undefined
): MountedAdminDestinations {
  const paths = new Set<string>();
  const walk = (routes: Route[] | undefined): void => {
    for (const child of routes ?? []) {
      if (child.path === undefined || child.path === '') {
        walk(child.children);
      } else {
        paths.add(child.path.split('/')[0] ?? child.path);
      }
    }
  };
  walk(route?.children);
  return {
    dashboard: paths.has('dashboard'),
    analytics: paths.has('analytics'),
    // Only default paths are detected; a host with custom paths uses `forgeAdminPlatformNav`.
    ...(paths.has('media') && { media: true }),
    ...(paths.has('api-keys') && { apiKeys: true }),
    ...(paths.has('settings') && { settings: true })
  };
}
