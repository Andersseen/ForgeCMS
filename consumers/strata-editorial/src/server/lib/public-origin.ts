/**
 * The deployment's trusted public origin (spec 110, S-1 migration). It is application-owned configuration,
 * the ONLY origin a CSRF / same-origin comparison may use. `Host`, `X-Forwarded-*` and `Forwarded` are
 * client- or intermediary-chosen and never deployment identity.
 *
 * Node: `EDITORIAL_PUBLIC_ORIGIN` from the process environment, read at startup.
 * Cloudflare Pages: no process environment exists when plugins initialise (bindings are per request), so the
 * origin is embedded at BUILD time (`nitro.replace` of `__EDITORIAL_PUBLIC_ORIGIN__`, vite.config.ts). It is
 * a constant of the build, not request state.
 */
declare const __EDITORIAL_PUBLIC_ORIGIN__: string | undefined;

/** Placeholder origin no browser document can have (RFC 6761): same-origin comparisons against it fail closed. */
export const UNTRUSTED_ORIGIN = 'http://untrusted-origin.invalid';

/** An absolute http(s) origin with nothing after it but an optional `/`; returns the serialized origin. */
export function parseOrigin(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('EDITORIAL_PUBLIC_ORIGIN is empty.');
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('EDITORIAL_PUBLIC_ORIGIN is not an absolute URL.');
  }
  const bare = url.pathname === '/' && url.search === '' && url.hash === '';
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !bare || url.username) {
    throw new Error(
      'EDITORIAL_PUBLIC_ORIGIN must be a bare http(s) origin such as https://editorial.example.'
    );
  }
  return url.origin;
}

function embedded(): string | undefined {
  try {
    return typeof __EDITORIAL_PUBLIC_ORIGIN__ === 'string'
      ? __EDITORIAL_PUBLIC_ORIGIN__
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The configured origin, `undefined` when none is set, and a THROW when one is set but malformed: a typo
 * must stop the deployment at its initialization boundary rather than silently disable CSRF checks.
 */
export function configuredPublicOrigin(
  source: { process?: { env?: Record<string, string | undefined> } } = globalThis as never
): string | undefined {
  const raw = source.process?.env?.['EDITORIAL_PUBLIC_ORIGIN'] || embedded();
  return raw === undefined || raw === '' ? undefined : parseOrigin(raw);
}
