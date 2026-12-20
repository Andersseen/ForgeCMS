import type { AnyField, FieldMap } from './index.js';

/** A scalar a condition may compare against. */
export type FieldConditionValue = string | number | boolean;

/**
 * A declarative, serialisable rule deciding whether an admin UI *shows* a field (spec 118). It names one
 * sibling field and a bounded operator — never code. Evaluation is a pure function of the sibling's
 * current value, so it is deterministic and cannot loop.
 *
 * - `eq` / `ne`: strict equality with `value`; `value: null` means "unset" (absent, `null` or `''`).
 *   `ne` is exactly the negation of `eq`, so an unset dependency satisfies `ne: 'x'`.
 * - `in`: the sibling equals one of `value` (1–50 scalars).
 * - `isSet`: the sibling holds a value (not absent, `null`, `''` or an empty array); `value: false` inverts.
 */
export type FieldCondition =
  | { field: string; operator: 'eq' | 'ne'; value: FieldConditionValue | null }
  | { field: string; operator: 'in'; value: readonly FieldConditionValue[] }
  | { field: string; operator: 'isSet'; value?: boolean };

/** Presentational options every field kind accepts. Never validated against stored data, never access control. */
export interface FieldAdminOptions {
  /**
   * Show the field in the admin only while the condition holds. **Editor presentation only**: a hidden field
   * keeps its value, is still submitted, and is still validated and access-checked by the server.
   */
  visibleWhen?: FieldCondition;
}

export const FIELD_CONDITION_OPERATORS = ['eq', 'ne', 'in', 'isSet'] as const;
const MAX_IN_VALUES = 50;
const MAX_STRING_VALUE = 200;
const CONDITION_KEYS = new Set(['field', 'operator', 'value']);
const NON_CONTROLLING_KINDS = new Set(['group', 'array', 'blocks', 'richtext', 'json', 'upload']);

function isScalar(value: unknown): value is FieldConditionValue {
  if (typeof value === 'string') return value.length <= MAX_STRING_VALUE;
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'boolean';
}

function isUnset(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** Structural check used by evaluation; a malformed condition is ignored (the field stays visible). */
export function isFieldCondition(condition: unknown): condition is FieldCondition {
  return conditionProblems(condition).length === 0;
}

function conditionProblems(condition: unknown): string[] {
  if (typeof condition !== 'object' || condition === null || Array.isArray(condition)) {
    return ['must be an object'];
  }
  const record = condition as Record<string, unknown>;
  const problems: string[] = [];
  for (const key of Object.keys(record)) {
    if (!CONDITION_KEYS.has(key)) problems.push(`has unknown key "${key}"`);
  }
  if (typeof record['field'] !== 'string' || record['field'] === '') {
    problems.push('needs a non-empty "field"');
  }
  switch (record['operator']) {
    case 'eq':
    case 'ne':
      if (record['value'] !== null && !isScalar(record['value'])) {
        problems.push('"value" must be a string, number, boolean or null');
      }
      break;
    case 'in': {
      const value = record['value'];
      if (
        !Array.isArray(value) ||
        value.length === 0 ||
        value.length > MAX_IN_VALUES ||
        !value.every(isScalar)
      ) {
        problems.push(`"in" needs 1–${MAX_IN_VALUES} string, number or boolean values`);
      }
      break;
    }
    case 'isSet':
      if (record['value'] !== undefined && typeof record['value'] !== 'boolean') {
        problems.push('"isSet" takes an optional boolean "value"');
      }
      break;
    default:
      problems.push(`has unsupported operator "${String(record['operator'])}"`);
  }
  return problems;
}

/**
 * Whether a condition holds for the given sibling values. Pure and non-recursive: it reads exactly one
 * sibling's *current* value (hidden or not), so chains need no ordering and cycles cannot hang.
 * Missing dependencies are "unset". A malformed condition is treated as satisfied.
 */
export function evaluateFieldCondition(
  condition: FieldCondition | undefined,
  siblings: Readonly<Record<string, unknown>> | undefined
): boolean {
  if (condition === undefined || !isFieldCondition(condition)) return true;
  const actual = siblings?.[condition.field];
  switch (condition.operator) {
    case 'eq':
      return condition.value === null ? isUnset(actual) : actual === condition.value;
    case 'ne':
      return condition.value === null ? !isUnset(actual) : actual !== condition.value;
    case 'in':
      return condition.value.some((candidate) => candidate === actual);
    case 'isSet':
      return condition.value === false ? isUnset(actual) : !isUnset(actual);
  }
}

function scopeProblems(fields: FieldMap, scope: string): string[] {
  const errors: string[] = [];
  const dependsOn = new Map<string, string>();

  for (const [name, field] of Object.entries(fields)) {
    const where = `${scope}${name}`;
    const condition = (field.options as { admin?: FieldAdminOptions }).admin?.visibleWhen;
    if (condition !== undefined) {
      const problems = conditionProblems(condition);
      if (problems.length > 0) {
        errors.push(`${where}: admin.visibleWhen ${problems.join('; ')}.`);
      } else {
        const target = fields[condition.field];
        if (condition.field === name) {
          errors.push(`${where}: admin.visibleWhen cannot depend on the field itself.`);
        } else if (target === undefined) {
          errors.push(
            `${where}: admin.visibleWhen refers to "${condition.field}", which is not a sibling field.`
          );
        } else if (NON_CONTROLLING_KINDS.has(target.kind) || isInternal(target)) {
          errors.push(
            `${where}: admin.visibleWhen cannot depend on "${condition.field}" (a ${target.kind} field).`
          );
        } else {
          dependsOn.set(name, condition.field);
        }
      }
    }

    const nested = nestedScopes(field);
    for (const [suffix, nestedFields] of nested) {
      errors.push(...scopeProblems(nestedFields, `${where}${suffix}.`));
    }
  }

  // Each field has at most one dependency, so following the chain terminates within `size` steps.
  for (const start of dependsOn.keys()) {
    let current = start;
    for (let step = 0; step <= dependsOn.size; step += 1) {
      const next = dependsOn.get(current);
      if (next === undefined) break;
      if (next === start) {
        errors.push(`${scope}${start}: admin.visibleWhen forms a dependency cycle.`);
        break;
      }
      current = next;
    }
  }
  return errors;
}

function isInternal(field: AnyField): boolean {
  const access = field.options.access;
  return (
    Array.isArray(access?.read) &&
    access.read.length === 0 &&
    Array.isArray(access.write) &&
    access.write.length === 0
  );
}

function nestedScopes(field: AnyField): Array<[string, FieldMap]> {
  const options = field.options as {
    fields?: FieldMap;
    blocks?: Array<{ slug: string; fields: FieldMap }>;
  };
  if (field.kind === 'group' || field.kind === 'array') {
    return options.fields === undefined ? [] : [['', options.fields]];
  }
  if (field.kind === 'blocks') {
    return (options.blocks ?? []).map((block) => [`[${block.slug}]`, block.fields]);
  }
  return [];
}

/**
 * Definition-time check of every `admin.visibleWhen` in a field map: the shape, a supported operator, a
 * sibling in the same scope (collection, group, array row or block) that is a scalar control, no
 * self-reference and no cycle. Returns human-readable errors; empty means valid.
 */
export function validateFieldConditions(fields: FieldMap): string[] {
  return scopeProblems(fields, '');
}
