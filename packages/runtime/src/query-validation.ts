import { canonicalDecimal } from '@forge-cms/core';
import type { CollectionDefinition } from '@forge-cms/core';
import type { DatabaseWhere, SortInput, WhereOperator } from '@forge-cms/db';
import { WHERE_OPERATORS, normalizeSort } from '@forge-cms/db';
import { InvalidQueryError, UnknownFieldError } from './errors.js';
import { fieldOf } from './field-access.js';

const DEFAULT_MAX_DEPTH = 6;
const KNOWN_OPERATORS = new Set<string>(WHERE_OPERATORS);

/** `id`/`created_at`/`updated_at` always exist; `_status` only on a `drafts: true` collection. */
function queryableSystemFields(collection: CollectionDefinition): Set<string> {
  const fields = new Set(['id', 'created_at', 'updated_at']);
  if (collection.drafts === true) fields.add('_status');
  return fields;
}

function assertKnownField(
  collection: CollectionDefinition,
  systemFields: Set<string>,
  key: string
): void {
  if (systemFields.has(key) || fieldOf(collection, key)) return;
  throw new UnknownFieldError(`Unknown filter field '${key}' for collection '${collection.slug}'`);
}

type QueryKind = 'text' | 'number' | 'decimal' | 'boolean' | 'date' | 'references' | 'json';

/** How a field's stored value can be compared. `localized` text is one value per locale: `contains` only. */
function queryKindOf(
  collection: CollectionDefinition,
  key: string
): { kind: QueryKind; localized: boolean } {
  const field = fieldOf(collection, key);
  if (!field) {
    return {
      kind: key === 'created_at' || key === 'updated_at' ? 'date' : 'text',
      localized: false
    };
  }
  const localized = field.options.localized === true;
  switch (field.kind) {
    case 'number':
    case 'decimal':
    case 'boolean':
    case 'date':
      return { kind: field.kind, localized };
    case 'relation':
      return { kind: field.options.many === true ? 'references' : 'text', localized };
    case 'json':
    case 'richtext':
    case 'group':
    case 'array':
    case 'blocks':
      return { kind: 'json', localized };
    default:
      return { kind: 'text', localized };
  }
}

const VALUE_NAMES: Record<QueryKind, string> = {
  text: 'a string',
  number: 'a finite number',
  decimal: 'a decimal string',
  boolean: 'a boolean',
  date: 'a date (a Date or an ISO-8601 string)',
  references: 'a document id or a list of them',
  json: 'a JSON value'
};

function isValueOf(kind: QueryKind, value: unknown): boolean {
  switch (kind) {
    case 'text':
    case 'decimal':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'date':
      return (
        (value instanceof Date || typeof value === 'string') &&
        !Number.isNaN(new Date(value).getTime())
      );
    case 'references':
      return (
        typeof value === 'string' ||
        (Array.isArray(value) && value.every((v) => typeof v === 'string'))
      );
    case 'json':
      return typeof value !== 'function' && typeof value !== 'symbol' && typeof value !== 'bigint';
  }
}

/**
 * Validates one field's condition: operator names, argument shapes and value types, so the same query is
 * either answered identically by every adapter or refused here with a `400` (spec 120).
 *
 * A plain object without any operator name is a literal value, which only a JSON-valued field can equal
 * (`where: { metadata: { source: 'x' } }`); on any other field it can only be a mistyped operator. Mixing
 * known and unknown operator names is refused everywhere.
 */
function assertValidCondition(
  collection: CollectionDefinition,
  key: string,
  condition: unknown,
  constraint: boolean
): void {
  const { kind, localized } = queryKindOf(collection, key);
  const field = fieldOf(collection, key);
  const scale = field?.kind === 'decimal' ? field.options.scale : undefined;
  const expectValue = (value: unknown) => {
    if (value === null || (value === undefined && constraint)) return;
    // A decimal is compared as the text it is stored as: '19.9' would silently never match a stored '19.90'.
    if (scale !== undefined && value !== undefined && canonicalDecimal(value, scale) !== value) {
      throw new InvalidQueryError(
        `Invalid filter value for field '${key}': expected a decimal string with exactly ${scale} ` +
          `decimals, such as '${canonicalDecimal('19', scale)}', or null`
      );
    }
    if (isValueOf(kind, value)) return;
    if (value === undefined) throw new InvalidQueryError(`Missing filter value for field '${key}'`);
    throw new InvalidQueryError(
      `Invalid filter value for field '${key}': expected ${VALUE_NAMES[kind]} or null`
    );
  };

  if (
    condition === null ||
    typeof condition !== 'object' ||
    Array.isArray(condition) ||
    condition instanceof Date
  ) {
    expectValue(condition);
    return;
  }

  const keys = Object.keys(condition);
  const unknown = keys.find((k) => !KNOWN_OPERATORS.has(k));
  if (unknown !== undefined || keys.length === 0) {
    if (kind === 'json' && !keys.some((k) => KNOWN_OPERATORS.has(k))) return; // a literal object
    throw new InvalidQueryError(
      unknown === undefined
        ? `Missing filter operator for field '${key}'`
        : `Unknown operator '${unknown}' for field '${key}'`
    );
  }

  // `{ gte: from, lt: undefined }` is an open range, as it always was; nothing but `undefined` is a mistake.
  const operands = Object.entries(condition).filter(([, value]) => value !== undefined);
  if (operands.length === 0) expectValue(undefined);

  for (const [operator, value] of operands) {
    const refuse = (reason: string) =>
      new InvalidQueryError(`Invalid '${operator}' filter for field '${key}': ${reason}`);
    switch (operator as WhereOperator) {
      case 'eq':
      case 'ne':
        expectValue(value);
        break;
      case 'in':
        if (!Array.isArray(value)) throw refuse('expected a list of values');
        for (const item of value) expectValue(item);
        break;
      case 'gt':
      case 'gte':
      case 'lt':
      case 'lte':
        if (kind === 'decimal') {
          throw refuse('decimals are stored as text, whose order is not numeric');
        }
        if (kind === 'json' || kind === 'references' || localized) {
          throw refuse('this field has no order');
        }
        if (value === null) throw refuse(`expected ${VALUE_NAMES[kind]}`);
        expectValue(value);
        break;
      case 'contains':
        if (kind !== 'text' && kind !== 'date') {
          throw refuse(
            kind === 'references' ? `use 'containsValue' instead` : 'this field is not text'
          );
        }
        if (typeof value !== 'string') throw refuse('expected a string');
        break;
      case 'containsValue':
        if (kind !== 'references') {
          throw new InvalidQueryError(
            `The 'containsValue' operator is only valid on relation fields with 'many', not '${key}'`
          );
        }
        if (typeof value !== 'string') throw refuse('expected a document id');
        break;
    }
  }
}

