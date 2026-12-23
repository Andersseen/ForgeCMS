import type {
  AnyField,
  CmsUser,
  CollectionDefinition,
  FieldAccessRule,
  FieldMap
} from '@forge-cms/core';
import type { DatabaseRecord } from '@forge-cms/db';
import { resolveFieldAccess } from './access.js';
import { AccessDeniedError, InvalidQueryError } from './errors.js';
import { fieldOf } from './fields.js';
import { getLocalizedValue, isLocalizedCollection } from './localization.js';

export { fieldOf };

export class FieldAccessError extends Error {
  constructor(
    readonly field: string,
    message = `Forbidden: cannot set field '${field}'`
  ) {
    super(message);
  }
}

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// --- nested field rules (spec 120) -----------------------------------------------------------------
//
// A field inside a `group`/`array`/`blocks` carries the same `access` options as a top-level one. A rule is
// resolved once per *schema path* (`seo.secret`, `rows.cost`, `layout.hero.token` — block slug, never a row
// index), so one decision covers every row, and it only ever narrows: a field is readable/writable when it
// and all its ancestors are.

/** What the caller may do with one nested field. Only fields that are restricted somewhere get a node. */
interface NodePolicy {
  readable: boolean;
  writable: boolean;
  /** Stored per locale (spec 121): a write that names a `locale` submits one translation, not the stored map. */
  localized: boolean;
  shape?: Shape;
}
type PolicyMap = Map<string, NodePolicy>;
type Shape =
  | { kind: 'group' | 'array'; fields: PolicyMap }
  | { kind: 'blocks'; blocks: Map<string, PolicyMap> };

type Decide = (rule: FieldAccessRule | undefined, path: string) => Promise<boolean>;
interface Deciders {
  read: Decide;
  write: Decide;
}

const NO_RULES: PolicyMap = new Map();
const nestedRules = new WeakMap<object, boolean>();

function nestedMaps(field: AnyField): { prefix: string; fields: FieldMap }[] {
  if (field.kind === 'group' || field.kind === 'array') {
    return [{ prefix: '', fields: field.options.fields }];
  }
  if (field.kind === 'blocks') {
    return field.options.blocks.map((block) => ({
      prefix: `.${block.slug}`,
      fields: block.fields as FieldMap
    }));
  }
  return [];
}

/** Whether any field *inside* `field` declares an access rule. Cached: most schemas have none. */
function hasNestedRules(field: AnyField): boolean {
  const known = nestedRules.get(field);
  if (known !== undefined) return known;
  const found = nestedMaps(field).some(({ fields }) =>
    Object.values(fields).some(
      (inner) =>
        inner.options.access?.read !== undefined ||
        inner.options.access?.write !== undefined ||
        hasNestedRules(inner)
    )
  );
  nestedRules.set(field, found);
  return found;
}

/** The restrictions inside a composite field, or `undefined` when nothing inside it is restricted for the caller. */
async function resolveShape(
  field: AnyField,
  path: string,
  decide: Deciders,
  inheritedRead: boolean
): Promise<Shape | undefined> {
  if (!hasNestedRules(field)) return undefined;
  const maps: PolicyMap[] = [];
  for (const { prefix, fields } of nestedMaps(field)) {
    const map: PolicyMap = new Map();
    for (const [name, inner] of Object.entries(fields)) {
      const innerPath = `${path}${prefix}.${name}`;
      const readable = inheritedRead && (await decide.read(inner.options.access?.read, innerPath));
      const writable = await decide.write(inner.options.access?.write, innerPath);
      const shape = await resolveShape(inner, innerPath, decide, readable);
      if (readable && writable && shape === undefined) continue;
      map.set(name, {
        readable,
        writable,
        localized: inner.options.localized === true,
        ...(shape !== undefined && { shape })
      });
    }
    maps.push(map);
  }
  if (maps.every((map) => map.size === 0)) return undefined;
  if (field.kind === 'blocks') {
    return {
      kind: 'blocks',
      blocks: new Map(field.options.blocks.map((block, i) => [block.slug, maps[i] ?? NO_RULES]))
    };
  }
  return { kind: field.kind === 'array' ? 'array' : 'group', fields: maps[0] ?? NO_RULES };
}

