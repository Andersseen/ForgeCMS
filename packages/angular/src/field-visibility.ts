import type { FieldVisibilityCondition } from './types.js';

/**
 * Whether a field's `visibleWhen` rule holds for its siblings' values (spec 118). Presentation only.
 *
 * This mirrors `evaluateFieldCondition` in `@forge-cms/core` on purpose: this package must stay
 * type-only against core (the browser bundle never imports core at runtime). `field-visibility.test.ts`
 * pins the two implementations to the same answers. Missing dependency = unset; strict equality;
 * a malformed rule leaves the field visible.
 */
export function evaluateFieldCondition(
  condition: FieldVisibilityCondition | undefined,
  siblings: Readonly<Record<string, unknown>> | undefined
): boolean {
  if (condition === undefined || typeof condition !== 'object' || condition === null) return true;
  const actual = siblings?.[condition.field];
  const unset =
    actual === undefined ||
    actual === null ||
    actual === '' ||
    (Array.isArray(actual) && actual.length === 0);
  switch (condition.operator) {
    case 'eq':
      return condition.value === null ? unset : actual === condition.value;
    case 'ne':
      return condition.value === null ? !unset : actual !== condition.value;
    case 'in':
      return Array.isArray(condition.value) && condition.value.some((c) => c === actual);
    case 'isSet':
      return condition.value === false ? unset : !unset;
    default:
      return true;
  }
}
