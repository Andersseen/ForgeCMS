import type { AdminMessages } from './admin-i18n.js';

/** Icons the sidebar can draw without the host app importing an icon library. */
export type ForgeAdminNavIcon =
  | 'dashboard'
  | 'collections'
  | 'media'
  | 'users'
  | 'api'
  | 'settings'
  | 'analytics';

export interface ForgeAdminNavItem {
  label: string;
  /** Router link, e.g. `/admin/collections/bookings`. */
  routerLink: string;
  icon?: ForgeAdminNavIcon;
  /** Match the link exactly — use it for the index route. */
  exact?: boolean;
  /** Only show this item to admins. */
  adminOnly?: boolean;
}

export interface ForgeAdminNavGroup {
  label?: string;
  items: ForgeAdminNavItem[];
}

/** How wide the create/edit dialog is: the existing narrow default, or a wide dialog for long forms. */
export type ForgeAdminEditorWidth = 'default' | 'wide';

export interface ForgeAdminEditorOptions {
  width?: ForgeAdminEditorWidth;
}

export interface ForgeAdminConfig {
  /** Title shown in the sidebar header. Defaults to `ForgeCMS`. */
  title?: string;
  /**
   * Where the admin is mounted in the host app (spec 087): a same-app absolute path such as
   * `/admin` (the default), `/studio` or `/ops/cms`. It roots the breadcrumbs, the built-in default
   * navigation and the default sign-in path (`{basePath}/login`). Pass the same value to
   * `forgeAdminAuthRoutes({ basePath })` so the sign-in/up pages return inside it. An invalid value
   * (a URL, `//host`, `..`, …) is ignored in favour of `/admin`.
   */
  basePath?: string;
  /**
   * @deprecated No runtime effect — never rendered. Kept so existing configs still compile; it is
   * not part of the 1.0 guarantee and will be removed after 1.0. Use {@link brand}.
   */
  logo?: string;
  /**
   * The sidebar mark (spec 113). `initial` is the text shown (its first character); `imageUrl` shows an
   * image instead (`https:`, `http:`, same-origin `/…` or `data:image/`; anything else is ignored). Text
   * only — never HTML. Omitted, the initial of {@link title} is shown, then `F`.
   */
  brand?: { initial?: string; imageUrl?: string };
  /**
   * Editor presentation (spec 113). `width: 'wide'` widens the create/edit dialog for long arrays and
   * structured content; `'default'` (or omitted) keeps the existing narrow dialog. The dialog stays
   * within the viewport on small screens either way.
   */
  editor?: ForgeAdminEditorOptions;
  /** Admin language (spec 113): `'en'` (default) or `'es'`. Host collection labels are never translated. */
  locale?: string;
  /** Partial message overrides over the active language; see `AdminMessages`. */
  messages?: Partial<AdminMessages>;
  /**
   * Restricts and orders the collections shown on the content index to these slugs. Only `slug` is
   * read, so a browser app can pass `{ slug: 'posts' }` objects instead of importing server schema
   * (a full `CollectionDefinition` still type-checks).
   */
  collections?: ReadonlyArray<{ readonly slug: string }>;
  /**
   * Sidebar navigation. Omit to list what is mounted: see {@link DEFAULT_ADMIN_NAV}.
   *
   * Before spec 042 the nav was hardcoded, so every consuming app had to implement all six of its
   * destinations or ship dead links — even when the app had no media library or API page, and even
   * when the thing its editors actually open every morning (a booking inbox, an order queue) could
   * not be linked at all.
   */
  nav?: ForgeAdminNavGroup[];
  /**
   * @deprecated No runtime effect — nothing reads these flags. Kept so existing configs still
   * compile; not part of the 1.0 guarantee. Control visibility with `nav` and route guards.
   */
  features?: {
    media?: boolean;
    users?: boolean;
    settings?: boolean;
  };
  /**
   * Where the layout's "Log in" link and post-logout redirect go. Defaults to `{basePath}/login` (`/admin/login`), matching
   * `forgeAdminAuthRoutes()`'s own convention (spec 054) — set this if a host mounts sign-in somewhere
   * else instead (e.g. a top-level `/login` predating that helper).
   */
  signInPath?: string;
}

/**
 * The built-in navigation for an admin mounted at `basePath`: only destinations the package itself
 * ships routes for (`forgeAdminContentRoutes()` and `ForgeUsersWorkspaceComponent`). Dashboards,
 * media, API and settings pages are the host's own — add them through `nav` (spec 087). The
 * optional links appear only when `mounted` says their route is (spec 115); Collections and Users disappear when it
 * says theirs is not (spec 125).
 */
export function adminNavFor(
  basePath: string,
  labels?: {
    content: string;
    collections: string;
    usersAccess: string;
    users: string;
    dashboard?: string;
    analytics?: string;
    media?: string;
    apiKeys?: string;
    settings?: string;
  },
  /**
   * Which routes are mounted. An omitted optional destination is not shown (spec 115/116); Collections and Users are
   * hidden only by an explicit `false` (spec 125).
   */
  mounted?: {
    collections?: boolean;
    users?: boolean;
    dashboard?: boolean;
    analytics?: boolean;
    media?: boolean;
    apiKeys?: boolean;
    settings?: boolean;
  }
): ForgeAdminNavGroup[] {
  const contentItems: ForgeAdminNavItem[] = [];
  if (mounted?.collections !== false) {
    contentItems.push({
      label: labels?.collections ?? 'Collections',
      routerLink: `${basePath}/collections`,
      icon: 'collections'
    });
  }
  if (mounted?.analytics === true) {
    contentItems.push({
      label: labels?.analytics ?? 'Analytics',
      routerLink: `${basePath}/analytics`,
      icon: 'analytics',
      // The documented summary endpoint answers administrators only.
      adminOnly: true
    });
  }
  const groups: ForgeAdminNavGroup[] = [];
  if (contentItems.length > 0) {
    groups.push({ label: labels?.content ?? 'Content', items: contentItems });
  }
  if (mounted?.users !== false) {
    groups.push({
      label: labels?.usersAccess ?? 'Users & Access',
      items: [
        {
          label: labels?.users ?? 'Users',
          routerLink: `${basePath}/users`,
          icon: 'users',
          adminOnly: true
        }
      ]
    });
  }
  if (mounted?.dashboard === true) {
    groups.unshift({
      items: [
        {
          label: labels?.dashboard ?? 'Dashboard',
          routerLink: `${basePath}/dashboard`,
          icon: 'dashboard'
        }
      ]
    });
  }
  if (mounted?.media === true) {
    groups.push({
      items: [{ label: labels?.media ?? 'Media', routerLink: `${basePath}/media`, icon: 'media' }]
    });
  }
  const system: ForgeAdminNavItem[] = [];
  if (mounted?.apiKeys === true) {
    system.push({
      label: labels?.apiKeys ?? 'API keys',
      routerLink: `${basePath}/api-keys`,
      icon: 'api',
      adminOnly: true
    });
  }
  if (mounted?.settings === true) {
    system.push({
      label: labels?.settings ?? 'Settings',
      routerLink: `${basePath}/settings`,
      icon: 'settings'
    });
  }
  if (system.length > 0) groups.push({ items: system });
  return groups;
}

/** What the sidebar renders at the default `/admin` mount when a host app does not configure `nav`. */
export const DEFAULT_ADMIN_NAV: ForgeAdminNavGroup[] = adminNavFor('/admin');