function rowPolicy(shape: Shape, row: Row): PolicyMap {
  if (shape.kind !== 'blocks') return shape.fields;
  return (typeof row.blockType === 'string' && shape.blocks.get(row.blockType)) || NO_RULES;
}

// --- reads ---

/** A copy of `value` without what the caller may not read. Never mutates its input. */
function readableValue(shape: Shape, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (shape.kind === 'group') {
    // Not the declared shape, so what is protected in it cannot be told apart: hide it.
    return isRow(value) ? readableRow(shape.fields, value) : undefined;
  }
  if (!Array.isArray(value)) return undefined;
  return value.map((row) => (isRow(row) ? readableRow(rowPolicy(shape, row), row) : null));
}

function readableRow(policy: PolicyMap, row: Row): Row {
  const result: Row = {};
  for (const [name, value] of Object.entries(row)) {
    const node = policy.get(name);
    if (node?.readable === false) continue;
    result[name] = node?.shape ? readableValue(node.shape, value) : value;
  }
  return result;
}

/**
 * Omits what the user may not read (`field.options.access.read`), at every depth of `group`/`array`/
 * `blocks` fields. A denied parent hides everything inside it, whatever its children's rules say. A
 * predicate receives the whole document as `doc` and the schema path as `fieldName`. `_storageKey` names an
 * object in the host's storage, not content, so it is left out too.
 */
export async function filterReadableFields(
  record: DatabaseRecord,
  collection: CollectionDefinition,
  user: CmsUser | null
): Promise<DatabaseRecord> {
  const args = { user, operation: 'read' as const, collection, doc: record };
  const decide: Deciders = {
    read: (rule, fieldName) => resolveFieldAccess(rule, { ...args, fieldName }),
    write: () => Promise.resolve(true)
  };
  const filtered: DatabaseRecord = {};
  for (const [key, value] of Object.entries(record)) {
    const field = fieldOf(collection, key);
    if (field === undefined) {
      if (key !== '_storageKey') filtered[key] = value;
      continue;
    }
    if (!(await decide.read(field.options.access?.read, key))) continue;
    const shape = await resolveShape(field, key, decide, true);
    const visible = shape ? readableValue(shape, value) : value;
    if (visible !== undefined || value === undefined) filtered[key] = visible;
  }
  return filtered;
}

/**
 * Only what the schema declares today (plus `_status`), at every depth. A version snapshot can hold fields
 * that were since removed, and a removed field has no rule left to consult — so it is not shown.
 */
export function declaredContent(collection: CollectionDefinition, data: Row): Row {
  const result = declaredRow(collection.fields, data);
  if (Object.hasOwn(data, '_status')) result._status = data._status;
  return result;
}

function declaredRow(fields: Readonly<FieldMap>, row: Row): Row {
  const result: Row = {};
  for (const [name, field] of Object.entries(fields)) {
    if (Object.hasOwn(row, name)) result[name] = declaredValue(field, row[name]);
  }
  return result;
}

function declaredValue(field: AnyField, value: unknown): unknown {
  if (field.kind === 'group')
    return isRow(value) ? declaredRow(field.options.fields, value) : value;
  if (field.kind === 'array' && Array.isArray(value)) {
    return value.map((row: unknown) => (isRow(row) ? declaredRow(field.options.fields, row) : row));
  }
  if (field.kind === 'blocks' && Array.isArray(value)) {
    return value.map((row: unknown) => {
      if (!isRow(row)) return row;
      const block = field.options.blocks.find((b) => b.slug === row.blockType);
      return {
        blockType: row.blockType,
        ...(block && declaredRow(block.fields as FieldMap, row))
      };
    });
  }
  return value;
}

// --- writes ---

/** JSON with sorted keys and without empty values: `null` and absent are the same stored value. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    isRow(inner)
      ? Object.fromEntries(
          Object.keys(inner)
            .sort()
            .flatMap((key) => (inner[key] === null ? [] : [[key, inner[key]]]))
        )
      : inner
  );
}

const same = (a: unknown, b: unknown) => canonical(a ?? null) === canonical(b ?? null);

/** Whether the caller cannot see or cannot change this field, so losing it would not be their choice. */
const isProtected = (node: NodePolicy) => !node.readable || !node.writable;

