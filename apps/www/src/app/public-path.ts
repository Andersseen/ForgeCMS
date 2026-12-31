import { MARKETING_PATHS } from './i18n/site-locales.mjs';

/** A page of the public site: the only ones whose visits are counted, in the browser and on the server. */
export function isPublicAnalyticsPath(pathname: string): boolean {
  const trimmed = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  // Spec 101: `/es/...` and `/uk/...` are the same public pages; any other prefix (`/en`, `/admin`,
  // an unknown locale) is not stripped, so it stays ineligible.
  const localized = /^\/(es|uk)(\/.*)?$/.exec(trimmed);
  const path = localized ? localized[2] || '/' : trimmed;
  return (
    path === '/docs' ||
    /^\/docs\/[a-z0-9-]+$/i.test(path) ||
    MARKETING_PATHS.some((page) => page === path)
  );
}
