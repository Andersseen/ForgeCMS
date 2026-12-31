import { describe, expect, it } from 'vitest';
import { mergeCatalog } from '../../../scripts/catalog-merge.mjs';

describe('pulling a catalog from Glossa', () => {
  it('takes the published text, and keeps the committed one for a key Glossa does not have', () => {
    expect(
      mergeCatalog(
        { nav: { docs: 'Docs', search: 'Search' }, title: 'Old', page: { a: 'A' } },
        { nav: { docs: 'Documentation', search: ' ', gone: 'x' }, title: 'New', legacy: { b: 'B' } }
      )
    ).toEqual({
      catalog: { nav: { docs: 'Documentation', search: 'Search' }, title: 'New', page: { a: 'A' } },
      kept: ['nav.search', 'page.a'],
      ignored: ['nav.gone', 'legacy']
    });
  });
});