function holdsProtected(policy: PolicyMap, row: Row): boolean {
  for (const [name, node] of policy) {
    const value = row[name];
    if (value === null || value === undefined) continue;
    if (isProtected(node)) return true;
    const { shape } = node;
    if (!shape) continue;
    const rows = Array.isArray(value) ? value : [value];
    if (rows.some((inner) => isRow(inner) && holdsProtected(rowPolicy(shape, inner), inner))) {
      return true;
    }
  }
  return false;
}

/** The part of a row the caller both sees and may change: how a submitted row is recognised as a stored one. */
function rowIdentity(policy: PolicyMap, row: Row): string {
  const strip = (map: PolicyMap, source: Row): Row => {
    const result: Row = {};
    for (const [name, value] of Object.entries(source)) {
      const node = map.get(name);
      if (node && isProtected(node)) continue;
      const shape = node?.shape;
      if (!shape) result[name] = value;
      else if (Array.isArray(value)) {
        result[name] = value.map((r: unknown) => (isRow(r) ? strip(rowPolicy(shape, r), r) : r));
      } else if (isRow(value)) {
        // An omitted nested group and one holding only protected values look the same to the caller.
        const inner = strip(rowPolicy(shape, value), value);
        if (Object.keys(inner).length > 0) result[name] = inner;
      }
    }
    return result;
  };
  return canonical(strip(policy, row));
}

interface MergeOptions {
  /** The body was built from trusted storage, so an unchanged hidden value is no guess. */
  trustEcho: boolean;
  /** Set when the write names a `locale`: a stored locale map as a read in that locale shows it (spec 121). */
  translate: ((stored: unknown) => unknown) | undefined;
}

/**
 * One submitted object merged over the stored one it replaces (`stored: undefined` = new). A nested value is
 * stored as a whole, so whatever the caller leaves out is erased; what they cannot see or change is therefore
 * carried over instead. Setting a non-writable field throws, except for sending back an unchanged value the
 * caller can read — accepting an *unreadable* one would answer guesses about it.
 *
 * In a `locale` write a localized value is submitted as one translation. It is compared as such, and a carried
 * one is left out here: `storeLocalizedDocument` then keeps the whole stored map.
 */
function mergeRow(
  policy: PolicyMap,
  incoming: Row,
  stored: Row | undefined,
  path: string,
  options: MergeOptions
): Row {
  const result: Row = { ...incoming };
  for (const [name, node] of policy) {
    const fieldPath = `${path}.${name}`;
    const value = Object.hasOwn(incoming, name) ? incoming[name] : undefined;
    const translate = node.localized ? options.translate : undefined;
    const current = stored?.[name];
    const visible = translate ? translate(current) : current;
    const carried = translate ? undefined : current;
    let next = value;
    if (!node.writable) {
      if (value === undefined) next = carried;
      else if (stored === undefined) {
        if (value !== null) throw new FieldAccessError(fieldPath);
      } else if (!(options.trustEcho || node.readable) || !same(value, visible)) {
        throw new FieldAccessError(fieldPath);
      } else next = carried;
    } else if (value === undefined && !node.readable) next = carried;
    else if (node.shape) next = mergeValue(node.shape, value, current, fieldPath, options);
    if (next === undefined) delete result[name];
    else result[name] = next;
  }
  return result;
}

function mergeValue(
  shape: Shape,
  incoming: unknown,
  stored: unknown,
  path: string,
  options: MergeOptions
): unknown {
  if (shape.kind !== 'group') {
    // Anything but a list is left to validation; `null` removes the rows, as `[]` does.
    if (!Array.isArray(incoming)) return incoming;
    return mergeRows(shape, incoming, Array.isArray(stored) ? stored : [], path, options);
  }
  const current = isRow(stored) ? stored : undefined;
  if (isRow(incoming)) return mergeRow(shape.fields, incoming, current, path, options);
  if (incoming !== null && incoming !== undefined) return incoming;
  if (current === undefined || !holdsProtected(shape.fields, current)) return incoming;
  if (incoming === null) throw new FieldAccessError(path);
  return mergeRow(shape.fields, {}, current, path, options);
}

