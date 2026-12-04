/**
 * Operational diagnostics: a SMALL, typed, privacy-safe event model written as one JSON object per line to
 * stdout (journald / a log shipper collects it; there is no telemetry service and no remote sink).
 *
 * Privacy is structural, not best-effort: every event type has a closed list of fields, each with a validator.
 * A field that is not listed, or whose value does not pass, is DROPPED. Strings are closed vocabularies or strict
 * shapes (an error class name, a kebab-case selector), so there is no free text in which an exception message, an
 * email, a cookie, a query string or a document title could travel. Numbers are clamped integers. Nothing here ever receives a request
 * body, a header value (except a validated correlation id) or a URL query.
 */

export type DiagnosticType =
  | 'app.start'
  | 'app.shutdown'
  | 'request.complete'
  | 'auth.failure'
  | 'auth.throttled'
  | 'authz.refusal'
  | 'controller.failure'
  | 'ssr.failure'
  | 'hydration'
  | 'db.health';

/**
 * Field kinds. Strings are NEVER free text: either a member of a closed vocabulary (`enum`) or one of two strict
 * shapes for the two open vocabularies (an error CLASS name, a Strata host selector).
 */
type FieldKind =
  | { readonly t: 'enum'; readonly values: ReadonlySet<string> }
  | { readonly t: 'shape'; readonly re: RegExp }
  | { readonly t: 'int' }
  | { readonly t: 'bool' };

const enumOf = (...values: string[]): FieldKind => ({ t: 'enum', values: new Set(values) });
const INT: FieldKind = { t: 'int' };
const BOOL: FieldKind = { t: 'bool' };
/** CamelCase class name only: no underscores, dots, spaces or digits-first, so no key/secret/path shape passes. */
const ERROR_CLASS: FieldKind = { t: 'shape', re: /^[A-Z][A-Za-z0-9]{0,39}$/ };
/** This application's own Server Component / island hosts: a closed set, not browser-chosen text. */
const HOST = enumOf('post-document', 'review-status-island', 'reading-size-island');

const ROUTES = enumOf(
  'health',
  'auth.login',
  'auth.logout',
  'account.api',
  'editorial.api',
  'content.api',
  'diagnostics.api',
  'other.api',
  'studio.page',
  'workspace.page',
  'post.document',
  'asset',
  'public.page',
  'other'
);
const METHOD = enumOf('GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'OTHER');
const OUTCOME = enumOf('ok', 'client-error', 'server-error', 'refused', 'throttled');
const RUNTIME = enumOf('node', 'workers');
const HYDRATION_OUTCOME = enumOf('committed', 'preflight-refused', 'commit-failed');
// Strata 1.0.0-rc.0's closed vocabularies (boundary-protocol.d.ts). A value Strata adds later is DROPPED from the
// event rather than trusted; revisit this list when the Strata tuple changes.
const FAILURE_CATEGORY = enumOf(
  'serialization',
  'metadata',
  'protocol',
  'props',
  'reference',
  'inputs',
  'build-identity',
  'build-mismatch',
  'resource-limit'
);
const RECOVERY = enumOf('none', 'disabled', 'reloading', 'exhausted', 'storage-unavailable');

const SCHEMA: Record<DiagnosticType, Readonly<Record<string, FieldKind>>> = {
  'app.start': { runtime: RUNTIME },
  'app.shutdown': { runtime: RUNTIME },
  'request.complete': {
    route: ROUTES,
    method: METHOD,
    status: INT,
    outcome: OUTCOME,
    durationMs: INT
  },
  'auth.failure': { route: ROUTES, status: INT },
  'auth.throttled': { route: ROUTES, status: INT },
  'authz.refusal': { route: ROUTES, method: METHOD, status: INT },
  'controller.failure': { errorClass: ERROR_CLASS, route: ROUTES },
  'ssr.failure': { route: ROUTES, status: INT, durationMs: INT },
  hydration: {
    host: HOST,
    outcome: HYDRATION_OUTCOME,
    buildMismatch: BOOL,
    recovery: RECOVERY,
    failureCategory: FAILURE_CATEGORY,
    discovered: INT,
    committed: INT,
    durationMs: INT
  },
  'db.health': { state: enumOf('ok', 'unavailable') }
};

const CORRELATION = /^[A-Za-z0-9-]{8,64}$/;
const MAX_INT = 1_000_000_000;

export interface DiagnosticSink {
  (line: string): void;
}

/** A correlation id is accepted from the client ONLY when it is a short token; anything else is replaced. */
export function correlationId(
  candidate: string | null | undefined,
  generate: () => string
): string {
  return typeof candidate === 'string' && CORRELATION.test(candidate) ? candidate : generate();
}

/** Coarse, non-identifying route family: never a slug, id, user, or query string. */
export function routeClass(pathname: string): string {
  if (pathname === '/api/health') return 'health';
  if (pathname === '/api/account/login') return 'auth.login';
  if (pathname.startsWith('/api/account/logout')) return 'auth.logout';
  if (pathname.startsWith('/api/account/')) return 'account.api';
  if (pathname.startsWith('/api/editorial/')) return 'editorial.api';
  if (pathname.startsWith('/api/content/')) return 'content.api';
  if (pathname.startsWith('/api/diagnostics/')) return 'diagnostics.api';
  if (pathname.startsWith('/api/')) return 'other.api';
  if (pathname === '/studio' || pathname.startsWith('/studio/')) return 'studio.page';
  if (pathname === '/workspace' || pathname.startsWith('/workspace/')) return 'workspace.page';
  if (pathname.startsWith('/posts/')) return 'post.document';
  if (pathname.startsWith('/assets/')) return 'asset';
  if (pathname === '/' || pathname === '/login') return 'public.page';
  return 'other';
}

const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
export const safeMethod = (method: string): string => (METHODS.has(method) ? method : 'OTHER');

export function outcomeOf(status: number): string {
  if (status >= 500) return 'server-error';
  if (status === 429) return 'throttled';
  if (status === 401 || status === 403) return 'refused';
  if (status >= 400) return 'client-error';
  return 'ok';
}

/** Keeps only schema fields that validate. Exported for the privacy tests. */
export function sanitize(
  type: DiagnosticType,
  fields: Readonly<Record<string, unknown>>
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [name, kind] of Object.entries(SCHEMA[type])) {
    const value = fields[name];
    if (kind.t === 'enum' && typeof value === 'string' && kind.values.has(value)) out[name] = value;
    else if (kind.t === 'shape' && typeof value === 'string' && kind.re.test(value))
      out[name] = value;
    else if (kind.t === 'int' && typeof value === 'number' && Number.isFinite(value)) {
      out[name] = Math.min(MAX_INT, Math.max(0, Math.round(value)));
    } else if (kind.t === 'bool' && typeof value === 'boolean') out[name] = value;
  }
  return out;
}

export interface Diagnostics {
  emit(type: DiagnosticType, fields?: Readonly<Record<string, unknown>>, cid?: string): void;
}

export function createDiagnostics(options: {
  build: string;
  sink: DiagnosticSink;
  now?: () => Date;
}): Diagnostics {
  const build = /^[A-Za-z0-9._-]{1,64}$/.test(options.build) ? options.build : 'unknown';
  const now = options.now ?? (() => new Date());
  return {
    emit(type, fields = {}, cid) {
      try {
        const record = {
          ts: now().toISOString(),
          event: type,
          build,
          ...(cid !== undefined && CORRELATION.test(cid) && { cid }),
          ...sanitize(type, fields)
        };
        options.sink(JSON.stringify(record));
      } catch {
        // Diagnostics never affect a request.
      }
    }
  };
}
