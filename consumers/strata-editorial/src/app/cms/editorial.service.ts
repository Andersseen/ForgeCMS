import '@strata-sc/server-components/server-only';

import type { CmsUser, RichTextNode } from '@forge-cms/core';
import { isForgeError } from '@forge-cms/runtime';

import type { EditorialRuntime } from './runtime';

/** The authenticated caller, as ForgeCMS's session adapter resolved it from THIS request's headers. */
export interface Editor {
  readonly id: string;
  readonly role: string;
  readonly name: string;
}

export type PostStatus = 'draft' | 'published';

/**
 * The public projection of a post. It is the ONLY shape that leaves the service toward HTML, JSON or a
 * client island: no author email, no session data, no internal fields, no raw database row.
 */
export interface PostView {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly paragraphs: readonly string[];
  readonly status: PostStatus;
  readonly byline: string;
  readonly updatedAt: string;
  /** Whether the CALLER may change this post's status (decided by ForgeCMS's update access rule). */
  readonly canChangeStatus: boolean;
  /** Whether the CALLER may delete it (ForgeCMS's delete rule: admins). UI hint only; the server re-checks. */
  readonly canDelete: boolean;
}

/** The editable fields. Author and status are NEVER taken from the client (author = session; status = its own route). */
export interface PostInput {
  readonly title?: unknown;
  readonly slug?: unknown;
  readonly summary?: unknown;
  readonly text?: unknown;
  /** Updates only: the `updatedAt` of the post as the editing session read it. Never stored. */
  readonly revision?: unknown;
}

/** A post as the editor form needs it: the public projection plus the plain-text body. */
export interface EditablePost extends PostView {
  readonly text: string;
}

export type SaveResult =
  | { readonly kind: 'saved'; readonly post: EditablePost }
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'not-found' }
  /** The post changed after this session read it. Nothing was written. */
  | { readonly kind: 'stale' }
  /** A domain conflict with other content, e.g. a slug already in use. */
  | { readonly kind: 'duplicate'; readonly errors: Readonly<Record<string, string>> }
  | { readonly kind: 'invalid'; readonly errors: Readonly<Record<string, string>> };

export type DeleteResult =
  | { readonly kind: 'deleted' }
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'not-found' };

export interface WorkspaceQuery {
  readonly q?: string;
  readonly status?: 'draft' | 'published' | 'all';
  /** Page size, 1..100 (default 20). Out-of-range values are clamped. */
  readonly limit?: number;
  /** Number of matching posts to skip (default 0). */
  readonly offset?: number;
}

export interface WorkspacePage {
  readonly posts: readonly PostView[];
  /** Posts matching the search and status that the caller may read, across all pages. */
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

export const WORKSPACE_PAGE_SIZE = 20;
/** D1 rejects a LIKE pattern over 50 bytes; two of them are the surrounding wildcards. */
const MAX_SEARCH_BYTES = 48;

const LIMITS = { title: 200, slug: 120, summary: 500, text: 50_000 } as const;

export interface PostSummary {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly byline: string;
}

export type StatusChange =
  | { readonly kind: 'changed'; readonly post: PostView }
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'invalid' };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Server-side application service. It owns no business rule of its own: identity comes from ForgeCMS's
 * session adapter, visibility and write permission from the collection access rules, and every read/write
 * goes through the Local API with `overrideAccess: false` and the resolved user. Constructed per request
 * with an explicit runtime dependency (no Angular DI, so it runs on workerd too).
 */
export class EditorialService {
  constructor(private readonly runtime: EditorialRuntime) {}

  /**
   * Resolves the caller from the request's own session cookie / bearer token. Anything else that might
   * look like identity (a query parameter, an `x-user` header, the URL) is ignored by construction.
   */
  async resolveEditor(headers: Headers): Promise<Editor | null> {
    const auth = this.runtime.adapters.auth;
    if (!auth.requireAuth) return null;
    try {
      const user = await auth.requireAuth(new Request('http://editorial.internal/', { headers }));
      return toEditor(user);
    } catch {
      return null;
    }
  }

  async listPublished(limit = 20): Promise<PostSummary[]> {
    const result = await this.runtime.find({
      collection: 'posts',
      user: null,
      overrideAccess: false,
      status: 'published',
      sort: 'updated_at',
      order: 'desc',
      limit
    });
    const records = result.docs as Record<string, unknown>[];
    const names = await this.bylines(records);
    return records.map((record) => ({
      slug: String(record['slug'] ?? ''),
      title: String(record['title'] ?? ''),
      summary: String(record['summary'] ?? ''),
      byline: bylineOf(names, record['author'])
    }));
  }

