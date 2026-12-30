import type { ApiContext } from '@forge-cms/api';
import type { UserRole } from '@forge-cms/auth';
import type { AnyForgeCmsRuntime } from './runtime.js';
import {
  handleBootstrapAdmin,
  handleLogin,
  handleLoginCodeRequest,
  handleLoginCodeVerify,
  handleLogout,
  handleMe,
  handleSignup,
  type AuthAttemptThrottle,
  type BootstrapAdminHandlerOptions
} from './auth-handlers.js';
import {
  handleCreate,
  handleDelete,
  handleGetVersion,
  handleGlobalRead,
  handleGlobalUpdate,
  handleList,
  handleListVersions,
  handleRead,
  handleRestoreVersion,
  handleUpdate,
  type UploadLimits
} from './handlers.js';
import { handleFile, type FileHandlerOptions } from './files.js';
import { describeCollections, describeGlobals } from './describe.js';
import {
  handleCreateApiKey,
  handleDeleteApiKey,
  handleGetApiKey,
  handleListApiKeys,
  handleRevokeApiKey,
  type ApiKeyManagementConfig
} from './api-key-handlers.js';
import {
  handleCreateUser,
  handleDeleteUser,
  handleListUsers,
  handleUpdateUser
} from './users-handlers.js';

/** Which optional, privileged route groups exist. Every one is OFF unless set here (spec 113). */
export interface ForgeRouterRoutes<TEnv = unknown> {
  /** `GET/POST {base}/auth/users`, `PUT/DELETE {base}/auth/users/:id` — admin only. */
  users?: boolean;
  /**
   * `GET/POST {base}/auth/api-keys`, `GET {base}/auth/api-keys/:id`, `POST {base}/auth/api-keys/:id/revoke`
   * (and `DELETE` with `allowDelete`) — human administrators only (spec 116). Off unless configured.
   */
  apiKeys?: ApiKeyManagementConfig;
  /**
   * `POST {base}/auth/signup`. Public signup; default off, as everywhere else. The first user of an empty
   * installation is its administrator, so with `bootstrap` configured this answers `404` until one exists.
   */
  signup?: boolean;
  /** `POST {base}/auth/login-code/request|verify` (spec 112). The auth adapter must also enable codes. */
  loginCode?: boolean;
  /** `GET {base}/v1/:collection/:id/versions[/:versionId]` and `POST …/restore`. */
  versions?: boolean;
  /**
   * `POST {base}/auth/bootstrap` — first-administrator provisioning. Needs the installation `secret`
   * (or the explicit development-only relaxation); see {@link BootstrapAdminHandlerOptions}.
   */
  bootstrap?: Pick<
    BootstrapAdminHandlerOptions<TEnv>,
    'secret' | 'insecureAllowWithoutSecret' | 'startSession'
  >;
}

export interface ForgeRouterOptions<TEnv = unknown> {
  /** Resolves the runtime for this request. Called per request: cache inside, keyed by what matters. */
  getRuntime: (
    env: TEnv,
    request: Request,
    /** The framework's own request object (an h3 event), when the adapter passes one. */
    source?: unknown
  ) => AnyForgeCmsRuntime<TEnv> | Promise<AnyForgeCmsRuntime<TEnv>>;
  /** URL prefix the routes live under. Default `/api` (so content is `/api/v1/:collection`). */
  basePath?: string;
  /** Roles allowed to create/update/delete content. Default `['admin', 'editor']`. */
  writeRoles?: UserRole[];
  /** Session cookie `Secure` attribute. Default `true`; pass `false` only for local `http://` development. */
  cookieSecure?: boolean | ((request: Request) => boolean);
  /** Login/signup/login-code/bootstrap attempt limiter (spec 069). */
  throttle?: AuthAttemptThrottle;
  /** Largest accepted auth/users JSON body, in bytes. */
  maxBodyBytes?: number;
  /**
   * Size and type limits for multipart uploads, e.g. `UPLOAD_PRESETS.conservative`. Omitted means no limit
   * (the 1.x contract), so set it on every site that accepts files.
   */
  upload?: UploadLimits;
  /**
   * `GET {base}/media/<key>`: the uploaded files, at the storage adapters' default public URL and with the
   * owning document's read access ({@link handleFile}). On by default; `false` leaves delivery to the host.
   */
  files?: boolean | Pick<FileHandlerOptions<TEnv>, 'cacheControl' | 'inlineContentTypes'>;
  routes?: ForgeRouterRoutes<TEnv>;
}

export interface ForgeRouterRequest<TEnv = unknown> {
  request: Request;
  env: TEnv;
  /** Platform background-task hook (`ctx.waitUntil`), used by login-code email sending. */
  waitUntil?: (promise: Promise<unknown>) => void;
  /** Opaque framework request, handed to `getRuntime` as its third argument. */
  source?: unknown;
}

