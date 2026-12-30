import { DestroyRef, Injectable, PLATFORM_ID, PendingTasks, inject, signal } from '@angular/core';
import type { Signal } from '@angular/core';
import { registerCredentialBoundary, registerPublicTransferPolicy } from './credentials.js';
import { buildQueryString } from './query.js';
import { FORGE_SERVER_CONTEXT } from './server-token.js';
import type { ForgeServerContext } from './server-token.js';
import type { QueryOptions } from './query.js';
import type {
  ForgeCollectionSlug,
  ForgeCreateInput,
  ForgeDocument,
  ForgeDraftsCollectionSlug,
  ForgeGlobalDocument,
  ForgeGlobalInput,
  ForgeGlobalSlug,
  ForgeGlobalWriteResult,
  ForgeQueryOptions,
  ForgeSchema,
  ForgeUpdateInput,
  ForgeUploadFields,
  ForgeWhere,
  ForgeWriteResult,
  UntypedForgeSchema
} from './schema.js';
import {
  ForgeRequester,
  PassedStatus,
  dataOf,
  encodePathSegment,
  joinUrl,
  revisionHeaders
} from './transport.js';
import type { RequesterEnvironment, SendOptions } from './transport.js';
import {
  FORGE_CMS_CONFIG,
  ForgeApiError,
  type ApiListResponse,
  type AuthUser,
  type CollectionMeta,
  type CreateForgeApiKeyInput,
  type CreatedForgeApiKey,
  type CreateUserInput,
  type ForgeApiKeyList,
  type ForgeDocumentVersion,
  type ForgeApiKeySummary,
  type GlobalMeta,
  type ForgeCmsConfig,
  type ForgeRequestOptions,
  type PaginatedDocuments
} from './types.js';

/** Read options of a single document: the `depth` and `locale` that shape the result. */
export interface ForgeDocumentReadOptions<D extends 0 | 1, L extends string | undefined> {
  depth?: D;
  locale?: L;
}

/** Write options: a `locale` makes localized fields take a plain string for that locale. */
export interface ForgeWriteOptions<L extends string | undefined> {
  locale?: L;
}

/**
 * Optimistic concurrency for an update (spec 111): the document's `updated_at` exactly as it was read.
 * The server commits only while the stored document still carries it; otherwise the call rejects with a
 * `409` whose `code` is `CONCURRENT_MODIFICATION` ({@link isRevisionConflict}) and nothing is written.
 * Sent as a request header, never in the URL. Omitted: the update is unconditional, as before.
 */
export interface ForgeUpdatePrecondition {
  expectedUpdatedAt?: string;
}

/** Options of {@link CmsApiService.updateDocument}. */
export interface ForgeUpdateOptions<L extends string | undefined>
  extends ForgeWriteOptions<L>, ForgeUpdatePrecondition {}

/**
 * `true` when a write was refused because the document is no longer at the revision the caller read
 * (or changed while the write was in progress). Nothing was written; reload the document before
 * retrying. A uniqueness conflict is also a `409` and is not this.
 */
export function isRevisionConflict(error: unknown): boolean {
  return (
    error instanceof ForgeApiError &&
    error.status === 409 &&
    error.code === 'CONCURRENT_MODIFICATION'
  );
}

/**
 * The browser gets `{ server: null, onServer: false }` and nothing else. On a server platform (spec 078)
 * every request holds the render open (`PendingTasks`) and is aborted when this application is destroyed,
 * and the render's own server context — never a shared one — decides the origin and forwarded identity.
 * Called in the service's injection context.
 */
function requesterEnvironment(config: ForgeCmsConfig | null): RequesterEnvironment {
  if (inject(PLATFORM_ID, { optional: true }) !== 'server') {
    return { server: null, onServer: false };
  }
  const server: ForgeServerContext | null =
    inject(FORGE_SERVER_CONTEXT, { optional: true }) ?? null;
  server?.assertCompatible(config);
  const tasks = inject(PendingTasks);
  const lifetime = new AbortController();
  inject(DestroyRef).onDestroy(() => lifetime.abort());
  return { server, onServer: true, track: () => tasks.add(), lifetime: lifetime.signal };
}

