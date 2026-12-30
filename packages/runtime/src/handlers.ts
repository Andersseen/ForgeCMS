import type { ApiContext } from '@forge-cms/api';
import type { AnyForgeCmsRuntime, ForgeCmsRuntime } from './runtime.js';
import type { DatabaseWhere, SortField, SortInput } from '@forge-cms/db';
import type { AnyField, CollectionDefinition, DraftStatus } from '@forge-cms/core';
import { getLogger } from '@forge-cms/core';
import type { AuthUser, UserRole } from '@forge-cms/auth';
import { ForgeAuthError, hasAnyRole } from '@forge-cms/auth';
import * as operations from './operations.js';
import * as versionOps from './versions.js';
import type { PaginatedDocs } from './operations.js';
import {
  AccessDeniedError,
  InvalidInputError,
  InvalidQueryError,
  isForgeError,
  toApiErrorBody
} from './errors.js';
import { fieldOf } from './field-access.js';
import { assertCsrfSafe } from './csrf.js';
import { assertNotAuthManaged } from './auth-managed.js';
import { describeErrorForLog } from './safe-error.js';
import { readBoundedBytes } from './body.js';
import { contentMatchesType } from './upload-content.js';

const WHERE_OPERATORS = new Set([
  'eq',
  'ne',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'contains',
  'containsValue'
]);
const SYSTEM_SORT_FIELDS = new Set(['id', 'created_at', 'updated_at']);
const RESERVED_QUERY_PARAMS = new Set([
  'limit',
  'offset',
  'sort',
  'order',
  'depth',
  'status',
  'locale',
  'where'
]);
const WHERE_KEY_PATTERN = /^(.+)\[(\w+)\]$/;
/** Generous but bounded — a nested `?where=` is meant for a real filter, not an attack payload. */
const MAX_WHERE_PARAM_LENGTH = 4096;

/** `id`/`created_at`/`updated_at` are always sortable; `_status` only on a `drafts: true` collection. */
function isSortableSystemField(collection: CollectionDefinition, key: string): boolean {
  return SYSTEM_SORT_FIELDS.has(key) || (collection.drafts === true && key === '_status');
}

/** Page size when an HTTP client names no `limit`. The Local API has no default: server code gets what it asks for. */
const DEFAULT_LIMIT = 50;
/** Largest `limit` an HTTP client may ask for. */
const MAX_LIMIT = 500;

export interface HandlerOptions<TEnv = unknown> {
  runtime: AnyForgeCmsRuntime<TEnv>;
  requireAuth?: boolean;
  allowedRoles?: UserRole[];
  /**
   * `handleListVersions`/`handleGetVersion` only: the roles your update route accepts. On a collection with
   * drafts and no `access.update` rule, only they see unpublished versions. Default `['admin', 'editor']`.
   */
  writeRoles?: UserRole[];
  upload?: UploadLimits;
}

/** Bounds for a multipart upload create. Omitted limits stay unlimited (the 1.x contract). */
export interface UploadLimits {
  /** Largest accepted `file` part, in bytes (`400`). Also bounds the whole request body, see `maxBodyBytes`. */
  maxFileSize?: number;
  /**
   * Accepted media types, matched against the declared type of the `file` part. For PNG, JPEG, GIF, WebP,
   * AVIF and PDF the file's leading bytes must also match the declared type. This is a type check, not
   * malware scanning.
   */
  mimeTypes?: string[];
  /**
   * Largest accepted request body, in bytes (`413`), enforced while the body is read. Defaults to
   * `maxFileSize` plus 1 MiB for the multipart framing and the other fields.
   */
  maxBodyBytes?: number;
}

/** Room a multipart body gets beyond the file itself when only `maxFileSize` is configured. */
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;

/**
 * Conservative limits for public-facing uploads: 10 MiB, common raster images and PDF. Opt in with
 * `upload: UPLOAD_PRESETS.conservative`.
 */