export type ForgeRouter<TEnv = unknown> = (input: ForgeRouterRequest<TEnv>) => Promise<Response>;

const WRITE_ROLES: UserRole[] = ['admin', 'editor'];

function json(data: unknown, status: number, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  });
}

function problem(code: string, message: string, status: number, headers?: Record<string, string>) {
  return json({ error: { code, message } }, status, headers);
}

/** One path segment, percent-decoded as a whole (`%2F` stays inside the segment). `null` if malformed. */
function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

interface Matched<TEnv> {
  /** Methods this path answers; a request with another method gets `405` and this in `Allow`. */
  methods: Record<string, (c: Ctx<TEnv>) => Promise<Response>>;
  params: Record<string, string>;
}

interface Ctx<TEnv> {
  context: ApiContext<TEnv>;
  runtime: AnyForgeCmsRuntime<TEnv>;
  secure: boolean;
  waitUntil?: ((promise: Promise<unknown>) => void) | undefined;
}

/**
 * A framework-neutral router over the HTTP handlers (spec 113): `(Request, env) → Response`. It owns
 * method/path matching, safe parameter decoding, `404`/`405`, and which handler options each route
 * gets — nothing else. Business logic stays in the Local API; every handler keeps its own auth, CSRF,
 * body bound and error mapping. Route groups that create or administer accounts are off by default.
 */