/**
 * Promise-based client for Forge's HTTP API. Every method sends exactly one request through the
 * configured transport (spec 075) and never retries. Every failure rejects with a `ForgeApiError`
 * (or one of its compatible subclasses) that keeps the HTTP status, Forge `code` and `details`.
 *
 * `S` is the content model's type (spec 076). `inject(CmsApiService)` is the **untyped** client: any
 * slug, `Record<string, unknown>` payloads, `UntypedDocument` results — what a dynamic consumer such as
 * the admin needs. `injectForgeClient<SiteSchema>()` returns the same instance typed by a schema, so
 * slugs, fields, payloads and results are checked against the JSON the server sends. Responses are
 * not validated at runtime: the types are only as true as the shared schema type.
 */
@Injectable({ providedIn: 'root' })
export class CmsApiService<S extends ForgeSchema = UntypedForgeSchema> {
  private readonly config = inject(FORGE_CMS_CONFIG, { optional: true });

  /** Bumped once per observed `401` — a signal for any UI that wants to react to it generically. */
  private readonly unauthorizedCount = signal(0);
  readonly unauthorized: Signal<number> = this.unauthorizedCount.asReadonly();

  /**
   * Plain callback registry `ForgeAuthSession` uses to detect a session going stale mid-app (a 401 on
   * some unrelated request) without polling `/me` in a loop — see `auth-session.ts`. A plain callback
   * rather than an `effect()` on {@link unauthorized}: `effect()` needs the full Angular
   * change-detection scheduler wired up, which this package's lightweight `Injector.create`-based tests
   * don't set up, and a synchronous callback is simpler to reason about here regardless.
   */
  private readonly unauthorizedListeners = new Set<() => void>();

  private readonly requester = new ForgeRequester(
    this.config,
    () => {
      this.unauthorizedCount.update((count) => count + 1);
      for (const listener of this.unauthorizedListeners) listener();
    },
    requesterEnvironment(this.config)
  );

  constructor() {
    // The identity boundary resources commit against (spec 077). Kept off the public class surface.
    registerCredentialBoundary(this, () => this.requester.token());
    // Anonymous by construction (spec 080): cookies omitted, no app token, no forwarded Authorization.
    const server = inject(FORGE_SERVER_CONTEXT, { optional: true }) ?? null;
    registerPublicTransferPolicy(this, {
      eligible:
        this.config?.credentials === 'omit' &&
        this.config.authToken === undefined &&
        // On a server the render's own context must state that no Authorization is forwarded; a server
        // render without `provideForgeCmsServer` is unknown territory (e.g. a custom in-process
        // transport), so it fails closed.
        (inject(PLATFORM_ID, { optional: true }) !== 'server' ||
          server?.forwardsAuthorization === false),
      namespace: this.requester.contentBase
    });
  }

  /** Registers a listener called synchronously on every observed `401`. Returns an unsubscribe function. */
  onUnauthorized(listener: () => void): () => void {
    this.unauthorizedListeners.add(listener);
    return () => this.unauthorizedListeners.delete(listener);
  }

  private content(segments: readonly string[], query = ''): string {
    return joinUrl(this.requester.contentBase, segments, query);
  }

  private auth(segments: readonly string[]): string {
    return joinUrl(this.requester.authBase, segments);
  }

  private async data<T>(options: SendOptions): Promise<T> {
    return dataOf<T>(await this.requester.send(options), options.failure);
  }

  private collection(slug: string): string {
    return encodePathSegment(slug, 'collection slug');
  }

  /**
   * `GET {authBaseUrl}/me`. Resolves `null` only for a `401` (nobody is signed in); a `403`, `5xx`,
   * network failure or malformed response rejects with a `ForgeApiError` — an outage is not "signed out".
   */
  async getCurrentUser(request?: ForgeRequestOptions): Promise<AuthUser | null> {
    const failure = 'Failed to load the current session';
    const body = await this.requester.send({
      method: 'GET',
      url: this.auth(['me']),
      failure,
      passStatuses: [401],
      signal: request?.signal
    });
    if (body instanceof PassedStatus) return null;
    return dataOf<AuthUser>(body, failure);
  }

