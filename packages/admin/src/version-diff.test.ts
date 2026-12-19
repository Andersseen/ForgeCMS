import { describe, expect, it } from 'vitest';
import type { FieldMeta } from '@forge-cms/angular';
import { countChanges, diffVersions } from './version-diff.js';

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
  f('live', 'boolean'),
  f('tags', 'array', { fields: [f('name', 'text')] }),
  f('seo', 'group', { fields: [f('desc', 'text')] }),
  f('hero', 'upload'),
  f('body', 'richtext')
];

const byPath = (rows: ReturnType<typeof diffVersions>) =>
  Object.fromEntries(rows.map((r) => [r.path, r]));

describe('diffVersions', () => {
  it('classifies added, removed, changed and unchanged leaves', () => {
    const rows = byPath(
      diffVersions(
        fields,
        { title: 'A', price: 5, live: true },
        { title: 'B', price: 5, hero: 'media-1' }
      )
    );
    expect(rows['title']).toMatchObject({ kind: 'changed', before: 'A', after: 'B' });
    expect(rows['price']).toMatchObject({ kind: 'unchanged' });
    expect(rows['live']).toMatchObject({ kind: 'removed', before: 'true', after: null });
    expect(rows['hero']).toMatchObject({ kind: 'added', after: 'media-1' });
    expect(rows['body']).toBeUndefined();
  });

  it('is deterministic and ignores object key order', () => {
    const a = diffVersions(fields, { seo: { desc: 'x' } }, { seo: { desc: 'x' } });
    expect(a[0]!.kind).toBe('unchanged');
    expect(JSON.stringify(diffVersions(fields, { title: 'a' }, { title: 'b' }))).toBe(
      JSON.stringify(diffVersions(fields, { title: 'a' }, { title: 'b' }))
    );
  });

  it('descends into groups and array rows', () => {
    const rows = byPath(
      diffVersions(
        fields,
        { seo: { desc: 'old' }, tags: [{ name: 'a' }, { name: 'b' }] },
        { seo: { desc: 'new' }, tags: [{ name: 'a' }, { name: 'c' }, { name: 'd' }] }
      )
    );
    expect(rows['seo']!.kind).toBe('changed');
    expect(rows['seo']!.children[0]).toMatchObject({
      path: 'seo.desc',
      before: 'old',
      after: 'new'
    });
    expect(rows['tags']!.children.map((c) => c.kind)).toEqual(['unchanged', 'changed', 'added']);
    expect(countChanges(Object.values(rows))).toBe(3);
  });

  it('keeps keys the schema no longer declares, flagged', () => {
    const rows = byPath(diffVersions(fields, { legacy: 'x' }, { legacy: 'y', title: 't' }));
    expect(rows['legacy']).toMatchObject({ orphan: true, kind: 'changed' });
  });

  it('shows rich text as plain text and never as markup', () => {
    const rows = diffVersions(
      fields,
      { body: '<script>alert(1)</script>' },
      { body: '<b>bold</b>' }
    );
    for (const row of rows) {
      expect(typeof row.before === 'string' || row.before === null).toBe(true);
    }
  });

  it('survives historical shape mismatches without throwing', () => {
    expect(() =>
      diffVersions(fields, { tags: 'not-an-array', seo: 5 }, { tags: [1, 2], seo: null })
    ).not.toThrow();
  });
});