export function createForgeRouter<TEnv = unknown>(
  options: ForgeRouterOptions<TEnv>
): ForgeRouter<TEnv> {
  const base = (options.basePath ?? '/api').replace(/\/+$/, '');
  const routes = options.routes ?? {};
  const writeRoles = options.writeRoles ?? WRITE_ROLES;
  const shared = (c: Ctx<TEnv>) => ({
    runtime: c.runtime,
    cookie: { secure: c.secure },
    ...(options.throttle !== undefined && { throttle: options.throttle }),
    ...(options.maxBodyBytes !== undefined && { maxBodyBytes: options.maxBodyBytes })
  });

  function match(segments: string[]): Matched<TEnv> | null {
    const [a, b, c, d, e] = segments;
    const m = (
      methods: Matched<TEnv>['methods'],
      params: Record<string, string> = {}
    ): Matched<TEnv> => ({
      methods,
      params
    });
    if (a === 'auth') {
      if (b === 'login' && segments.length === 2)
        return m({ POST: (x) => handleLogin(x.context, shared(x)) });
      if (b === 'logout' && segments.length === 2)
        return m({ POST: (x) => handleLogout(x.context, shared(x)) });
      if (b === 'me' && segments.length === 2)
        return m({ GET: (x) => handleMe(x.context, shared(x)) });
      if (b === 'signup' && segments.length === 2 && routes.signup === true) {
        return m({
          POST: (x) =>
            handleSignup(x.context, {
              ...shared(x),
              enabled: true,
              // Otherwise the first visitor to sign up becomes administrator without the installation secret.
              requireInitialized: routes.bootstrap !== undefined
            })
        });
      }
      if (b === 'bootstrap' && segments.length === 2 && routes.bootstrap !== undefined) {
        const bootstrap = routes.bootstrap;
        return m({ POST: (x) => handleBootstrapAdmin(x.context, { ...shared(x), ...bootstrap }) });
      }
      if (b === 'login-code' && segments.length === 3 && routes.loginCode === true) {
        const wait = (x: Ctx<TEnv>) => ({
          ...shared(x),
          ...(x.waitUntil !== undefined && { waitUntil: x.waitUntil })
        });
        if (c === 'request') return m({ POST: (x) => handleLoginCodeRequest(x.context, wait(x)) });
        if (c === 'verify') return m({ POST: (x) => handleLoginCodeVerify(x.context, wait(x)) });
      }
      if (b === 'api-keys' && routes.apiKeys !== undefined) {
        const apiKeys = routes.apiKeys;
        const keyOptions = {
          config: apiKeys,
          ...(options.maxBodyBytes !== undefined && { maxBodyBytes: options.maxBodyBytes })
        };
        if (segments.length === 2) {
          return m({
            GET: (x) => handleListApiKeys(x.context, keyOptions),
            POST: (x) => handleCreateApiKey(x.context, keyOptions)
          });
        }
        if (segments.length === 3 && c !== undefined) {
          return m(
            {
              GET: (x) => handleGetApiKey(x.context, keyOptions),
              ...(apiKeys.allowDelete === true && {
                DELETE: (x: Ctx<TEnv>) => handleDeleteApiKey(x.context, keyOptions)
              })
            },
            { id: c }
          );
        }
        if (segments.length === 4 && c !== undefined && d === 'revoke') {
          return m({ POST: (x) => handleRevokeApiKey(x.context, keyOptions) }, { id: c });
        }
      }
      if (b === 'users' && routes.users === true) {
        const users = (x: Ctx<TEnv>) => ({
          runtime: x.runtime,
          ...(options.maxBodyBytes !== undefined && { maxBodyBytes: options.maxBodyBytes })
        });
        if (segments.length === 2) {
          return m({
            GET: (x) => handleListUsers(x.context, users(x)),
            POST: (x) => handleCreateUser(x.context, users(x))
          });
        }
        if (segments.length === 3 && c !== undefined) {
          return m(
            {
              PUT: (x) => handleUpdateUser(x.context, users(x)),
              DELETE: (x) => handleDeleteUser(x.context, users(x))
            },
            { id: c }
          );
        }
      }
      return null;
    }
    if (a === 'media' && b !== undefined && options.files !== false) {
      const delivery = typeof options.files === 'object' ? options.files : {};
      // `handleFile` decodes the key itself, so it gets the path re-encoded: a name with a literal `%` survives.
      const key = segments.slice(1).map(encodeURIComponent).join('/');
      return m({ GET: (x) => handleFile(x.context, { runtime: x.runtime, ...delivery }) }, { key });
    }
    if (a !== 'v1' || b === undefined) return null;
    if (b === 'collections' && segments.length === 2) {
      return m({
        GET: (x) =>
          Promise.resolve(
            json({ data: describeCollections(x.runtime.getCollections(), x.runtime) }, 200)
          )
      });
    }
    if (b === 'globals' && segments.length === 2) {
      return m({
        GET: (x) => Promise.resolve(json({ data: describeGlobals(x.runtime.getGlobals()) }, 200))
      });
    }
    if (b === 'globals' && segments.length === 3 && c !== undefined) {
      return m(
        {
          GET: (x) => handleGlobalRead(x.context, { runtime: x.runtime }),
          PUT: (x) =>
            handleGlobalUpdate(x.context, { runtime: x.runtime, allowedRoles: writeRoles })
        },
        { global: c }
      );
    }
    if (segments.length === 2) {
      return m(
        {
          GET: (x) => handleList(x.context, { runtime: x.runtime }),
          POST: (x) =>
            handleCreate(x.context, {
              runtime: x.runtime,
              allowedRoles: writeRoles,
              ...(options.upload !== undefined && { upload: options.upload })
            })
        },
        { collection: b }
      );
    }
    if (segments.length === 3 && c !== undefined) {
      return m(
        {
          GET: (x) => handleRead(x.context, { runtime: x.runtime }),
          PUT: (x) => handleUpdate(x.context, { runtime: x.runtime, allowedRoles: writeRoles }),
          DELETE: (x) => handleDelete(x.context, { runtime: x.runtime, allowedRoles: writeRoles })
        },
        { collection: b, id: c }
      );
    }
    if (routes.versions === true && c !== undefined && d === 'versions') {
      if (segments.length === 4) {
        return m(
          { GET: (x) => handleListVersions(x.context, { runtime: x.runtime, writeRoles }) },
          { collection: b, id: c }
        );
      }
      if (segments.length === 5 && e !== undefined) {
        return m(
          { GET: (x) => handleGetVersion(x.context, { runtime: x.runtime, writeRoles }) },
          { collection: b, id: c, versionId: e }
        );
      }
      if (segments.length === 6 && segments[5] === 'restore' && e !== undefined) {
        return m(
          {
            POST: (x) =>
              handleRestoreVersion(x.context, { runtime: x.runtime, allowedRoles: writeRoles })
          },
          { collection: b, id: c, versionId: e }
        );
      }
    }
    return null;
  }

  return async ({ request, env, waitUntil, source }) => {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path !== base && !path.startsWith(`${base}/`)) {
      return problem('NOT_FOUND', 'Not found', 404);
    }
    const raw = path
      .slice(base.length)
      .split('/')
      .filter((s) => s !== '');
    const segments: string[] = [];
    for (const part of raw) {
      const decoded = decodeSegment(part);
      if (decoded === null || decoded === '')
        return problem('INVALID_INPUT', 'Malformed path', 400);
      segments.push(decoded);
    }
    const matched = match(segments);
    if (!matched) return problem('NOT_FOUND', 'Not found', 404);

    const method = request.method.toUpperCase();
    const handler = matched.methods[method === 'HEAD' ? 'GET' : method];
    if (!handler) {
      return problem('METHOD_NOT_ALLOWED', 'Method not allowed', 405, {
        allow: Object.keys(matched.methods).join(', ')
      });
    }

    const runtime = await options.getRuntime(env, request, source);
    const secure =
      typeof options.cookieSecure === 'function'
        ? options.cookieSecure(request)
        : (options.cookieSecure ?? true);
    const context: ApiContext<TEnv> = { request, env, params: matched.params };
    const response = await handler({
      context,
      runtime,
      secure,
      ...(waitUntil !== undefined && { waitUntil })
    });
    return response;
  };
}