  async getCollections(request?: ForgeRequestOptions): Promise<CollectionMeta[]> {
    return this.data<CollectionMeta[]>({
      method: 'GET',
      url: this.content(['collections']),
      failure: 'Failed to fetch collections',
      signal: request?.signal
    });
  }

  /**
   * Lists documents. Everything the API supports — filters, sorting, pagination, `depth`, draft
   * visibility, `locale` — goes through the query options.
   */
  async getDocuments<
    TSlug extends ForgeCollectionSlug<S>,
    D extends 0 | 1 = 0,
    L extends string | undefined = undefined
  >(
    collection: TSlug,
    options?: ForgeQueryOptions<S, TSlug, D, L>,
    request?: ForgeRequestOptions
  ): Promise<ForgeDocument<S, TSlug, D, L>[]> {
    const { docs } = await this.listDocuments(collection, options, request);
    return docs;
  }

  /** Like {@link getDocuments}, but keeps the pagination metadata a paginator needs. */
  async listDocuments<
    TSlug extends ForgeCollectionSlug<S>,
    D extends 0 | 1 = 0,
    L extends string | undefined = undefined
  >(
    collection: TSlug,
    options?: ForgeQueryOptions<S, TSlug, D, L>,
    request?: ForgeRequestOptions
  ): Promise<PaginatedDocuments<ForgeDocument<S, TSlug, D, L>>> {
    const failure = `Failed to fetch ${collection}`;
    const body = await this.requester.send({
      method: 'GET',
      url: this.content([this.collection(collection)], query(options)),
      failure,
      signal: request?.signal
    });
    const docs = dataOf<ForgeDocument<S, TSlug, D, L>[]>(body, failure);
    return { docs, meta: (body as ApiListResponse<unknown>).meta };
  }

  /**
   * The first document matching `where`, or `null` if none does (spec 050 §18). No dedicated server
   * route: this calls the existing list endpoint with `limit: 1` and returns its first result — the
   * Local API's `findOne()` is the important primitive; this is client convenience over it.
   */
  async findOne<
    TSlug extends ForgeCollectionSlug<S>,
    D extends 0 | 1 = 0,
    L extends string | undefined = undefined
  >(
    collection: TSlug,
    where?: ForgeWhere<S, TSlug>,
    options?: Omit<ForgeQueryOptions<S, TSlug, D, L>, 'where' | 'limit' | 'offset' | 'page'>,
    request?: ForgeRequestOptions
  ): Promise<ForgeDocument<S, TSlug, D, L> | null> {
    const { docs } = await this.listDocuments<TSlug, D, L>(
      collection,
      {
        ...options,
        ...(where !== undefined && { where }),
        limit: 1
      } as ForgeQueryOptions<S, TSlug, D, L>,
      request
    );
    return docs[0] ?? null;
  }

  async getDocument<
    TSlug extends ForgeCollectionSlug<S>,
    D extends 0 | 1 = 0,
    L extends string | undefined = undefined
  >(
    collection: TSlug,
    id: string,
    options?: ForgeDocumentReadOptions<D, L>,
    request?: ForgeRequestOptions
  ): Promise<ForgeDocument<S, TSlug, D, L>> {
    return this.data<ForgeDocument<S, TSlug, D, L>>({
      method: 'GET',
      url: this.content(
        [this.collection(collection), encodePathSegment(id, 'document id')],
        query(options)
      ),
      failure: 'Failed to fetch document',
      signal: request?.signal
    });
  }

  /**
   * Uploads a file to an `upload: true` collection (the multipart path from spec 016). `fields` are
   * sent as text parts (anything that is not a string, as JSON); the server keeps only declared fields.
   *
   * The content type is deliberately not set: the browser has to add the multipart boundary.
   */
  async uploadFile<TSlug extends ForgeCollectionSlug<S>>(
    collection: TSlug,
    file: File,
    fields: ForgeUploadFields<S, TSlug> = {} as ForgeUploadFields<S, TSlug>,
    request?: ForgeRequestOptions
  ): Promise<ForgeWriteResult<S, TSlug>> {
    const form = new FormData();
    form.set('file', file);
    for (const [name, value] of Object.entries(fields as Record<string, unknown>)) {
      if (value === undefined) continue;
      form.set(name, typeof value === 'string' ? value : JSON.stringify(value));
    }

    return this.data<ForgeWriteResult<S, TSlug>>({
      method: 'POST',
      url: this.content([this.collection(collection)]),
      body: form,
      failure: 'Failed to upload file',
      signal: request?.signal
    });
  }

