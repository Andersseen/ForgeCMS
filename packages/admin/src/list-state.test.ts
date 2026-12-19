import { describe, expect, it } from 'vitest';
import type { FieldMeta } from '@forge-cms/angular';
import { parseListState, serializeListState, sameListState, MAX_PAGE } from './list-state.js';
import {
  coerceFilterValue,
  filtersToConditions,
  filterableFields,
  operatorsFor,
  MAX_FILTERS
} from './list-filters.js';
import { buildListQuery } from './content-query.js';

const f = (name: string, kind: string, extra: Partial<FieldMeta> = {}): FieldMeta => ({
  name,
  kind,
  label: name,
  required: false,
  ...extra
});

const fields: FieldMeta[] = [
  f('title', 'text'),
  f('price', 'number'),
  f('publishedOn', 'date'),
  f('startsAt', 'date', { withTime: true }),
  f('featured', 'boolean'),
  f('tier', 'select', { options: ['basic', 'pro'] }),
  f('body', 'richtext'),
  f('label', 'text', { localized: true })
];
const collection = { fieldDefinitions: fields, drafts: true };

describe('filter operators follow field kind and backend support', () => {
  it('never offers ne/in, richtext or localized filters', () => {
    expect(operatorsFor(fields[0]!)).toEqual(['contains', 'eq']);
    expect(operatorsFor(fields[1]!)).toEqual(['eq', 'gt', 'gte', 'lt', 'lte']);
    expect(operatorsFor(fields[3]!)).not.toContain('eq');
    expect(operatorsFor(fields[6]!)).toEqual([]);
    expect(operatorsFor(fields[7]!)).toEqual([]);
    expect(filterableFields(fields).map((x) => x.name)).toEqual([
      'title',
      'price',
      'publishedOn',
      'startsAt',
      'featured',
      'tier'
    ]);
  });

  it('types and validates values', () => {
    expect(coerceFilterValue(fields[1]!, 'gt', '10.5')).toBe(10.5);
    expect(coerceFilterValue(fields[1]!, 'gt', 'abc')).toBeUndefined();
    expect(coerceFilterValue(fields[1]!, 'gt', '')).toBeUndefined();
    expect(coerceFilterValue(fields[4]!, 'eq', 'true')).toBe(true);
    expect(coerceFilterValue(fields[4]!, 'eq', 'yes')).toBeUndefined();
    expect(coerceFilterValue(fields[5]!, 'eq', 'pro')).toBe('pro');
    expect(coerceFilterValue(fields[5]!, 'eq', 'gold')).toBeUndefined();
    expect(coerceFilterValue(fields[2]!, 'lt', '2026-01-02')).toBe('2026-01-02T00:00:00.000Z');
    expect(coerceFilterValue(fields[2]!, 'lt', 'tomorrow')).toBeUndefined();
    expect(coerceFilterValue(fields[0]!, 'gt', 'x')).toBeUndefined();
    expect(coerceFilterValue(fields[0]!, 'contains', 'x'.repeat(201))).toBeUndefined();
  });
});

describe('list state URL contract', () => {
  it('round-trips and is deterministic regardless of filter order', () => {
    const a = parseListState(
      { q: 'hair', status: 'draft', sort: '-price', page: '3', f: ['price:gt:10', 'tier:eq:pro'] },
      collection
    );
    const b = parseListState(
      { page: '3', f: ['tier:eq:pro', 'price:gt:10'], sort: '-price', status: 'draft', q: 'hair' },
      collection
    );
    expect(a).toEqual(b);
    expect(serializeListState(a)).toEqual({
      q: 'hair',
      status: 'draft',
      sort: '-price',
      f: ['price:gt:10', 'tier:eq:pro'],
      page: '3'
    });
    expect(parseListState(serializeListState(a), collection)).toEqual(a);
    expect(sameListState(a, b)).toBe(true);
  });

  it('omits defaults', () => {
    expect(serializeListState(parseListState({}, collection))).toEqual({});
  });

  it('normalises hostile or stale values instead of trusting them', () => {
    const state = parseListState(
      {
        page: '-4',
        sort: '-passwordHash',
        status: 'bogus',
        q: 'x'.repeat(500),
        f: [
          'nope:eq:1',
          'price:gt:abc',
          'price:ne:1',
          'body:contains:x',
          'price:gt:5',
          'price:gt:5',
          'garbage'
        ]
      },
      collection
    );
    expect(state.page).toBe(1);
    expect(state.sort).toBeNull();
    expect(state.status).toBe('all');
    expect(state.search).toHaveLength(200);
    expect(state.filters).toEqual([{ field: 'price', op: 'gt', value: '5' }]);
    expect(parseListState({ page: '99999999999' }, collection).page).toBe(MAX_PAGE);
    expect(parseListState({ page: '2.5' }, collection).page).toBe(1);
  });

  it('ignores status on a collection without drafts and caps the filter count', () => {
    expect(parseListState({ status: 'draft' }, { ...collection, drafts: false }).status).toBe(
      'all'
    );
    const many = Array.from({ length: 30 }, (_, i) => `price:gt:${i}`);
    expect(parseListState({ f: many }, collection).filters).toHaveLength(MAX_FILTERS);
  });

  it('keeps colons inside values', () => {
    const state = parseListState({ f: 'title:eq:a:b:c' }, collection);
    expect(state.filters).toEqual([{ field: 'title', op: 'eq', value: 'a:b:c' }]);
  });

  it('never serialises anything but list state', () => {
    const keys = Object.keys(
      serializeListState(parseListState({ token: 'x', q: 'a' }, collection))
    );
    expect(keys).toEqual(['q']);
  });
});

describe('buildListQuery with filters', () => {
  const base = {
    page: 2,
    sort: null,
    status: 'all' as const,
    search: '',
    searchField: 'title',
    hasDrafts: false
  };

  it('is unchanged without filters', () => {
    expect(buildListQuery({ ...base, search: 'a' })).toEqual({
      page: 2,
      depth: 1,
      where: { title: { contains: 'a' } }
    });
  });

  it('ANDs search and every filter server-side, typed', () => {
    const filters = [
      { field: 'price', op: 'gte' as const, value: '10' },
      { field: 'price', op: 'lt' as const, value: '50' },
      { field: 'title', op: 'eq' as const, value: 'Facial' }
    ];
    expect(buildListQuery({ ...base, search: 'fa', filters, fields })).toEqual({
      page: 2,
      depth: 1,
      where: {
        and: [
          { title: { contains: 'fa' } },
          { price: { gte: 10 } },
          { price: { lt: 50 } },
          { title: { eq: 'Facial' } }
        ]
      }
    });
  });

  it('never sends an invalid filter', () => {
    expect(filtersToConditions(fields, [{ field: 'price', op: 'gt', value: 'x' }])).toEqual([]);
  });
});