export const UPLOAD_PRESETS: { readonly conservative: UploadLimits } = {
  conservative: {
    maxFileSize: 10 * 1024 * 1024,
    mimeTypes: ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']
  }
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

function errorResponse(code: string, message: string, status: number, details?: unknown): Response {
  return jsonResponse(
    { error: { code, message, ...(details !== undefined && { details }) } },
    status
  );
}

function toErrorResponse(err: unknown, user: AuthUser | null): Response {
  if (err instanceof AccessDeniedError && user === null) {
    return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
  }
  if (isForgeError(err)) {
    const body = toApiErrorBody(err);
    return jsonResponse(body, err.status);
  }
  // Metadata only: a driver/SDK error can quote credentials in its message or properties (spec 089).
  getLogger().error('Unexpected error in request handler', { error: describeErrorForLog(err) });
  return errorResponse('INTERNAL_ERROR', 'An unexpected error occurred', 500);
}

// --- request parsing -------------------------------------------------------------------------

function coerceScalar(collection: CollectionDefinition, key: string, value: string): unknown {
  const field = fieldOf(collection, key);
  if (!field) return value;

  switch (field.kind) {
    case 'number': {
      const num = Number(value);
      if (Number.isNaN(num)) throw new InvalidInputError(`Invalid filter value for field '${key}'`);
      return num;
    }
    case 'boolean': {
      if (value !== 'true' && value !== 'false') {
        throw new InvalidInputError(`Invalid filter value for field '${key}'`);
      }
      return value === 'true';
    }
    default:
      return value;
  }
}

function assertValidFilterField(collection: CollectionDefinition, key: string): void {
  if (!isSortableSystemField(collection, key) && !fieldOf(collection, key)) {
    throw new InvalidQueryError(
      `Unknown filter field '${key}' for collection '${collection.slug}'`
    );
  }
}

/**
 * Parses `?where=<json>` — a structured, nested `and`/`or` query (spec 050 §16). Only shape/size is
 * checked here (valid JSON, a plain object, under the size cap); field/operator validity is checked
 * once, downstream, by `operations.ts`'s `validateWhere` — the single place that already runs for
 * both the Local API and HTTP, so it can't drift from this transport's own rules.
 */
function parseStructuredWhere(raw: string): DatabaseWhere {
  if (raw.length > MAX_WHERE_PARAM_LENGTH) {
    throw new InvalidQueryError(
      `'where' query parameter exceeds the maximum length of ${MAX_WHERE_PARAM_LENGTH} characters`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InvalidQueryError("Invalid JSON in 'where' query parameter");
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new InvalidQueryError("'where' query parameter must be a JSON object");
  }
  return parsed as DatabaseWhere;
}

function parseWhere(collection: CollectionDefinition, url: URL): DatabaseWhere {
  const structured = url.searchParams.get('where');
  if (structured !== null) return parseStructuredWhere(structured);

  const where: DatabaseWhere = {};

  url.searchParams.forEach((value, rawKey) => {
    if (RESERVED_QUERY_PARAMS.has(rawKey)) return;

    const match = WHERE_KEY_PATTERN.exec(rawKey);
    if (!match) {
      assertValidFilterField(collection, rawKey);
      where[rawKey] = coerceScalar(collection, rawKey, value);
      return;
    }

    const [, key, operator] = match;
    if (!key || !operator || !WHERE_OPERATORS.has(operator)) {
      throw new InvalidQueryError(`Invalid filter operator in '${rawKey}'`);
    }

    assertValidFilterField(collection, key);

    if (operator === 'in') {
      where[key] = {
        ...(isOperatorObject(where[key]) && where[key]),
        in: value.split(',').map((v) => coerceScalar(collection, key, v))
      };
    } else if (operator === 'eq') {
      where[key] = coerceScalar(collection, key, value);
    } else {
      where[key] = {
        ...(isOperatorObject(where[key]) && where[key]),
        [operator]: coerceScalar(collection, key, value)
      };
    }
  });

  return where;
}

function isOperatorObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Parses a JSON-array `sort` param into `SortField[]` — shape only; fields validated downstream. */
function parseStructuredSort(raw: string): SortField[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InvalidQueryError("Invalid JSON in 'sort' query parameter");
  }
  if (!Array.isArray(parsed)) {
    throw new InvalidQueryError("'sort' query parameter must be a JSON array of { field, order }");
  }
  return parsed as SortField[];
}

function parseSort(
  collection: CollectionDefinition,
  url: URL
): { sort?: SortInput; order?: 'asc' | 'desc' } {
  const sortParam = url.searchParams.get('sort');
  if (!sortParam) return {};

  if (sortParam.trimStart().startsWith('[')) {
    return { sort: parseStructuredSort(sortParam) };
  }

  if (!isSortableSystemField(collection, sortParam) && !fieldOf(collection, sortParam)) {
    throw new InvalidQueryError(
      `Unknown sort field '${sortParam}' for collection '${collection.slug}'`
    );
  }

  const orderParam = url.searchParams.get('order');
  if (orderParam === null) return { sort: sortParam };
  if (orderParam !== 'asc' && orderParam !== 'desc') {
    throw new InvalidQueryError(`Invalid sort order '${orderParam}', expected 'asc' or 'desc'`);
  }

  return { sort: sortParam, order: orderParam };
}

function parseDepth(url: URL): 0 | 1 {
  const raw = url.searchParams.get('depth');
  if (raw === null || raw === '0') return 0;
  if (raw === '1') return 1;
  throw new InvalidQueryError(`Invalid depth '${raw}', expected '0' or '1'`);
}

function parseStatus(url: URL): DraftStatus | 'all' | undefined {
  const raw = url.searchParams.get('status');
  if (raw === null) return undefined;
  if (raw === 'draft' || raw === 'published' || raw === 'all') return raw;
  throw new InvalidQueryError(`Invalid status '${raw}', expected 'draft', 'published', or 'all'`);
}

function parseLocale(url: URL): string | undefined {
  const raw = url.searchParams.get('locale');
  return raw ?? undefined;
}

function parseStrictInt(
  url: URL,
  name: string,
  opts: { min: number; max?: number }
): number | undefined {
  if (!url.searchParams.has(name)) return undefined;
  const raw = url.searchParams.get(name)!;

  if (!/^-?\d+$/.test(raw)) {
    throw new InvalidQueryError(`Invalid ${name} value '${raw}', expected an integer`);
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new InvalidQueryError(`Invalid ${name} value '${raw}'`);
  }
  if (parsed < opts.min) {
    throw new InvalidQueryError(`${name} must be >= ${opts.min}, got ${parsed}`);
  }
  if (opts.max !== undefined && parsed > opts.max) {
    throw new InvalidQueryError(`${name} must be <= ${opts.max}, got ${parsed}`);
  }
  return parsed;
}

function parseLimit(url: URL): number | undefined {
  return parseStrictInt(url, 'limit', { min: 0, max: MAX_LIMIT });
}

function parseOffset(url: URL): number | undefined {
  return parseStrictInt(url, 'offset', { min: 0 });
}

// --- auth ------------------------------------------------------------------------------------

/**
 * What an unexpected `requireAuth` failure becomes before it reaches the `500` log (spec 069): an auth
 * adapter's (or its driver's) error message can quote the credential it was handed — a Bearer token, a
 * cookie, an API key — so only the original error's class name survives. It is still a `500`, never a
 * misleading `401`.
 */
class AuthResolutionError extends Error {
  constructor(cause: unknown) {
    super(
      `Authentication failed unexpectedly (${cause instanceof Error ? cause.name : typeof cause})`
    );
    this.name = 'AuthResolutionError';
  }
}

type AuthorizationResult =
  | { success: true; user: AuthUser }
  | { success: false; response: Response };

async function authorize<TEnv>(
  context: ApiContext<TEnv>,
  runtime: ForgeCmsRuntime<TEnv>,
  allowedRoles?: UserRole[]
): Promise<AuthorizationResult> {
  let user: AuthUser;
  try {
    user = await runtime.adapters.auth.requireAuth(context.request);
  } catch (err) {
    // Only an expected auth rejection (missing/invalid/expired/revoked credential) is a 401. Any
    // other error — a DB outage, a misconfigured adapter — is a server fault and must propagate to
    // the outer handler try/catch, which maps it to a 500. Downgrading it to 401 here would hide a
    // real infrastructure failure behind a misleading "unauthenticated" response.
    if (err instanceof ForgeAuthError) {
      return { success: false, response: errorResponse('UNAUTHORIZED', 'Unauthorized', 401) };
    }
    throw new AuthResolutionError(err);
  }

  if (allowedRoles !== undefined && !hasAnyRole(user, allowedRoles)) {
    return { success: false, response: errorResponse('FORBIDDEN', 'Forbidden', 403) };
  }

  return { success: true, user };
}

export async function resolveOptionalUser<TEnv>(
  context: ApiContext<TEnv>,
  runtime: ForgeCmsRuntime<TEnv>
): Promise<AuthUser | null> {
  try {
    return await runtime.adapters.auth.requireAuth(context.request);
  } catch (err) {
    // Same rule as `authorize`: no credential, or one the adapter rejects, means anonymous. An
    // unexpected internal error must still propagate rather than be silently treated as "no user".
    if (err instanceof ForgeAuthError) return null;
    throw new AuthResolutionError(err);
  }
}

interface ResolvedRequest {
  collection: CollectionDefinition;
  collectionSlug: string;
  user: AuthUser | null;
}

async function resolveRequest<TEnv>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>,
  operation: 'read' | 'create' | 'update' | 'delete',
  needsId: boolean
): Promise<ResolvedRequest | Response> {
  const { runtime, requireAuth: requireAuthFlag, allowedRoles } = options;

  const collectionSlug = context.params?.['collection'];
  if (!collectionSlug) return errorResponse('INVALID_INPUT', 'Missing collection parameter', 400);
  if (needsId && !context.params?.['id']) {
    return errorResponse('INVALID_INPUT', 'Missing collection or id parameter', 400);
  }

  const collection = runtime.getCollection(collectionSlug);
  if (!collection)
    return errorResponse('NOT_FOUND', `Collection '${collectionSlug}' not found`, 404);

  const routeRoles = collection.access?.[operation] === undefined ? allowedRoles : undefined;
  const mustAuth = requireAuthFlag === true || routeRoles !== undefined;

  try {
    // Applies to every mutating request reaching this collection, whether or not it ends up
    // authenticated — a collection with its own function-based `access` (e.g.
    // `defineUsersCollection()`) takes the `resolveOptionalUser` branch below, which must be
    // CSRF-checked exactly like the `authorize()` branch: the ambient session cookie is just as
    // forgeable there. A no-op for anonymous requests (no session cookie) and for `Authorization:
    // Bearer` clients — see `csrf.ts`.
    assertCsrfSafe(context.request);

    let user: AuthUser | null = null;
    if (mustAuth) {
      const result = await authorize(context, runtime, routeRoles);
      if (!result.success) return result.response;
      user = result.user;
    } else {
      user = await resolveOptionalUser(context, runtime);
    }

    return { collection, collectionSlug, user };
  } catch (err) {
    // `assertCsrfSafe`/`authorize`/`resolveOptionalUser` only throw an unexpected (non-auth-rejection)
    // error here — this function is called before any handler's own try/catch, so it must convert
    // that itself rather than let it escape as an unhandled rejection.
    return toErrorResponse(err, null);
  }
}