  /**
   * `POST` a new document. With `options.locale`, localized fields take a plain string for that locale;
   * without it, a per-locale map. Resolves the created document, or only `{ id }` when the caller may
   * create but not read it (spec 068).
   */
  async createDocument<
    TSlug extends ForgeCollectionSlug<S>,
    L extends string | undefined = undefined
  >(
    collection: TSlug,
    data: ForgeCreateInput<S, NoInfer<TSlug>, NoInfer<L>>,
    options?: ForgeWriteOptions<L>,
    request?: ForgeRequestOptions
  ): Promise<ForgeWriteResult<S, TSlug, L>> {
    return this.data<ForgeWriteResult<S, TSlug, L>>({
      method: 'POST',
      url: this.content([this.collection(collection)], query(options)),
      json: data,
      failure: 'Failed to create document',
      signal: request?.signal
    });
  }

  /**
   * `PUT` a partial update. Same `locale` and result rules as {@link createDocument}. With
   * `options.expectedUpdatedAt` the update is conditional ({@link ForgeUpdatePrecondition}).
   */
  async updateDocument<
    TSlug extends ForgeCollectionSlug<S>,
    L extends string | undefined = undefined
  >(
    collection: TSlug,
    id: string,
    data: ForgeUpdateInput<S, NoInfer<TSlug>, NoInfer<L>>,
    options?: ForgeUpdateOptions<L>,
    request?: ForgeRequestOptions
  ): Promise<ForgeWriteResult<S, TSlug, L>> {
    // The revision travels as a header and is kept out of the URL; everything else is as before.
    const { expectedUpdatedAt, ...urlOptions } = options ?? {};
    return this.data<ForgeWriteResult<S, TSlug, L>>({
      method: 'PUT',
      url: this.content(
        [this.collection(collection), encodePathSegment(id, 'document id')],
        query(options === undefined ? undefined : urlOptions)
      ),
      headers: revisionHeaders(expectedUpdatedAt),
      json: data,
      failure: 'Failed to update document',
      signal: request?.signal
    });
  }

  /**
   * Sets a `drafts: true` document's `_status` (spec 052). Thin convenience over
   * {@link updateDocument} — every draft/publish UI otherwise repeats the same `{ _status }` literal.
   * A typed client accepts only the schema's drafts collections. `request.expectedUpdatedAt` makes
   * the change conditional, exactly as on {@link updateDocument}.
   */
  async setDocumentStatus<TSlug extends ForgeDraftsCollectionSlug<S> & ForgeCollectionSlug<S>>(
    collection: TSlug,
    id: string,
    status: 'draft' | 'published',
    request?: ForgeRequestOptions & ForgeUpdatePrecondition
  ): Promise<ForgeWriteResult<S, TSlug>> {
    return this.data<ForgeWriteResult<S, TSlug>>({
      method: 'PUT',
      url: this.content([this.collection(collection), encodePathSegment(id, 'document id')]),
      headers: revisionHeaders(request?.expectedUpdatedAt),
      json: { _status: status },
      failure: 'Failed to update document',
      signal: request?.signal
    });
  }

  /**
   * A document's history, newest first (spec 117). Needs the host's `routes.versions: true`; without
   * it the server answers 404 and this rejects with a `ForgeApiError`. Access follows the document's
   * own read access — a version never reveals more than the document would.
   */
  async listDocumentVersions(
    collection: string,
    id: string,
    options?: { limit?: number; offset?: number },
    request?: ForgeRequestOptions
  ): Promise<ForgeDocumentVersion[]> {
    return this.data<ForgeDocumentVersion[]>({
      method: 'GET',
      url: this.content(
        [this.collection(collection), encodePathSegment(id, 'document id'), 'versions'],
        query(options)
      ),
      failure: 'Failed to load document history',
      signal: request?.signal
    });
  }