  /**
   * One post as the caller may see it, or `null`. Anonymous callers and editors reading somebody else's
   * draft both get `null`: a protected draft is indistinguishable from a missing post.
   */
  async readBySlug(slug: string, editor: Editor | null): Promise<PostView | null> {
    if (!SLUG.test(slug)) return null;
    const doc = await this.runtime.findOne({
      collection: 'posts',
      where: { slug: { eq: slug } },
      user: toCmsUser(editor),
      overrideAccess: false,
      status: editor ? 'all' : 'published'
    });
    return doc ? this.toView(doc as Record<string, unknown>, editor) : null;
  }

  async readById(id: string, editor: Editor | null): Promise<PostView | null> {
    if (!ID.test(id)) return null;
    try {
      const doc = await this.runtime.findByID({
        collection: 'posts',
        id,
        user: toCmsUser(editor),
        overrideAccess: false
      });
      return this.toView(doc as Record<string, unknown>, editor);
    } catch (error) {
      if (isForgeError(error) && (error.status === 404 || error.status === 403)) return null;
      throw error;
    }
  }

  /** Publish or unpublish. ForgeCMS's `update` access rule decides; a refusal is reported as not-found. */
  async changeStatus(id: string, status: unknown, editor: Editor | null): Promise<StatusChange> {
    if (!editor) return { kind: 'unauthenticated' };
    if (status !== 'draft' && status !== 'published') return { kind: 'invalid' };
    // Read first, as the caller: an id the caller cannot see must not reveal whether it exists.
    if (!(await this.readById(id, editor))) return { kind: 'not-found' };
    try {
      const doc = await this.runtime.update({
        collection: 'posts',
        id,
        data: { _status: status },
        user: toCmsUser(editor),
        overrideAccess: false
      });
      return { kind: 'changed', post: await this.toView(doc as Record<string, unknown>, editor) };
    } catch (error) {
      if (isForgeError(error) && (error.status === 403 || error.status === 404)) {
        return { kind: 'not-found' };
      }
      if (isForgeError(error) && error.status === 400) return { kind: 'invalid' };
      throw error;
    }
  }

  /**
   * One page of the editorial workspace: the posts THIS caller may read (ForgeCMS's read rule: own drafts +
   * published for editors, everything for admins). Search and status are part of the database query, so they
   * apply before pagination and `total` counts every match. ForgeCMS ANDs them with the access rule.
   */
  async listWorkspace(editor: Editor | null, query: WorkspaceQuery = {}): Promise<WorkspacePage> {
    const limit = clamp(query.limit, WORKSPACE_PAGE_SIZE, 1, 100);
    const offset = clamp(query.offset, 0, 0, 1_000_000);
    if (!editor) return { posts: [], total: 0, limit, offset };
    const needle = searchTerm(query.q);
    const result = await this.runtime.find({
      collection: 'posts',
      user: toCmsUser(editor),
      overrideAccess: false,
      status: query.status ?? 'all',
      ...(needle !== '' && {
        where: { or: [{ title: { contains: needle } }, { summary: { contains: needle } }] }
      }),
      // `id` breaks ties, so a post can neither repeat nor vanish between two pages.
      sort: [
        { field: 'updated_at', order: 'desc' },
        { field: 'id', order: 'asc' }
      ],
      limit,
      offset
    });
    const records = result.docs as Record<string, unknown>[];
    const names = await this.bylines(records);
    return {
      posts: records.map((record) => viewOf(record, editor, bylineOf(names, record['author']))),
      total: result.totalDocs,
      limit,
      offset
    };
  }

  /** One post for the editor form (title, slug, summary, plain text), only if the caller may update it. */
  async readForEdit(id: string, editor: Editor | null): Promise<EditablePost | null> {
    const post = await this.readById(id, editor);
    if (!post || !post.canChangeStatus) return null;
    return { ...post, text: post.paragraphs.join('\n\n') };
  }

  /** New posts are ALWAYS drafts authored by the session user; ForgeCMS's `create` rule decides who may. */
  async createDraft(input: PostInput, editor: Editor | null): Promise<SaveResult> {
    if (!editor) return { kind: 'unauthenticated' };
    const checked = validateInput(input, true);
    if (!checked.ok) return { kind: 'invalid', errors: checked.errors };
    try {
      const doc = await this.runtime.create({
        collection: 'posts',
        data: { ...checked.data, author: editor.id, _status: 'draft' },
        user: toCmsUser(editor),
        overrideAccess: false
      });
      return { kind: 'saved', post: await this.toEditable(doc as Record<string, unknown>, editor) };
    } catch (error) {
      return mapWriteError(error);
    }
  }