// --- handlers --------------------------------------------------------------------------------

export async function handleList<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveRequest(context, options, 'read', false);
  if (resolved instanceof Response) return resolved;
  const { collection, collectionSlug, user } = resolved;

  try {
    const url = new URL(context.request.url);
    const where = parseWhere(collection, url);
    const { sort, order } = parseSort(collection, url);
    const limit = parseLimit(url) ?? DEFAULT_LIMIT;
    const offset = parseOffset(url);

    const locale = parseLocale(url);
    const result: PaginatedDocs = await options.runtime.find({
      collection: collectionSlug,
      user,
      overrideAccess: false,
      depth: parseDepth(url),
      ...(Object.keys(where).length > 0 && { where }),
      limit,
      ...(offset !== undefined && { offset }),
      ...(sort !== undefined && { sort }),
      ...(order !== undefined && { order }),
      ...(parseStatus(url) !== undefined && { status: parseStatus(url)! }),
      ...(locale !== undefined && { locale })
    });

    return jsonResponse({
      data: result.docs,
      meta: {
        collection: collectionSlug,
        count: result.docs.length,
        limit: result.limit,
        offset: result.offset,
        totalDocs: result.totalDocs,
        page: result.page,
        totalPages: result.totalPages,
        hasNextPage: result.hasNextPage,
        hasPrevPage: result.hasPrevPage
      }
    });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

export async function handleRead<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveRequest(context, options, 'read', true);
  if (resolved instanceof Response) return resolved;
  const { collectionSlug, user } = resolved;

  try {
    const url = new URL(context.request.url);
    const status = parseStatus(url);
    const locale = parseLocale(url);

    const doc = await options.runtime.findByID({
      collection: collectionSlug,
      id: context.params!['id']!,
      user,
      overrideAccess: false,
      depth: parseDepth(url),
      ...(status !== undefined && { status }),
      ...(locale !== undefined && { locale })
    });

    return jsonResponse({ data: doc });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

/** Kinds whose value is a string: their text part is the value itself. */
const TEXT_KINDS: ReadonlySet<string> = new Set([
  'text',
  'textarea',
  'slug',
  'email',
  'date',
  'decimal',
  'select',
  'upload'
]);

/**
 * A multipart part is always text. For a field that is not, the part is JSON (`3`, `true`, `[…]`); so is a
 * localized text field sent as its per-locale map. Text that is not JSON stays text and the field's own
 * validation answers.
 */
function partValue(field: AnyField, text: string, locales: readonly string[]): unknown {
  const translated = field.options.localized === true && text.startsWith('{');
  if (TEXT_KINDS.has(field.kind) && !translated) return text;
  // One related id is text too, also one that looks like a number; only a list of them is JSON.
  if (field.kind === 'relation' && !text.startsWith('[')) return text;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return text;
  }
  if (!TEXT_KINDS.has(field.kind)) return value;
  return Object.keys(value as object).every((key) => locales.includes(key)) ? value : text;
}

/**
 * Parses a multipart create: the `file` part (checked against the handler's size/type limits) and every
 * other string part that names a declared field. Storing the object is the Local API's job
 * (`operations.uploadFile`), so its durable lifecycle lives in one place (spec 067).
 */
async function parseMultipartBody<TEnv>(
  context: ApiContext<TEnv>,
  collection: CollectionDefinition,
  uploadConfig?: UploadLimits
): Promise<{ file: File; fields: Record<string, unknown> }> {
  const formData = await readFormData(context.request, uploadConfig);
  const file = formData.get('file');
  if (!(file instanceof File)) {
    throw new InvalidInputError('Missing or invalid "file" part in multipart body');
  }

  if (uploadConfig?.maxFileSize !== undefined && file.size > uploadConfig.maxFileSize) {
    throw new InvalidInputError(
      `File size ${file.size} exceeds maximum allowed size of ${uploadConfig.maxFileSize} bytes`
    );
  }

  if (uploadConfig?.mimeTypes !== undefined && uploadConfig.mimeTypes.length > 0) {
    if (!uploadConfig.mimeTypes.includes(file.type)) {
      throw new InvalidInputError(
        `File type '${file.type}' is not allowed. Allowed types: ${uploadConfig.mimeTypes.join(', ')}`
      );
    }
    if (!(await contentMatchesType(file))) {
      throw new InvalidInputError(`File content does not match the declared type '${file.type}'`);
    }
  }

  const fields: Record<string, unknown> = {};
  formData.forEach((value, name) => {
    const field = name === 'file' ? undefined : fieldOf(collection, name);
    if (field !== undefined && typeof value === 'string') {
      fields[name] = partValue(field, value, collection.locales ?? []);
    }
  });
  return { file, fields };
}

/**
 * The multipart body. With a configured bound the bytes are counted while they are read and only a body
 * within it is ever parsed; `request.formData()` alone would buffer whatever the client sends.
 */
async function readFormData(request: Request, limits?: UploadLimits): Promise<FormData> {
  const ceiling =
    limits?.maxBodyBytes ??
    (limits?.maxFileSize !== undefined ? limits.maxFileSize + MULTIPART_OVERHEAD_BYTES : undefined);
  // A bound that compares false with every size (NaN, negative) must not silently mean "unbounded".
  if (ceiling !== undefined && !(ceiling > 0)) {
    throw new Error(`upload.maxBodyBytes must be a positive number; got ${String(ceiling)}.`);
  }
  const bounded =
    ceiling === undefined
      ? request
      : new Response(await readBoundedBytes(request, ceiling), {
          headers: { 'content-type': request.headers.get('content-type') ?? '' }
        });
  try {
    return await bounded.formData();
  } catch {
    throw new InvalidInputError('Invalid multipart body');
  }
}

/**
 * The request header carrying an update's optimistic-concurrency precondition (spec 111): the document's
 * `updated_at` exactly as the client last read it. A header, never a query parameter, so a revision does
 * not end up in URLs, logs or caches. Cross-origin browser clients need it in the host's
 * `Access-Control-Allow-Headers`.
 */
export const EXPECTED_UPDATED_AT_HEADER = 'forge-expected-updated-at';

/** What a stored `updated_at` can look like: an ISO-8601 timestamp, or another adapter's short stamp. */
const REVISION_PATTERN = /^[0-9A-Za-z:.+-][0-9A-Za-z:.+ -]{0,63}$/;

/**
 * Reads {@link EXPECTED_UPDATED_AT_HEADER}. Absent: `undefined`, the update stays unconditional. Present
 * but empty, repeated (the platform joins repeats with a comma) or malformed: `400` — a client that asked
 * for a conditional write must never get an unconditional one instead.
 */
function parseExpectedUpdatedAt(request: Request): string | undefined {
  const raw = request.headers.get(EXPECTED_UPDATED_AT_HEADER);
  if (raw === null) return undefined;
  const value = raw.trim();
  if (!REVISION_PATTERN.test(value)) {
    throw new InvalidInputError(
      `The '${EXPECTED_UPDATED_AT_HEADER}' header must carry exactly one 'updated_at' value`
    );
  }
  return value;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    throw new InvalidInputError('Invalid JSON body');
  }
}