/**
 * Validates a `DatabaseWhere` (flat or nested `and`/`or`) against a collection's real fields before it
 * ever reaches an adapter — the single gate shared by `find`/`count`/`findOne` (spec 050 §4). Every
 * adapter also validates column names defensively, but throws a bare `Error`; this is what lets that
 * layer stay unreachable for a normal request and gives callers a stable `ForgeError` (400) instead.
 */
export function validateWhere(
  collection: CollectionDefinition,
  where: DatabaseWhere | undefined,
  opts: {
    maxDepth?: number;
    /**
     * `where` is what an access rule returned, not a caller's query: an empty group and an `undefined`
     * operand have a defined meaning there (spec 050; both match nothing) and are accepted.
     */
    constraint?: boolean;
  } = {}
): void {
  if (!where) return;
  const systemFields = queryableSystemFields(collection);
  const maxDepth = opts.maxDepth ?? DEFAULT_MAX_DEPTH;
  validateNode(collection, systemFields, where, maxDepth, 0, opts.constraint === true);
}

/**
 * Every key in a where node is validated, whatever it means — a flat field condition, or (for the
 * reserved `and`/`or` keys) a nested group — mirroring `matchesWhere`'s "every key is AND-ed
 * together" evaluation semantics (spec 050 hardening), so `and`/`or` can legally sit alongside flat
 * keys in the same object instead of one silently winning while the other goes unvalidated.
 */
function validateNode(
  collection: CollectionDefinition,
  systemFields: Set<string>,
  where: DatabaseWhere,
  maxDepth: number,
  depth: number,
  constraint: boolean
): void {
  if (depth > maxDepth) {
    throw new InvalidQueryError(`Query nesting exceeds the maximum depth of ${maxDepth}`);
  }
  if (typeof where !== 'object' || where === null || Array.isArray(where)) {
    throw new InvalidQueryError('Invalid query structure');
  }

  for (const [key, value] of Object.entries(where)) {
    if (key === 'and' || key === 'or') {
      if (!Array.isArray(value) || (value.length === 0 && !constraint)) {
        throw new InvalidQueryError(`"${key}" must be a non-empty array of query conditions`);
      }
      for (const child of value) {
        if (typeof child !== 'object' || child === null || Array.isArray(child)) {
          throw new InvalidQueryError(`Invalid query condition inside "${key}"`);
        }
        validateNode(
          collection,
          systemFields,
          child as DatabaseWhere,
          maxDepth,
          depth + 1,
          constraint
        );
      }
      continue;
    }

    assertKnownField(collection, systemFields, key);
    assertValidCondition(collection, key, value, constraint);
  }
}

/** Validates every field named in a `sort` (single field or multi-field) against the collection. */
export function validateSort(collection: CollectionDefinition, sort: SortInput | undefined): void {
  if (sort === undefined) return;
  const systemFields = queryableSystemFields(collection);
  const fields = normalizeSort(sort);
  if (fields.length === 0) {
    throw new InvalidQueryError('"sort" must name at least one field');
  }
  for (const entry of fields) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new InvalidQueryError('Invalid sort entry, expected { field, order? }');
    }
    const { field, order } = entry;
    if (typeof field !== 'string' || field.length === 0) {
      throw new InvalidQueryError('Invalid sort field');
    }
    assertKnownField(collection, systemFields, field);
    if (queryKindOf(collection, field).kind === 'decimal') {
      throw new InvalidQueryError(
        `Cannot sort by decimal field '${field}': decimals are stored as text, whose order is not numeric`
      );
    }
    if (order !== undefined && order !== 'asc' && order !== 'desc') {
      throw new InvalidQueryError(
        `Invalid sort order '${String(order)}', expected 'asc' or 'desc'`
      );
    }
  }
}