/**
 * Rows have no id, so a protected value follows the row whose visible content is unchanged (moved or not);
 * a row edited in place keeps its index's. When rows were removed or moved *and* another one rewritten in
 * the same save, the values cannot be attributed and the write is refused rather than guessed. Removing a
 * row is an ordinary write of the list, protected values included — guard the list itself to prevent it.
 */
function mergeRows(
  shape: Shape,
  incoming: unknown[],
  stored: unknown[],
  path: string,
  options: MergeOptions
): unknown[] {
  const rowPath = (row: Row) =>
    shape.kind === 'blocks' ? `${path}.${String(row.blockType)}` : path;
  const merge = (row: Row, current: Row | undefined) =>
    mergeRow(rowPolicy(shape, row), row, current, rowPath(row), options);
  const storedRow = (index: number) => {
    const row = stored[index];
    return isRow(row) ? row : undefined;
  };

  const byIdentity = new Map<string, number[]>();
  stored.forEach((row, index) => {
    if (!isRow(row)) return;
    const identity = rowIdentity(rowPolicy(shape, row), row);
    byIdentity.set(identity, [...(byIdentity.get(identity) ?? []), index]);
  });

  const result: unknown[] = [...incoming];
  const pairedWith = new Map<number, number>();
  const used = new Set<number>();
  const pair = (index: number, at: number): boolean => {
    const row = incoming[index];
    const current = storedRow(at);
    if (!isRow(row) || !current || used.has(at)) return false;
    try {
      result[index] = merge(row, current);
    } catch (err) {
      if (err instanceof FieldAccessError) return false;
      throw err;
    }
    pairedWith.set(index, at);
    used.add(at);
    return true;
  };
  const candidates = incoming.map((row) =>
    isRow(row) ? (byIdentity.get(rowIdentity(rowPolicy(shape, row), row)) ?? []) : []
  );
  // Rows still in their place claim their stored row before any moved one can.
  candidates.forEach((at, index) => at.includes(index) && pair(index, index));
  candidates.forEach((at, index) => {
    if (!pairedWith.has(index)) at.some((candidate) => pair(index, candidate));
  });

  const orphaned = stored.some(
    (row, index) => isRow(row) && !used.has(index) && holdsProtected(rowPolicy(shape, row), row)
  );
  const inPlace =
    incoming.length >= stored.length && [...pairedWith].every(([index, at]) => index === at);
  incoming.forEach((row, index) => {
    if (pairedWith.has(index) || !isRow(row)) return;
    const current = storedRow(index);
    if (orphaned && inPlace && current && current.blockType === row.blockType) {
      result[index] = merge(row, current);
      return;
    }
    result[index] = merge(row, undefined);
    if (orphaned && !inPlace) {
      throw new FieldAccessError(
        path,
        `Forbidden: '${path}' has values you may not see or change, and this edit both rewrites a row and ` +
          `moves or removes others, so they cannot be matched to their rows. Save the two changes separately.`
      );
    }
  });
  return result;
}

export interface WritableFieldsOptions {
  /** The stored document, on update: protected nested values the body omits are carried over from it. */
  existing?: Record<string, unknown>;
  /** `true` when `body` was built from trusted storage (a version restore), so an unchanged hidden value is no guess. */
  trustEcho?: boolean;
  /** The locale `body` is written in. */
  locale?: string | undefined;
}

/**
 * Applies field-level write access to a caller's body: throws {@link FieldAccessError} for the first field, at
 * any depth, the user may not set, and otherwise returns the body to store. `carried` is `true` when stored
 * values were merged into it — the write must then only commit against the document they were read from.
 */
