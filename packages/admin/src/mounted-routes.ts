import type { Route } from '@angular/router';

/** Admin destinations the default navigation can show — only when their route is mounted. */
export interface MountedAdminDestinations {
  /** `false` when the route config shows no such route; omitted when it cannot tell (spec 125). */
  collections?: boolean;
  users?: boolean;
  dashboard: boolean;
  analytics: boolean;
  /** Spec 116: present (`true`) only when the default-path route is mounted. */
  media?: boolean;
  apiKeys?: boolean;
  settings?: boolean;
}

/**
 * Which destinations a host actually mounted, read from the router config of the route
 * that hosts the layout (spec 115). Real route information, not a flag and not a guess from which
 * packages are installed: a link is offered only when its route exists, so a default admin never
 * advertises a dead page.
 *
 * Looks at the layout route's `children`, descending through path-less grouping routes. A route
 * behind an unloaded `loadChildren`, a `**` or a `:param` is not visible here: then Collections and Users stay (they
 * were always listed) and the optional ones do not. Such a host can list its own links in
 * `ForgeAdminConfig.nav`, which always wins.
 */
export function mountedAdminDestinations(
  route: Pick<Route, 'children'> | null | undefined
): MountedAdminDestinations {
  const paths = new Set<string>();
  let complete = route?.children !== undefined;
  const walk = (routes: Route[] | undefined): void => {
    for (const child of routes ?? []) {
      if (child.path === undefined || child.path === '') {
        if (child.loadChildren !== undefined) complete = false;
        walk(child.children);
      } else if (child.path === '**' || child.path.startsWith(':')) {
        complete = false;
      } else {
        paths.add(child.path.split('/')[0] ?? child.path);
      }
    }
  };
  walk(route?.children);
  return {
    ...((complete || paths.has('collections')) && { collections: paths.has('collections') }),
    ...((complete || paths.has('users')) && { users: paths.has('users') }),
    dashboard: paths.has('dashboard'),
    analytics: paths.has('analytics'),
    // Only default paths are detected; a host with custom paths uses `forgeAdminPlatformNav`.
    ...(paths.has('media') && { media: true }),
    ...(paths.has('api-keys') && { apiKeys: true }),
    ...(paths.has('settings') && { settings: true })
  };
}