  /**
   * Edits content only. The publication status keeps its value; `author` cannot be reassigned here.
   *
   * `input.revision` is required: the write applies only if the post is still at that revision. The check
   * is part of the update access rule, which ForgeCMS re-evaluates inside the write itself, so two sessions
   * holding the same revision cannot both commit.
   */
  async updatePost(id: string, input: PostInput, editor: Editor | null): Promise<SaveResult> {
    if (!editor) return { kind: 'unauthenticated' };
    const checked = validateInput(input, false);
    if (!checked.ok) return { kind: 'invalid', errors: checked.errors };
    const current = await this.readById(id, editor);
    if (!current) return { kind: 'not-found' };
    if (!current.canChangeStatus) return { kind: 'forbidden' };
    const revision = input.revision;
    if (typeof revision !== 'string' || Number.isNaN(Date.parse(revision))) {
      return { kind: 'invalid', errors: { form: 'Reload the post before saving.' } };
    }
    if (current.updatedAt !== revision) return { kind: 'stale' };
    // `updated_at` has millisecond resolution: this write must stamp a later one than the revision.
    while (Date.now() <= Date.parse(revision)) await new Promise((done) => setTimeout(done, 1));
    try {
      const doc = await this.runtime.update({
        collection: 'posts',
        id,
        data: checked.data,
        user: { ...toCmsUser(editor)!, metadata: { editorialRevision: revision } },
        overrideAccess: false
      });
      return { kind: 'saved', post: await this.toEditable(doc as Record<string, unknown>, editor) };
    } catch (error) {
      if (isForgeError(error) && error.code === 'CONCURRENT_MODIFICATION') return { kind: 'stale' };
      // A revision that moved before ForgeCMS read the document is refused by the access rule.
      if (isForgeError(error) && error.status === 403) {
        const latest = await this.readById(id, editor);
        if (latest && latest.updatedAt !== revision) return { kind: 'stale' };
      }
      return mapWriteError(error);
    }
  }

  /** Delete is ForgeCMS's `delete` rule (admins). A caller who can see the post but not delete it gets `forbidden`. */
  async deletePost(id: string, editor: Editor | null): Promise<DeleteResult> {
    if (!editor) return { kind: 'unauthenticated' };
    if (!(await this.readById(id, editor))) return { kind: 'not-found' };
    try {
      await this.runtime.delete({
        collection: 'posts',
        id,
        user: toCmsUser(editor),
        overrideAccess: false
      });
      return { kind: 'deleted' };
    } catch (error) {
      if (isForgeError(error) && error.status === 403) return { kind: 'forbidden' };
      if (isForgeError(error) && error.status === 404) return { kind: 'not-found' };
      throw error;
    }
  }

  private async toEditable(record: Record<string, unknown>, editor: Editor): Promise<EditablePost> {
    const view = await this.toView(record, editor);
    return { ...view, text: view.paragraphs.join('\n\n') };
  }

  private async toView(record: Record<string, unknown>, editor: Editor | null): Promise<PostView> {
    const names = await this.bylines([record]);
    return viewOf(record, editor, bylineOf(names, record['author']));
  }

  /**
   * Bylines are public by editorial decision: trusted server code reads the authors' display names only,
   * in ONE query per page. The users collection itself stays private (emails, roles and session data never
   * leave this method).
   */
  private async bylines(
    records: readonly Record<string, unknown>[]
  ): Promise<ReadonlyMap<string, string>> {
    const ids = [...new Set(records.map((record) => record['author']))].filter(
      (id): id is string => typeof id === 'string' && ID.test(id)
    );
    if (ids.length === 0) return new Map();
    try {
      const result = await this.runtime.find({
        collection: 'users',
        where: { id: { in: ids } },
        limit: ids.length
      });
      return new Map(
        (result.docs as Record<string, unknown>[]).flatMap((author) => {
          const name = author['name'];
          return typeof name === 'string' && name.trim() !== ''
            ? [[String(author['id']), name] as const]
            : [];
        })
      );
    } catch {
      return new Map();
    }
  }
}

