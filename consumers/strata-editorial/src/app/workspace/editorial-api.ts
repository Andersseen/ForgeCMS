/** Browser-side client for the Strata editorial controller (`/api/editorial/*`). Same-origin, cookie session. */
export interface WorkspacePost {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly status: 'draft' | 'published';
  readonly byline: string;
  readonly updatedAt: string;
  readonly canChangeStatus: boolean;
  readonly canDelete: boolean;
}

export interface EditablePost extends WorkspacePost {
  readonly text: string;
}

export interface PostFields {
  readonly title: string;
  readonly slug: string;
  readonly summary: string;
  readonly text: string;
}

export interface PageMeta {
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
  readonly hasNextPage: boolean;
}

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T; readonly meta?: PageMeta }
  | {
      readonly ok: false;
      readonly status: number;
      readonly errors: Readonly<Record<string, string>>;
      readonly code?: string;
    };

async function call<T>(url: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  try {
    const response = await fetch(url, {
      credentials: 'same-origin',
      ...init,
      headers: { ...(init.body ? { 'content-type': 'application/json' } : {}) }
    });
    if (response.status === 204) return { ok: true, data: undefined as T };
    const body = (await response.json().catch(() => ({}))) as {
      data?: T;
      details?: Record<string, string>;
      meta?: PageMeta;
      code?: string;
    };
    if (response.ok) {
      return { ok: true, data: body.data as T, ...(body.meta && { meta: body.meta }) };
    }
    return {
      ok: false,
      status: response.status,
      errors: body.details ?? {},
      ...(body.code !== undefined && { code: body.code })
    };
  } catch {
    return { ok: false, status: 0, errors: {} };
  }
}

export const editorialApi = {
  workspace: (q: string, status: string, offset = 0) =>
    call<WorkspacePost[]>(
      `/api/editorial/workspace?${new URLSearchParams({ ...(q && { q }), ...(status && { status }), ...(offset > 0 && { offset: String(offset) }) })}`
    ),
  read: (id: string) => call<EditablePost>(`/api/editorial/posts/${encodeURIComponent(id)}/edit`),
  create: (fields: PostFields) =>
    call<EditablePost>('/api/editorial/posts', { method: 'POST', body: JSON.stringify(fields) }),
  update: (id: string, fields: PostFields, revision: string) =>
    call<EditablePost>(`/api/editorial/posts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ ...fields, revision })
    }),
  remove: (id: string) =>
    call<void>(`/api/editorial/posts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  setStatus: (id: string, status: 'draft' | 'published') =>
    call<EditablePost>(`/api/editorial/posts/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status })
    }),
  signOut: () => call<void>('/api/account/logout', { method: 'POST' })
};
