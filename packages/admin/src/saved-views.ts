import { isValidFilter, sortFilters, type ListFilter } from './list-filters.js';
import type { ListSort, ListStatus } from './list-state.js';
import type { CollectionMeta } from '@forge-cms/angular';

/** A saved view: list configuration only — never document content, credentials or ids. */
export interface SavedView {
  id: string;
  name: string;
  search: string;
  status: ListStatus;
  sort: ListSort | null;
  filters: ListFilter[];
}

/** The persisted document (versioned so a later format can be migrated or ignored). */
export interface SavedViewsDocument {
  v: 1;
  /** Editor-chosen columns for this collection; `null` = follow the host/default columns. */
  columns: string[] | null;
  views: SavedView[];
}

export const SAVED_VIEWS_VERSION = 1;
export const MAX_SAVED_VIEWS = 20;
export const MAX_VIEW_NAME_LENGTH = 60;

export const EMPTY_SAVED_VIEWS: SavedViewsDocument = { v: 1, columns: null, views: [] };

/**
 * The storage key: namespaced by user and collection, so one browser shared by two editors (or two
 * collections) never mixes or leaks views. The user id is part of the *key*, never the value.
 */
export function savedViewsKey(userId: string | null | undefined, collection: string): string {
  return `forge-cms:views:v1:${userId ?? 'anonymous'}:${collection}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses stored text defensively. Anything malformed — bad JSON, a different version, wrong types,
 * fields no longer in the schema — degrades to what is still valid (down to an empty document); it
 * never throws and never trusts stored values: each filter is re-validated against the live schema.
 */
export function parseSavedViews(
  raw: string | null | undefined,
  collection: Pick<CollectionMeta, 'fieldDefinitions' | 'drafts'>
): SavedViewsDocument {
  if (raw === null || raw === undefined || raw.length > 100_000) return EMPTY_SAVED_VIEWS;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY_SAVED_VIEWS;
  }
  if (!isRecord(parsed) || parsed['v'] !== SAVED_VIEWS_VERSION) return EMPTY_SAVED_VIEWS;

  const names = new Set(collection.fieldDefinitions.map((field) => field.name));
  const sortable = new Set([...names, 'created_at', 'updated_at']);

  const columns =
    Array.isArray(parsed['columns']) && parsed['columns'].every((c) => typeof c === 'string')
      ? (parsed['columns'] as string[]).filter((c) => names.has(c))
      : null;

  const views: SavedView[] = [];
  const ids = new Set<string>();
  for (const entry of Array.isArray(parsed['views']) ? parsed['views'] : []) {
    if (views.length >= MAX_SAVED_VIEWS || !isRecord(entry)) continue;
    const { id, name, search, status, sort, filters } = entry;
    if (typeof id !== 'string' || id === '' || ids.has(id)) continue;
    if (typeof name !== 'string' || name.trim() === '') continue;
    const cleanSort =
      isRecord(sort) &&
      typeof sort['field'] === 'string' &&
      sortable.has(sort['field']) &&
      (sort['order'] === 'asc' || sort['order'] === 'desc')
        ? { field: sort['field'], order: sort['order'] as 'asc' | 'desc' }
        : null;
    const cleanFilters: ListFilter[] = [];
    for (const f of Array.isArray(filters) ? filters : []) {
      if (!isRecord(f)) continue;
      const candidate = { field: f['field'], op: f['op'], value: f['value'] } as ListFilter;
      if (
        typeof candidate.field === 'string' &&
        typeof candidate.op === 'string' &&
        typeof candidate.value === 'string' &&
        isValidFilter(collection.fieldDefinitions, candidate)
      ) {
        cleanFilters.push(candidate);
      }
    }
    ids.add(id);
    views.push({
      id,
      name: name.trim().slice(0, MAX_VIEW_NAME_LENGTH),
      search: typeof search === 'string' ? search.slice(0, 200) : '',
      status:
        collection.drafts === true && (status === 'draft' || status === 'published')
          ? status
          : 'all',
      sort: cleanSort,
      filters: sortFilters(cleanFilters)
    });
  }
  return { v: 1, columns, views };
}

export function serializeSavedViews(doc: SavedViewsDocument): string {
  return JSON.stringify(doc);
}

/** A new, collision-free id without needing a CSPRNG (ids only name local views). */
export function newViewId(existing: readonly SavedView[]): string {
  let n = existing.length + 1;
  const ids = new Set(existing.map((view) => view.id));
  while (ids.has(`view-${n}`)) n++;
  return `view-${n}`;
}

export type ViewResult =
  | { ok: true; doc: SavedViewsDocument }
  | { ok: false; reason: 'name' | 'limit' };

function cleanName(name: string): string | null {
  const trimmed = name.trim().slice(0, MAX_VIEW_NAME_LENGTH);
  return trimmed === '' ? null : trimmed;
}

export function addView(
  doc: SavedViewsDocument,
  name: string,
  view: Omit<SavedView, 'id' | 'name'>
): ViewResult {
  const clean = cleanName(name);
  if (clean === null) return { ok: false, reason: 'name' };
  if (doc.views.length >= MAX_SAVED_VIEWS) return { ok: false, reason: 'limit' };
  return {
    ok: true,
    doc: { ...doc, views: [...doc.views, { ...view, id: newViewId(doc.views), name: clean }] }
  };
}

export function updateView(
  doc: SavedViewsDocument,
  id: string,
  view: Omit<SavedView, 'id' | 'name'>
): SavedViewsDocument {
  return { ...doc, views: doc.views.map((v) => (v.id === id ? { ...v, ...view } : v)) };
}

export function renameView(doc: SavedViewsDocument, id: string, name: string): ViewResult {
  const clean = cleanName(name);
  if (clean === null) return { ok: false, reason: 'name' };
  return {
    ok: true,
    doc: { ...doc, views: doc.views.map((v) => (v.id === id ? { ...v, name: clean } : v)) }
  };
}

export function deleteView(doc: SavedViewsDocument, id: string): SavedViewsDocument {
  return { ...doc, views: doc.views.filter((v) => v.id !== id) };
}
