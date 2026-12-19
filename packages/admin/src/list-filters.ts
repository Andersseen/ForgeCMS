import type { FieldMeta } from '@forge-cms/angular';

/**
 * Operators the editorial filter builder may offer (spec 117). They are exactly the `DatabaseWhere`
 * operators every adapter implements identically (InMemory, libSQL, D1). `ne` is deliberately absent:
 * its behaviour against a NULL/unset value differs between adapters (documented on `DatabaseWhere`),
 * so offering "not equals" would give different answers on different hosts. `in`/`containsValue` are
 * not offered either — nothing in the editor needs them yet.
 */
export type FilterOperator = 'contains' | 'eq' | 'gt' | 'gte' | 'lt' | 'lte';

export const FILTER_OPERATORS: readonly FilterOperator[] = [
  'contains',
  'eq',
  'gt',
  'gte',
  'lt',
  'lte'
];

/** One predicate. `value` is the raw, editable string; {@link coerceFilterValue} types it. */
export interface ListFilter {
  field: string;
  op: FilterOperator;
  value: string;
}

/** Hard bounds so a crafted URL cannot make the server do unbounded work. */
export const MAX_FILTERS = 8;
export const MAX_FILTER_VALUE_LENGTH = 200;

const TEXT_KINDS = new Set(['text', 'slug', 'email']);

/** Operators the schema + backend support for one field. Empty = the field cannot be filtered. */
export function operatorsFor(field: FieldMeta): FilterOperator[] {
  if (field.localized === true) return []; // stored per locale: a flat comparison would be wrong
  if (TEXT_KINDS.has(field.kind)) return ['contains', 'eq'];
  switch (field.kind) {
    case 'number':
      return ['eq', 'gt', 'gte', 'lt', 'lte'];
    case 'date':
      // A date-time is an instant: equality on it is never what an editor means.
      return field.withTime === true
        ? ['gt', 'gte', 'lt', 'lte']
        : ['eq', 'gt', 'gte', 'lt', 'lte'];
    case 'boolean':
    case 'select':
      return ['eq'];
    default:
      return [];
  }
}

/** The fields an editor can filter on, in schema order. */
export function filterableFields(fields: readonly FieldMeta[]): FieldMeta[] {
  return fields.filter((field) => operatorsFor(field).length > 0);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:\d{2})?)?$/;

/**
 * Converts a filter's raw value to the typed value the API expects, or `undefined` when it is not
 * valid for the field — the single validity check shared by the URL parser and the filter form.
 */
export function coerceFilterValue(field: FieldMeta, op: FilterOperator, raw: string): unknown {
  if (!operatorsFor(field).includes(op)) return undefined;
  if (raw.length > MAX_FILTER_VALUE_LENGTH) return undefined;
  switch (field.kind) {
    case 'number': {
      if (raw.trim() === '') return undefined;
      const value = Number(raw);
      return Number.isFinite(value) ? value : undefined;
    }
    case 'date': {
      if (!ISO_DATE.test(raw)) return undefined;
      // The runtime stores every date as a full ISO instant (a calendar date is UTC midnight), so the
      // comparison value must be that instant too: a bare `2026-06-15` would sort *before* the stored
      // `2026-06-15T00:00:00.000Z`, making "is" match nothing and "on or before" miss the day itself.
      const instant = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw);
      return Number.isNaN(instant.getTime()) ? undefined : instant.toISOString();
    }
    case 'boolean':
      return raw === 'true' ? true : raw === 'false' ? false : undefined;
    case 'select':
      return field.options?.includes(raw) === true ? raw : undefined;
    default:
      return raw.trim() === '' ? undefined : raw;
  }
}

/** Whether `filter` is valid for `fields` (known field, supported operator, well-typed value). */
export function isValidFilter(fields: readonly FieldMeta[], filter: ListFilter): boolean {
  const field = fields.find((candidate) => candidate.name === filter.field);
  return field !== undefined && coerceFilterValue(field, filter.op, filter.value) !== undefined;
}

/** Stable order so equivalent filter sets always serialise (and de-duplicate) identically. */
export function sortFilters(filters: readonly ListFilter[]): ListFilter[] {
  return [...filters].sort(
    (a, b) =>
      a.field.localeCompare(b.field, 'en') ||
      FILTER_OPERATORS.indexOf(a.op) - FILTER_OPERATORS.indexOf(b.op) ||
      a.value.localeCompare(b.value, 'en')
  );
}

/**
 * The `where` conditions for a filter set — one entry per filter, each a single-field operator
 * object, ready to AND together. Invalid filters are dropped, never sent.
 */
export function filtersToConditions(
  fields: readonly FieldMeta[],
  filters: readonly ListFilter[]
): Record<string, unknown>[] {
  const conditions: Record<string, unknown>[] = [];
  for (const filter of filters) {
    const field = fields.find((candidate) => candidate.name === filter.field);
    if (field === undefined) continue;
    const value = coerceFilterValue(field, filter.op, filter.value);
    if (value === undefined) continue;
    conditions.push({ [filter.field]: { [filter.op]: value } });
  }
  return conditions;
}
