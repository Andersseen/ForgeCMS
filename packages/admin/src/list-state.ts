import type { CollectionMeta } from '@forge-cms/angular';
import {
  FILTER_OPERATORS,
  MAX_FILTERS,
  MAX_FILTER_VALUE_LENGTH,
  isValidFilter,
  sortFilters,
  type FilterOperator,
  type ListFilter
} from './list-filters.js';

export type ListStatus = 'all' | 'draft' | 'published';

export interface ListSort {
  field: string;
  order: 'asc' | 'desc';
}

/** The navigable state of one collection list — everything the URL carries. */
export interface ListState {
  page: number;
  sort: ListSort | null;
  status: ListStatus;
  search: string;
  filters: ListFilter[];
}

export const DEFAULT_LIST_STATE: ListState = {
  page: 1,
  sort: null,
  status: 'all',
  search: '',
  filters: []
};

/** Bounds on what a URL may ask for. */
export const MAX_PAGE = 100_000;
export const MAX_SEARCH_LENGTH = 200;

/** The query parameters the list owns; anything else in the URL is left alone. */
export const LIST_PARAMS = ['q', 'status', 'sort', 'page', 'f'] as const;

/** A raw query map: one value, or several for a repeated key. */
export type RawParams = Readonly<Record<string, string | readonly string[] | undefined>>;

function first(value: string | readonly string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : value?.[0];
}

function all(value: string | readonly string[] | undefined): string[] {
  return value === undefined ? [] : typeof value === 'string' ? [value] : [...value];
}

/** `f=<field>:<op>:<value>` — the value may itself contain `:`. */
function parseFilter(raw: string): ListFilter | null {
  const a = raw.indexOf(':');
  const b = a < 0 ? -1 : raw.indexOf(':', a + 1);
  if (a <= 0 || b < 0) return null;
  const op = raw.slice(a + 1, b) as FilterOperator;
  if (!FILTER_OPERATORS.includes(op)) return null;
  return { field: raw.slice(0, a), op, value: raw.slice(b + 1) };
}

function serializeFilter(filter: ListFilter): string {
  return `${filter.field}:${filter.op}:${filter.value}`;
}

/**
 * Reads a list state out of URL parameters, validated against the collection: anything unknown,
 * malformed, over a bound or not supported by the schema is dropped, never trusted. Always returns a
 * usable state, so a hand-edited or stale URL degrades to the default view instead of an error.
 */
export function parseListState(
  params: RawParams,
  collection: Pick<CollectionMeta, 'fieldDefinitions' | 'drafts'>
): ListState {
  const fields = collection.fieldDefinitions;
  const sortable = new Set([...fields.map((f) => f.name), 'created_at', 'updated_at']);

  const rawPage = Number(first(params['page']));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, MAX_PAGE) : 1;

  const rawSort = first(params['sort']) ?? '';
  const descending = rawSort.startsWith('-');
  const sortField = descending ? rawSort.slice(1) : rawSort;
  const sort: ListSort | null = sortable.has(sortField)
    ? { field: sortField, order: descending ? 'desc' : 'asc' }
    : null;

  const rawStatus = first(params['status']);
  const status: ListStatus =
    collection.drafts === true && (rawStatus === 'draft' || rawStatus === 'published')
      ? rawStatus
      : 'all';

  const search = (first(params['q']) ?? '').slice(0, MAX_SEARCH_LENGTH);

  const seen = new Set<string>();
  const filters: ListFilter[] = [];
  for (const raw of all(params['f'])) {
    if (filters.length >= MAX_FILTERS) break;
    const filter = parseFilter(raw);
    if (filter === null || filter.value.length > MAX_FILTER_VALUE_LENGTH) continue;
    if (!isValidFilter(fields, filter)) continue;
    const key = serializeFilter(filter);
    if (seen.has(key)) continue;
    seen.add(key);
    filters.push(filter);
  }

  return { page, sort, status, search, filters: sortFilters(filters) };
}

/**
 * The URL parameters for a state. Deterministic: defaults are omitted and filters are ordered, so two
 * equivalent states always produce the same query string. Never carries documents, tokens or secrets
 * — only what {@link parseListState} reads back.
 */
export function serializeListState(state: ListState): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  const search = state.search.trim().slice(0, MAX_SEARCH_LENGTH);
  if (search !== '') out['q'] = search;
  if (state.status !== 'all') out['status'] = state.status;
  if (state.sort !== null) {
    out['sort'] = `${state.sort.order === 'desc' ? '-' : ''}${state.sort.field}`;
  }
  if (state.filters.length > 0) out['f'] = sortFilters(state.filters).map(serializeFilter);
  if (state.page > 1) out['page'] = String(state.page);
  return out;
}

/** Whether two states are the same view (page included). */
export function sameListState(a: ListState, b: ListState): boolean {
  return JSON.stringify(serializeListState(a)) === JSON.stringify(serializeListState(b));
}

/** The same view on page 1 — what changing search, status, sort or filters resets to. */
export function withoutPage(state: ListState): ListState {
  return { ...state, page: 1 };
}

/** The `where`/`sort` a state selects, minus pagination — what a saved view stores. */
export function viewOf(state: ListState): Omit<ListState, 'page'> {
  return {
    sort: state.sort,
    status: state.status,
    search: state.search,
    filters: sortFilters(state.filters)
  };
}
