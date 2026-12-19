import { describe, expect, it } from 'vitest';
import {
  BULK_CONCURRENCY,
  MAX_BULK_SELECTION,
  retryableIds,
  runBulk,
  summarize,
  type BulkOutcome
} from './bulk-actions.js';

describe('runBulk', () => {
  it('bounds concurrency and processes each selected id exactly once', async () => {
    let inFlight = 0;
    let peak = 0;
    const seen: string[] = [];
    const ids = Array.from({ length: 20 }, (_, i) => `d${i}`);
    const outcomes = await runBulk(
      [...ids, 'd0', 'd1'],
      async (id) => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        seen.push(id);
        await new Promise((r) => setTimeout(r, 2));
        inFlight--;
        return { id, status: 'ok' };
      },
      { concurrency: 100 }
    );
    expect(peak).toBeLessThanOrEqual(BULK_CONCURRENCY);
    expect(new Set(seen).size).toBe(20);
    expect(seen).toHaveLength(20);
    expect(outcomes.map((o) => o.id)).toEqual(ids);
  });

  it('caps the selection size', async () => {
    const ids = Array.from({ length: MAX_BULK_SELECTION + 25 }, (_, i) => `d${i}`);
    const outcomes = await runBulk(ids, async (id) => ({ id, status: 'ok' }));
    expect(outcomes).toHaveLength(MAX_BULK_SELECTION);
  });

  it('reports partial failure per item and never throws', async () => {
    const outcomes = await runBulk(['a', 'b', 'c', 'd'], async (id): Promise<BulkOutcome> => {
      if (id === 'b') return { id, status: 'conflict' };
      if (id === 'c') return { id, status: 'forbidden' };
      if (id === 'd') throw new Error('boom');
      return { id, status: 'ok' };
    });
    const summary = summarize(outcomes);
    expect(summary).toMatchObject({
      total: 4,
      succeeded: ['a'],
      conflicts: ['b'],
      forbidden: ['c'],
      failed: [{ id: 'd', message: 'boom' }]
    });
    // Conflicts need a refresh and forbidden is final: only real failures are retried.
    expect(retryableIds(summary)).toEqual(['d']);
  });

  it('stops starting new items after cancel, keeping finished ones', async () => {
    let cancelled = false;
    const outcomes = await runBulk(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      async (id) => {
        if (id === 'a') cancelled = true;
        await new Promise((r) => setTimeout(r, 1));
        return { id, status: 'ok' };
      },
      { concurrency: 1, isCancelled: () => cancelled }
    );
    const summary = summarize(outcomes);
    expect(summary.succeeded).toEqual(['a']);
    expect(summary.cancelled).toHaveLength(5);
    expect(retryableIds(summary)).toHaveLength(5);
  });

  it('reports progress', async () => {
    const progress: number[] = [];
    await runBulk(['a', 'b', 'c'], async (id) => ({ id, status: 'ok' }), {
      onProgress: (done) => progress.push(done)
    });
    expect(progress).toEqual([1, 2, 3]);
  });
});
