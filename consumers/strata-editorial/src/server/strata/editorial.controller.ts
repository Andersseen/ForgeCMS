import { Controller, Delete, Get, Post, Put } from '@strata-sc/core';
import type {
  StrataAnalogGuard,
  StrataAnalogInterceptor,
  StrataAnalogRequest
} from '@strata-sc/analog';
import { assertCsrfSafe } from '@forge-cms/runtime';

import type {
  DeleteResult,
  EditorialService,
  PostInput,
  SaveResult
} from '../../app/cms/editorial.service';
import { diagnostics } from '../diagnostics/runtime-diagnostics';
import { configuredPublicOrigin } from '../lib/public-origin';

/**
 * ForgeCMS's public envelope, unchanged: item `{ data }`, list `{ data, meta }`, error `{ error }`.
 * Responses that depend on the caller's session are `private, no-store` and `Vary: Cookie`, so no shared
 * cache can serve one editor's draft to anybody else. Only the anonymous published list is cacheable.
 */
const PRIVATE = { 'cache-control': 'private, no-store', vary: 'Cookie, Authorization' } as const;

function envelope(
  body: unknown,
  status = 200,
  headers: Record<string, string> = PRIVATE
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers }
  });
}

const notFound = () => envelope({ error: 'Not found' }, 404);

const conflict = (code: string, error: string, details?: Readonly<Record<string, string>>) =>
  envelope({ error, code, ...(details && { details }) }, 409);

/** One mapping of the service's typed outcomes to ForgeCMS's error envelope. Never a raw exception text. */
function failure(
  kind: Exclude<
    SaveResult['kind'] | DeleteResult['kind'],
    'saved' | 'deleted' | 'stale' | 'duplicate'
  >
) {
  switch (kind) {
    case 'unauthenticated':
      return envelope({ error: 'Unauthorized' }, 401);
    case 'forbidden':
      return envelope({ error: 'Forbidden' }, 403);
    case 'not-found':
      return notFound();
    case 'invalid':
      return envelope({ error: 'Invalid post' }, 400);
  }
}

/** Only the four editable fields and the revision are lifted from a body; anything else (author, _status, id) is dropped here. */
function toInput(body: unknown): PostInput | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const { title, slug, summary, text, revision } = body as Record<string, unknown>;
  return {
    ...(title !== undefined && { title }),
    ...(slug !== undefined && { slug }),
    ...(summary !== undefined && { summary }),
    ...(text !== undefined && { text }),
    ...(revision !== undefined && { revision })
  };
}

function saved(result: SaveResult, status = 200): Response {
  switch (result.kind) {
    case 'saved':
      return envelope({ data: result.post }, status);
    case 'invalid':
      return envelope({ error: 'Invalid post', details: result.errors }, 400);
    case 'duplicate':
      return conflict('UNIQUE_CONSTRAINT', 'Conflicting post', result.errors);
    case 'stale':
      return conflict('CONCURRENT_MODIFICATION', 'The post changed since you opened it');
    default:
      return failure(result.kind);
  }
}

/** `undefined` when absent, `null` when it is not a plain non-negative integer. */
const integerParam = (value: unknown): number | undefined | null =>
  value === undefined
    ? undefined
    : typeof value === 'string' && /^[0-9]{1,7}$/.test(value)
      ? Number(value)
      : null;

/** Cross-site mutations riding on the session cookie are refused before the controller exists. */
export const csrfGuard: StrataAnalogGuard = ({ request }) => {
  try {
    // `request.url` carries exactly `publicOrigin` (the registration option). Without a configured trusted
    // origin the transport origin is NOT deployment identity, so a mutation is refused outright.
    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
    if (mutating && configuredPublicOrigin() === undefined) return { allow: false, status: 403 };
    assertCsrfSafe(new Request(request.url, { method: request.method, headers: request.headers }));
    return { allow: true };
  } catch {
    return { allow: false, status: 403 };
  }
};

/**
 * An unexpected failure answers ForgeCMS's generic error envelope. The cause is logged by NAME only:
 * never its message, stack, the request, a database URL or a secret.
 */
export const safeErrors: StrataAnalogInterceptor = async (context, next) => {
  try {
    return await next();
  } catch (error) {
    // Structured and privacy-safe: the error CLASS only (never message, stack, request or data).
    diagnostics().emit(
      'controller.failure',
      { errorClass: error instanceof Error ? error.name : typeof error, route: 'editorial.api' },
      typeof context.request.headers.get('x-request-id') === 'string'
        ? (context.request.headers.get('x-request-id') ?? undefined)
        : undefined
    );
    return envelope({ error: 'Internal server error' }, 500);
  }
};

/**
 * Transport only. Every decision (who the caller is, what they may read, whether they may publish) is made
 * by `EditorialService`, i.e. by ForgeCMS's session adapter and collection access rules. One instance per
 * request (Strata's request-scoped lifetime); its dependency is passed explicitly by the factory.
 */
@Controller('/api/editorial')
export class EditorialController {
  constructor(private readonly editorial: EditorialService) {}

