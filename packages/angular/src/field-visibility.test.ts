import { describe, expect, it } from 'vitest';
import { evaluateFieldCondition as core } from '@forge-cms/core';
import { evaluateFieldCondition as local } from './field-visibility.js';
import type { FieldVisibilityCondition } from './types.js';

const conditions: FieldVisibilityCondition[] = [
  { field: 'k', operator: 'eq', value: 'a' },
  { field: 'k', operator: 'eq', value: null },
  { field: 'k', operator: 'eq', value: 1 },
  { field: 'k', operator: 'ne', value: 'a' },
  { field: 'k', operator: 'ne', value: null },
  { field: 'k', operator: 'in', value: ['a', 2, false] },
  { field: 'k', operator: 'isSet' },
  { field: 'k', operator: 'isSet', value: false }
];
const values: unknown[] = [undefined, null, '', 'a', 'b', 0, 1, 2, '1', false, true, [], ['a']];

describe('field visibility parity with @forge-cms/core', () => {
  it('answers identically for every operator and value shape', () => {
    for (const condition of conditions) {
      for (const value of values) {
        const siblings = { k: value };
        expect(local(condition, siblings), JSON.stringify([condition, value])).toBe(
          core(condition, siblings)
        );
      }
      expect(local(condition, {})).toBe(core(condition, {}));
      expect(local(condition, undefined)).toBe(core(condition, undefined));
    }
    expect(local(undefined, {})).toBe(true);
  });
});
