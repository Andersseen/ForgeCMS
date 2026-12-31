import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import * as core from '@forge-cms/core';
import { describe, expect, it } from 'vitest';
import { liveModelCode, liveModelShots, type LiveModelOptions } from './live-model';

const combinations: LiveModelOptions[] = [false, true].flatMap((drafts) =>
  [false, true].map((duration) => ({ drafts, duration }))
);

/** Runs the text a visitor reads against the real package. */
function collectionOf(options: LiveModelOptions): ReturnType<typeof core.defineCollection> {
  const body = liveModelCode(options)
    .replace(/^import .*$/m, '')
    .replace('export const services =', 'return');
  return new Function('defineCollection', 'defineField', body)(
    core.defineCollection,
    core.defineField
  ) as ReturnType<typeof core.defineCollection>;
}

describe('the code on the home page', () => {
  it('is a valid collection in every combination, with what each switch says', () => {
    for (const options of combinations) {
      const collection = collectionOf(options);
      expect(collection.slug).toBe('services');
      expect(collection.drafts === true).toBe(options.drafts);
      expect('duration' in collection.fields).toBe(options.duration);
      expect(Object.keys(collection.fields)).toHaveLength(options.duration ? 5 : 4);
    }
  });

  it('has a screenshot of the admin for every combination and theme', () => {
    const folder = resolve(import.meta.dirname, '../../public/product/editor');
    for (const options of combinations)
      for (const theme of ['light', 'dark'] as const)
        for (const file of Object.values(liveModelShots(options, theme)))
          expect(existsSync(resolve(folder, file)), file).toBe(true);
  });
});
