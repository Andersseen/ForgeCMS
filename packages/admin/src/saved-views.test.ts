import { describe, expect, it } from 'vitest';
import type { FieldMeta } from '@forge-cms/angular';
import {
  addView,
  deleteView,
  EMPTY_SAVED_VIEWS,
  MAX_SAVED_VIEWS,
  parseSavedViews,
  renameView,
  savedViewsKey,
  serializeSavedViews,
  updateView
} from './saved-views.js';

const fieldDefinitions: FieldMeta[] = [
  { name: 'title', kind: 'text', label: 'Title', required: false },
  { name: 'price', kind: 'number', label: 'Price', required: false }
];
const collection = { fieldDefinitions, drafts: true };
const view = {
  search: 'a',
  status: 'draft' as const,
  sort: { field: 'price', order: 'asc' as const },
  filters: [{ field: 'price', op: 'gt' as const, value: '5' }]
};

describe('saved views', () => {
  it('namespaces the key by user and collection', () => {
    expect(savedViewsKey('u1', 'posts')).not.toBe(savedViewsKey('u2', 'posts'));
    expect(savedViewsKey('u1', 'posts')).not.toBe(savedViewsKey('u1', 'pages'));
    expect(savedViewsKey(null, 'posts')).toContain('anonymous');
  });

  it('adds, updates, renames, deletes and round-trips', () => {
    const added = addView(EMPTY_SAVED_VIEWS, '  Drafts  ', view);
    if (!added.ok) throw new Error('expected ok');
    const id = added.doc.views[0]!.id;
    expect(added.doc.views[0]!.name).toBe('Drafts');
    const renamed = renameView(added.doc, id, 'Needs review');
    if (!renamed.ok) throw new Error('expected ok');
    const updated = updateView(renamed.doc, id, { ...view, search: 'b' });
    expect(updated.views[0]).toMatchObject({ name: 'Needs review', search: 'b' });
    expect(parseSavedViews(serializeSavedViews(updated), collection)).toEqual(updated);
    expect(deleteView(updated, id).views).toEqual([]);
  });

  it('rejects empty names and caps the count', () => {
    expect(addView(EMPTY_SAVED_VIEWS, '   ', view)).toEqual({ ok: false, reason: 'name' });
    let doc = EMPTY_SAVED_VIEWS;
    for (let i = 0; i < MAX_SAVED_VIEWS; i++) {
      const r = addView(doc, `v${i}`, view);
      if (!r.ok) throw new Error('expected ok');
      doc = r.doc;
    }
    expect(addView(doc, 'one more', view)).toEqual({ ok: false, reason: 'limit' });
  });

  it('survives malformed storage', () => {
    for (const raw of [
      null,
      '',
      'not json',
      '[]',
      '{"v":2}',
      '{"v":1,"views":"x"}',
      'x'.repeat(200_000)
    ]) {
      expect(parseSavedViews(raw, collection).views).toEqual([]);
    }
  });

  it('revalidates stored views against the live schema', () => {
    const raw = JSON.stringify({
      v: 1,
      columns: ['title', 'gone'],
      views: [
        {
          id: 'a',
          name: 'ok',
          search: '',
          status: 'published',
          sort: { field: 'gone', order: 'asc' },
          filters: [
            { field: 'gone', op: 'eq', value: '1' },
            { field: 'price', op: 'gt', value: 'abc' },
            { field: 'price', op: 'gt', value: '3' }
          ]
        },
        { id: 'a', name: 'duplicate id', filters: [] },
        { id: 'b', name: '' }
      ]
    });
    const doc = parseSavedViews(raw, collection);
    expect(doc.columns).toEqual(['title']);
    expect(doc.views).toHaveLength(1);
    expect(doc.views[0]!.sort).toBeNull();
    expect(doc.views[0]!.filters).toEqual([{ field: 'price', op: 'gt', value: '3' }]);
    // A drafts-less collection never keeps a status filter.
    expect(parseSavedViews(raw, { ...collection, drafts: false }).views[0]!.status).toBe('all');
  });

  it('never stores document content: only list configuration keys', () => {
    const r = addView(EMPTY_SAVED_VIEWS, 'x', view);
    if (!r.ok) throw new Error('expected ok');
    expect(Object.keys(r.doc.views[0]!).sort()).toEqual(
      ['filters', 'id', 'name', 'search', 'sort', 'status'].sort()
    );
  });
});
