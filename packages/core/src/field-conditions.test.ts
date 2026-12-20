import { describe, expect, it } from 'vitest';
import {
  defineCollection,
  defineField,
  evaluateFieldCondition,
  validateFieldConditions,
  type FieldCondition
} from './index.js';

describe('evaluateFieldCondition', () => {
  it('is visible without a condition', () => {
    expect(evaluateFieldCondition(undefined, {})).toBe(true);
  });

  it('eq / ne compare strictly and treat a missing dependency as unset', () => {
    const eq: FieldCondition = { field: 'kind', operator: 'eq', value: 'external' };
    const ne: FieldCondition = { field: 'kind', operator: 'ne', value: 'external' };
    expect(evaluateFieldCondition(eq, { kind: 'external' })).toBe(true);
    expect(evaluateFieldCondition(eq, { kind: 'internal' })).toBe(false);
    expect(evaluateFieldCondition(eq, {})).toBe(false);
    expect(evaluateFieldCondition(ne, {})).toBe(true);
    expect(evaluateFieldCondition(ne, { kind: 'external' })).toBe(false);
  });

  it('does not coerce types', () => {
    expect(evaluateFieldCondition({ field: 'n', operator: 'eq', value: 1 }, { n: '1' })).toBe(
      false
    );
    expect(evaluateFieldCondition({ field: 'b', operator: 'eq', value: false }, { b: false })).toBe(
      true
    );
  });

  it('eq null means unset', () => {
    const c: FieldCondition = { field: 'x', operator: 'eq', value: null };
    expect(evaluateFieldCondition(c, { x: '' })).toBe(true);
    expect(evaluateFieldCondition(c, { x: 'a' })).toBe(false);
  });

  it('in matches any listed value', () => {
    const c: FieldCondition = { field: 'k', operator: 'in', value: ['a', 'b'] };
    expect(evaluateFieldCondition(c, { k: 'b' })).toBe(true);
    expect(evaluateFieldCondition(c, { k: 'c' })).toBe(false);
  });

  it('isSet treats 0 and false as set, and "" / [] / null as unset; value:false inverts', () => {
    const set: FieldCondition = { field: 'x', operator: 'isSet' };
    expect(evaluateFieldCondition(set, { x: 0 })).toBe(true);
    expect(evaluateFieldCondition(set, { x: false })).toBe(true);
    expect(evaluateFieldCondition(set, { x: '' })).toBe(false);
    expect(evaluateFieldCondition(set, { x: [] })).toBe(false);
    expect(evaluateFieldCondition(set, { x: null })).toBe(false);
    expect(evaluateFieldCondition({ field: 'x', operator: 'isSet', value: false }, {})).toBe(true);
  });

  it('keeps a field visible when the condition is malformed', () => {
    const bad = { field: 'x', operator: 'matches', value: 'a' } as unknown as FieldCondition;
    expect(evaluateFieldCondition(bad, { x: 'b' })).toBe(true);
  });
});

describe('validateFieldConditions', () => {
  const when = (condition: unknown) =>
    defineField.text({ admin: { visibleWhen: condition as FieldCondition } });

  it('accepts a valid sibling reference', () => {
    expect(
      validateFieldConditions({
        kind: defineField.select({ options: ['a', 'b'] }),
        url: when({ field: 'kind', operator: 'eq', value: 'a' })
      })
    ).toEqual([]);
  });

  it('rejects unknown siblings, self references, bad operators and bad values', () => {
    const errors = validateFieldConditions({
      a: when({ field: 'missing', operator: 'eq', value: 'x' }),
      b: when({ field: 'b', operator: 'eq', value: 'x' }),
      c: when({ field: 'a', operator: 'regex', value: 'x' }),
      d: when({ field: 'a', operator: 'in', value: [] }),
      e: when({ field: 'a', operator: 'eq', value: { nested: true } }),
      f: when('a == b')
    });
    expect(errors).toHaveLength(6);
    expect(errors.join('\n')).toContain('not a sibling field');
    expect(errors.join('\n')).toContain('itself');
    expect(errors.join('\n')).toContain('unsupported operator');
  });

  it('rejects dependency cycles', () => {
    const errors = validateFieldConditions({
      a: when({ field: 'b', operator: 'isSet' }),
      b: when({ field: 'a', operator: 'isSet' })
    });
    expect(errors.some((e) => e.includes('cycle'))).toBe(true);
  });

  it('rejects composite and internal controlling fields', () => {
    const errors = validateFieldConditions({
      g: defineField.group({ fields: {} }),
      secret: defineField.text({ access: { read: [], write: [] } }),
      a: when({ field: 'g', operator: 'isSet' }),
      b: when({ field: 'secret', operator: 'isSet' })
    });
    expect(errors).toHaveLength(2);
  });

  it('scopes conditions to groups, array rows and blocks', () => {
    const fields = {
      outer: defineField.text(),
      group: defineField.group({
        fields: {
          mode: defineField.select({ options: ['x'] }),
          // `outer` is not a sibling inside the group.
          detail: defineField.text({
            admin: { visibleWhen: { field: 'outer', operator: 'isSet' } }
          })
        }
      }),
      rows: defineField.array({
        fields: {
          kind: defineField.select({ options: ['a'] }),
          extra: defineField.text({
            admin: { visibleWhen: { field: 'kind', operator: 'eq', value: 'a' } }
          })
        }
      })
    };
    const errors = validateFieldConditions(fields);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('group');
  });

  it('defineCollection throws on an invalid condition and accepts none', () => {
    expect(() =>
      defineCollection({
        slug: 'pages',
        fields: { a: when({ field: 'zzz', operator: 'isSet' }) }
      })
    ).toThrow(/visibleWhen/);
    expect(() =>
      defineCollection({ slug: 'pages', fields: { a: defineField.text() } })
    ).not.toThrow();
  });
});
