import type { CmsApiService, CollectionMeta } from '@forge-cms/angular';

/** One collection's real counts. `null` means that count could not be loaded — never a guess. */
export interface CollectionSummary {
  meta: CollectionMeta;
  /** All documents the caller may read (published + drafts). */
  total: number | null;
  /** `null` for a collection without `drafts: true`: the concept does not apply. */
  published: number | null;
  drafts: number | null;
}

export interface DashboardSummary {
  collections: CollectionSummary[];
  /** `null` (unavailable) when any count failed: a partial sum would silently under-report. */
  totalDocuments: number | null;
  totalPublished: number | null;
  totalDrafts: number | null;
  /** At least one collection has draft status, so the published/draft cards are meaningful. */
  hasDrafts: boolean;
  /** Some count failed to load (shown as unavailable, never as zero). */
  partial: boolean;
}

type Counter = (collection: string, status?: 'draft' | 'published') => Promise<number | null>;

function counter(api: CmsApiService, signal: AbortSignal | undefined): Counter {
  return async (collection, status) => {
    try {
      // `limit: 1`: only `meta.totalDocs` is read, so no collection is ever downloaded to be counted.
      const { meta } = await api.listDocuments(
        collection,
        { limit: 1, ...(status !== undefined && { status }) },
        { ...(signal !== undefined && { signal }) }
      );
      return typeof meta.totalDocs === 'number' ? meta.totalDocs : null;
    } catch {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      return null;
    }
  };
}

function sum(values: Array<number | null>): number | null {
  const known = values.filter((value): value is number => value !== null);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
}

/**
 * Counts documents through the list endpoint's own pagination metadata, per collection the
 * caller can see — so the server's read access applies to every number. A collection with drafts
 * costs two requests (published, drafts; the total is their sum, status being binary); one
 * without costs one. There is no aggregate endpoint, and none is invented here.
 */
export async function loadDashboardSummary(
  api: CmsApiService,
  collections: CollectionMeta[],
  signal?: AbortSignal
): Promise<DashboardSummary> {
  const count = counter(api, signal);
  const rows = await Promise.all(
    collections.map(async (meta): Promise<CollectionSummary> => {
      if (meta.drafts === true) {
        const [published, drafts] = await Promise.all([
          count(meta.slug, 'published'),
          count(meta.slug, 'draft')
        ]);
        return {
          meta,
          published,
          drafts,
          total: published === null || drafts === null ? null : published + drafts
        };
      }
      return { meta, total: await count(meta.slug), published: null, drafts: null };
    })
  );

  const draftRows = rows.filter((row) => row.meta.drafts === true);
  const partial = rows.some(
    (row) =>
      row.total === null ||
      (row.meta.drafts === true && (row.published === null || row.drafts === null))
  );
  return {
    collections: rows,
    totalDocuments: partial ? null : sum(rows.map((row) => row.total)),
    totalPublished: partial ? null : sum(draftRows.map((row) => row.published)),
    totalDrafts: partial ? null : sum(draftRows.map((row) => row.drafts)),
    hasDrafts: draftRows.length > 0,
    partial
  };
}