export async function applyWritableFields(
  body: Record<string, unknown>,
  collection: CollectionDefinition,
  user: CmsUser | null,
  operation: 'create' | 'update',
  options: WritableFieldsOptions = {}
): Promise<{ data: Record<string, unknown>; carried: boolean }> {
  const { existing, locale, trustEcho = false } = options;
  const translate =
    locale !== undefined && locale !== '' && isLocalizedCollection(collection)
      ? (stored: unknown) => getLocalizedValue(stored, locale, collection.locales ?? [])
      : undefined;
  const decide: Deciders = {
    read: (rule, fieldName) =>
      existing === undefined
        ? Promise.resolve(true)
        : resolveFieldAccess(rule, {
            user,
            operation: 'read',
            collection,
            fieldName,
            doc: existing
          }),
    write: (rule, fieldName) =>
      resolveFieldAccess(rule, { user, operation, collection, fieldName, data: body })
  };
  let data = body;
  for (const [key, value] of Object.entries(body)) {
    const field = fieldOf(collection, key);
    if (!field) continue;
    if (!(await decide.write(field.options.access?.write, key))) throw new FieldAccessError(key);
    if (!hasNestedRules(field)) continue;
    const readable = await decide.read(field.options.access?.read, key);
    const shape = await resolveShape(field, key, decide, readable);
    if (!shape || value === undefined) continue;
    const merged = mergeValue(shape, value, existing?.[key], key, { trustEcho, translate });
    if (same(merged, value)) continue;
    if (data === body) data = { ...body };
    data[key] = merged;
  }
  return { data, carried: data !== body };
}

/**
 * The field-write gate every untrusted write passes (create, update, restore, preview, globals): a
 * `403` for a field the caller may not set, at any depth, and the body with the protected nested values it
 * omitted carried over from `existing` (spec 120). A trusted write is returned as it is.
 */
export async function authorizeFieldWrites(
  data: Record<string, unknown>,
  collection: CollectionDefinition,
  args: { user?: CmsUser | null; overrideAccess?: boolean; locale?: string },
  operation: 'create' | 'update',
  options: WritableFieldsOptions = {}
): Promise<{ data: Record<string, unknown>; carried: boolean }> {
  if (args.overrideAccess !== false) return { data, carried: false };
  try {
    return await applyWritableFields(data, collection, args.user ?? null, operation, {
      ...options,
      locale: args.locale
    });
  } catch (err) {
    if (err instanceof FieldAccessError) throw new AccessDeniedError(err.message);
    throw err;
  }
}

/** Throws {@link FieldAccessError} naming the first field the user may not write. */
export async function assertWritableFields(
  body: Record<string, unknown>,
  collection: CollectionDefinition,
  user: CmsUser | null,
  operation: 'create' | 'update' = 'create'
): Promise<void> {
  await applyWritableFields(body, collection, user, operation);
}

/** Every field name a `where` tree (flat or nested `and`/`or`) or a `sort` mentions. */
export function queriedFieldNames(where: unknown, sort: unknown): Set<string> {
  const names = new Set<string>();
  const walk = (node: unknown): void => {
    if (typeof node !== 'object' || node === null || Array.isArray(node)) return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'and' || key === 'or') {
        if (Array.isArray(value)) value.forEach(walk);
      } else {
        names.add(key);
      }
    }
  };
  walk(where);
  if (typeof sort === 'string') names.add(sort);
  else if (Array.isArray(sort)) {
    for (const entry of sort) {
      if (
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as { field?: unknown }).field === 'string'
      ) {
        names.add((entry as { field: string }).field);
      }
    }
  }
  return names;
}

/**
 * Refuses a query that filters or sorts on a field the caller may not read (spec 117). Without this,
 * `?where=` / `?sort=` on a field-level-protected column answered "which rows match" — an oracle for
 * the very values `filterReadableFields` hides from the response. Only applied when access is enforced
 * (`overrideAccess: false`). A role-list rule is evaluated for the caller; a *predicate* rule needs a
 * document, which a query does not have, so it is treated as not readable here.
 */
export async function assertQueryableFields(
  collection: CollectionDefinition,
  names: Iterable<string>,
  user: CmsUser | null
): Promise<void> {
  // A document-dependent predicate cannot be answered for a query, so it counts as denied.
  const decide: Deciders = {
    read: (rule, fieldName) =>
      typeof rule === 'function'
        ? Promise.resolve(false)
        : resolveFieldAccess(rule, { user, operation: 'read', collection, fieldName, doc: {} }),
    write: () => Promise.resolve(true)
  };
  for (const name of names) {
    const field = fieldOf(collection, name);
    if (field === undefined) continue;
    // A composite is one JSON column: querying it would probe the values hidden inside it as well.
    const allowed =
      (await decide.read(field.options.access?.read, name)) &&
      (await resolveShape(field, name, decide, true)) === undefined;
    if (!allowed) {
      throw new InvalidQueryError(`Cannot filter or sort by field '${name}'`);
    }
  }
}