  /** One historical version, as the caller may read it (spec 117). */
  async getDocumentVersion(
    collection: string,
    id: string,
    versionId: string,
    request?: ForgeRequestOptions
  ): Promise<ForgeDocumentVersion> {
    return this.data<ForgeDocumentVersion>({
      method: 'GET',
      url: this.content([
        this.collection(collection),
        encodePathSegment(id, 'document id'),
        'versions',
        encodePathSegment(versionId, 'version id')
      ]),
      failure: 'Failed to load version',
      signal: request?.signal
    });
  }

  /**
   * Restores a document to a version (spec 117). Pass `expectedUpdatedAt` — the `updated_at` the caller
   * last saw — to make the restore conditional: a document changed since is left untouched and the
   * call rejects with a revision conflict (see `isRevisionConflict`), exactly as on
   * {@link updateDocument}. Restoring creates a new version labelled "Restored from version N".
   */
  async restoreDocumentVersion(
    collection: string,
    id: string,
    versionId: string,
    request?: ForgeRequestOptions & ForgeUpdatePrecondition
  ): Promise<Record<string, unknown>> {
    return this.data<Record<string, unknown>>({
      method: 'POST',
      url: this.content([
        this.collection(collection),
        encodePathSegment(id, 'document id'),
        'versions',
        encodePathSegment(versionId, 'version id'),
        'restore'
      ]),
      headers: revisionHeaders(request?.expectedUpdatedAt),
      failure: 'Failed to restore version',
      signal: request?.signal
    });
  }

  /**
   * Generates a preview of a document by merging stored data with unsaved changes.
   * Useful for live preview in the admin UI before saving.
   * If id is provided, merges changes with existing document. Otherwise, previews new document.
   * With `options.locale`, `data` and the result are in that locale, as in {@link updateDocument}.
   * The result is not validated, so every field may be missing.
   */
  async previewDocument<
    TSlug extends ForgeCollectionSlug<S>,
    D extends 0 | 1 = 0,
    L extends string | undefined = undefined
  >(
    collection: TSlug,
    data: ForgeUpdateInput<S, NoInfer<TSlug>, NoInfer<L>>,
    options?: { id?: string } & ForgeDocumentReadOptions<D, L>,
    request?: ForgeRequestOptions
  ): Promise<Partial<ForgeDocument<S, TSlug, D, L>>> {
    const queryString = query({ depth: options?.depth, locale: options?.locale });
    const segments = options?.id
      ? [this.collection(collection), encodePathSegment(options.id, 'document id'), 'preview']
      : [this.collection(collection), 'preview'];
    return this.data<Partial<ForgeDocument<S, TSlug, D, L>>>({
      method: 'POST',
      url: this.content(segments, queryString),
      json: data,
      failure: 'Failed to preview document',
      signal: request?.signal
    });
  }

  async deleteDocument(
    collection: ForgeCollectionSlug<S>,
    id: string,
    request?: ForgeRequestOptions
  ): Promise<void> {
    await this.requester.send({
      method: 'DELETE',
      url: this.content([this.collection(collection), encodePathSegment(id, 'document id')]),
      failure: 'Failed to delete document',
      signal: request?.signal
    });
  }

  /**
   * `POST {authBaseUrl}/login` (default `/api/auth/login`). Returns `{ token, user }` unchanged
   * (Bearer-compatible), but a browser session should rely on the `Set-Cookie` header the server also
   * sends (spec 053) — see `ForgeAuthSession`, which calls this and ignores `token`. An HTTP failure is
   * an `ApiAuthActionError`; a failed login never counts as session expiry.
   */
  async login(
    email: string,
    password: string,
    request?: ForgeRequestOptions
  ): Promise<{ token: string; user: AuthUser }> {
    return this.data<{ token: string; user: AuthUser }>({
      method: 'POST',
      url: this.auth(['login']),
      json: { email, password },
      failure: 'Login failed',
      authAction: true,
      signal: request?.signal
    });
  }

