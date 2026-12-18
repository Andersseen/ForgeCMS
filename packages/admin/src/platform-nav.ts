import type { AdminMessages } from './admin-i18n.js';
import { adminNavFor, type ForgeAdminNavGroup } from './config.js';
import { normalizeAdminBasePath } from './mount-path.js';

export interface ForgeAdminPlatformNavOptions {
  /** Where the admin is mounted; same value as `ForgeAdminConfig.basePath`. Default `/admin`. */
  basePath?: string;
  /**
   * Set each flag to exactly what the host mounted. There is no discovery: a destination appears only
   * when it is listed here, so no link can point at a route that does not exist.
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
 * The built-in navigation plus an entry for each optional platform page the host mounted (spec 116).
 * Pass the result as `ForgeAdminConfig.nav`; an explicit `nav` the host writes by hand still wins because
 * this is only ever an input to it. API keys are shown to administrators only (the server still decides).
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
      users: labels.navUsers
    }
  );

  const media = pathOf(options.media, 'media');
  const apiKeys = pathOf(options.apiKeys, 'api-keys');
  const settings = pathOf(options.settings, 'settings');

  if (media !== null) {
    groups.push({
      items: [{ label: labels?.navMedia ?? 'Media', routerLink: `${base}/${media}`, icon: 'media' }]
    });
  }
  const system: ForgeAdminNavGroup['items'] = [];
  if (apiKeys !== null) {
    system.push({
      label: labels?.navApiKeys ?? 'API keys',
      routerLink: `${base}/${apiKeys}`,
      icon: 'api',
      adminOnly: true
    });
  }
  if (settings !== null) {
    system.push({
      label: labels?.navSettings ?? 'Settings',
      routerLink: `${base}/${settings}`,
      icon: 'settings'
    });
  }
  if (system.length > 0) groups.push({ items: system });
  return groups;
}