  @Get('/posts')
  async list() {
    const docs = await this.editorial.listPublished();
    // Public, but always revalidated: a retracted post must leave the list immediately.
    return envelope({ data: docs, meta: { total: docs.length } }, 200, {
      'cache-control': 'public, no-cache'
    });
  }

  @Get('/posts/:id')
  async read(request: StrataAnalogRequest) {
    const editor = await this.editorial.resolveEditor(request.headers);
    const post = await this.editorial.readById(request.params['id'] ?? '', editor);
    return post ? envelope({ data: post }) : notFound();
  }

  /**
   * One PUBLISHED post by slug, for the conventional reader page (`/reader/:slug`). ForgeCMS's access rules
   * decide what the caller may read; a draft answers 404 here even for its author (drafts are rendered by the
   * Server Component document only).
   */
  @Get('/reader/:slug')
  async readBySlug(request: StrataAnalogRequest) {
    const editor = await this.editorial.resolveEditor(request.headers);
    const post = await this.editorial.readBySlug(request.params['slug'] ?? '', editor);
    if (!post || post.status !== 'published') return notFound();
    // Mirrors the document's policy: private for a signed-in caller, storable but always revalidated otherwise.
    return envelope({ data: post }, 200, {
      'cache-control': editor ? 'private, no-store' : 'public, no-cache',
      vary: 'Cookie, Authorization'
    });
  }

  @Post('/posts/:id/status')
  async changeStatus(request: StrataAnalogRequest) {
    const editor = await this.editorial.resolveEditor(request.headers);
    if (!editor) return envelope({ error: 'Unauthorized' }, 401);
    let body: unknown;
    try {
      body = await request.readJson();
    } catch {
      return envelope({ error: 'Invalid JSON body' }, 400);
    }
    const status =
      typeof body === 'object' && body !== null ? (body as { status?: unknown }).status : undefined;
    const result = await this.editorial.changeStatus(request.params['id'] ?? '', status, editor);
    switch (result.kind) {
      case 'changed':
        return envelope({ data: result.post });
      case 'unauthenticated':
        return envelope({ error: 'Unauthorized' }, 401);
      case 'invalid':
        return envelope({ error: "Invalid status: expected 'draft' or 'published'" }, 400);
      case 'not-found':
        return notFound();
    }
  }

  /** One page of the caller's workspace: optional `q`, `status`, `limit` (1..100) and `offset`. */
  @Get('/workspace')
  async workspace(request: StrataAnalogRequest) {
    const editor = await this.editorial.resolveEditor(request.headers);
    if (!editor) return envelope({ error: 'Unauthorized' }, 401);
    const q = request.query['q'];
    const status = request.query['status'];
    const limit = integerParam(request.query['limit']);
    const offset = integerParam(request.query['offset']);
    if (limit === null || offset === null) return envelope({ error: 'Invalid pagination' }, 400);
    const page = await this.editorial.listWorkspace(editor, {
      ...(typeof q === 'string' && { q }),
      ...((status === 'draft' || status === 'published') && { status }),
      ...(limit !== undefined && { limit }),
      ...(offset !== undefined && { offset })
    });
    return envelope({
      data: page.posts,
      meta: {
        total: page.total,
        limit: page.limit,
        offset: page.offset,
        hasNextPage: page.offset + page.posts.length < page.total
      }
    });
  }

  /** The editor form's source: only for posts the caller may update. */
  @Get('/posts/:id/edit')
  async readForEdit(request: StrataAnalogRequest) {
    const editor = await this.editorial.resolveEditor(request.headers);
    if (!editor) return envelope({ error: 'Unauthorized' }, 401);
    const post = await this.editorial.readForEdit(request.params['id'] ?? '', editor);
    return post ? envelope({ data: post }) : notFound();
  }

  @Post('/posts')
  async create(request: StrataAnalogRequest) {
    const editor = await this.editorial.resolveEditor(request.headers);
    if (!editor) return envelope({ error: 'Unauthorized' }, 401);
    const input = toInput(await request.readJson().catch(() => null));
    if (!input) return envelope({ error: 'Invalid JSON body' }, 400);
    return saved(await this.editorial.createDraft(input, editor), 201);
  }

  @Put('/posts/:id')
  async update(request: StrataAnalogRequest) {
    const editor = await this.editorial.resolveEditor(request.headers);
    if (!editor) return envelope({ error: 'Unauthorized' }, 401);
    const input = toInput(await request.readJson().catch(() => null));
    if (!input) return envelope({ error: 'Invalid JSON body' }, 400);
    return saved(await this.editorial.updatePost(request.params['id'] ?? '', input, editor));
  }

  @Delete('/posts/:id')
  async remove(request: StrataAnalogRequest) {
    const editor = await this.editorial.resolveEditor(request.headers);
    if (!editor) return envelope({ error: 'Unauthorized' }, 401);
    const result = await this.editorial.deletePost(request.params['id'] ?? '', editor);
    return result.kind === 'deleted'
      ? new Response(null, { status: 204, headers: PRIVATE })
      : failure(result.kind);
  }
}