  /**
   * `POST {authBaseUrl}/login-code/request` (spec 112) — asks the server to email a one-time sign-in code.
   * Resolves for any well-formed address (the server never says whether the account exists); `404` when the
   * server has not enabled login codes. An HTTP failure is an `ApiAuthActionError`.
   */
  async requestLoginCode(email: string, request?: ForgeRequestOptions): Promise<void> {
    await this.data<{ ok: true }>({
      method: 'POST',
      url: this.auth(['login-code', 'request']),
      json: { email },
      failure: 'Could not send the code',
      authAction: true,
      signal: request?.signal
    });
  }

  /**
   * `POST {authBaseUrl}/login-code/verify` (spec 112) — exchanges the emailed code for the same session
   * `login` starts (cookie via `Set-Cookie`). Every rejection is one generic `ApiAuthActionError`.
   */
  async verifyLoginCode(
    email: string,
    code: string,
    request?: ForgeRequestOptions
  ): Promise<{ token: string; user: AuthUser }> {
    return this.data<{ token: string; user: AuthUser }>({
      method: 'POST',
      url: this.auth(['login-code', 'verify']),
      json: { email, code },
      failure: 'Sign-in failed',
      authAction: true,
      signal: request?.signal
    });
  }

  /**
   * `POST {authBaseUrl}/signup` (default `/api/auth/signup`) — `404`s if the server hasn't enabled
   * public signup. No `role` field.
   */
  async signup(
    input: { email: string; password: string; name?: string },
    request?: ForgeRequestOptions
  ): Promise<{ token: string; user: AuthUser }> {
    return this.data<{ token: string; user: AuthUser }>({
      method: 'POST',
      url: this.auth(['signup']),
      json: input,
      failure: 'Signup failed',
      authAction: true,
      signal: request?.signal
    });
  }

  /** `POST {authBaseUrl}/logout` (default `/api/auth/logout`) — clears the session cookie. `204` on success. */
  async logout(request?: ForgeRequestOptions): Promise<void> {
    await this.requester.send({
      method: 'POST',
      url: this.auth(['logout']),
      failure: 'Logout failed',
      authAction: true,
      signal: request?.signal
    });
  }

  async getUsers(request?: ForgeRequestOptions): Promise<AuthUser[]> {
    return this.data<AuthUser[]>({
      method: 'GET',
      url: this.auth(['users']),
      failure: 'Failed to fetch users',
      signal: request?.signal
    });
  }

  async createUser(input: CreateUserInput, request?: ForgeRequestOptions): Promise<AuthUser> {
    return this.data<AuthUser>({
      method: 'POST',
      url: this.auth(['users']),
      json: input,
      failure: 'Failed to create user',
      signal: request?.signal
    });
  }

  async updateUser(
    id: string,
    input: Partial<CreateUserInput>,
    request?: ForgeRequestOptions
  ): Promise<AuthUser> {
    return this.data<AuthUser>({
      method: 'PUT',
      url: this.auth(['users', encodePathSegment(id, 'user id')]),
      json: input,
      failure: 'Failed to update user',
      signal: request?.signal
    });
  }

  async deleteUser(id: string, request?: ForgeRequestOptions): Promise<void> {
    await this.requester.send({
      method: 'DELETE',
      url: this.auth(['users', encodePathSegment(id, 'user id')]),
      failure: 'Failed to delete user',
      signal: request?.signal
    });
  }

  // --- API keys (spec 116) — needs `routes.apiKeys` on the server and an administrator session ---

  /** `GET {authBase}/api-keys`: safe metadata plus the host's grantable scopes. */
  async listApiKeys(request?: ForgeRequestOptions): Promise<ForgeApiKeyList> {
    const failure = 'Failed to fetch API keys';
    const body = (await this.requester.send({
      method: 'GET',
      url: this.auth(['api-keys']),
      failure,
      signal: request?.signal
    })) as { data?: ForgeApiKeySummary[]; meta?: { scopes?: string[]; canDelete?: boolean } };
    return {
      keys: dataOf<ForgeApiKeySummary[]>(body, failure),
      scopes: body.meta?.scopes ?? [],
      canDelete: body.meta?.canDelete === true
    };
  }

  /** Creates a key. The returned `secret` exists only in this result — the server cannot show it again. */
  async createApiKey(
    input: CreateForgeApiKeyInput,
    request?: ForgeRequestOptions
  ): Promise<CreatedForgeApiKey> {
    return this.data<CreatedForgeApiKey>({
      method: 'POST',
      url: this.auth(['api-keys']),
      json: input,
      failure: 'Failed to create API key',
      signal: request?.signal
    });
  }