const bylineOf = (names: ReadonlyMap<string, string>, authorId: unknown): string =>
  (typeof authorId === 'string' ? names.get(authorId) : undefined) ?? 'Staff writer';

function viewOf(record: Record<string, unknown>, editor: Editor | null, byline: string): PostView {
  const authorId = typeof record['author'] === 'string' ? record['author'] : null;
  return {
    id: String(record['id']),
    slug: String(record['slug'] ?? ''),
    title: String(record['title'] ?? ''),
    summary: String(record['summary'] ?? ''),
    paragraphs: toParagraphs(record['body']),
    status: record['_status'] === 'published' ? 'published' : 'draft',
    byline,
    updatedAt: String(record['updated_at'] ?? ''),
    canChangeStatus:
      editor !== null &&
      (editor.role === 'admin' || (editor.role === 'editor' && authorId === editor.id)),
    canDelete: editor?.role === 'admin'
  };
}

const clamp = (value: number | undefined, fallback: number, min: number, max: number): number =>
  value === undefined || !Number.isInteger(value) ? fallback : Math.min(max, Math.max(min, value));

/** Trimmed and cut, on a character boundary, to what every supported database accepts. */
function searchTerm(raw: string | undefined): string {
  let term = '';
  let bytes = 0;
  for (const char of (raw ?? '').trim()) {
    bytes += new TextEncoder().encode(char).byteLength;
    if (bytes > MAX_SEARCH_BYTES) break;
    term += char;
  }
  return term;
}

function toEditor(user: CmsUser): Editor {
  return { id: user.id, role: user.role ?? 'viewer', name: user.name ?? 'Editor' };
}

function toCmsUser(editor: Editor | null): CmsUser | null {
  return editor ? { id: editor.id, role: editor.role, name: editor.name } : null;
}

/** Rich text → plain paragraphs. Rendering is text-only: no HTML from the database reaches the page. */
function toParagraphs(body: unknown): string[] {
  if (!Array.isArray(body)) return [];
  const text = (node: RichTextNode): string =>
    typeof node.text === 'string' ? node.text : (node.children ?? []).map(text).join('');
  return (body as RichTextNode[]).map(text).filter((paragraph) => paragraph.trim() !== '');
}

function mapWriteError(error: unknown): SaveResult {
  if (isForgeError(error)) {
    if (error.status === 403) return { kind: 'forbidden' };
    if (error.status === 404) return { kind: 'not-found' };
    // A safe, field-level message (never the raw error text).
    if (error.code === 'UNIQUE_CONSTRAINT') {
      return { kind: 'duplicate', errors: { slug: 'This slug is already in use.' } };
    }
    if (error.code === 'CONCURRENT_MODIFICATION') return { kind: 'stale' };
    if (error.status === 400 || error.status === 422) {
      return {
        kind: 'invalid',
        errors: { form: 'The post could not be saved. Check the fields.' }
      };
    }
  }
  throw error;
}

type Checked =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; errors: Record<string, string> };

/** Strict, bounded input checking. Unknown keys never reach the Local API (the caller built `PostInput` itself). */
function validateInput(input: PostInput, creating: boolean): Checked {
  const errors: Record<string, string> = {};
  const data: Record<string, unknown> = {};
  const str = (value: unknown, max: number, field: string): string | undefined => {
    if (value === undefined) return undefined;
    if (typeof value !== 'string') {
      errors[field] = 'Must be text.';
      return undefined;
    }
    if (value.length > max) errors[field] = `Must be at most ${max} characters.`;
    return value;
  };
  const title = str(input.title, LIMITS.title, 'title');
  if (title !== undefined) {
    if (title.trim() === '') errors['title'] = 'Title is required.';
    else data['title'] = title.trim();
  } else if (creating) errors['title'] = 'Title is required.';
  const slug = str(input.slug, LIMITS.slug, 'slug');
  if (slug !== undefined && slug.trim() !== '') {
    if (!SLUG.test(slug.trim()))
      errors['slug'] = 'Use lowercase letters, digits and single hyphens.';
    else data['slug'] = slug.trim();
  }
  const summary = str(input.summary, LIMITS.summary, 'summary');
  if (summary !== undefined) data['summary'] = summary.trim();
  const text = str(input.text, LIMITS.text, 'text');
  if (text !== undefined) {
    data['body'] = text
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.trim())
      .filter((paragraph) => paragraph !== '')
      .map((paragraph) => ({ type: 'paragraph', children: [{ type: 'text', text: paragraph }] }));
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, data };
}