export async function handleCreate<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveRequest(context, options, 'create', false);
  if (resolved instanceof Response) return resolved;
  const { collection, collectionSlug, user } = resolved;

  try {
    // Checked before any multipart parsing so a create on an auth-managed upload-enabled collection
    // (`operations.create` would refuse it anyway) never uploads an object to storage first — spec 061,
    // reviewed finding: refusing only inside `runtime.create` left a real, if compensated, storage
    // write on the happy path, and an orphaned object if the compensating delete itself failed.
    assertNotAuthManaged(options.runtime, collectionSlug);

    const contentType = context.request.headers.get('content-type') ?? '';
    const locale = parseLocale(new URL(context.request.url));
    const createArgs = {
      collection: collectionSlug,
      user,
      overrideAccess: false,
      ...(locale !== undefined && { locale })
    };

    let doc: Record<string, unknown>;
    if (collection.upload === true && contentType.includes('multipart/form-data')) {
      const { file, fields } = await parseMultipartBody(context, collection, options.upload);
      doc = await operations.uploadFile(options.runtime, { ...createArgs, data: fields }, file);
    } else if (collection.upload === true) {
      // A record without its file is a broken image everywhere it is used (spec 128). Trusted code may still
      // register one with `runtime.create`, e.g. for a file that lives in another CDN.
      throw new InvalidInputError(
        `Collection '${collectionSlug}' stores files: send multipart/form-data with a "file" part`
      );
    } else {
      doc = await options.runtime.create({
        ...createArgs,
        data: await readJsonBody(context.request)
      });
    }
    return jsonResponse({ data: doc }, 201);
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

export async function handleUpdate<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveRequest(context, options, 'update', true);
  if (resolved instanceof Response) return resolved;
  const { collectionSlug, user } = resolved;

  try {
    const locale = parseLocale(new URL(context.request.url));
    // Validated before the body is read: a malformed precondition is refused without parsing anything.
    const expectedUpdatedAt = parseExpectedUpdatedAt(context.request);
    const doc = await options.runtime.update({
      collection: collectionSlug,
      id: context.params!['id']!,
      data: await readJsonBody(context.request),
      user,
      overrideAccess: false,
      ...(locale !== undefined && { locale }),
      ...(expectedUpdatedAt !== undefined && { expectedUpdatedAt })
    });

    return jsonResponse({ data: doc });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

export async function handleDelete<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveRequest(context, options, 'delete', true);
  if (resolved instanceof Response) return resolved;
  const { collectionSlug, user } = resolved;

  try {
    // Storage-object cleanup for upload-enabled collections lives in the Local API
    // (`operations.ts`'s `deleteDocument`), not here — this stays transport-only.
    await options.runtime.delete({
      collection: collectionSlug,
      id: context.params!['id']!,
      user,
      overrideAccess: false
    });

    return new Response(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

// --- globals --------------------------------------------------------------------------------

interface ResolvedGlobalRequest {
  globalSlug: string;
  user: AuthUser | null;
}

async function resolveGlobalRequest<TEnv>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>,
  operation: 'read' | 'update'
): Promise<ResolvedGlobalRequest | Response> {
  const { runtime, requireAuth: requireAuthFlag, allowedRoles } = options;

  const globalSlug = context.params?.['global'];
  if (!globalSlug) return errorResponse('INVALID_INPUT', 'Missing global parameter', 400);

  const global = runtime.getGlobal(globalSlug);
  if (!global) return errorResponse('NOT_FOUND', `Global '${globalSlug}' not found`, 404);

  const routeRoles = global.access?.[operation] === undefined ? allowedRoles : undefined;
  const mustAuth = requireAuthFlag === true || routeRoles !== undefined;

  try {
    // See the matching comment in `resolveRequest` — must run regardless of `mustAuth`.
    assertCsrfSafe(context.request);

    let user: AuthUser | null = null;
    if (mustAuth) {
      const result = await authorize(context, runtime, routeRoles);
      if (!result.success) return result.response;
      user = result.user;
    } else {
      user = await resolveOptionalUser(context, runtime);
    }

    return { globalSlug, user };
  } catch (err) {
    return toErrorResponse(err, null);
  }
}

export async function handleGlobalRead<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveGlobalRequest(context, options, 'read');
  if (resolved instanceof Response) return resolved;
  const { globalSlug, user } = resolved;

  try {
    const locale = parseLocale(new URL(context.request.url));
    const doc = await options.runtime.getGlobalDocument({
      global: globalSlug,
      user,
      overrideAccess: false,
      ...(locale !== undefined && { locale })
    });

    if (!doc) {
      return errorResponse('NOT_FOUND', `Global '${globalSlug}' has not been configured yet`, 404);
    }

    return jsonResponse({ data: doc });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

export async function handleGlobalUpdate<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveGlobalRequest(context, options, 'update');
  if (resolved instanceof Response) return resolved;
  const { globalSlug, user } = resolved;

  try {
    const locale = parseLocale(new URL(context.request.url));
    const doc = await options.runtime.updateGlobalDocument({
      global: globalSlug,
      data: await readJsonBody(context.request),
      user,
      overrideAccess: false,
      ...(locale !== undefined && { locale })
    });

    return jsonResponse({ data: doc });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

// --- versions -------------------------------------------------------------------------------

export async function handleListVersions<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveRequest(context, options, 'read', true);
  if (resolved instanceof Response) return resolved;
  const { collectionSlug, user } = resolved;

  try {
    const url = new URL(context.request.url);
    const limit = parseLimit(url) ?? DEFAULT_LIMIT;
    const offset = parseOffset(url);

    const versions = await versionOps.listVersions(
      options.runtime,
      {
        collection: collectionSlug,
        documentId: context.params!['id']!,
        user,
        overrideAccess: false,
        limit,
        ...(offset !== undefined && { offset })
      },
      options.writeRoles
    );

    return jsonResponse({ data: versions });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

export async function handleGetVersion<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveRequest(context, options, 'read', false);
  if (resolved instanceof Response) return resolved;
  const { collectionSlug, user } = resolved;

  try {
    const versionId = context.params?.['versionId'];
    if (!versionId) {
      return errorResponse('INVALID_INPUT', 'Missing versionId parameter', 400);
    }

    const version = await versionOps.getVersion(
      options.runtime,
      { collection: collectionSlug, versionId, user, overrideAccess: false },
      options.writeRoles
    );

    return jsonResponse({ data: version });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

export async function handleRestoreVersion<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const resolved = await resolveRequest(context, options, 'update', false);
  if (resolved instanceof Response) return resolved;
  const { collectionSlug, user } = resolved;

  try {
    const versionId = context.params?.['versionId'];
    if (!versionId) {
      return errorResponse('INVALID_INPUT', 'Missing versionId parameter', 400);
    }

    const expectedUpdatedAt = parseExpectedUpdatedAt(context.request);
    const record = await options.runtime.restoreVersion({
      collection: collectionSlug,
      versionId,
      user,
      overrideAccess: false,
      ...(expectedUpdatedAt !== undefined && { expectedUpdatedAt })
    });

    return jsonResponse({ data: record });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

// --- preview --------------------------------------------------------------------------------

/**
 * A non-persistent simulation of a permitted create/update (spec 058 §3) — delegates entirely to
 * `runtime.preview()`, which enforces the same access/field-projection policy `create`/`update`
 * already get. Previously this duplicated preview end-to-end: it read the raw adapter row and merged
 * caller-supplied data with **no** access enforcement of any kind (any authenticated caller, of any
 * role, could preview — and see every hidden field of — any document in any collection) — a second,
 * diverging implementation of the exact bug `runtime.preview()` itself had. The caller is resolved
 * through the same `resolveRequest()` every other collection route uses, so CSRF, `allowedRoles`, and
 * a collection's own `access.create`/`access.update` rule all apply exactly as they would for a real
 * write. The previous `allowDraftPreview` escape hatch (never wired into any shipped route) is
 * removed — it existed to let an unauthenticated caller bypass auth entirely for a "preview token"
 * feature this codebase does not have; anonymous preview is still possible the same way anonymous
 * create/update is possible: only if the collection's own access rule allows it.
 */
export async function handlePreview<TEnv = unknown>(
  context: ApiContext<TEnv>,
  options: HandlerOptions<TEnv>
): Promise<Response> {
  const documentId = context.params?.['id'];
  const resolved = await resolveRequest(context, options, documentId ? 'update' : 'create', false);
  if (resolved instanceof Response) return resolved;
  const { collectionSlug, user } = resolved;

  try {
    const body = (await context.request.json().catch(() => ({}))) as Record<string, unknown>;
    const url = new URL(context.request.url);
    const depth = parseDepth(url);
    const locale = parseLocale(url);

    const doc = await options.runtime.preview({
      collection: collectionSlug,
      data: body,
      ...(documentId !== undefined && { id: documentId }),
      depth,
      ...(locale !== undefined && { locale }),
      user,
      overrideAccess: false
    });

    return jsonResponse({ data: doc });
  } catch (err) {
    return toErrorResponse(err, user);
  }
}

export { operations };
export { DEFAULT_LIMIT, MAX_LIMIT };