  /** Idempotent. Machine requests with the key fail from the next request on. */
  async revokeApiKey(id: string, request?: ForgeRequestOptions): Promise<ForgeApiKeySummary> {
    return this.data<ForgeApiKeySummary>({
      method: 'POST',
      url: this.auth(['api-keys', encodePathSegment(id, 'API key id'), 'revoke']),
      json: {},
      failure: 'Failed to revoke API key',
      signal: request?.signal
    });
  }

  async deleteApiKey(id: string, request?: ForgeRequestOptions): Promise<void> {
    await this.requester.send({
      method: 'DELETE',
      url: this.auth(['api-keys', encodePathSegment(id, 'API key id')]),
      failure: 'Failed to delete API key',
      signal: request?.signal
    });
  }

  // --- Globals -----------------------------------------------------------------------------

  /** `GET {contentBase}/globals`: the registered globals' field descriptions (what the admin renders). */
  async getGlobals(request?: ForgeRequestOptions): Promise<GlobalMeta[]> {
    return this.data<GlobalMeta[]>({
      method: 'GET',
      url: this.content(['globals']),
      failure: 'Failed to fetch globals',
      signal: request?.signal
    });
  }

  /**
   * Reads a singleton global document at depth 0. With `request.locale`, localized fields resolve to that
   * locale (with fallback); without it they are per-locale maps.
   * Returns `null` if the global has never been configured.
   */
  async getGlobal<TSlug extends ForgeGlobalSlug<S>, L extends string | undefined = undefined>(
    global: TSlug,
    request?: ForgeRequestOptions & ForgeWriteOptions<L>
  ): Promise<ForgeGlobalDocument<S, TSlug, L> | null> {
    const failure = `Failed to fetch global '${global}'`;
    const body = await this.requester.send({
      method: 'GET',
      url: this.content(
        ['globals', encodePathSegment(global, 'global slug')],
        query({ locale: request?.locale })
      ),
      failure,
      passStatuses: [404],
      signal: request?.signal
    });
    if (body instanceof PassedStatus) return null;
    return dataOf<ForgeGlobalDocument<S, TSlug, L>>(body, failure);
  }

  /**
   * Creates or updates a singleton global document. Partial: omitted fields keep their stored values.
   * With `request.locale`, localized fields take that locale's value and the other locales are kept.
   */
  async updateGlobal<TSlug extends ForgeGlobalSlug<S>, L extends string | undefined = undefined>(
    global: TSlug,
    data: ForgeGlobalInput<S, NoInfer<TSlug>, NoInfer<L>>,
    request?: ForgeRequestOptions & ForgeWriteOptions<L>
  ): Promise<ForgeGlobalWriteResult<S, TSlug, L>> {
    return this.data<ForgeGlobalWriteResult<S, TSlug, L>>({
      method: 'PUT',
      url: this.content(
        ['globals', encodePathSegment(global, 'global slug')],
        query({ locale: request?.locale })
      ),
      json: data,
      failure: `Failed to update global '${global}'`,
      signal: request?.signal
    });
  }
}

/**
 * The injected {@link CmsApiService}, typed by a content model (spec 076). Same instance, same
 * transport and configuration as `inject(CmsApiService)` — only the types differ. Call in an injection
 * context (a field initializer, a constructor, `runInInjectionContext`).
 *
 * ```ts
 * private readonly cms = injectForgeClient<SiteSchema>();
 * const posts = await this.cms.getDocuments('posts', { where: { featured: true }, depth: 1 });
 * ```
 */
export function injectForgeClient<S extends ForgeSchema>(): CmsApiService<S> {
  return inject(CmsApiService) as unknown as CmsApiService<S>;
}

/**
 * The typed option objects are a refinement of {@link QueryOptions}; the query string builder only
 * needs the shared shape. (`locale?: L` admits `undefined` under `exactOptionalPropertyTypes`.)
 */
function query(options: object | undefined): string {
  return buildQueryString(options as QueryOptions | undefined);
}
