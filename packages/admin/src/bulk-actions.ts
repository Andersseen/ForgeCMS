/** Hard ceilings for bulk work (spec 117). The UI offers no way past them. */
export const MAX_BULK_SELECTION = 50;
export const BULK_CONCURRENCY = 4;

export type BulkOutcome =
  | { id: string; status: 'ok' }
  | { id: string; status: 'conflict' }
  | { id: string; status: 'forbidden' }
  | { id: string; status: 'failed'; message: string }
  | { id: string; status: 'cancelled' };

export interface BulkSummary {
  total: number;
  succeeded: string[];
  /** Left unchanged because the document changed after the list loaded. */
  conflicts: string[];
  forbidden: string[];
  failed: { id: string; message: string }[];
  /** Never attempted because the run was cancelled. */
  cancelled: string[];
}

export function summarize(outcomes: readonly BulkOutcome[]): BulkSummary {
  const summary: BulkSummary = {
    total: outcomes.length,
    succeeded: [],
    conflicts: [],
    forbidden: [],
    failed: [],
    cancelled: []
  };
  for (const outcome of outcomes) {
    if (outcome.status === 'ok') summary.succeeded.push(outcome.id);
    else if (outcome.status === 'conflict') summary.conflicts.push(outcome.id);
    else if (outcome.status === 'forbidden') summary.forbidden.push(outcome.id);
    else if (outcome.status === 'cancelled') summary.cancelled.push(outcome.id);
    else summary.failed.push({ id: outcome.id, message: outcome.message });
  }
  return summary;
}

/** Ids that did not succeed and may be retried (a conflict needs a refresh first). */
export function retryableIds(summary: BulkSummary): string[] {
  return [...summary.failed.map((f) => f.id), ...summary.cancelled];
}

/**
 * Runs `worker` once per id with at most `concurrency` in flight. Every item is its own request
 * through the normal API, so access, validation and the revision precondition apply to each
 * independently — this is **not** a transaction: some items can succeed while others fail.
 * `isCancelled` is checked before each item starts; items not yet started become `cancelled`.
 */
export async function runBulk(
  ids: readonly string[],
  worker: (id: string) => Promise<BulkOutcome>,
  options: {
    concurrency?: number;
    isCancelled?: () => boolean;
    onProgress?: (done: number, total: number) => void;
  } = {}
): Promise<BulkOutcome[]> {
  const unique = [...new Set(ids)].slice(0, MAX_BULK_SELECTION);
  const concurrency = Math.max(
    1,
    Math.min(options.concurrency ?? BULK_CONCURRENCY, BULK_CONCURRENCY)
  );
  const outcomes: BulkOutcome[] = new Array<BulkOutcome>(unique.length);
  let next = 0;
  let done = 0;

  async function lane(): Promise<void> {
    for (;;) {
      const index = next++;
      if (index >= unique.length) return;
      const id = unique[index]!;
      if (options.isCancelled?.() === true) {
        outcomes[index] = { id, status: 'cancelled' };
      } else {
        try {
          outcomes[index] = await worker(id);
        } catch (err) {
          outcomes[index] = {
            id,
            status: 'failed',
            message: err instanceof Error ? err.message : 'Unknown error'
          };
        }
      }
      done++;
      options.onProgress?.(done, unique.length);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, unique.length) }, lane));
  return outcomes;
}
