import type { CmsUser, CollectionDefinition } from '@forge-cms/core';
import type { DatabaseRecord } from '@forge-cms/db';
import { resolveFieldAccess } from './access.js';
import { InvalidQueryError } from './errors.js';

export class FieldAccessError extends Error {
  constructor(readonly field: string) {
    super(`Forbidden: cannot set field '${field}'`);
  }
}

/**
 * Omits fields the user may not read (`field.options.access.read`). A rule can now be a predicate as
 * well as a role list (spec 020), so resolution is async.
 */
export async function filterReadableFields(
  record: DatabaseRecord,
  collection: CollectionDefinition,
  user: CmsUser | null
): Promise<DatabaseRecord> {
  const filtered: DatabaseRecord = {};
  for (const [key, value] of Object.entries(record)) {
    const field = collection.fields[key];
    if (field) {
      const allowed = await resolveFieldAccess(field.options.access?.read, {
        user,
        operation: 'read',
        collection,
        fieldName: key,
        doc: record
      });
      if (!allowed) continue;
    }
    filtered[key] = value;
  }
  return filtered;
}

/** Throws {@link FieldAccessError} naming the first field the user may not write. */
export async function assertWritableFields(
  body: Record<string, unknown>,
  collection: CollectionDefinition,
  user: CmsUser | null,
  operation: 'create' | 'update' = 'create'
): Promise<void> {
  for (const key of Object.keys(body)) {
    const field = collection.fields[key];
    if (!field) continue;

    const allowed = await resolveFieldAccess(field.options.access?.write, {
      user,
      operation,
      collection,
      fieldName: key,
      data: body
    });
    if (!allowed) throw new FieldAccessError(key);
  }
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
  for (const name of names) {
    const field = collection.fields[name];
    const rule = field?.options.access?.read;
    if (rule === undefined) continue;
    const allowed = Array.isArray(rule)
      ? await resolveFieldAccess(rule, {
          user,
          operation: 'read',
          collection,
          fieldName: name,
          doc: {}
        })
      : false;
    if (!allowed) {
      throw new InvalidQueryError(`Cannot filter or sort by field '${name}'`);
    }
  }
}
