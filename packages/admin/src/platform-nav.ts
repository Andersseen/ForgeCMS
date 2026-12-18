import type { AdminMessages } from './admin-i18n.js';
import { adminNavFor, type ForgeAdminNavGroup } from './config.js';
import { normalizeAdminBasePath } from './mount-path.js';

export interface ForgeAdminPlatformNavOptions {
  /** Where the admin is mounted; same value as `ForgeAdminConfig.basePath`. Default `/admin`. */
  basePath?: string;
  /**
   * Set each flag to exactly what the host mounted. A destination appears only when it is listed here, so
   * no link can point at a route that does not exist. Pass `{ path }` when the route uses a custom path.
   */
  media?: boolean | { path?: string };
  apiKeys?: boolean | { path?: string };
  settings?: boolean | { path?: string };
  /** The active admin messages, for localised labels. Omitted, English labels are used. */
  messages?: Pick<
    AdminMessages,
    | 'navMedia'
    | 'navApiKeys'
    | 'navSettings'
    | 'navContent'
    | 'navCollections'
    | 'navUsersAccess'
    | 'navUsers'
  >;
}

function pathOf(option: boolean | { path?: string } | undefined, fallback: string): string | null {
  if (option === undefined || option === false) return null;
  return option === true ? fallback : (option.path ?? fallback);
}

/**
 * The built-in navigation plus an entry for each optional platform page the host mounted (spec 116), for
 * hosts whose routes sit behind `loadChildren` or use custom paths (the layout cannot see those and its
 * automatic navigation only recognises default paths). Assign the result to `ForgeAdminConfig.nav`;
 * a hand-written `nav` still wins because this is only ever an input to it.
 */
export function forgeAdminPlatformNav(
  options: ForgeAdminPlatformNavOptions = {}
): ForgeAdminNavGroup[] {
  const base = normalizeAdminBasePath(options.basePath);
  const labels = options.messages;
  const groups = adminNavFor(
    base,
    labels && {
      content: labels.navContent,
      collections: labels.navCollections,
      usersAccess: labels.navUsersAccess,
      users: labels.navUsers,
      media: labels.navMedia,
      apiKeys: labels.navApiKeys,
      settings: labels.navSettings
    },
    {
      media: pathOf(options.media, 'media') !== null,
      apiKeys: pathOf(options.apiKeys, 'api-keys') !== null,
      settings: pathOf(options.settings, 'settings') !== null
    }
  );
  // Custom paths: rewrite only the links the helper produced for the default paths.
  const custom: Array<[string, string | null]> = [
    [`${base}/media`, pathOf(options.media, 'media')],
    [`${base}/api-keys`, pathOf(options.apiKeys, 'api-keys')],
    [`${base}/settings`, pathOf(options.settings, 'settings')]
  ];
  for (const group of groups) {
    for (const item of group.items) {
      const match = custom.find(([from]) => from === item.routerLink);
      if (match?.[1]) item.routerLink = `${base}/${match[1]}`;
    }
  }
  return groups;
}
